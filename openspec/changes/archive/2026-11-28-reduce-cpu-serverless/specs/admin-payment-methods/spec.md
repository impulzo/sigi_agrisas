## ADDED Requirements

### Requirement: Caché del endpoint de listado de métodos de pago
El sistema SHALL cachear el resultado de `GET /api/v1/admin/payment-methods` usando `unstable_cache` de Next.js con TTL de 60 segundos. La clave de caché SHALL incluir el tag `"payment-methods"` y todos los query params que lee el controller (`page`, `pageSize`, `includeInactive`); el catálogo no es branch-scoped. Sólo las respuestas exitosas SHALL cachearse; los errores del controller (ej. `400` por `pageSize > 100`) SHALL devolverse con su status y body originales. Los handlers de mutación de métodos de pago (POST, PATCH, DELETE) SHALL llamar a `revalidateTag("payment-methods")` tras cada operación exitosa, antes de retornar la respuesta.

#### Scenario: Error de validación preserva su código
- **WHEN** se llama `GET /api/v1/admin/payment-methods?pageSize=500`
- **THEN** el sistema responde `400` con el mismo body que sin caché; no responde `500` ni guarda el error en caché

#### Scenario: GET /payment-methods responde desde caché en segunda petición
- **WHEN** se realizan dos peticiones `GET /api/v1/admin/payment-methods` dentro de 60 segundos con los mismos parámetros
- **THEN** solo la primera genera query SQL; la segunda se sirve desde caché

#### Scenario: POST /payment-methods invalida caché
- **WHEN** se crea un método de pago con `POST /api/v1/admin/payment-methods`
- **THEN** `revalidateTag("payment-methods")` se invoca y la siguiente lectura consulta la base de datos

#### Scenario: PATCH /payment-methods/:id invalida caché
- **WHEN** se actualiza un método de pago con `PATCH /api/v1/admin/payment-methods/:id`
- **THEN** `revalidateTag("payment-methods")` se invoca tras el PATCH exitoso

#### Scenario: DELETE /payment-methods/:id invalida caché
- **WHEN** se elimina (soft delete) un método de pago con `DELETE /api/v1/admin/payment-methods/:id`
- **THEN** `revalidateTag("payment-methods")` se invoca tras el DELETE exitoso
