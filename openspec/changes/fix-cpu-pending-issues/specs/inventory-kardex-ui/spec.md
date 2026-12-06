## ADDED Requirements

### Requirement: Error de exportación visible en el Kardex
La vista del Kardex SHALL mostrar, en un elemento con `role="alert"`, el mensaje del error de una exportación PDF o Excel.

#### Scenario: Exportación sobre el tope
- **WHEN** el servidor responde `409 ReportTooLarge`
- **THEN** la vista muestra el límite recibido y, si hay `suggestion`, sugiere Excel; no descarga archivo
