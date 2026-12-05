## ADDED Requirements

### Requirement: Listado de folios sin caché de servidor
El sistema SHALL resolver `GET /api/v1/admin/folios` siempre contra la base de datos, sin `unstable_cache` ni ningún otro caché de servidor. `folios.current_number` cambia con cada venta, cotización, conversión y abono (`allocateFolio`), fuera de los handlers de folios, y la UI lo usa para previsualizar el siguiente folio y para precargar `FolioEditModal`. Un valor atrasado confunde al cajero y puede llevar a un admin a retroceder el consecutivo y duplicar folios fiscales.

#### Scenario: El siguiente folio se refleja de inmediato tras una venta
- **WHEN** se completa una venta con el folio `TK` en la sucursal `B` (su contador por sucursal pasa de `N` a `N+1`) y enseguida se llama `GET /api/v1/admin/folios?scope=POS&branchId=B`
- **THEN** la respuesta trae `branchCurrentNumber = N+1` y `nextFolioCode` con el número `N+2` para `TK`; no hay ventana de datos atrasados

#### Scenario: Filtro por sucursal respetado en cada petición
- **WHEN** un usuario con `branches:access_all` llama `GET /api/v1/admin/folios?branchId=A` y luego `GET /api/v1/admin/folios?branchId=B`
- **THEN** cada respuesta contiene los folios de la sucursal pedida

#### Scenario: Errores de validación conservan su código
- **WHEN** se llama `GET /api/v1/admin/folios?scope=FOO`
- **THEN** el sistema responde `400` con `{"error":"scope must be one of POS, INVENTORY, OPERATIONS"}`
