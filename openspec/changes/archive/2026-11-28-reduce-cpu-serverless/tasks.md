## 1. Dynamic import de PDF/XLSX en controllers (D1)

- [x] 1.1 En `src/modules/payments/infrastructure/http/PaymentsController.ts`: eliminar el import top-level de `@react-pdf/renderer` y reemplazarlo por `const { renderToBuffer } = await import("@react-pdf/renderer")` dentro del bloque `format === "pdf"`. Mismo patrón para `xlsx` en el bloque `format === "xlsx"`.
- [x] 1.2 En `src/modules/expenses/infrastructure/http/ExpensesController.ts`: ídem — dynamic import de `renderToBuffer` y `xlsx` dentro de sus bloques de exportación respectivos.
- [x] 1.3 En `src/modules/inventory/infrastructure/http/InventoryMovementsController.ts`: ídem.
- [x] 1.4 En `src/modules/quotes/infrastructure/http/QuotesController.ts`: ídem (solo `renderToBuffer`; quotes no tiene XLSX).
- [x] 1.5 En `src/modules/billing/infrastructure/http/BillingController.ts`: ídem y en `src/modules/billing/infrastructure/services/FakeFacturamaGateway.ts`.
- [x] 1.6 En `src/modules/reports/infrastructure/http/ReportsController.ts`: ídem — múltiples usos de `renderToBuffer` y de varios `build*Workbook`; mover cada dynamic import al bloque condicional correspondiente.
- [x] 1.7 Verificar que `npm test` pasa sin cambios en los tests de PDF/XLSX (los mocks de Jest con `jest.mock("@react-pdf/renderer", ...)` ya resuelven el dynamic import automáticamente).

## 2. Acotamiento SQL de `AccountLedgerBuilder` (D2)

- [x] 2.1 En `src/modules/reports/infrastructure/repositories/PrismaAccountStatementRepository.ts`, método `ledger()`: añadir `createdAt: { gte: from, lte: to }` al `findMany` de ventas y pagos cuando `from`/`to` están presentes.
- [x] 2.2 Añadir una tercera query SQL de agregación (`$queryRaw` o `aggregate`) que calcule `debitBeforeFrom` (suma de `total` de ventas a crédito no canceladas con `createdAt < from`) y `creditBeforeFrom` (suma de `amount` de pagos `completed` con `createdAt < from`) en paralelo con las dos `findMany` existentes.
- [x] 2.3 Calcular `openingBalance = customer.initialBalance + debitBeforeFrom - creditBeforeFrom` y pasarlo a `AccountLedgerBuilder.build()` en lugar del valor derivado del historial completo.
- [x] 2.4 Cuando no hay `from`, mantener comportamiento actual (sin `take` ni filtro de fecha — o aplicar `take: 5000` como safety net según decisión en Open Questions del design).
- [x] 2.5 Añadir test de equivalencia en `tests/unit/modules/reports/account-statements/openingBalance.test.ts`: verificar que `openingBalance` SQL coincide con el que produciría `AccountLedgerBuilder.build(allMovements).openingBalance` sobre los mismos fixtures.

## 3. Caché `unstable_cache` en endpoints de catálogos calientes (D3)

- [x] 3.1 En `app/api/v1/admin/folios/route.ts` (handler GET): envolver la llamada al repositorio con `unstable_cache(() => foliosController.list(req), ["folios", branchId ?? "global", scope ?? "all", includeInactive], { revalidate: 60, tags: ["folios"] })`.
- [x] 3.2 En los handlers de mutación de folios (POST, PATCH, DELETE en `app/api/v1/admin/folios/route.ts` y `app/api/v1/admin/folios/[id]/route.ts`): añadir `revalidateTag("folios")` antes del `return` exitoso.
- [x] 3.3 En `app/api/v1/admin/payment-methods/route.ts` (handler GET): ídem con tag `"payment-methods"` y clave que incluya `includeInactive`.
- [x] 3.4 En los handlers de mutación de payment-methods (POST, PATCH, DELETE): añadir `revalidateTag("payment-methods")`.
- [x] 3.5 En `app/api/v1/admin/settings/pricing/route.ts` (handler GET): envolver con `unstable_cache(() => settingsController.getPricing(), ["pricing-settings"], { revalidate: 60, tags: ["pricing-settings"] })`.
- [x] 3.6 En el handler PATCH de pricing: añadir `revalidateTag("pricing-settings")` antes del `return` exitoso.
- [x] 3.7 Verificar en tests existentes que los handlers de mutación siguen retornando los mismos códigos HTTP (los `revalidateTag` no alteran el flujo de respuesta).

## 4. Verificación end-to-end

- [x] 4.1 Ejecutar `npm run build` para confirmar que los dynamic imports compilan sin errores TypeScript.
- [x] 4.2 Ejecutar `npm test` completo — 0 tests nuevos en rojo (en especial los de PDF/XLSX y los de reports).
- [x] 4.3 Arrancar `npm run dev` y verificar manualmente: (a) `GET /api/v1/admin/payments` responde JSON sin error; (b) `GET /api/v1/admin/payments/history?format=pdf` descarga PDF; (c) `GET /api/v1/admin/payments/history?format=xlsx` descarga XLSX. _(QA 2026-11-27: 200 / PDF 1.1 MB / XLSX 16 KB)_
- [x] 4.4 Verificar manualmente que `GET /api/v1/admin/folios?scope=POS` retorna datos correctos tras el envoltorio de caché. _(QA 2026-11-27 OK; superado por sección 5 — folios sale del caché)_
- [x] 4.5 Verificar manualmente que crear un folio (`POST /folios`) y luego volver a listar refleja el nuevo folio (invalidación por tag funciona). _(QA 2026-11-27 OK; superado por sección 5)_
- [x] 4.6 Verificar manualmente que `GET /api/v1/admin/reports/account-statements/:customerId?from=2026-10-01&to=2026-10-31` retorna `openingBalance` correcto comparado con la vista sin filtro de fecha.

## 5. Correcciones tras QA de regresión (D3 revisado, D4) — 2026-11-27

- [x] 5.1 Revertir `app/api/v1/admin/folios/route.ts` y `app/api/v1/admin/folios/[id]/route.ts` a su versión de `develop`: `GET` delega directo a `foliosController.list(req)`; quitar `unstable_cache` y los `revalidateTag("folios")` de POST/PATCH/DELETE.
- [x] 5.2 En `app/api/v1/admin/payment-methods/route.ts` (GET): la función cacheada lanza una excepción que transporta la `NextResponse` original cuando `!res.ok`; el handler la atrapa y la devuelve tal cual. Así los errores conservan status y body y no se cachean. Mantener la clave `["payment-methods", page, pageSize, includeInactive]`.
- [x] 5.3 Mismo patrón en `app/api/v1/admin/settings/pricing/route.ts` (GET).
- [x] 5.4 Tests unitarios de route handler (mock de `next/cache` y del controller) en `tests/unit/modules/shared/infrastructure/http/catalogRoutesCache.test.ts` (`tests/unit/api/` no está en `testMatch`):
  - payment-methods: respuesta `400` del controller → handler devuelve `400` con el mismo body; `unstable_cache` no recibe un valor para guardar.
  - payment-methods: `requirePermission` devuelve `403` → no se invoca la función cacheada.
  - pricing: error del controller → misma respuesta, no se cachea.
  - folios: `GET` no importa ni invoca `unstable_cache`.
- [x] 5.5 `npm run build` + `npm test` en verde.

## 6. Verificación QA de las correcciones

- [x] 6.1 `GET /api/v1/admin/payment-methods?pageSize=500` → `400` con body de validación (no `500`); luego `GET /api/v1/admin/payment-methods` → `200`.
- [x] 6.2 `GET /api/v1/admin/folios?scope=FOO` → `400` con `{"error":"scope must be one of POS, INVENTORY, OPERATIONS"}`.
- [x] 6.3 Admin: `GET /api/v1/admin/folios?branchId=<A>` y `?branchId=<B>` devuelven los folios de cada sucursal.
- [x] 6.4 Crear una venta en dev con folio `TK` y enseguida `GET /api/v1/admin/folios?scope=POS&branchId=<sucursal>` → `branchCurrentNumber` y `nextFolioCode` de `TK` ya incrementados (sin esperar 60 s). TK/TC/COT/CP cuentan por sucursal (`folio_branch_counters`); su `currentNumber` global no se mueve con las ventas. _(QA 2026-11-27: `branchCurrentNumber` 2→3, `nextFolioCode` `TK-MATRIZ-000004`, 1.29 s tras el POST; ventas de QA canceladas)_
- [x] 6.5 Regresión de lo que se conserva: `PATCH /api/v1/admin/payment-methods/:id` seguido de `GET` refleja el cambio; `PATCH /api/v1/admin/settings/pricing` seguido de `GET` refleja el nuevo `%`.

## 7. Completar D1: componentes PDF con dynamic import — 2026-11-27

- [x] 7.1 `src/modules/payments/infrastructure/http/PaymentsController.ts:25`: quitar el import estático de `PaymentHistoryPdf`; importarlo con `await import("../pdf/PaymentHistoryPdf")` dentro del bloque PDF de `history` (junto al `import()` de `renderToBuffer`, ~`:595`).
- [x] 7.2 `src/modules/expenses/infrastructure/http/ExpensesController.ts:29`: ídem con `ExpensesReportPdf` en el bloque PDF de `report` (~`:338-349`).
- [x] 7.3 `src/modules/inventory/infrastructure/http/InventoryMovementsController.ts:8`: ídem con `KardexReportPdf` en `getKardex` (~`:84-103`).
- [x] 7.4 `src/modules/quotes/infrastructure/http/QuotesController.ts:7`: ídem con `QuotePdf` en `getById` (~`:175-186`).
- [x] 7.5 `src/modules/billing/infrastructure/http/BillingController.ts:4`: ídem con `InvoiceDocumentPdf` en `previewPdf` (~`:533`). `src/modules/billing/infrastructure/services/FakeFacturamaGateway.ts:13`: `InvoiceDocumentPdfData` a `import type`; `InvoiceDocumentPdf` con `import()` dentro de `download` cuando `format === "pdf"` (~`:285`).
- [x] 7.6 `src/modules/reports/infrastructure/http/ReportsController.ts:21-34`: ídem con los 12 componentes (`InventoryStockReportPdf`, `PaymentHistoryReportPdf`, `AccountStatementSummaryPdf`, `AccountStatementLedgerPdf`, `AnticipoReceiptPdf`, `SalesCutReportPdf`, `CashCutReportPdf`, `DepartmentPriceListReportPdf`, `PurchasesReportPdf`, `ProviderPaymentsReportPdf`, `SalesByProductReportPdf`, `CollectionsReportPdf`), cada uno en su bloque `format === "pdf"`.
- [x] 7.7 Confirmar que los tests existentes que hacen `jest.mock` de los componentes PDF (`PaymentsController.test.ts`, `ExpensesController.test.ts`, `InventoryMovementsController.test.ts`, `QuotesController.test.ts`, `ReportsController.test.ts`, `BillingController*.test.ts`, `FakeFacturamaGateway.test.ts`, etc.) siguen pasando sin cambios (jest resuelve `import()` contra el mismo registro de mocks).
- [x] 7.8 Test guardián `tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts`: con la API del compilador de TypeScript, recorrer el grafo de imports estáticos (ignorar `import type` y `import()`; resolver `@/*`) desde los 6 controllers, `FakeFacturamaGateway` y los containers DI de payments, expenses, inventory, quotes, billing y reports; fallar si `@react-pdf/renderer` es alcanzable, mostrando la cadena de imports. Verificar que el test falla con el código anterior a 7.1–7.6 y pasa después.
- [x] 7.9 `npm run build` + `npm test` en verde.

## 8. Verificación QA y línea base

- [x] 8.1 Con el dev server: cada PDF responde `200 application/pdf` con bytes > 0 — payments history, expenses report, kardex, PDF de cotización, preview de factura y al menos 4 reportes de `reports/*` (stock, sales-cut, cash-cut, account-statement ledger).
- [ ] 8.2 (Manual, usuario — producción) Antes del deploy: registrar el Active CPU p95 actual en Vercel Observability de `/api/v1/admin/payments`, `/api/v1/admin/expenses`, `/api/v1/admin/inventory/*`, `/api/v1/admin/reports/*` y `/api/v1/admin/payment-methods`. Después del deploy (≥24 h de tráfico): registrar los mismos valores y anotar la comparación en `design.md` → Migration Plan.
