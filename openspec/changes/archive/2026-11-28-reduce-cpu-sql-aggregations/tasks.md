## 1. Línea base y snapshots previos (D3, D4)

- [x] 1.1 Con el dev server y la DB dev, guardar en el scratchpad (fuera del repo) el JSON de cada reporte con filtros fijos y documentados: `GET /api/v1/admin/reports/cash-cut`, `/reports/customer-collections`, `/reports/inventory/stock` (con y sin `branchId`, con `includeZeroStock` true/false), `/reports/inventory/by-department` (con `branchId` y sin él) y `/reports/payments/history`. Usar un rango con datos reales.
- [ ] 1.2 (Manual, usuario — producción) Registrar Active CPU p95 en Vercel Observability de esas rutas antes del deploy.

## 2. `select` estricto en repositorios (D1, D2)

- [x] 2.1 `src/modules/reports/infrastructure/repositories/PrismaCashCutRepository.ts`: reemplazar `include: { sale: true, customer: true, paymentMethod: true }` por `select` con los campos de la tabla de `design.md` → Context. `where`, `orderBy` y mapeo sin cambios. (HU-1)
- [x] 2.2 `src/modules/reports/infrastructure/repositories/PrismaInventoryReportRepository.ts`: reemplazar el `include` anidado por `select` de `branchInventory` + `product` (+ `department`) + `branch`, confirmando la lista contra el mapeo real. `resolveUnitDescriptions`, `where` y `orderBy` sin cambios. (HU-2)
- [x] 2.3 `src/modules/reports/infrastructure/repositories/PrismaDepartmentPriceListRepository.ts`: reemplazar `include: { department: true, prices: {...} }` por `select`, copiando literal el `where` y el `orderBy` de `prices`. `scopeBranchId`, `$queryRaw` de stock y `resolveUnitDescriptions` sin cambios. (HU-3)
- [x] 2.4 `src/modules/reports/infrastructure/repositories/PrismaPaymentReportRepository.ts`: reemplazar el `include` de `sale`, `customer`, `branch` por `select` de los campos usados (`user` ya usa `select`). (HU-4)
- [x] 2.5 `npx tsc --noEmit` (o `npm run build`) sin errores: confirma que el mapeo no lee campos fuera del `select`.

## 3. Tests de equivalencia (D3)

- [x] 3.1 `tests/unit/modules/reports/infrastructure/repositories/PrismaCashCutRepository.test.ts`: Prisma falso; verificar que `findMany` recibe `select` (sin `include`) con exactamente los campos esperados y que el mapeo produce el `CashCutRawRow[]` esperado.
- [x] 3.2 `PrismaInventoryReportRepository.test.ts`: ídem, incluido producto sin departamento (código/nombre vacíos) y `quantity` decimal.
- [x] 3.3 `PrismaDepartmentPriceListRepository.test.ts`: añadir casos de `select` y de producto sin precios; los tests existentes de scoping de stock deben seguir pasando **sin modificarlos**.
- [x] 3.4 `PrismaPaymentReportRepository.test.ts`: ídem, con pago sin venta (`saleFolioNumber: null`) y pago cancelado (`cancelledAt`, `cancellationReason`).
- [x] 3.5 `npm test` completo en verde.

## 4. Verificación QA

- [x] 4.1 Repetir las peticiones de 1.1 con el código nuevo y comparar cada JSON contra su snapshot ignorando `generatedAt`: cero diferencias.
- [x] 4.2 Exportes: cada reporte de 1.1 responde `200` en `?format=pdf` y `?format=xlsx` con bytes > 0.
- [x] 4.3 Scoping de HU-3: el reporte de departamentos con `branchId` A y con `branchId` B devuelve precios y stock de cada sucursal; el de sin `branchId` coincide con el de la matriz.
- [ ] 4.4 (Manual, usuario — producción) ≥24 h después del deploy, registrar Active CPU p95 de las mismas rutas y anotar la comparación en `design.md` → Migration Plan.
