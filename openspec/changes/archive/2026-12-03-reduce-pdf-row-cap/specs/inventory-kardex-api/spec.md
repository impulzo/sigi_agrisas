## MODIFIED Requirements

### Requirement: Export formats
El endpoint SHALL aceptar `?format=xlsx` (200, `Content-Type` de spreadsheet, `Content-Disposition: attachment; filename="kardex-<code>-<from>_<to>.xlsx"`, una fila por movimiento) y `?format=pdf` (200 `application/pdf`, `Content-Disposition: attachment`, encabezado + tabla vía `@react-pdf/renderer`). El encabezado del PDF SHALL incluir el logo del negocio (tamaño reducido, junto al título), la razón social (si está configurada), la dirección y el RFC del negocio, resueltos vía `toPdfIssuer` desde `TicketSettings` — mismo mecanismo de resolución y fallback que el logo (`public/logo.png` cuando no está configurado). Cuando dirección o RFC sean `null`, el encabezado SHALL omitir esa línea sin renderizar texto vacío. Los colores de tabla (encabezado, bordes, texto mutado) SHALL provenir de la paleta de marca compartida (`pdfTheme`), no de valores hex arbitrarios específicos de este módulo. Un `format` fuera de `json|pdf|xlsx` SHALL responder `400 {"error":"Invalid format. Allowed: json, pdf, xlsx"}`. El tope de movimientos SHALL ser por formato según la capability `report-export-limits`: `format=pdf` usa `PDF_ROW_LIMIT` (default 2 000); `format=xlsx` (y `json`) usan `XLSX_ROW_LIMIT` (10 000). Si el rango excede el tope de su formato, el sistema SHALL responder `409 {"error":"ReportTooLarge","limit":<tope>,"format":"pdf|xlsx|json","tooLarge":true}` (se conserva `tooLarge:true` por retrocompatibilidad); en `format=pdf` el cuerpo SHALL incluir `"suggestion":"xlsx"` cuando el rango no supera `XLSX_ROW_LIMIT`.

#### Scenario: Export Excel
- **WHEN** un usuario con permiso agrega `?format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto

#### Scenario: Export PDF
- **WHEN** un usuario con permiso agrega `?format=pdf`
- **THEN** responde `200 application/pdf` adjunto

#### Scenario: Formato inválido
- **WHEN** `?format=csv`
- **THEN** responde `400`

#### Scenario: Reporte demasiado grande
- **WHEN** el rango filtrado tiene más de 10 000 movimientos
- **THEN** responde `409` con `ReportTooLarge`, `limit:10000` y `tooLarge:true`

#### Scenario: PDF incluye logo del negocio
- **WHEN** un usuario con permiso solicita `?format=pdf`
- **THEN** el PDF generado incluye el logo del negocio (o el fallback por defecto) en el encabezado, sin alterar el layout de las tarjetas de resumen (existencia total/almacén/saldo anterior/saldo final)

#### Scenario: PDF usa colores de marca
- **WHEN** un usuario con permiso solicita `?format=pdf`
- **THEN** el color de fondo del encabezado de tabla del PDF corresponde a la paleta de marca compartida, no al azul `#1565C0` anterior

#### Scenario: PDF incluye dirección y RFC del negocio
- **WHEN** un usuario con permiso solicita `?format=pdf` y `TicketSettings.businessAddress`/`businessRfc` tienen valor
- **THEN** el encabezado muestra ambos datos junto al logo, sin alterar el layout de las tarjetas de resumen

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el rango filtrado de movimientos supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el rango filtrado de movimientos supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto
