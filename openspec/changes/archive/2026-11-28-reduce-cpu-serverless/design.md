## Context

El panel corre 100% en Vercel serverless Node. Tres patrones de código queman CPU y alargan tiempos de respuesta en las rutas más frecuentes:

1. **Imports estáticos de librerías pesadas en CRUD lambdas** — 32 archivos importan `@react-pdf/renderer` y 14 importan `xlsx` a nivel de módulo. Cualquier lambda de payments, expenses, inventory, quotes o billing paga ~130–250 ms de cold start aunque el request no exporte nada.

2. **`PrismaAccountStatementRepository.ledger()` sin acotamiento SQL** — dos `findMany` sin `take` ni filtro de fecha en SQL cargan toda la historia del cliente al lambda; el filtrado y el cálculo de `openingBalance` ocurren en JS con `AccountLedgerBuilder`. Para clientes con 5k+ movimientos esto puede exceder el timeout de Vercel.

3. **Cero caché en endpoints de catálogos calientes** — `GET /folios?scope=POS`, `GET /payment-methods`, y `GET /settings/pricing` son consultados en cada arranque del POS sin ningún mecanismo de caché. No existe ningún `unstable_cache` ni `revalidateTag` en el proyecto.

**Restricciones:**
- No modificar el dominio (`domain/`) ni migraciones de Prisma.
- No cambiar contratos HTTP externos (mismas URLs, mismos formatos de respuesta).
- `unstable_cache` requiere que la clave incluya `branchId` en endpoints branch-scoped para evitar filtración entre sucursales.

## Goals / Non-Goals

**Goals:**
- Eliminar 130–250 ms de cold start innecesario en rutas CRUD de 6 módulos con PDF/XLSX.
- Acotar `ledger()` a SQL: cargar solo movimientos del rango + 1 query de suma para `openingBalance`.
- Cachear catálogos estables del POS (payment-methods, pricing-settings) con invalidación por tag, sin alterar códigos HTTP de error. Folios quedan fuera (D4).

**Non-Goals:**
- No tocar otros endpoints de caché (ventas, productos, inventario).
- No cambiar la lógica de `AccountLedgerBuilder` (sigue usándose; recibe un slice paginado en vez del historial completo).
- No mover los workbooks XLSX a un job en background (P2 del análisis; fuera de este change).
- No bajar el límite de filas del PDF (decisión de producto pendiente).
- No cambiar el cost de bcryptjs (P0.5 separado).
- No agregar `maxDuration` a los handlers (P2; se abordará cuando se midan baselines reales en Vercel Observability).

## Decisions

### D1 — Dynamic import dentro del branch de exportación

**Historia:** HU-1

Los 6 controllers de exportación (`PaymentsController`, `ExpensesController`, `InventoryMovementsController`, `QuotesController`, `BillingController`, `ReportsController`) y `FakeFacturamaGateway` tienen `import { renderToBuffer } from "@react-pdf/renderer"` y `import * as XLSX from "xlsx"` en el top-level. Cada lambda que toque cualquier archivo de esa cadena de imports paga el init (~80 ms react-pdf + ~56 ms xlsx) en cold start aunque el request no exporte nada.

**Decisión:** Reemplazar los imports top-level por `const { renderToBuffer } = await import("@react-pdf/renderer")` y `const XLSX = await import("xlsx")` dentro del bloque `if (format === "pdf" / "xlsx")`. Node module cache garantiza que llamadas concurrentes al mismo módulo no ejecutan el `import()` más de una vez por proceso.

**Alternativa descartada:** Mover PDF/XLSX a lambdas separadas (ruta `/export`). Requiere cambiar URLs — rompería clientes existentes. Dynamic import dentro del handler es el cambio mínimo sin romper contratos.

**Archivos afectados:** `PaymentsController.ts`, `ExpensesController.ts`, `InventoryMovementsController.ts`, `QuotesController.ts`, `BillingController.ts`, `ReportsController.ts`, `FakeFacturamaGateway.ts`.

**Revisión 2026-11-27 — D1 incompleto.** Mover sólo `renderToBuffer` no basta: cada controller importa estáticamente su componente PDF, y ese componente (junto con `pdfStyles.ts`, `PdfLogo.tsx`, `ReportHeader.tsx`, `ReportFooter.tsx`) importa `@react-pdf/renderer`. Cadena real: `app/api/v1/admin/payments/route.ts` → `payments/di/container.ts` → `PaymentsController.ts:25` → `PaymentHistoryPdf.tsx:2`. Lo mismo en los 6 módulos; el container de inventory exporta varios controllers desde un mismo módulo, así que hasta las rutas de stock pagan el init.

**Decisión complementaria:**
- Los componentes PDF se importan con `await import("../pdf/<X>")` dentro del bloque PDF, junto al `import()` de `renderToBuffer` que ya existe. Ninguno se usa fuera de ese bloque (verificado símbolo por símbolo).
- `FakeFacturamaGateway`: `InvoiceDocumentPdfData` pasa a `import type`; `InvoiceDocumentPdf` se importa dinámicamente en `download` (`format === "pdf"`).
- **Test guardián por grafo estático de imports** (`tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts`): usa la API del compilador de TypeScript para recorrer los imports estáticos (ignora `import type` y `import()`), resuelve alias `@/*` y falla si `@react-pdf/renderer` es alcanzable desde los 6 controllers, `FakeFacturamaGateway` y sus containers DI. No ejecuta los módulos, así que no requiere transformar JSX ni inicializar Prisma.

**Alternativa descartada para el test:** `jest.mock("@react-pdf/renderer")` + `require(controller)`. Falla con `SyntaxError: Unexpected token <` porque `tsconfig.json` usa `jsx: "preserve"` y ts-jest emite JSX sin transformar; arreglarlo exige cambiar la config de jest del proyecto backend y además ejecuta el árbol de módulos (Prisma, containers). El análisis estático mide exactamente lo que importa (qué se carga en el arranque) sin efectos laterales.

---

### D2 — `openingBalance` y filtro de fecha en SQL, `AccountLedgerBuilder` sobre slice

**Historia:** HU-2

**Estado actual:** `ledger()` ejecuta `Promise.all([sale.findMany(sin take), payment.findMany(sin take)])` → carga todos los movimientos del cliente → `AccountLedgerBuilder.build()` filtra por fecha en JS → el `openingBalance` del rango se deduce como el `runningBalance` antes del primer movimiento del rango.

**Decisión:**
1. Añadir `createdAt: { gte: from, lte: to }` al `findMany` de ventas y pagos cuando se recibe `from`/`to`.
2. Calcular `openingBalance` del rango como `customer.initialBalance + SUM(debit_before_from) - SUM(credit_before_from)` en una tercera query SQL ejecutada en paralelo:
   ```sql
   SELECT
     COALESCE(SUM(CASE WHEN s.payment_method_is_credit AND s.status != 'cancelled' THEN s.total ELSE 0 END), 0) AS debit_sum,
     COALESCE(SUM(CASE WHEN cp.status = 'completed' THEN cp.amount ELSE 0 END), 0) AS credit_sum
   FROM ...
   WHERE customer_id = ? AND created_at < ?from
   ```
3. `AccountLedgerBuilder.build()` recibe solo los movimientos del rango + el `openingBalance` precomputado. No cambia su interfaz.

**Sin filtro de fecha:** comportamiento igual que hoy (`openingBalance = initialBalance`, todos los movimientos).

**Alternativa descartada:** Reescribir `AccountLedgerBuilder` como SQL puro. Excede el scope; los tests de equivalencia existentes cubren el builder, no es el cuello de botella.

**Archivos afectados:** `PrismaAccountStatementRepository.ts`.

---

### D3 — `unstable_cache` con tags en 2 endpoints de catálogos (revisado 2026-11-27)

**Historia:** HU-3

**Decisión:** Envolver las llamadas al controller en 2 route handlers con `unstable_cache` de Next.js 14. Configuración:

| Endpoint | Tag | Clave | TTL |
|---|---|---|---|
| `GET /payment-methods` | `payment-methods` | `page`, `pageSize`, `includeInactive` (no es branch-scoped) | 60 s |
| `GET /settings/pricing` | `pricing-settings` | global | 60 s |
| ~~`GET /folios`~~ | — | **sin caché** (ver D4) | — |

**Clave de caché:** `[tag, ...todos los query params que lee el controller]`. Regla: si el controller lee un parámetro (query o header) que cambia el resultado, ese parámetro va en la clave. Un parámetro olvidado hace que dos peticiones distintas compartan respuesta.

**Errores:** la función cacheada sólo devuelve datos para respuestas `ok`. Ante una respuesta no-`ok` lanza una excepción que transporta la `NextResponse` original; el handler la atrapa y la devuelve tal cual (mismo status y body). `unstable_cache` no persiste resultados de funciones que lanzan, así que los errores nunca quedan en caché y el contrato HTTP (400/403/404) se conserva.

### D4 — `GET /folios` no se cachea

**Contexto:** el QA de regresión (2026-11-27) encontró tres fallas con el caché de folios:
1. `allocateFolio` (ventas, cotizaciones, conversión, abonos) incrementa el consecutivo sin pasar por los route handlers de folios, así que no invalida el tag. Para TK/TC/COT/CP el consecutivo vive en `folio_branch_counters` y se expone como `branchCurrentNumber`/`nextFolioCode` (con `?branchId=`); para el resto, en `folios.current_number`. La previsualización del siguiente folio (`CartPanel.tsx`, `QuoteEmitPanel.tsx`, `ConvertQuoteModal.tsx`: `nextFolioCode ?? currentNumber + 1`) queda atrasada hasta 60 s.
2. `FolioEditModal` se llena desde el listado cacheado: un admin ve un `currentNumber` viejo y podría "corregirlo" hacia atrás → folios fiscales duplicados (riesgo de datos corruptos).
3. La clave usaba el header `x-user-branch-id`, pero `FoliosController.list` filtra por el parámetro `?branchId=` (lo manda `app/_lib/offline/catalogCache.ts`): un admin consultando dos sucursales recibía la misma respuesta.

**Decisión:** revertir `GET /folios` a lectura directa y quitar `revalidateTag("folios")` de POST/PATCH/DELETE.

**Alternativa descartada:** llamar `revalidateTag("folios")` desde cada flujo que usa `allocateFolio`. Cada venta invalidaría el caché, así que el hit rate en horario de operación sería casi nulo; además acopla 5 route handlers a un detalle de caché, contra R5. El costo de la query de folios (≤ 8 filas) no justifica el riesgo.

**Invalidación:** `revalidateTag(tag)` en las Server Actions o route handlers de mutación (POST, PATCH, DELETE) de cada catálogo. Se llama justo antes del `return` exitoso.

**Stale-while-revalidate:** no configurable en `unstable_cache` de Next.js 14 directamente; el TTL de 60 s es suficiente para el flujo del POS (el operador no ve datos > 60 s desactualizados en el arranque).

**Alternativa descartada:** Redis / Upstash. Dependencia externa innecesaria cuando `unstable_cache` es suficiente para este volumen y TTL.

**Archivos afectados:** `app/api/v1/admin/payment-methods/route.ts`, `app/api/v1/admin/payment-methods/[id]/route.ts`, `app/api/v1/admin/settings/pricing/route.ts`. Revertidos a `develop`: `app/api/v1/admin/folios/route.ts`, `app/api/v1/admin/folios/[id]/route.ts`.

## Risks / Trade-offs

**[R1] Dynamic import rompe mocking en tests** → Mitigación: usar `jest.mock("@react-pdf/renderer", () => ...)` a nivel de módulo (ya lo hace la suite existente); el dynamic import dentro del handler se resuelve con el módulo mockeado por Jest. Verificar con `npm test` tras el cambio.

**[R2] `unstable_cache` clave mal construida → filtración de datos entre sucursales** → Mitigación: la clave SIEMPRE incluye `branchId` para endpoints branch-scoped; código review obligatorio en el PR para verificar la clave antes de merge.

**[R3] `openingBalance` SQL diverge del JS en edge cases de redondeo** → Mitigación: añadir test de equivalencia que compare `AccountLedgerBuilder.build(todos_los_movimientos)` con `query_SQL_sum + AccountLedgerBuilder.build(slice)` sobre los mismos fixtures de `tests/fixtures/totals-vectors.ts`.

**[R4] `unstable_cache` no funciona en modo `edge` runtime** → No aplica: el proyecto usa Node runtime (no hay `export const runtime = "edge"` en ningún handler).

**[R5] `revalidateTag` no invalida si se llama desde fuera del contexto de un Server Component o Route Handler de Next.js** → Mitigación: llamarlo dentro del Route Handler de mutación, no en el use case ni en el repositorio.

**[R6] Datos cacheados que mutan por efectos laterales de otros módulos** → Un recurso que cambia fuera de sus propios handlers (ej. `folios.current_number` vía `allocateFolio`) no debe cachearse con invalidación por tag. Mitigación: antes de cachear un endpoint, verificar que todas sus escrituras pasan por handlers que invalidan el tag. Payment-methods y pricing sólo se escriben desde sus propias rutas.

**[R7] Errores cacheados o enmascarados** → Mitigación: D3 — sólo se cachean respuestas `ok`; los errores se devuelven con su status y body originales.

## Migration Plan

1. Cambios son backward-compatible; sin migraciones de Prisma ni cambios de URL.
2. Deploy normal (`git push → Vercel`).
3. Verificar en Vercel Observability → Functions → columna *Active CPU* para `/api/v1/admin/payments`, `/api/v1/admin/expenses`, `/api/v1/admin/reports/account-statements/*` antes y después. Es una tarea explícita (sección 8 de `tasks.md`): la línea base se toma en producción **antes** del deploy y la comparación se anota en el change.
4. Rollback: revertir commit — los cambios son localizados en controllers y un repositorio.

## Open Questions

- **Límite `take` sin `from`**: cuando `ledger()` se llama sin filtro de fecha, ¿se pone un `take` máximo (ej. 5000) para proteger lambdas con clientes muy antiguos, o se mantiene sin límite y se documenta como "usar siempre con rango"? Recomendación: añadir `take: 5000` como safety net configurable vía variable de entorno.
- ~~**TTL 60 s aceptable para folios**~~ → Resuelta por D4: folios no se cachean.
