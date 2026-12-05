# Análisis de uso de CPU en Vercel — agrisas-panel

> Fecha: 2026-11-23 · Alcance: solo análisis + propuesta. Ningún archivo de código fue modificado.

## 1. Resumen ejecutivo

**El cálculo aritmético NO es el problema.** Medido: carrito de 50 líneas = **0.4 µs**. Cien mil carritos = 41 ms CPU. `SaleTotalsCalculator` / `computeLineTotals` no es objetivo de optimización.

**La CPU se quema en 4 sitios, en este orden:**

| # | Quemador | Evidencia | Coste medido (local M-series) | Est. Vercel |
|---|---|---|---|---|
| 1 | `@react-pdf/renderer` — layout PDF | 12 controllers importan `renderToBuffer` a nivel de módulo | **700–880 ms** por 1 000 filas + 80 ms init | 1.5–2.5 s por 1k filas |
| 2 | Import de PDF/XLSX en lambdas de CRUD | `ReportsController.ts:3`, `PaymentsController.ts:3,18`, `ExpensesController.ts:4,30`, `QuotesController.ts:4`, `BillingController.ts:4`, `InventoryMovementsController.ts:3,10` | 80 ms (react-pdf) + 56 ms (xlsx) por cold start | ~150–300 ms extra por arranque |
| 3 | `xlsx` (SheetJS) escritura | 8 `build*Workbook.ts` con `import * as XLSX` | **74 ms** + 2.5 MB buffer por 10k filas | ~200–300 ms |
| 4 | `bcryptjs` puro JS cost=10 | `BcryptPasswordHasher.ts:4` | **47 ms** por hash/compare | 90–150 ms por login |

**Problema estructural que multiplica lo anterior:** cero caché. `grep` de `revalidate|unstable_cache|Cache-Control` en `src/` + `app/` → 0 resultados reales. Cada request recalcula query + DTO + RSC. Y todo corre en Node (ningún `export const runtime`), sin `maxDuration` configurado (`vercel.json` solo define el cron).

---

## 2. Qué SÍ es caro (con evidencia)

### 2.1 PDF: el elefante

- Todo `format=pdf` se renderiza sincrónico dentro del mismo lambda que sirve CRUD.
- Límite actual `EXPORT_ROW_LIMIT = 10_000` (`ReportsController.ts:214`, `GetPurchasesReportUseCase.ts:5`, `GetProviderPaymentsReportUseCase.ts:5`, `GetSalesByProductReportUseCase.ts:9`, `PaymentsController.ts:547`, `ExpensesController.ts:297`) y `LEDGER_PDF_MAX_ROWS = 10_000` (`ReportsController.ts:52`).
- 10k filas ≈ **7–9 s CPU local → 15–25 s en Vercel**. Sin `maxDuration` → probable 504, y CPU facturada completa.
- `PdfLogo` (`src/shared/infrastructure/pdf/PdfLogo.tsx`) resuelve `src` de imagen en cada render.

### 2.2 Agregaciones en JS sobre filas no acotadas

| Repo | Patrón | Riesgo |
|---|---|---|
| `PrismaAccountStatementRepository.ts:137-175` | `findMany` de **todas** las ventas + pagos del cliente, sin `take` ni rango SQL | Cliente con 5k movimientos → hidratación + `AccountLedgerBuilder` (Decimal.js ×3 por fila) |
| `PrismaCashCutRepository.ts:32` | `include: { sale: true, customer: true, paymentMethod: true }` | Prisma hidrata columnas completas de 3 tablas por cada pago — motor de query = CPU del lambda |
| `PrismaInventoryReportRepository.ts:11-31` | `findMany` de todo `branch_inventory` + `resolveUnitDescriptions` | Lineal a productos × sucursales |
| `PrismaSalesCutRepository.ts:197-232` | `findMany` ventas del rango + 3 lookups `in` en JS | Lineal al rango |
| `PrismaDepartmentPriceListRepository.ts:22` | `findMany` productos con include anidado | Lineal al catálogo |

**Contraejemplo correcto a replicar:** `PrismaSalesByProductRepository` — 3 `$queryRaw` con `GROUP BY` + `LIMIT`. La BD agrega, el lambda solo mapea `pageSize` filas.

**También correcto:** `PrismaPaymentRepository.findHistory` (`:643+`) — raw SQL con `LIMIT/OFFSET` y agregados en SQL.

### 2.3 Decimal.js en bucles

- `AccountLedgerBuilder.ts:41-62`: `new Decimal` ×3 + `toDecimalPlaces` ×3 **por movimiento**. Medido: 10k movimientos = **29 ms** local (~60–90 ms Vercel) + 1 MB de bundle.
- `formatMoney.ts` (`new Decimal(n).toFixed(4)`): usado en 6 use cases de reporte, **por fila**. 0.53 µs/call → 10k filas = 5 ms. Menor, pero se paga dos veces (DTO + PDF/Excel).

### 2.4 Auth

- `bcryptjs` cost 10: 47 ms local por operación. `jsonwebtoken` está en `package.json` pero middleware usa `jose` (correcto).
- `AuthorizationService.userCan` cachea 60 s **en memoria del proceso** — con cold starts frecuentes el hit rate es bajo y cada handler con `requirePermission` paga query extra.

### 2.5 Infra / build

- 113 route handlers Node; cada cold start arranca Prisma Client (15 ms import local + engine init real ~100–300 ms).
- `xlsx` está en **devDependencies** (`package.json`) pero se importa en runtime (`src/modules/*/infrastructure/xlsx/`). Funciona en Vercel solo porque `@vercel/nft` lo traza en build. Fragilidad, no CPU — pero si un día se pruna, revienta.
- `next.config.mjs` sin `experimental.serverComponentsExternalPackages` ni `optimizePackageImports`.

### 2.6 Lo que NO cuesta CPU (descartado)

- `computeLineTotals` / `computeTotalsClient` → 0.4 µs por carrito.
- Dashboard (`app/(private)/dashboard/_logic/services/*`) → **todo mock**, cero queries.
- `JSON.stringify` 10k filas → 1.5 ms.
- Doble verificación JWT (middleware + handler) → ~1–3 ms; ya usa HS256 sin red.

---

## 3. Mediciones

Benchmarks locales con Node sobre las mismas estructuras de datos del repo (no se creó código en el proyecto).

| Operación | Resultado local | Est. Vercel (CPU ~2–3× más lento) |
|---|---|---|
| Totales carrito 50 líneas (100k repeticiones = 41 ms) | 0.4 µs / carrito | ~1 µs |
| `formatMoney` (decimal.js, 20k calls = 11 ms) | 0.53 µs / call | ~1 µs |
| `JSON.stringify` 10k filas de reporte | 1.5 ms | ~3 ms |
| `AccountLedgerBuilder.build` 10k movimientos | 29 ms | 60–90 ms |
| `bcryptjs.compare` cost 10 | 47 ms | 90–150 ms |
| `bcryptjs.hash` cost 10 | 46 ms | 90–150 ms |
| `xlsx` write 10k filas (2.5 MB) | 74 ms | 200–300 ms |
| `import * as XLSX` (init) | 56 ms | 110–150 ms |
| `import @react-pdf/renderer` (init) | 80 ms | 150–200 ms |
| `renderToBuffer` tabla 1 000 filas | 700–880 ms | 1.5–2.5 s |
| `import @prisma/client` | 15 ms | 30 ms (+ engine init) |

Extrapolación PDF: 10 000 filas ≈ 7–9 s CPU local → **15–25 s en Vercel**, por encima del timeout por defecto sin `maxDuration`.

---

## 4. Propuesta priorizada (sin tocar código todavía)

### P0 — impacto alto, esfuerzo bajo/medio

**P0.1 Separar export de CRUD (PDF + XLSX)**

- Endpoints dedicados `/api/v1/admin/reports/:name/export` con `maxDuration: 60` y `memory: 3009` (en Vercel la CPU asignada escala con memoria → mismo trabajo en menos tiempo = menos GB-CPU).
- `dynamic import` de `@react-pdf/renderer` y `xlsx` **dentro** del handler de export → las rutas de lista (payments, expenses, inventory, reports) dejan de pagar 130–250 ms de init.
- Impacto esperado: −130 a −250 ms de CPU por cada request no-export de esos 6 módulos.

**P0.2 Bajar el techo de filas del PDF**

- 10 000 filas es inviable en serverless sincrónico (15–25 s CPU). Bajar a **1 000–2 000 filas** para PDF; arriba de eso → forzar XLSX (`compression: false`, ~40 % menos CPU) o CSV (CPU ≈ 0).
- Impacto: corta la cola larga, donde se va el 80 % del presupuesto de CPU de reportes.

**P0.3 Mover agregación a SQL**

- `cash-cut`: quitar `include: ...true`, usar `select` explícito o raw SQL con `GROUP BY` (sumas por método de pago se hacen en BD).
- `account-statement ledger`: `where.createdAt` en SQL + `LIMIT` + ventana de saldo inicial con un solo `SUM` previo (el `runningBalance` sí queda en JS, pero sobre `pageSize` filas, no sobre el histórico).
- `inventory stock` y `sales-cut`: `GROUP BY` en SQL, igual que `sales-by-product`.
- Impacto: de O(n histórico) a O(pageSize). En clientes con 5k+ movimientos: −100 a −400 ms CPU por request y −decenas de MB de memoria.

**P0.4 Caché de lecturas calientes**

- Catálogos que el POS consume en cada arranque (`useFoliosOptions`, `usePaymentMethodsOptions`, `usePricingSettingsOptions`, `useBranchesOptions`) → `unstable_cache` con tag + `Cache-Control: private, max-age=60, stale-while-revalidate=300`.
- Invalidación por tag en mutaciones (`revalidateTag`).
- Impacto: elimina query + DTO + serialización en la mayoría de requests del flujo POS (el más caliente del panel).

**P0.5 bcrypt**

- `cost 8` + rehash transparente al login exitoso (detectar `$2a$10$` y rehashear a 8), o migrar a `bcrypt` nativo (binding C).
- Impacto: 90–150 ms → 25–40 ms CPU por login/registro.

### P1 — impacto medio

**P1.1 Quitar `Decimal` del hot path de reportes**

- Suma corrida en `number` con `roundHalfToEven` (ya existe y es exacto a 4 decimales en el rango real de importes) → −60–80 % del coste del ledger + saca `decimal.js` del bundle de reportes.
- `formatMoney` → `toFixed` nativo.

**P1.2 Prisma más barato por request**

- `select` estricto en todos los repos de listas (auditar los 27 `include: {`); `include: true` en `CashCut` es el peor caso.
- `relationLoadStrategy: 'join'` (Postgres) donde el include provoque N+1 de queries separadas.
- `connection_limit=1&pool_timeout=10` en `DATABASE_URL` (PgBouncer) — reduce handshakes por cold start.

**P1.3 Middleware Edge**

- Excluir prefetch RSC (`next-router-prefetch`) y `/api/v1/health` del matcher → miles de invocaciones Edge evitadas. Ya excluye assets.

**P1.4 `xlsx` a `dependencies`**

### P2 — estructural

**P2.1** Reportes pesados en background: cron/queue genera el archivo → Supabase Storage → URL firmada. El request del usuario queda en ~50 ms.

**P2.2** Fluid compute activado (reuso de instancia = caché de `AuthorizationService` y cliente Prisma calientes).

**P2.3** Presupuesto de CPU en CI: microbenchmark con fixtures de 1k/10k filas para `AccountLedgerBuilder`, PDFs y workbooks XLSX. Falla el build si un builder sube >20 %.

---

## 5. Cómo medir antes/después (obligatorio antes de tocar nada)

1. **Vercel → Observability → Functions** → columna *Active CPU* por ruta (`/api/v1/admin/reports/*`, `/api/v1/admin/payments`, `/api/v1/auth/login`). Guardar baseline de p95 CPU.
2. Local con datos realistas: `node --cpu-prof --cpu-prof-dir=./profiles` sobre un script que invoque el use case con 10k filas → leer el flamegraph. Ahí se ve cuánto es layout de PDF vs DTO vs Prisma.
3. Instrumentar temporalmente `performance.now()` alrededor de `renderToBuffer` y `build*Workbook` (log a stdout, sin dependencias).

Sin baseline el ahorro no es demostrable y el orden de prioridad es una hipótesis.

---

## 6. Riesgos / decisiones abiertas

- **Bajar el límite del PDF a 1–2k** es decisión de producto, no técnica: ¿hay clientes que hoy exportan 10k en PDF? Requiere confirmación.
- **`cost 8` en bcrypt** reduce margen de seguridad; alternativa correcta es binding nativo (mismo cost, 3–5× más rápido).
- **`unstable_cache`** con datos branch-scoped exige que la clave incluya `branchId` + permisos, o se filtran datos entre sucursales. No es un drop-in.
- **Mover agregación a SQL** puede chocar con reglas de negocio ya probadas en los assemblers (`CashCutAssembler`, `CollectionsAssembler`, `SalesCutAssembler`); requiere tests de equivalencia, igual que el test de equivalencia de calculadores de totales.

---

## 7. Próximo paso

Si se aprueba el rumbo: `opsx:propose` con nombre sugerido `reduce-cpu-serverless` para dejar el plan versionado en `openspec/changes/` antes de tocar código.

---

## 8. Revisión independiente (Claude Sonnet 4.6 — 2026-11-23)

Exploración directa del código confirma el diagnóstico. Ajustes y hallazgos adicionales:

### 8.1 Alcance real de imports estáticos (mayor de lo estimado)

- **`@react-pdf/renderer`**: 32 archivos de producción (no 12 controllers) — incluye todos los `*ReportPdf.tsx`, `pdfStyles.ts`, `PdfLogo.tsx`, `FakeFacturamaGateway.ts`.
- **`xlsx`**: 14 archivos de producción (no 8) — 8 en `reports/` + payments, expenses, inventory, purchases, billing + seed.

### 8.2 `PrismaAccountStatementRepository` — peor de lo descrito

`ledger()` hace dos `findMany` en paralelo (`sale` + `customerPayment`) **sin `take`, sin filtro de fecha en SQL**. El filtro de fecha y el cálculo de `openingBalance` ocurren 100% en JavaScript dentro de `AccountLedgerBuilder.build()`. Un cliente con 5k+ movimientos descarga TODA su historia a memoria del lambda antes de filtrar.

### 8.3 `PrismaSalesCutRepository` — menos grave de lo descrito

Las agregaciones (totales por día, departamento, producto, cajero, método de pago) usan `$queryRaw GROUP BY` en SQL. El único `findMany` sin `LIMIT` es el `salesList` final (lista de tickets para el detalle del corte). No es "3 lookups in JS" — es 1 fetch sin paginación.

### 8.4 Hallazgos nuevos no presentes en este informe

**A. Tolerancias distintas en `roundHalfToEven` (server vs cliente)**

| Implementación | Archivo | Tolerancia |
|---|---|---|
| `computeLineTotals` (server) | `src/shared/domain/services/LineTotalsCalculator.ts` | `1e-9` |
| `bankersRound` (POS client) | `app/(private)/pos/_logic/lib/computeTotalsClient.ts` | `1e-10` |
| `bankersRound` (Purchases client) | `app/(private)/purchases/_logic/lib/computePurchaseTotalsClient.ts` | `1e-10` |

Divergencia potencial en casos borde `.5`. Los vectores en `tests/fixtures/totals-vectors.ts` pueden no cubrir el límite de tolerancia.

**B. `formatMxCurrency.ts` ya migrado a `Intl.NumberFormat`**

El archivo tiene `M` en git status — ya usa `new Intl.NumberFormat("es-MX", ...)` sin Decimal.js. La recomendación P1.1 para formateo de moneda en UI **está parcialmente implementada**. `formatMoney.ts` del backend aún usa `new Decimal(n).toFixed(4)`.

**C. SQL duplicado en devoluciones**

`aggregateReturnedQty` existe igual en:
- `src/modules/pos/infrastructure/repositories/PrismaSaleRepository.ts:294`
- `src/modules/returns/infrastructure/repositories/PrismaReturnRepository.ts:272`

No CPU crítico, pero deuda técnica que puede divergir.

### 8.5 Veredicto sobre el informe DeepSeek

| Dimensión | Calificación |
|---|---|
| Identificación de quemadores principales | ✅ Correcto |
| Priorización P0 | ✅ Correcto |
| Alcance imports PDF/XLSX | ⚠️ Subestimado |
| AccountLedgerBuilder Decimal | ⚠️ Atribución incompleta |
| SalesCutRepository gravedad | ✅ Levemente sobreestimado |
| Tolerancias `roundHalfToEven` | ❌ No detectado |
| `formatMxCurrency` ya mejorado | ❌ No detectado |
| SQL duplicado devoluciones | ❌ No detectado |

**Conclusión: diagnóstico confiable. Usar como base para `opsx:propose` con scope P0.1 + P0.3.**

---

## 9. Registro de implementación (2026-11-28)

Changes archivados en `openspec/changes/archive/`:

- `2026-11-28-reduce-cpu-serverless` — P0.1 (parcial), P0.3 ledger, P0.4 (parcial).
- `2026-11-28-reduce-cpu-sql-aggregations` — P0.3 cash-cut/stock (parcial), P1.2 (parcial).

Specs canónicas resultantes: `cpu-optimization` y `report-query-efficiency` (nuevas); `account-statements-api`, `admin-folios`, `admin-payment-methods` y `settings-api` (actualizadas).

Sin commit todavía al momento de este registro.

### 9.1 Estado por punto del informe

| Punto | Estado | Qué se hizo / qué falta |
|---|---|---|
| **P0.1** Separar export de CRUD | 🟢 Cerrado (2026-12-03, `close-p01-export-max-duration`) | Hecho: `@react-pdf/renderer`, los 17 componentes `*Pdf.tsx` y los 14 `build*Workbook` se cargan con `import()` sólo dentro del bloque `pdf`/`xlsx` en `PaymentsController`, `ExpensesController`, `InventoryMovementsController`, `QuotesController`, `BillingController`, `ReportsController` y `FakeFacturamaGateway`. Guard: `tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts` (13 entry points × `@react-pdf/renderer` y `xlsx`, con casos sintéticos que prueban que el guard falla). **`maxDuration = 60`** en las 17 `route.ts` que sirven pdf/xlsx (literal por ruta: Next 14 no admite constantes importadas) y guard `noExportRouteWithoutMaxDuration.test.ts` que descubre las rutas de export y falla si falta. **Descartado a propósito:** endpoints `/export` nuevos (rompían ~17 contratos y los exports ya viven en `route.ts` propios con `?format=`) y `memory: 3009` por función (en Fluid Compute es ajuste de proyecto y requiere plan Pro; ver 9.5). Medición local dev/test: XLSX de 10 000 filas ≈ 2 s; PDF de ~1 800 filas ≈ 13 s, ~4× bajo el techo de 60 s. |
| **P0.2** Techo de filas del PDF | 🟢 Hecho en código (2026-12-03, `reduce-pdf-row-cap`) | Tope por formato en `src/shared/infrastructure/http/exportLimits.ts`: PDF 2 000 (configurable con `REPORT_PDF_ROW_LIMIT`, rango 100–10 000), XLSX 10 000; 409 `ReportTooLarge` con `limit`, `format` y `suggestion:"xlsx"`. Medición local dev/test: PDF de 2 500 filas ≈ 28 s de CPU sin tope vs. ≈ 0.1 s con el 409. Pendiente (manual, producción): decisión 1 000 vs 2 000, CSV, pre-conteo, y Active CPU p95 con ≥24 h de tráfico (task 7.6 archivada). |
| **P0.3** Agregación en SQL | 🟡 Parcial | Ledger de estado de cuenta: filtro de fecha en SQL + `openingBalance` con `aggregate _sum` previo a `from` (`PrismaAccountStatementRepository`); el lambda sólo hidrata el rango. Sin `LIMIT` (cortaría el saldo corrido). Cash-cut y stock: `select` estricto, sin `GROUP BY` (cash-cut necesita fila por abono para prorratear IVA). Sales-cut: no tocado (ya agrega en SQL, ver 8.3). |
| **P0.4** Caché de lecturas calientes | 🟡 Parcial | `unstable_cache` 60 s + `revalidateTag` en `GET /payment-methods` y `GET /settings/pricing` vía helper `src/shared/infrastructure/http/cachedJson.ts` (no cachea errores; guard RBAC fuera de caché). **Folios descartado a propósito**: `current_number` cambia en cada venta/cotización/abono fuera de sus handlers → riesgo de previsualizar folio atrasado y duplicar folios fiscales. Falta: sucursales, header `Cache-Control`. |
| **P0.5** bcrypt | 🔴 Pendiente | — |
| **P1.1** Quitar `Decimal` del hot path | 🔴 Pendiente | `formatMoney` backend sigue con `Decimal`. |
| **P1.2** Prisma más barato | 🟡 Parcial | `select` estricto en 4 de ~27 repos: `PrismaCashCutRepository`, `PrismaInventoryReportRepository`, `PrismaDepartmentPriceListRepository`, `PrismaPaymentReportRepository`. Falta: resto de `include`, `relationLoadStrategy: 'join'`, `connection_limit`. |
| **P1.3** Middleware Edge | 🔴 Pendiente | — |
| **P1.4** `xlsx` a `dependencies` | 🔴 Pendiente | — |
| **P2.1–P2.3** | 🔴 Pendiente | Estructural. |
| **8.4 A/C** Tolerancias redondeo / SQL duplicado devoluciones | 🔴 Fuera de alcance | No es CPU. |

### 9.2 Impacto en lógica de negocio

Ninguna regla cambió. Único movimiento: el cálculo de `openingBalance` del ledger pasó del use case (`AccountLedgerBuilder.closingBalance`) al repositorio (SQL). Equivalencia: cargo = venta a crédito no cancelada; abono = pago `completed`; corte `createdAt < from`; fin de rango `endOfDay(to)`.

Riesgos registrados:

- La regla cargo/abono vive ahora en 3 lugares (`AccountLedgerBuilder`, SQL de `PrismaAccountStatementRepository`, `InMemoryAccountStatementRepository`). Cambiar qué cuenta como cargo obliga a tocar los 3. `openingBalance.test.ts` sólo cubre el InMemory.
- La suma SQL es exacta, pero se combina con `initialBalance` en `number` (no `Decimal`); residuo de float posible, absorbido por el redondeo a 4 decimales del builder.

### 9.3 Verificación

- Equivalencia: 11 snapshots JSON de reportes en dev (`qzzjpyepggwautckqeex`), antes vs. después, idénticos (ignorando `generatedAt`). Scoping de lista de precios verificado por sucursal (A/B/sin matriz).
- Tests: suite completa 4 446 en verde; 72 tests específicos de los dos changes; `npm run build` OK.
- QA en dev: 12 PDFs y 10 exportes (5 reportes × PDF/XLSX) con 200 y archivo válido. Datos de QA creados en dev ya cancelados.

### 9.4 Línea base de CPU (pendiente, manual, producción)

Tareas sin marcar en los `tasks.md` archivados: `reduce-cpu-serverless` 8.2, `reduce-cpu-sql-aggregations` 1.2 y 4.4.

| Ruta | Active CPU p95 antes | Active CPU p95 después (≥24 h) | Δ |
|---|---|---|---|
| `/api/v1/admin/payments` | | | |
| `/api/v1/admin/expenses` | | | |
| `/api/v1/admin/inventory/*` | | | |
| `/api/v1/admin/reports/*` | | | |
| `/api/v1/admin/reports/cash-cut` | | | |
| `/api/v1/admin/reports/inventory/stock` | | | |
| `/api/v1/admin/reports/inventory/by-department` | | | |
| `/api/v1/admin/payment-methods` | | | |
| `/api/v1/admin/settings/pricing` | | | |

### 9.5 Próximo paso sugerido

P0.1 y P0.2 quedaron cerrados en código. Orden sugerido ahora: **P1.4** (`xlsx` a `dependencies`, esfuerzo mínimo) → **P0.5** (bcrypt nativo / rehash a cost 8) → resto de **P1.2**.

**Acción manual pendiente (usuario, Vercel):** `memory`/vCPU **no se configura por función** en Fluid Compute; es un ajuste de proyecto en Vercel y requiere plan Pro (el plan registrado del proyecto es Hobby, sin reconfirmar). Si se quiere subir CPU para los exports, hay que hacerlo ahí, fuera del código, y medir Active CPU p95 de las rutas de export antes/después junto con la tabla 9.4. Cierra también la task 7.6 de `reduce-pdf-row-cap`.

---

## 10. Línea base de producción y change `fix-cpu-pending-issues` (2026-12-05)

Fuente: Observability del proyecto de producción, antes de desplegar estos cambios.

### 10.1 Global

| Métrica | 7 días | 30 días |
|---|---|---|
| Invocaciones de funciones | 315 000 | 729 000 |
| Active CPU p75 | 126 ms | 115 ms |
| TTFB p75 | 661 ms | 645 ms |
| Cold start | 0.4 % | 0.6 % |
| CPU throttle p75 | 6.5 % | 7.2 % |
| Memoria promedio | 222 MB | 222 MB |

Costos 2026-11-23 → 2026-12-05 (export de Vercel): 892 033 invocaciones, 3.41 h de Fluid Active CPU (13.8 ms por invocación), USD 11.19 de los que USD 8.67 son el plan.

### 10.2 Por ruta (7 días)

| Ruta | Invocaciones | Active CPU |
|---|---|---|
| `/api/v1/admin/products/[id]/prices` | 155 000 | 10 min |
| `/api/v1/admin/products/[id]/dosifications` | 139 000 | 5 min |
| `/api/v1/auth/refresh` | 7 600 | 1 min |
| `/api/v1/admin/products` | 4 100 | 1 min |
| `/api/v1/admin/payment-methods` | 862 | 19 s |
| `/api/v1/admin/payments` | 115 | 6 s |
| `/api/v1/admin/payments/history` | 12 | 2.4 s |
| `/api/v1/admin/reports/account-statements` | 12 | 1.3 s |
| `/api/v1/admin/reports/account-statements/[customerId]` | 6 | 2.0 s |
| `/api/v1/admin/branches/[id]/inventory` | 86 | 4.1 s |
| `/api/v1/admin/inventory/kardex` | 16 | 2.1 s |
| `/api/v1/admin/expenses*` | sin datos | — |

El §1–§3 de este informe no detectó la causa principal: la sincronización del catálogo offline pedía precios y dosificaciones producto por producto (93 % de las llamadas).

### 10.3 Estado

| Punto | Estado |
|---|---|
| Catálogo offline: una petición por sucursal (`/branches/[id]/catalog-pricing`) | Hecho en código; verificado en dev/test |
| P1.4 `xlsx` en `dependencies` | Hecho |
| §8.4 A tolerancias de redondeo en cliente | Hecho (POS, Compras y Devoluciones usan `roundHalfToEven`) |
| Sondeo de conectividad cada 30 s (`HEAD /auth/refresh`, responde 405) | Pendiente |
| P0.5, resto de P1.2, P1.1, P1.3, P2, SQL duplicado de devoluciones | Pendiente |

Tras el despliegue, comparar las mismas métricas con ≥24 h de tráfico (las pestañas abiertas con el código anterior siguen llamando por producto hasta recargar).
