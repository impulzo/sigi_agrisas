## ADDED Requirements

### Requirement: Logo local incluido en el bundle de las funciones
El build SHALL incluir `public/logo.png` entre los archivos trazados de las rutas bajo `/api/v1/`, porque `resolvePdfLogoSource` lo lee del sistema de archivos en el servidor y `public/` no se copia al bundle de las funciones serverless.

#### Scenario: PDF sin logo configurado en un despliegue serverless
- **WHEN** se pide un PDF a una ruta `/api/v1/` desplegada y el emisor no tiene `logoUrl` https
- **THEN** la respuesta es 200 con el PDF y no hay error `ENOENT` sobre `public/logo.png`
