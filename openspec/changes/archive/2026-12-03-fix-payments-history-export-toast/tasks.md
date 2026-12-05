## 1. Historial de abonos — HU-1

- [x] 1.1 `PaymentsHistoryPage`: leer `exportError` del hook y renderizarlo como toast `role="alert"` (aplicado en el working tree antes de la aprobación; ver riesgo en `design.md`).
- [x] 1.2 Tests de regresión en `PaymentsHistoryPage.test.tsx`: toast con el límite real y sin alerta cuando no hay error (el primero falla sin la corrección).
- [x] 1.3 Simplificar: eliminar `toastError` y los `try/catch` muertos de `handleExportPdf`/`handleExportXlsx`; el toast usa sólo `exportError` (D2).

## 2. Reporte de gastos — HU-1

- [x] 2.1 `ExpensesReportPage`: mismo cambio que 1.1 y 1.3 (leer `exportError`, eliminar `toastError` y los `catch` muertos).
- [x] 2.2 Test `ExpensesReportPage`: toast para 409 PDF con `suggestion`, 409 XLSX sin `suggestion`, y sin alerta cuando no hay error. Verificar que falla sin la corrección.

## 3. Verificación

- [x] 3.1 `npm run build` y `npm test -- --selectProjects ui` en verde con Node de `.nvmrc`; `tokens.test.ts` en verde.
- [x] 3.2 (hecho con Claude-in-Chrome por autorización del usuario, Playwright MCP no conecta; 409 simulado interceptando `fetch`, dev/test Node 24) Verificación visual: `/expenses/report` muestra el toast "El conjunto de datos supera 2,000 registros para PDF. Descarga en Excel o aplica más filtros."; `/payments/history` ya verificado antes con el mismo método.
- [x] 3.3 Open Questions resueltas por el usuario: se extiende a `sales-cut`/`inventory`/`collections` (sección 4); helper compartido `ExportErrorToast` queda fuera de alcance (ver `design.md`).

## 4. Extensión a reportes (alcance ampliado y aprobado por el usuario) — HU-1

- [x] 4.1 `SalesCutPage`: leer `exportError` del hook `useSalesCut`, eliminar `toastError` y los `catch` muertos; el toast usa sólo `exportError`.
- [x] 4.2 `InventoryPage`: mismo cambio con `useInventoryReport` (`handleExport` pasa a `await fn()`).
- [x] 4.3 `GlobalCollectionsView`: mismo cambio con `useCashCut`.
- [x] 4.4 Tests UI de las tres páginas: toast con `exportError` y sin alerta cuando no hay error (verificar que fallan contra HEAD).
- [x] 4.5 `npm run build` y suite `ui` en verde con Node de `.nvmrc`.
- [x] 4.6 Test de hook `usePaymentsHistory.test.ts`: captura `exportError` sin relanzar y lo limpia al iniciar un nuevo intento (cierra el scenario "Nuevo intento limpia el mensaje previo"; los otros 4 hooks comparten el patrón).
