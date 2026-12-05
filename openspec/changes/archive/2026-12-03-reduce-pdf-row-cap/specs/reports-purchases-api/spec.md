## MODIFIED Requirements

### Requirement: Purchases report endpoint
El sistema SHALL exponer `GET /api/v1/admin/reports/purchases` que devuelve un listado filtrado de compras (una fila por `Purchase`, no agregado). SHALL aceptar filtros opcionales `?branchId`, `?providerId` (UUID; `400` si inválidos), `?status` (`completed`\|`cancelled`) y `?from`/`?to` (`YYYY-MM-DD`, acotando `purchasedAt`). Cada fila SHALL incluir folio, proveedor, sucursal, subtotal, impuestos, total, `paidAmount`, `balance` (derivado como `total - paidAmount`, nunca negativo, formateado igual que el resto de campos monetarios), `paymentStatus` y fecha. SHALL aceptar `?format=json|pdf|xlsx` (default `json`). Un dataset que exceda el tope de filas de su formato de export (capability `report-export-limits`: `PDF_ROW_LIMIT` para `pdf`, 10 000 para `xlsx`) SHALL responder `409 {"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}` (con `"suggestion":"xlsx"` en pdf cuando el dataset no supera 10 000).

#### Scenario: Listado con filtros
- **WHEN** un usuario con permiso llama `GET /api/v1/admin/reports/purchases?providerId=<uuid>&from=2026-01-01&to=2026-01-31`
- **THEN** responde `200 application/json` con las compras de ese proveedor en el rango, con sus totales

#### Scenario: Sin resultados
- **WHEN** el filtro no matchea ninguna compra
- **THEN** responde `200` con un array vacío

#### Scenario: Filtro UUID inválido
- **WHEN** `?providerId` no es un UUID válido
- **THEN** el sistema responde `400`

#### Scenario: Reporte demasiado grande
- **WHEN** el filtro devuelve más de 10 000 compras y `format=pdf` o `format=xlsx`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}`

#### Scenario: Saldo pendiente de una compra a crédito parcialmente pagada
- **WHEN** una compra tiene `total=1000`, `paidAmount=400`
- **THEN** la fila incluye `balance` equivalente a `600`

#### Scenario: Saldo cero en compra liquidada o de contado
- **WHEN** una compra tiene `paymentStatus="paid"` (`total === paidAmount`, sea de contado o crédito ya liquidado)
- **THEN** la fila incluye `balance` equivalente a `0`

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el filtro de compras supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el filtro de compras supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto

### Requirement: Provider payments report endpoint
El sistema SHALL exponer `GET /api/v1/admin/reports/purchases/provider-payments` que devuelve un listado filtrado de pagos a proveedores (una fila por `ProviderPayment`). SHALL aceptar filtros opcionales `?branchId`, `?providerId` (UUID; `400` si inválidos), `?status` (`completed`\|`cancelled`) y `?from`/`?to` (acotando `paidAt`). Cada fila SHALL incluir folio del pago, folio de la compra ligada, proveedor, sucursal, monto, fecha de pago, y el saldo del proveedor al momento de la consulta: `providerInitialBalance` y `providerCurrentBalance` (leídos de `providers.initial_balance` y `providers.current_balance`). SHALL aceptar `?format=json|pdf|xlsx` (default `json`) con los mismos topes por formato (`PDF_ROW_LIMIT` para `pdf`, 10 000 para `xlsx`) y la misma respuesta `409 ReportTooLarge` que el endpoint de compras.

#### Scenario: Listado de pagos por proveedor
- **WHEN** un usuario con permiso llama `GET /api/v1/admin/reports/purchases/provider-payments?providerId=<uuid>`
- **THEN** responde `200 application/json` con los pagos a ese proveedor, incluyendo el folio de la compra ligada

#### Scenario: Filtro por estado
- **WHEN** se envía `?status=cancelled`
- **THEN** el listado solo incluye pagos cancelados

#### Scenario: Sin pagos en el periodo
- **WHEN** el filtro no matchea ningún pago
- **THEN** responde `200` con un array vacío

#### Scenario: Saldo del proveedor en cada fila
- **WHEN** un proveedor con `initialBalance = 2000` y `currentBalance = 4500` tiene pagos en el listado
- **THEN** cada fila de ese proveedor incluye `providerInitialBalance: 2000` y `providerCurrentBalance: 4500`

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el filtro de pagos a proveedores supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el filtro de pagos a proveedores supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto
