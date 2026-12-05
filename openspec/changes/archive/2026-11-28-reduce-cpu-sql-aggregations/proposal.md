## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Administrador / Operador con `reports:cash_cut_read` o `reports:customer_collections_read` | Como operador, quiero que el corte de caja y la cobranza lean sólo las columnas que usan sus assemblers, para que reportes con muchos abonos no hidraten 3 tablas completas por fila | `PrismaCashCutRepository` usa `include: { sale: true, customer: true, paymentMethod: true }`: decenas de columnas por abono que nadie consume | - Mismo `CashCutRawRow` y mismo JSON/PDF/XLSX para los mismos filtros<br>- Abonos sin venta (`saleId null`) siguen excluidos<br>- Prorrateo de IVA y redondeo banker siguen en `CashCutAssembler` con totales idénticos<br>- Rango vacío → reporte vacío, sin error | - Permisos sin cambios<br>- Branch scoping del `where` intacto<br>- No se exponen columnas nuevas (rfc, balances) |
| 2 | Administrador / Operador con `reports:inventory_read` | Como operador, quiero que el reporte de stock seleccione sólo los campos de producto, departamento y sucursal que usa, para que el inventario multi-sucursal no hidrate grafos completos | `branchInventory.findMany` con `include` anidado (`product → department`, `branch`) sin `select` | - Mismas filas, orden (sucursal → depto → producto) y valores<br>- `includeZeroStock=false` produce el mismo resultado<br>- Producto sin departamento → código/nombre vacíos, igual que hoy<br>- `quantity` conserva precisión decimal | - Filtro por sucursal sin cambios<br>- Sin SQL construido por concatenación |
| 3 | Administrador / Operador con permiso de reporte de inventario | Como operador, quiero que la lista de precios por departamento seleccione sólo los campos que imprime, para bajar la hidratación del catálogo completo | `product.findMany` con `include: { department: true, prices: true }` | - Mismos productos, precios, stock y orden<br>- Producto sin precios → lista vacía<br>- Sin sucursal pedida → matriz; sin matriz → stock 0 y sin precios (regla actual) | - **Crítico**: precios y stock siguen acotados a la sucursal resuelta, sin mezcla entre sucursales; tests de scoping existentes pasan sin cambios |
| 4 | Administrador / Operador con `payments:report_read` | Como operador, quiero que el historial de pagos lea sólo folio de venta, cliente, sucursal y email del usuario, para no cargar las filas completas de `sale`, `customer` y `branch` por cada pago | `PrismaPaymentReportRepository.findPayments` usa `include` con `sale`, `customer` y `branch` completos | - Mismo `RawPaymentRow[]` campo por campo<br>- Pago sin venta → `saleFolioNumber: null`<br>- Cancelados conservan `cancelledAt` y `cancellationReason`<br>- `endDate` cubre el día completo | - Branch scoping por `branchId` intacto<br>- `registeredByEmail` sigue siendo el único dato del usuario expuesto |

---

## Why

`INFORME_CPU.md` (§2.2, P0.3 y P1.2) identificó que varios repositorios de reportes hidratan entidades completas de Prisma por cada fila, aunque los assemblers sólo consumen un puñado de campos. En serverless, el motor de query de Prisma corre dentro del lambda: cada columna innecesaria es CPU y memoria facturada, y estos reportes no paginan (un corte de caja de un mes o el stock de todas las sucursales recorre miles de filas).

El change `reduce-cpu-serverless` ya resolvió el caso más grave (ledger de estado de cuenta). Este change aplica el mismo principio a los otros cuatro repositorios de reportes con `include` completo en hot path, sin tocar lógica de negocio ni contratos.

## What Changes

- `PrismaCashCutRepository`: `include: { sale: true, customer: true, paymentMethod: true }` → `select` estricto con los campos que consumen `CashCutAssembler` y `CollectionsAssembler`. La aritmética (prorrateo IVA, banker's rounding) se queda en el assembler.
- `PrismaInventoryReportRepository`: `include` anidado → `select` estricto de `product` (+ `department`) y `branch`. `resolveUnitDescriptions` se conserva.
- `PrismaDepartmentPriceListRepository`: `include: { department: true, prices: true }` → `select` estricto, conservando exactamente el branch scoping de precios y stock.
- `PrismaPaymentReportRepository.findPayments`: `include` de `sale`/`customer`/`branch` → `select` estricto.
- Tests de equivalencia por repositorio: mismo resultado mapeado antes y después del cambio sobre los mismos fixtures.
- Tarea de línea base de Active CPU en Vercel antes/después del deploy.

**Fuera de alcance** (decisión explícita):
- `PrismaSalesCutRepository.salesList`: agregarle `LIMIT` cambiaría lo que el usuario ve en el detalle del corte (truncado). Sus agregaciones ya están en SQL (§8.3 del informe).
- Reescrituras a `$queryRaw` aplanado: más superficie de riesgo (tipos `Decimal`, scoping) para la misma reducción de columnas que da `select`.
- Listas paginadas fuera de `reports/` (`PrismaPaymentRepository`, `PrismaSaleRepository`, `PrismaInvoiceRepository`, etc.).
- P0.2 (tope de filas del PDF), P0.5 (bcrypt), P1.1 (Decimal en hot path), P2.

## Capabilities

### New Capabilities

- `report-query-efficiency`: los repositorios Prisma de reportes sin paginación sólo leen las columnas que consume su capa de aplicación, con equivalencia de salida verificada por tests.

### Modified Capabilities

<!-- Ninguna: los requirements de reports (cash-cut, collections, inventory stock, department price list, payment history) no cambian; mismas respuestas HTTP, PDFs y XLSX. -->

## Impact

- **Archivos modificados**: `src/modules/reports/infrastructure/repositories/PrismaCashCutRepository.ts`, `PrismaInventoryReportRepository.ts`, `PrismaDepartmentPriceListRepository.ts`, `PrismaPaymentReportRepository.ts`.
- **Tests nuevos**: equivalencia por repositorio en `tests/unit/modules/reports/infrastructure/repositories/`.
- **Sin cambios**: dominio, use cases, assemblers, DTOs, controllers, rutas, permisos, Prisma schema, migraciones, dependencias.
- **Riesgo principal**: omitir un campo que algún consumidor usa → `undefined` en el reporte. Mitigación: TypeScript (el tipo inferido por `select` rompe la compilación si falta un campo usado en el mapeo) + tests de equivalencia.
