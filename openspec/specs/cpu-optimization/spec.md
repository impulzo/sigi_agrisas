# cpu-optimization Specification

## Purpose
Reglas para bajar el Active CPU de Vercel en rutas CRUD y catálogos del POS: carga diferida de librerías de exportación (PDF/XLSX) y caché de servidor con invalidación por tag en catálogos estables.
## Requirements
### Requirement: Dynamic import de librerías de exportación (PDF y XLSX)
Los controllers que generan exportaciones (`PaymentsController`, `ExpensesController`, `InventoryMovementsController`, `QuotesController`, `BillingController`, `ReportsController`, `FakeFacturamaGateway`) SHALL importar `@react-pdf/renderer` y `xlsx` mediante `import()` dinámico, **exclusivamente dentro del bloque condicional** que maneja `format === "pdf"` o `format === "xlsx"`. El import estático a nivel de módulo de estas librerías SHALL eliminarse de todos estos archivos.

#### Scenario: Ruta CRUD no paga init de PDF
- **WHEN** llega `GET /api/v1/admin/payments` sin `?format=pdf`
- **THEN** el módulo `@react-pdf/renderer` no se inicializa durante el manejo de esa request; la respuesta JSON se devuelve sin overhead de cold start de PDF

#### Scenario: Componentes PDF fuera del grafo de arranque
- **WHEN** se analiza el grafo de imports estáticos (excluyendo `import type` e `import()`) desde `PaymentsController`, `ExpensesController`, `InventoryMovementsController`, `QuotesController`, `BillingController`, `ReportsController`, `FakeFacturamaGateway` y sus containers DI
- **THEN** `@react-pdf/renderer` no es alcanzable; los componentes `*Pdf.tsx`, `pdfStyles.ts`, `PdfLogo.tsx`, `ReportHeader.tsx` y `ReportFooter.tsx` sólo se cargan vía `import()` dentro del bloque PDF

#### Scenario: Export PDF de cada módulo sigue funcionando
- **WHEN** se pide el PDF de payments history, expenses report, kardex, cotización, preview de factura y los reportes de `reports/*`
- **THEN** cada uno responde `200 application/pdf` con contenido no vacío, igual que antes del cambio

#### Scenario: Export PDF funciona correctamente con dynamic import
- **WHEN** llega `GET /api/v1/admin/payments/history?format=pdf`
- **THEN** el sistema carga `renderToBuffer` vía `import()` dinámico, genera el PDF y responde `200 application/pdf`

#### Scenario: Export XLSX funciona correctamente con dynamic import
- **WHEN** llega `GET /api/v1/admin/payments/history?format=xlsx`
- **THEN** el sistema carga `xlsx` vía `import()` dinámico, genera el workbook y responde `200 application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

#### Scenario: Requests concurrentes no duplican la inicialización
- **WHEN** dos requests `?format=pdf` llegan simultáneamente al mismo lambda (proceso ya caliente)
- **THEN** Node module cache devuelve la misma instancia del módulo en ambas; no hay doble inicialización

#### Scenario: Dynamic import falla → 500 explícito
- **WHEN** el dynamic import de `@react-pdf/renderer` lanza una excepción (ej. módulo no disponible)
- **THEN** el sistema responde HTTP 500 con mensaje de error; no devuelve 200 con body vacío ni silencia el error

---

### Requirement: Caché de catálogos estables del POS
Los endpoints `GET /api/v1/admin/payment-methods` y `GET /api/v1/admin/settings/pricing` SHALL almacenarse en caché del servidor (`unstable_cache` de Next.js) con un TTL de 60 segundos. Los endpoints de mutación (POST, PATCH, DELETE) de cada catálogo SHALL invalidar su caché vía `revalidateTag` tras cada operación exitosa. La clave de caché SHALL incluir todos los parámetros que el controller lee para construir la respuesta. Sólo las respuestas exitosas SHALL cachearse; una respuesta de error del controller SHALL devolverse con su status y body originales y no SHALL persistir en caché. El guard RBAC SHALL ejecutarse fuera de la función cacheada. Un recurso que se escribe desde otros módulos (como `folios.current_number`) no SHALL cachearse con este mecanismo.

#### Scenario: Segunda petición de catálogo no genera query SQL
- **WHEN** se realizan dos peticiones consecutivas a `GET /api/v1/admin/payment-methods` con los mismos parámetros dentro de 60 segundos
- **THEN** solo la primera petición ejecuta una query contra la base de datos; la segunda se sirve desde la caché del servidor

#### Scenario: Error de validación no se convierte en 500 ni se cachea
- **WHEN** se llama `GET /api/v1/admin/payment-methods?pageSize=500` (fuera del máximo de 100)
- **THEN** el sistema responde `400` con el mismo body que sin caché, y una petición válida posterior responde `200` con datos

#### Scenario: Usuario sin permiso no recibe datos cacheados
- **WHEN** un usuario sin `payment_methods:read` llama `GET /api/v1/admin/payment-methods` después de que otro usuario llenó la caché
- **THEN** el sistema responde `403`; el guard corre antes de leer la caché

#### Scenario: Actualización de método de pago invalida caché
- **WHEN** se ejecuta `PATCH /api/v1/admin/payment-methods/:id` con éxito
- **THEN** `revalidateTag("payment-methods")` se invoca y la siguiente petición a `GET /api/v1/admin/payment-methods` consulta la base de datos

#### Scenario: Actualización de pricing invalida caché global
- **WHEN** se ejecuta `PATCH /api/v1/admin/settings/pricing` con éxito
- **THEN** `revalidateTag("pricing-settings")` se invoca y la siguiente petición a `GET /api/v1/admin/settings/pricing` consulta la base de datos

#### Scenario: Folios quedan fuera del caché
- **WHEN** se completa una venta que consume el folio `TK` y enseguida se lista `GET /api/v1/admin/folios?scope=POS`
- **THEN** el listado refleja el `currentNumber` actualizado (ver `admin-folios`)

#### Scenario: TTL expirado refresca transparentemente
- **WHEN** han transcurrido más de 60 segundos desde la última petición a `GET /api/v1/admin/payment-methods`
- **THEN** la siguiente petición ejecuta una query SQL fresca y actualiza la caché; no hay error ni dato desactualizado indefinidamente
