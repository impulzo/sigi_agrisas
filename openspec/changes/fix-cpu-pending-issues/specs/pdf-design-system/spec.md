## ADDED Requirements

### Requirement: Logo local incluido en el bundle de las funciones
El build SHALL incluir `public/logo-pdf.png` entre los archivos trazados de las rutas bajo `/api/v1/`, porque `resolvePdfLogoSource` lo lee del sistema de archivos en el servidor y `public/` no se copia al bundle de las funciones serverless.

#### Scenario: PDF sin logo configurado en un despliegue serverless
- **WHEN** se pide un PDF a una ruta `/api/v1/` desplegada y el emisor no tiene `logoUrl` https
- **THEN** la respuesta es 200 con el PDF y no hay error `ENOENT`

## MODIFIED Requirements

### Requirement: Resolución de logo para documentos PDF
El sistema SHALL exponer `resolvePdfLogoSource(logoUrl: string | null | undefined)` en `src/shared/infrastructure/pdf/`, que retorna la URL remota sin modificar cuando `logoUrl` es una URL `https://` válida, y retorna una referencia local (ruta absoluta de sistema de archivos o `Buffer`) al archivo `public/logo-pdf.png` cuando `logoUrl` es `null`, vacío o no es una URL `https://` válida. Ese archivo SHALL medir como máximo 320 px de ancho, porque se incrusta una vez por página. El sistema SHALL exponer también un componente `<PdfLogo>` reutilizable que consume el resultado de `resolvePdfLogoSource`.

#### Scenario: Logo remoto del tenant se usa cuando existe
- **WHEN** `logoUrl` es `"https://storage.supabase.co/.../logo-tenant.png"`
- **THEN** `resolvePdfLogoSource` retorna esa misma URL sin transformarla

#### Scenario: Fallback al logo por defecto cuando no hay logo configurado
- **WHEN** `logoUrl` es `null`
- **THEN** `resolvePdfLogoSource` retorna una referencia a `public/logo-pdf.png` resuelta como ruta absoluta o `Buffer`, nunca como una cadena relativa
