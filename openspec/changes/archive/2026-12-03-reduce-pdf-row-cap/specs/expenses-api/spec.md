## MODIFIED Requirements

### Requirement: Reporte exportable de gastos
El sistema SHALL generar un reporte de gastos filtrado por fecha, concepto y sucursal, exportable en JSON, PDF o XLSX, respetando el aislamiento por sucursal del usuario.

#### Scenario: Reporte en JSON
- **GIVEN** un usuario con permiso `expenses:report_read`
- **WHEN** hace `GET /api/v1/admin/expenses/report?format=json` con filtros válidos
- **THEN** el sistema responde paginado con los gastos filtrados y sus totales agregados

#### Scenario: Exportación PDF o XLSX dentro del límite
- **GIVEN** un usuario con permiso `expenses:report_read` y un dataset filtrado de hasta `PDF_ROW_LIMIT` filas (para `?format=pdf`) o hasta 10 000 filas (para `?format=xlsx`)
- **WHEN** hace `GET /api/v1/admin/expenses/report?format=pdf` o `?format=xlsx`
- **THEN** el sistema responde con un archivo binario descargable que refleja los filtros aplicados y los totales

#### Scenario: Dataset excede el límite de exportación
- **GIVEN** un usuario con permiso `expenses:report_read` y un dataset filtrado mayor al tope de su formato (`PDF_ROW_LIMIT` para pdf, 10 000 para xlsx)
- **WHEN** hace `GET /api/v1/admin/expenses/report?format=pdf` o `?format=xlsx`
- **THEN** el sistema responde `409 {"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}` (con `"suggestion":"xlsx"` si es pdf y el dataset cabe en XLSX)

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el dataset filtrado de gastos supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el dataset filtrado de gastos supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto
