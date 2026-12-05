## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Administrador / Operador con permiso de reporte (`payments:report_read`, `expenses:report_read`, `reports:*`, `inventory:read`, `customers:read`) | Como operador, quiero que los reportes PDF rechacen datasets grandes con un 409 claro (tope PDF reducido, XLSX conserva su tope actual), para que un export desmedido no agote el presupuesto de CPU serverless ni deje el request colgado | Un PDF de 10 000 filas cuesta 15–25 s de CPU en un lambda síncrono (INFORME_CPU P0.2); es la cola larga donde se va ~80 % del presupuesto de CPU de reportes | - `format=pdf` con `total ≤ PDF_ROW_LIMIT` → 200 `application/pdf` sin cambios<br>- `format=pdf` con `total > PDF_ROW_LIMIT` → `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}`<br>- `format=xlsx` con `total ≤ XLSX_ROW_LIMIT (10 000)` sigue respondiendo 200 aunque `total > PDF_ROW_LIMIT`<br>- `format=xlsx` con `total > 10 000` → `409 {"error":"ReportTooLarge","limit":10000,"format":"xlsx"}`<br>- `format=json` sin cambios (paginado)<br>- Borde exacto: `total === PDF_ROW_LIMIT` pasa; `PDF_ROW_LIMIT + 1` falla<br>- Mismo comportamiento en los 7 endpoints: payments history, expenses report, kardex, ledger de estado de cuenta, compras, pagos a proveedores, ventas por producto<br>- `PDF_ROW_LIMIT` se lee de una única constante/config compartida (default 2 000) y nunca de input del request | - Guards RBAC y branch scoping previos al conteo, sin cambios<br>- El tope no es parametrizable por query/body (evita bypass)<br>- El 409 no filtra datos del dataset ni rutas internas, sólo `limit`/`format`/`suggestion`<br>- El conteo ocurre antes de `renderToBuffer`: un request rechazado no paga el costo de render |
| 2 | Administrador / Operador en la UI de reportes (payments, expenses, kardex, ledger, compras, ventas por producto) | Como operador, quiero que al exceder el tope PDF la UI me indique el límite real y me sugiera exportar a Excel o acotar filtros, para completar mi reporte sin adivinar | Hoy los mensajes hardcodean "10,000 registros"; con el tope PDF reducido serían falsos y el usuario no sabría que XLSX sí admite el dataset | - Toast/mensaje de `ReportTooLargeError` usa el `limit` de la respuesta (no un número fijo)<br>- Si `suggestion === "xlsx"` el mensaje incluye "Descarga en Excel o aplica más filtros"<br>- Un 409 de formato `xlsx` conserva el mensaje de "aplica más filtros"<br>- Los 6 servicios de frontend (`getPaymentsHistory`, `getExpensesReport`, `getKardex`, `reports/_logic`, `sales-by-product`) propagan `limit`/`suggestion` en el error tipado | - Sin cambios de permisos en UI (`can(...)` intacto)<br>- El mensaje se renderiza como texto, nunca `dangerouslySetInnerHTML` |

> **División:** una sola capability de backend (HU-1) con tope separado por formato, y una HU de UI (HU-2) independiente que sólo depende del contrato `limit`/`suggestion` del 409. CSV queda fuera (no existe `format=csv` hoy); se registra como pregunta abierta en `design.md`.

---

## Why

El informe de CPU (`INFORME_CPU.md` §4 P0.2) identifica que un PDF de 10 000 filas consume 15–25 s de CPU en un lambda serverless síncrono: es la cola larga que concentra ~80 % del presupuesto de CPU de reportes. Hoy el techo de 10 000 filas es **compartido** entre `pdf` y `xlsx` (por ejemplo `payments-api`: "límite duro 10,000 filas compartido entre ambos formatos"), así que bajarlo de forma pareja castigaría también a XLSX, cuyo costo por fila es mucho menor (`compression: false` ≈ −40 % CPU). Hay que **separar** el tope por formato: PDF reducido, XLSX intacto.

Los límites están duplicados en 7 sitios (`PDF_ROW_LIMIT` en payments y expenses, `EXPORT_ROW_LIMIT` en 3 use cases de reports y en `ReportsController`, `LEDGER_PDF_MAX_ROWS`, `MAX_MOVEMENTS` en kardex) con `limit: 10000` hardcodeado en respuestas y mensajes de UI. Centralizarlos elimina el riesgo de que un cambio futuro deje endpoints divergentes.

## What Changes

- **Constante/config única** `PDF_ROW_LIMIT` (default **2 000**, sobrescribible por variable de entorno, ver decisión abierta en `design.md`) y `XLSX_ROW_LIMIT` (10 000, sin cambio) en `src/shared/`.
- **Los 7 endpoints de export** aplican el tope por formato: PDF con `PDF_ROW_LIMIT`, XLSX con `XLSX_ROW_LIMIT`. El chequeo ocurre antes de `renderToBuffer`/`build*Workbook`.
- **Cuerpo del 409 ampliado** (retrocompatible): `{"error":"ReportTooLarge","limit":<n>,"format":"pdf|xlsx","suggestion":"xlsx"}` (`suggestion` sólo cuando `format=pdf` y el dataset cabe en XLSX).
- **Frontend**: los servicios que mapean `ReportTooLarge` propagan `limit` y `suggestion`; los mensajes/toasts dejan de hardcodear "10,000" y sugieren Excel cuando aplica.
- **Tests**: boundary (`PDF_ROW_LIMIT` y `+1`), XLSX sigue pasando sobre el tope PDF, 409 de XLSX sobre 10 000, y un test guardián que impide números mágicos de límite fuera de la constante compartida.
- **BREAKING (comportamiento)**: exports PDF de datasets entre 2 001 y 10 000 filas que hoy responden 200 pasarán a 409. Mitigación: sugerencia a XLSX en el cuerpo y en la UI.

## Capabilities

### New Capabilities

- `report-export-limits`: contrato transversal de topes de filas por formato de export (PDF vs XLSX), forma del 409 `ReportTooLarge` y fuente única de configuración.

### Modified Capabilities

- `payments-api`: límite de `payments/history` deja de ser "10 000 compartido"; PDF usa `PDF_ROW_LIMIT`.
- `expenses-api`: ídem para `expenses/report`.
- `inventory-kardex-api`: ídem para kardex (hoy 10 000 sin distinguir formato).
- `account-statements-api`: ídem para el ledger de estado de cuenta.
- `reports-purchases-api`: ídem para compras y pagos a proveedores.
- `reports-sales-by-product-api`: ídem para ventas por producto.
- `payments-ui`: mensaje de `ReportTooLarge` dinámico (límite real + sugerencia Excel).
- `reports-ui`: ídem para los reportes de `/reports/*`.

## Impact

- **Código backend**: `GetPaymentHistoryReportUseCase`, `GetExpensesReportUseCase`, `GetPurchasesReportUseCase`, `GetProviderPaymentsReportUseCase`, `GetSalesByProductReportUseCase`, `PaymentsController`, `ExpensesController`, `InventoryMovementsController`, `ReportsController` (+ nuevo módulo de constantes en `src/shared/`).
- **Código frontend**: `app/(private)/payments/_logic/services/getPaymentsHistory.ts`, `expenses/_logic/{errors,services/getExpensesReport}.ts`, `inventory/kardex/_logic/services/getKardex.ts`, `reports/_logic/services/index.ts`, `reports/sales-by-product/_logic/services/index.ts` y los bloques que muestran el toast.
- **Specs**: 8 capabilities modificadas + 1 nueva.
- **Tests existentes que cambian**: los que asertan `limit: 10000` en `PaymentsController.test.ts`, `ExpensesController.test.ts`, `ReportsController.test.ts`, `getPaymentsHistory.test.ts`.
- **Config/infra**: nueva variable de entorno opcional (sin valor requerido; el default aplica). Sin migraciones ni cambios de BD.
- **Fuera de alcance**: `format=csv` nuevo, endpoints dedicados `/export` con `maxDuration`/`memory` (resto de P0.1), P0.5, P1.x, P2.x.
