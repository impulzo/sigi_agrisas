## MODIFIED Requirements

### Requirement: Sales-by-product export row limit
El endpoint SHALL aceptar `?format=pdf` o `?format=xlsx` para exportar, ignorando `?page`/`?pageSize` de la request y trayendo hasta el tope de export de su formato (capability `report-export-limits`: `PDF_ROW_LIMIT` para `pdf`, 10 000 para `xlsx`; mismo umbral que `payments/history`/`purchases`). Un dataset que exceda el tope de su formato SHALL responder `409 {"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}` (con `"suggestion":"xlsx"` en pdf cuando el dataset no supera 10 000).

#### Scenario: Reporte demasiado grande
- **WHEN** el filtro devuelve más de 10 000 combinaciones Departamento+Producto+Cliente y `format=pdf` o `format=xlsx`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}`

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el filtro devuelve combinaciones Departamento+Producto+Cliente que supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el filtro devuelve combinaciones Departamento+Producto+Cliente que supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto
