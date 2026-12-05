## ADDED Requirements

### Requirement: Errores de exportación visibles en los reportes con hook que no relanza

Las páginas de corte de ventas (`/reports/sales-cut`), reporte de inventario (`/reports/inventory`) y cobranza global (`/reports/collections`) SHALL mostrar al usuario, como texto plano en un elemento con `role="alert"`, el mensaje de cualquier error ocurrido al descargar el PDF o el Excel, a partir del estado `exportError` de su hook. El sistema MUST limpiar el mensaje al iniciar un nuevo intento de exportación y MUST NOT renderizar ningún `role="alert"` cuando no hay error.

#### Scenario: Falla la exportación y se muestra el mensaje
- **WHEN** el usuario exporta PDF o Excel y el hook reporta un `exportError`
- **THEN** se muestra un `role="alert"` con `exportError.message` y no se descarga ningún archivo

#### Scenario: Sin error no hay alerta
- **WHEN** no ha ocurrido ningún error de exportación
- **THEN** no se renderiza ningún elemento con `role="alert"`
