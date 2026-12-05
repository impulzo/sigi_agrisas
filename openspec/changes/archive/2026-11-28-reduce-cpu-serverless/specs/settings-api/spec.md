## ADDED Requirements

### Requirement: Caché del endpoint de configuración de precios
El sistema SHALL cachear el resultado de `GET /api/v1/admin/settings/pricing` usando `unstable_cache` de Next.js con TTL de 60 segundos. La clave de caché SHALL incluir el tag `"pricing-settings"` y no incluye `branchId` (esta configuración es global, no branch-scoped). El handler de mutación `PATCH /api/v1/admin/settings/pricing` SHALL llamar a `revalidateTag("pricing-settings")` tras cada operación exitosa, antes de retornar la respuesta. Sólo las respuestas exitosas SHALL cachearse; un error del controller SHALL devolverse con su status y body originales.

#### Scenario: Error del controller no se cachea
- **WHEN** `settingsController.getPricing()` responde con error (ej. falla de BD)
- **THEN** el handler devuelve esa misma respuesta y la siguiente petición vuelve a consultar la base de datos

#### Scenario: GET /settings/pricing responde desde caché en segunda petición
- **WHEN** se realizan dos peticiones `GET /api/v1/admin/settings/pricing` dentro de 60 segundos
- **THEN** solo la primera genera query SQL; la segunda se sirve desde caché

#### Scenario: PATCH /settings/pricing invalida caché global de precios
- **WHEN** se actualiza la configuración de precios con `PATCH /api/v1/admin/settings/pricing`
- **THEN** `revalidateTag("pricing-settings")` se invoca y la siguiente lectura consulta la base de datos

#### Scenario: Caché de pricing es global (no branch-scoped)
- **WHEN** operadores de distintas sucursales llaman a `GET /api/v1/admin/settings/pricing`
- **THEN** todos reciben el mismo valor de caché global; no se genera una entrada de caché por sucursal
