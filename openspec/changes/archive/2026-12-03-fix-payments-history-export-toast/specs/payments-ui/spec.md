## ADDED Requirements

### Requirement: Errores de exportación visibles en el historial

La página `/payments/history` SHALL mostrar al usuario, como texto plano en un elemento con `role="alert"`, el mensaje de cualquier error ocurrido al descargar el PDF o el Excel, a partir del estado `exportError` del hook `usePaymentsHistory`. El sistema MUST limpiar el mensaje al iniciar un nuevo intento de exportación y MUST NOT renderizar ningún `role="alert"` cuando no hay error.

#### Scenario: PDF sobre el tope muestra el mensaje con el límite real
- **WHEN** el usuario hace clic en "Descargar PDF" y el backend responde 409 `{"error":"ReportTooLarge","limit":2000,"format":"pdf","suggestion":"xlsx"}`
- **THEN** se muestra un `role="alert"` con "El conjunto de datos supera 2,000 registros para PDF. Descarga en Excel o aplica más filtros." y no se descarga ningún archivo

#### Scenario: Error de red muestra el mensaje del error
- **WHEN** la descarga falla por un error distinto de `ReportTooLarge`
- **THEN** se muestra un `role="alert"` con el mensaje del error

#### Scenario: Sin error no hay alerta
- **WHEN** no ha ocurrido ningún error de exportación
- **THEN** no se renderiza ningún elemento con `role="alert"`

#### Scenario: Nuevo intento limpia el mensaje previo
- **WHEN** hay un mensaje de error visible y el usuario inicia otra exportación
- **THEN** el mensaje anterior se oculta mientras la nueva exportación está en curso
