## ADDED Requirements

### Requirement: Errores de exportación visibles en el reporte de gastos

La página `/expenses/report` SHALL mostrar al usuario, como texto plano en un elemento con `role="alert"`, el mensaje de cualquier error ocurrido al descargar el PDF o el Excel, a partir del estado `exportError` del hook `useExpensesReport`. El sistema MUST limpiar el mensaje al iniciar un nuevo intento de exportación y MUST NOT renderizar ningún `role="alert"` cuando no hay error.

#### Scenario: PDF sobre el tope muestra el mensaje con el límite real
- **WHEN** el usuario hace clic en "Descargar PDF" y el backend responde 409 `{"error":"ReportTooLarge","limit":2000,"format":"pdf","suggestion":"xlsx"}`
- **THEN** se muestra un `role="alert"` con "El conjunto de datos supera 2,000 registros para PDF. Descarga en Excel o aplica más filtros." y no se descarga ningún archivo

#### Scenario: XLSX sobre el tope pide acotar filtros
- **WHEN** el usuario hace clic en "Exportar Excel" y el backend responde 409 `{"error":"ReportTooLarge","limit":10000,"format":"xlsx"}`
- **THEN** se muestra un `role="alert"` con "El conjunto de datos supera 10,000 registros. Aplica más filtros." sin sugerir Excel

#### Scenario: Sin error no hay alerta
- **WHEN** no ha ocurrido ningún error de exportación
- **THEN** no se renderiza ningún elemento con `role="alert"`
