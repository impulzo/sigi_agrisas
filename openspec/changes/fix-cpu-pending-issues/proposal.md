## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Cajero de mostrador (`sales:create`) | Como cajero, quiero que el catálogo offline descargue precios y dosificaciones de mi sucursal en una sola petición para vender sin saturar el sistema | La sincronización actual lanza dos peticiones por producto y concentra el 93 % de las llamadas en producción | - Una sincronización hace **1** petición de precios/dosificaciones, **0** peticiones por producto<br>- Precios, dosificaciones y `computedUnitPrice` por producto idénticos a los endpoints actuales<br>- Producto sin precio default en la sucursal → `computedUnitPrice: null`, `requiresDefaultPrice: true`<br>- Dos disparos simultáneos comparten una sola sincronización<br>- Si la petición falla, la caché previa queda intacta | - `products:read`<br>- UUID de sucursal validado (400)<br>- Branch scoping: sucursal ajena sin `branches:access_all` → 403<br>- Sucursal inexistente → 404 |
| 2 | Cajero / comprador | Como usuario de POS, Compras y Devoluciones, quiero que el total en pantalla se redondee igual que en el servidor para no ver importes distintos a los guardados | Hay tres copias del redondeo en cliente y dos usan otra tolerancia | - Las tres pantallas usan la misma función que el servidor<br>- Casos `.5` exacto, justo arriba y justo abajo coinciden con el servidor<br>- Los vectores de `tests/fixtures/totals-vectors.ts` siguen pasando | - El servidor sigue recalculando los totales; el cliente no envía importes como fuente de verdad |
| 3 | Mantenedor | Como mantenedor, quiero `xlsx` en `dependencies` para que los exports no dependan de las dev dependencies | Se importa en runtime | - Misma versión<br>- `npm run build` y tests de export en verde | - Sin paquetes nuevos ni cambio de versión |
| 4 | Desarrollador | Como desarrollador, quiero `tsc --noEmit` sin errores para detectar regresiones de tipos | Hay errores heredados en `tests/` que ocultan los nuevos | - `npx tsc --noEmit` termina en 0<br>- Sólo cambian archivos de `tests/`<br>- Misma cantidad de tests en verde | - No se usa `@ts-ignore` ni se relaja `tsconfig` |

## Why

`refreshCatalogCache` pide `prices` y `dosifications` producto por producto. Con 776 productos activos son ~1 550 peticiones por sincronización, repetidas cada ~10 minutos por pestaña. En producción (7 días) esas dos rutas suman 294 000 de 315 000 invocaciones de funciones, y cada una pasa además por el middleware.

El resto son deudas detectadas en la misma revisión: redondeo duplicado en cliente, `xlsx` mal declarado y errores de tipos en tests.

## What Changes

- Nuevo `GET /api/v1/admin/branches/[id]/catalog-pricing` con precios de la sucursal y dosificaciones (historia 1).
- `catalogCache.ts` usa ese endpoint y deduplica sincronizaciones en vuelo; los endpoints por producto se conservan (historia 1).
- POS, Compras y Devoluciones usan `roundHalfToEven` de `src/shared/domain/services/` (historia 2).
- `xlsx` pasa de `devDependencies` a `dependencies` (historia 3).
- Mocks desactualizados de `tests/` corregidos (historia 4).
- La línea base de producción queda en un informe local, fuera del repo.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `offline-sync`: el prefetch de precios y dosificaciones deja de ser por producto.
- `products-api`: nuevo endpoint de pricing por sucursal.
- `pos-ui`, `purchases-ui`, `returns-ui`: el redondeo del cliente es el mismo del servidor.
- `pdf-design-system`, `quotes-api`: el logo por defecto de los PDF es una copia ligera.
- `export-route-runtime-limits`: el reporte de inventario por departamento tiene un techo de 300 s.
- `account-statements-api`: saldo inicial del rango con aritmética decimal.
- `reports-purchases-api`, `inventory-kardex-ui`: el error de exportación es visible.

## Impact

- Código: `src/modules/products/`, `app/api/v1/admin/branches/[id]/`, `app/_lib/offline/catalogCache.ts`, `computeTotalsClient.ts`, `computePurchaseTotalsClient.ts`, `computeReturnTotalsClient.ts`, `package.json`, `tests/`.
- Sin migraciones ni cambios de datos.
- Entrega: PR contra `develop`, sin merge.

## Ampliación (aprobada tras la revisión de la rama)

- El saldo inicial del estado de cuenta vuelve a calcularse con aritmética decimal (podía salir `-0.0000`).
- Compras, pagos a proveedores y Kardex muestran el error de exportación; con el tope PDF en 2 000 filas fallaban sin aviso.
- Los PDF respondían 500 en Vercel (`ENOENT public/logo.png`): `next.config.mjs` incluye el logo en el bundle de las rutas `/api/v1/`.
- Medición en test-dev: cada página de un PDF incrusta otra copia del logo (~1 MB; existencias pesaba 31 MB). Los PDF pasan a usar `public/logo-pdf.png` (320 px); `public/logo.png` no cambia.
- El PDF de inventario por departamento respondía 504 a los 60 s: esa ruta pasa a `maxDuration = 300`. La causa de la lentitud no está aislada; si sigue sin terminar, su maquetación va en un cambio aparte.
