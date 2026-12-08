## Context

`refreshCatalogCache` (`app/_lib/offline/catalogCache.ts`) hace dos `mapWithConcurrency` sobre todo el catálogo. `OfflineSyncProvider` lo dispara al montar, cada 10 min y al recuperar visibilidad (si la copia tiene > 5 min). Prod: 776 productos activos, 4 581 precios (máx. 1 220 por sucursal), 10 dosificaciones.

## Goals / Non-Goals

**Goals:** ~1 550 → ~12 peticiones por sincronización; misma información en IndexedDB; un solo redondeo; `tsc` limpio.

**Non-Goals:** heartbeat de conectividad, cambiar intervalos de refresco, deduplicar entre pestañas, bcrypt, resto de P1.2, middleware, producción/fork.

## Decisions

1. **Endpoint por sucursal** bajo `branches/[id]/`, igual que inventario, en lugar de aceptar listas de IDs: una petición, sin query strings largos, y `enforceBranchScope` natural. El endpoint por producto no exige scope; el nuevo sí (más estricto). La sesión offline siempre usa la sucursal propia o la fijada por un usuario con bypass.
2. **Puertos nuevos mínimos:** `ProductPriceRepository.findByBranch(branchId)` y `ProductDosificationRepository.findAll()`. El filtro por productos activos lo hace el cliente, que ya tiene la lista; evita un join y mantiene los InMemory simples.
3. **Mismos mappers** (`toProductPriceDto`, `toProductDosificationDto`) y el recargo de `PricingSettingsRepository`, para equivalencia por construcción.
4. **Sin paginación:** 1 220 filas son cientos de KB, lejos del límite de 4.5 MB de Vercel.
5. **Dedupe** con una promesa en vuelo por `ownerBranchId` dentro del módulo.
6. **Redondeo:** el cliente importa la función pura de `src/shared/domain` (sin Prisma ni Next).
7. **Logo de los PDF:** `resolvePdfLogoSource` lee el logo del disco y el trazado de Next no lo detecta. Se declara en `experimental.outputFileTracingIncludes` para `/api/v1/**/*`. Descartado: listar sólo las rutas PDF (lista a mantener a mano).
8. **Peso del logo:** react-pdf incrusta el logo una vez por página (encabezado `fixed`). Los PDF leen `public/logo-pdf.png` (320 px, ~48 KB; 2000 filas: de 26 MB/3.6 s a 1.1 MB/0.9 s en local) y el trazado declara ese archivo. Descartado: reducir `public/logo.png`, que también usan login, navegación, PWA y tickets.
9. **Techo del reporte por departamento:** `maxDuration = 300` sólo en `reports/inventory/by-department`, como exención con motivo en el test guardián y con aserción de su valor. Descartado: quitar la declaración (el techo dependería de la configuración del proyecto) y subir las 17 rutas.

## Risks / Trade-offs

- [Pestañas con el JS anterior siguen llamando por producto] → los endpoints por producto se conservan; desaparece al recargar.
- [El cambio de redondeo altera algún total mostrado] → test comparativo antes de tocar; si cambia un total esperado, detenerse y consultar.
- [El catálogo crece] → ~300 B por precio; margen de más de 10×.
- [El logo (~48 KB) se agrega al bundle de rutas que no generan PDF] → aceptado.
- [El reporte por departamento puede consumir hasta 300 s de función] → requiere `reports` con permiso; se mide tras el despliegue.

## Migration Plan

Sin migraciones. PR contra `develop`; el usuario mergea y verifica en test-dev, y decide cuándo pasa a producción. Rollback: revertir el PR.
