## 1. Endpoint de pricing por sucursal

- [x] 1.1 Puertos `findByBranch` y `findAll` con implementaciones Prisma e InMemory
- [x] 1.2 Use case `ListBranchCatalogPricingUseCase` con tests (equivalencia con los use cases por producto, sin precio default, sucursal inexistente)
- [x] 1.3 Controller, DI y `app/api/v1/admin/branches/[id]/catalog-pricing/route.ts` con tests 200/400/403/404

## 2. Cliente offline

- [x] 2.1 Tests en `catalogCache.test.ts`: una petición, cero por producto, descarte, dedupe, fallo conserva caché
- [x] 2.2 `catalogCache.ts` usa el endpoint; quitar `mapWithConcurrency`, `PRICE_FETCH_CONCURRENCY`, `pullPricesFor`, `pullDosificationsFor`

## 3. Redondeo

- [x] 3.1 Test comparativo cliente/servidor en casos `.5` (documentar la divergencia)
- [x] 3.2 POS, Compras y Devoluciones usan `roundHalfToEven` compartido

## 4. Dependencias y tipos

- [x] 4.1 `xlsx` a `dependencies` y lockfile
- [x] 4.2 Corregir errores de `tsc` en `tests/`

## 5. Verificación y entrega

- [x] 5.1 Node 24: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`
- [x] 5.2 Playwright local (dev/test): 11 peticiones para 515 productos; salida igual a la de los endpoints por producto (120 productos, 0 diferencias); precios visibles offline. Dosificaciones: verificadas después con una de prueba (ver 5.5)
- [x] 5.3 Registrar la línea base de producción en el informe local (no versionado)
- [x] 5.4 `opsx:verify`
- [x] 5.5 Correcciones de `opsx:verify`: test del 403 en la ruta, reemplazo completo de dosificaciones en caché, filtro de inactivas en `getProductDosifications`, endpoint documentado en `CLAUDE.md`. Playwright (dev/test): dosificación real igual en ambos endpoints, visible offline y oculta tras darla de baja
- [x] 5.6 Regresiones de la revisión: `openingBalance` con decimal.js; errores de exportación visibles en compras, pagos a proveedores y Kardex (tests primero)
- [x] 5.7 Push y `gh pr create --base develop` (sin merge)
- [x] 5.8 PDF en Vercel: `outputFileTracingIncludes` para `public/logo.png`, test y comprobación del trazado en el build

## 6. PDF pesados y timeout

- [x] 6.1 Tests primero: trazado y `resolvePdfLogoSource` con `logo-pdf.png`; guard de `maxDuration` con la exención en 300
- [x] 6.2 `public/logo-pdf.png` (320 px), `resolvePdfLogoSource` y `next.config.mjs`
- [x] 6.3 `maxDuration = 300` en `reports/inventory/by-department`
- [x] 6.4 Node 24: `npm test`, `tsc`, `lint`, `build` (comprobar trazado) y peso de un PDF multipágina en local (Matriz dev/test: existencias 1.47 MB / 28 páginas / 4.9 s; por departamento 2.51 MB / 48 páginas / 8.5 s)
- [x] 6.5 Medir en test-dev (deploy de `cf88d35c`, Matriz): existencias 200, 1.47 MB, 20 s; por departamento 200, 2.51 MB, 38 s; los demás PDF 200 en menos de 3 s; sin errores en los logs. Sin probar: vista previa de factura
