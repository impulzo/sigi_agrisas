## MODIFIED Requirements

### Requirement: Techo de ejecución maxDuration en rutas de export
Todo archivo `route.ts` bajo `app/api/v1/` cuyo handler invoque un método de controller que renderice PDF o XLSX SHALL declarar `export const maxDuration = 60;` con un literal numérico (Next.js exige que sea estáticamente analizable; no se admite una constante importada ni una expresión). El valor SHALL ser `60` en todas las rutas de export salvo `reports/inventory/by-department`, que SHALL declarar `300` porque su PDF no termina en 60 segundos. La declaración MUST NOT alterar URLs, parámetros de query, cuerpos de respuesta, permisos, branch scoping ni el orden de los guards (`requirePermission` → validación → branch scoping → tope de filas → render). El techo SHALL NOT poder modificarse mediante query string, body ni headers de la request. Un export que exceda el techo SHALL terminar con el error estándar de la plataforma, sin cuerpo de aplicación que incluya filas, trazas o rutas internas.

#### Scenario: Las 17 rutas de export declaran el techo
- **WHEN** se inspeccionan las rutas `expenses/report`, `payments/history`, `inventory/kardex`, `quotes/[id]`, `invoices/preview/pdf` y las 12 rutas de `reports/*` que sirven export
- **THEN** cada archivo `route.ts` contiene `export const maxDuration = 60;` como literal numérico, salvo `reports/inventory/by-department`, que contiene `export const maxDuration = 300;`

#### Scenario: Export dentro del tope termina antes del techo
- **WHEN** se solicita un PDF con un dataset de hasta `PDF_ROW_LIMIT` filas, o un XLSX de hasta `XLSX_ROW_LIMIT` filas, en dev/test
- **THEN** responde `200` antes del techo declarado en su ruta

#### Scenario: El formato json no cambia en rutas compartidas
- **WHEN** se consulta `format=json` (o sin `format`) en una ruta compartida como `/quotes/[id]` o `/inventory/kardex`
- **THEN** la respuesta, sus códigos HTTP y su paginación son idénticos a los previos a este cambio

#### Scenario: Ningún contrato HTTP cambia
- **WHEN** se compara el comportamiento de las 17 rutas antes y después del cambio
- **THEN** las URLs, parámetros, cuerpos de respuesta, permisos requeridos y orden de guards no varían

#### Scenario: El techo no es manipulable desde la request
- **WHEN** un cliente envía `?maxDuration=300` o un header equivalente en un export
- **THEN** el parámetro se ignora y el techo aplicado sigue siendo el declarado en el módulo de la ruta

#### Scenario: Guards previos intactos
- **WHEN** un usuario sin el permiso del reporte, o fuera del branch scope, solicita un export
- **THEN** recibe `401`/`403` por el mismo guard y en el mismo orden que antes del cambio

### Requirement: Test guardián de maxDuration en rutas de export
Un test guardián SHALL descubrir las rutas de export recorriendo los controllers (`src/modules/*/infrastructure/http/*Controller.ts`) para identificar los métodos que renderizan PDF o XLSX, y las rutas (`app/api/v1/**/route.ts`) que los invocan, y SHALL fallar si alguna de ellas no declara `export const maxDuration` como literal numérico igual al valor definido por este requirement (`60`). El mensaje de falla SHALL incluir el archivo de la ruta y el método invocado. Las exenciones SHALL declararse en una lista explícita con ruta y motivo obligatorio, con la única entrada `reports/inventory/by-department`, cuyo valor `300` el test SHALL verificar. El test SHALL incluir una aserción de cardinalidad mínima para que un descubrimiento vacío no pase en verde, y SHALL ser de sólo lectura (sin red ni escritura).

#### Scenario: El repo actual cumple el guard
- **WHEN** corre el test guardián sobre el repo con las 17 rutas ya actualizadas
- **THEN** pasa y el descubrimiento devuelve al menos 17 rutas

#### Scenario: Ruta de export sin maxDuration
- **WHEN** un `route.ts` invoca un método de controller con export y no declara `maxDuration`
- **THEN** el test falla indicando el archivo de la ruta y el método invocado

#### Scenario: maxDuration como constante importada o valor distinto
- **WHEN** un `route.ts` de export declara `maxDuration` mediante una constante importada, una expresión, o un literal distinto de `60`
- **THEN** el test falla indicando que el valor debe ser el literal numérico `60`

#### Scenario: Exención explícita
- **WHEN** una ruta figura en la lista de exenciones con su motivo
- **THEN** el test no exige `maxDuration` para esa ruta, y una exención sin motivo hace fallar el test
