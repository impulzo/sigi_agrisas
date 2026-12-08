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
