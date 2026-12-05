## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Operador con `payments:report_read` / `expenses:report_read` | Como operador, quiero ver el mensaje de error cuando falla la descarga de PDF/Excel en el historial de abonos y en el reporte de gastos, para saber por qué no se descargó nada y qué hacer (acotar filtros, usar Excel) | Hoy el clic en "Descargar PDF" no muestra nada cuando el backend responde 409 `ReportTooLarge` u otro error: el hook captura el error en `exportError` y no lo relanza, y la página sólo pinta el toast desde un `catch` que nunca se ejecuta. El usuario ve un botón que "no hace nada" | - 409 `ReportTooLarge` en PDF → toast con el `limit` real y "Descarga en Excel o aplica más filtros" (historial de abonos y reporte de gastos)<br>- 409 en XLSX → toast con el `limit` y "Aplica más filtros"<br>- Error de red/otro → toast con el mensaje del error<br>- Sin error → no se renderiza ningún `role="alert"`<br>- Un nuevo intento de exportar limpia el toast previo<br>- Test de regresión que falla sin la corrección | - Sin cambios de permisos (`can(...)` intacto)<br>- El mensaje se renderiza como texto plano, nunca `dangerouslySetInnerHTML`<br>- No se expone más información que la ya contenida en el 409 (`limit`/`format`/`suggestion`) |

> **Origen:** bug preexistente detectado durante la verificación visual (tarea 7.4) de `reduce-pdf-row-cap`; el código afectado es idéntico a `HEAD`. Los scenarios de toast ya existen en la spec de `payments-ui` (cambio `reduce-pdf-row-cap`): el defecto es de implementación, no de especificación.

---

## Why

Con `reduce-pdf-row-cap` el PDF rechaza datasets de más de 2 000 filas con un 409 y la UI debe indicar el límite y sugerir Excel. En `/payments/history` y `/expenses/report` ese mensaje nunca llega al usuario: `usePaymentsHistory` / `useExpensesReport` hacen `catch → setExportError(err)` sin relanzar, y las páginas esperaban recibir la excepción (`try { await exportPdf() } catch → setToastError`). El error queda en estado del hook que la página no lee. Ahora que el tope PDF baja, este caso deja de ser raro.

## What Changes

- `PaymentsHistoryPage`: leer `exportError` del hook y renderizarlo como toast (`role="alert"`). **Ya aplicado en el working tree** (3 líneas) junto con 2 tests de regresión en `PaymentsHistoryPage.test.tsx`; queda pendiente de esta aprobación.
- `ExpensesReportPage`: mismo defecto, misma corrección + test.
- `SalesCutPage`, `InventoryPage`, `GlobalCollectionsView`: misma corrección (leer `exportError`, quitar `toastError` y `catch` muertos) más tests.
- Los `try/catch` de las páginas, hoy código muerto, se eliminan para que haya una sola vía de error (el estado `exportError` del hook).
- **Sin cambios** de backend, contratos HTTP, hooks ni servicios.

## Capabilities

### New Capabilities

_(ninguna)_

### Modified Capabilities

- `payments-ui`: nuevo requirement "Errores de exportación visibles en el historial".
- `expenses-ui`: nuevo requirement equivalente para el reporte de gastos.
- `reports-ui`: nuevo requirement para corte de ventas, inventario y cobranza global.

## Impact

- **Código:** `app/(private)/payments/_blocks/PaymentsHistoryPage.tsx`, `app/(private)/expenses/report/_blocks/ExpensesReportPage.tsx`.
- **Tests:** `tests/unit/ui/(private)/payments/_blocks/PaymentsHistoryPage.test.tsx` (ya añadidos), nuevo test del reporte de gastos.
- **Dependencia:** complementa a `reduce-pdf-row-cap` (HU-2); puede archivarse en cualquier orden porque añade requirements nuevos, no modifica los de ese change.
- **Alcance ampliado (aprobado por el usuario):** `SalesCutPage`, `InventoryPage` y `GlobalCollectionsView` tienen el mismo defecto y se corrigen igual. Capability `reports-ui` (nuevo requirement). Sin helper compartido.
