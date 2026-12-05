## 1. Módulo compartido de topes (D1, D3) — HU-1

- [x] 1.1 Crear `src/shared/infrastructure/http/exportLimits.ts` con `XLSX_ROW_LIMIT = 10_000`, `PDF_ROW_LIMIT` (lee `REPORT_PDF_ROW_LIMIT`, entero, acotado a `[100, XLSX_ROW_LIMIT]`, default `2000` ante ausente/NaN/vacío) y `exportRowLimit(format: "pdf" | "xlsx")`.
- [x] 1.2 Añadir en el mismo módulo `reportTooLargeResponse(format, total)` que devuelve `NextResponse` 409 `{error:"ReportTooLarge", limit, format, suggestion?}`; `suggestion:"xlsx"` sólo si `format==="pdf"` y `total <= XLSX_ROW_LIMIT`. Sin filas, conteo exacto ni rutas en el cuerpo.
- [x] 1.3 Tests unitarios `tests/unit/modules/shared/infrastructure/http/exportLimits.test.ts`: default 2000; env `1000`; env `abc`/vacío/`50`/`99999`; `exportRowLimit` por formato; cuerpo del 409 con y sin `suggestion` (pdf cabe en xlsx, pdf excede xlsx, xlsx).
- [x] 1.4 Documentar `REPORT_PDF_ROW_LIMIT` (opcional) en `.env.example` si existe.

## 2. Use cases y controllers: payments y expenses (D2, D4) — HU-1

- [x] 2.1 `GetPaymentHistoryReportUseCase`: reemplazar `forPdf: boolean` y `PDF_ROW_LIMIT` local por `exportRowLimit?: number` (el controller lo resuelve con `exportRowLimit(format)`); `tooLarge = total > exportRowLimit`. Eliminar la constante local.
- [x] 2.2 `PaymentsController.history`: pasar `exportFormat` según `parsed.data.format`; sustituir el literal `limit: 10000` por `reportTooLargeResponse(...)`. Mantener el orden permisos → Zod → branch scoping → tope → render.
- [x] 2.3 `GetExpensesReportUseCase` y `ExpensesController.report`: mismo cambio que 2.1/2.2.
- [x] 2.4 Actualizar `PaymentsController.test.ts`, `ExpensesController.test.ts` y los tests de use case: borde `PDF_ROW_LIMIT` (pasa) y `+1` (409), pdf sobre-tope vs xlsx mismo dataset (200), xlsx sobre 10 000 (409 sin `suggestion`), 401/403 antes del 409.

## 3. Kardex y ledger de estado de cuenta (D2, D3, D4) — HU-1

- [x] 3.1 `InventoryMovementsController`: eliminar `MAX_MOVEMENTS`; el chequeo usa `exportRowLimit` por formato (pdf → `PDF_ROW_LIMIT`; xlsx/json → `XLSX_ROW_LIMIT`) y responde con `reportTooLargeResponse` conservando `tooLarge: true` por retrocompatibilidad. El chequeo sigue antes de `renderToBuffer`.
- [x] 3.2 `ReportsController` (ledger): eliminar `LEDGER_PDF_MAX_ROWS`; aplicar tope por formato con `reportTooLargeResponse`.
- [x] 3.3 Tests: kardex y ledger con borde `PDF_ROW_LIMIT`/`+1`, xlsx sobre `PDF_ROW_LIMIT` → 200, `>10 000` → 409.

## 4. Reportes de compras, pagos a proveedores y ventas por producto (D2) — HU-1

- [x] 4.1 `GetPurchasesReportUseCase`, `GetProviderPaymentsReportUseCase`, `GetSalesByProductReportUseCase`: reemplazar `forExport: boolean` + `EXPORT_ROW_LIMIT` local por `exportRowLimit?: number`; el fetch de export pide `exportRowLimit + 1` filas (no `10 001` siempre); `tooLarge` se calcula contra el tope del formato.
- [x] 4.2 `ReportsController` (compras, provider-payments, sales-by-product): eliminar `EXPORT_ROW_LIMIT`; derivar `exportFormat` de `format` y pasar `exportRowLimit(exportFormat)` al use case; responder con `reportTooLargeResponse`. Confirmar que no queda ningún literal de tope en el archivo.
- [x] 4.3 Actualizar `ReportsController.test.ts` y tests de use case: mismos casos de borde que en 2.4 por cada endpoint.

## 5. Test guardián (D6) — HU-1

- [x] 5.1 `tests/unit/modules/shared/infrastructure/http/noMagicExportLimit.test.ts`: recorre controllers/use cases de export y falla (archivo:línea) si aparece `10000`/`10_000` como tope de filas fuera de `exportLimits.ts`. Verificar que el test falla contra el código previo a las secciones 2–4 y pasa después.

## 6. Frontend (D5) — HU-2

- [x] 6.1 Extender el error tipado `ReportTooLargeError` (`app/(private)/expenses/_logic/errors.ts` y los equivalentes locales en payments, kardex, `reports/_logic/services/index.ts`, `reports/sales-by-product/_logic/services/index.ts`) con `limit?: number` y `suggestion?: "xlsx"`; los servicios los leen del cuerpo del 409 (opcionales, tolerantes a backend viejo).
- [x] 6.2 Helper puro de mensaje y clase `ReportTooLargeError` compartida (`app/_lib/reportTooLarge.ts`): recibe `{limit, suggestion, format}`, formatea `limit` con `es-MX`, devuelve "…supera {limit} registros para PDF. Descarga en Excel o aplica más filtros." / "…Aplica más filtros." según corresponda. Sin `fetch` ni estado (capa `_lib`).
- [x] 6.3 Reemplazar los textos con "10,000" hardcodeado (toast de `payments` y mensajes de expenses, kardex, ledger, compras, ventas por producto) por el helper; render como texto plano, sin `dangerouslySetInnerHTML`.
- [x] 6.4 Tests UI/servicio (`tests/unit/ui/...`): actualizar `getPaymentsHistory.test.ts` (propaga `limit`/`suggestion`) y añadir casos del helper: pdf con `suggestion`, xlsx sin `suggestion`, backend viejo sin `limit`.

## 7. Verificación

- [x] 7.1 `npx tsc --noEmit` / `npm run build` sin errores.
- [x] 7.2 `npm test` completo en verde (en especial `noReactPdfAtModuleLoad.test.ts`, que debe seguir pasando).
- [x] 7.3 (parcial, dev/test: 409 verificado en expenses/report con 101 filas y límite 100; 200 pdf/xlsx dentro del tope en compras, pagos a proveedores, ventas por producto, payments e expenses; kardex y ledger sólo por tests unitarios) Con dev server y sesión `admin@example.com` (declarar "dev/test"): para cada uno de los 7 endpoints, `REPORT_PDF_ROW_LIMIT=100` (temporal) + dataset mayor → `pdf` responde `409` con `limit:100`, `format:"pdf"`, `suggestion:"xlsx"`; `xlsx` del mismo dataset responde `200`. Restaurar el valor y confirmar `200` en PDF dentro del tope.
- [x] 7.4 (hecho con Claude-in-Chrome por autorización del usuario: Playwright MCP no arranca con Node 18 por defecto; 409 simulado interceptando fetch; destapó y corrigió bug preexistente: PaymentsHistoryPage no renderizaba exportError) Verificación visual (Playwright si el MCP conecta): toast de `/payments` con el límite real y la sugerencia de Excel.
- [x] 7.5 `qa-verify` sobre el diff contra CLAUDE.md y las specs de este change.
- [ ] 7.6 (Manual, usuario — producción) Resolver las Open Questions de `design.md` (valor 1 000 vs 2 000, CSV, pre-conteo); definir `REPORT_PDF_ROW_LIMIT` en Vercel si el default no aplica; registrar Active CPU p95 de las rutas de export antes/después (≥24 h de tráfico) y anotarlo en `design.md`.
