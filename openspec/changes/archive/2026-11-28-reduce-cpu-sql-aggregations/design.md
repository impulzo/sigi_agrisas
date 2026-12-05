## Context

Cuatro repositorios de reportes (`src/modules/reports/infrastructure/repositories/`) cargan entidades Prisma completas por fila y luego mapean unos pocos campos a su `Raw*Row`:

| Repositorio | Query actual | Campos realmente usados en el mapeo | Historia |
|---|---|---|---|
| `PrismaCashCutRepository.findRows` | `customerPayment.findMany({ include: { sale: true, customer: true, paymentMethod: true } })` | payment: `id`, `saleId`, `customerId`, `folioCode`, `amount`, `paymentMethodId`, `notes`, `createdAt` · customer: `code`, `name` · sale: `folioCode`, `createdAt`, `taxTotal`, `subtotal`, `total` · paymentMethod: `code`, `name` | HU-1 |
| `PrismaInventoryReportRepository` | `branchInventory.findMany({ include: { product: { include: { department: true } }, branch: true } })` + `resolveUnitDescriptions` | branchInventory: `branchId`, `productId`, `quantity`, `reservedQuantity`, `reorderPoint` · product: `id`, `code`, `name`, `unit`, `departmentId` · department: `id`, `code`, `name` · branch: `id`, `code`, `name`, `isHeadquarters` (confirmar en el mapeo real) | HU-2 |
| `PrismaDepartmentPriceListRepository.findRows` | `product.findMany({ include: { department: true, prices: { where: <scope>, orderBy } } })` + `$queryRaw` de stock + `resolveUnitDescriptions` | product: `id`, `code`, `name`, `unit`, `departmentId`, `ivaRate`, `iepsRate`, `acquisitionPrice` · department: `code`, `name` · price: `id`, `name`, `price`, `minQuantity`, `discountPct`, `isDefault` | HU-3 |
| `PrismaPaymentReportRepository.findPayments` | `customerPayment.findMany({ include: { sale: true, customer: true, branch: true, user: { select: { email } } } })` | payment: `id`, `folioCode`, `folioNumber`, `saleId`, `customerId`, `branchId`, `amount`, `createdAt`, `status`, `userId`, `cancelledAt`, `cancellationReason` · sale: `folioCode`, `folioNumber` · customer: `code`, `name` · branch: `code` · user: `email` | HU-4 |

Ninguno pagina. El motor de query de Prisma hidrata cada columna dentro del lambda (es CPU facturada; `INFORME_CPU.md` §1 y §2.2). Los assemblers (`CashCutAssembler`, `CollectionsAssembler`, etc.) y los use cases consumen sólo los `Raw*Row` del port, así que el cambio queda contenido en infraestructura.

**Restricciones:**
- No cambiar ports, `Raw*Row`, assemblers, use cases, DTOs, controllers, permisos ni Prisma schema.
- Arquitectura hexagonal: el cambio vive sólo en `infrastructure/repositories`.
- Mismas respuestas JSON/PDF/XLSX para los mismos filtros.

## Goals / Non-Goals

**Goals:**
- Reducir columnas hidratadas por fila en los 4 repositorios a exactamente las que se mapean.
- Demostrar equivalencia de salida antes/después (tests unitarios + snapshot de reportes reales en dev).
- Registrar línea base de Active CPU para poder medir el efecto.

**Non-Goals:**
- Reescribir a `$queryRaw` (ver D1).
- Mover lógica de assemblers a SQL (prorrateo de IVA, banker's rounding).
- Paginar o limitar reportes (`salesList` del corte de ventas incluido): es cambio de UX/producto.
- Optimizar listas paginadas fuera de `reports/`.

## Decisions

### D1 — `select` estricto, no `$queryRaw` aplanado (HU-1..4)

**Decisión:** reemplazar cada `include` por `select` con los campos de la tabla de Context. El `orderBy`, el `where` (incluido el `where` anidado de `prices`) y el mapeo a `Raw*Row` no cambian.

**Por qué:** `select` da la misma reducción de columnas que un `$queryRaw` (Prisma sólo pide esas columnas a Postgres) y conserva:
- tipos `Decimal` idénticos a los actuales (un raw devuelve `numeric` como string y obliga a reconvertir — fuente de divergencia);
- el `where` tipado del scoping de sucursal (crítico en HU-3);
- el chequeo de TypeScript: el tipo inferido del resultado sólo contiene los campos seleccionados, así que si el mapeo usa un campo no seleccionado **la compilación falla**. Ese es el principal mitigador de "olvidé un campo".

**Alternativa descartada:** `$queryRaw` con JOINs y `GROUP BY` (propuesto en la investigación previa). Ahorra a lo sumo un viaje (`resolveUnitDescriptions`), a cambio de SQL manual, reconversión de tipos y reescritura del scoping. No compensa en este change.

### D2 — Scoping de sucursal intacto (HU-1, HU-3, HU-4 · Criterios de Seguridad)

- HU-3: el cálculo de `scopeBranchId` (sucursal pedida → matriz → `null`), el `where` de `prices` (`{ branchId: scopeBranchId }` o `{ id: { in: [] } }`) y el `$queryRaw` de stock (`branch_id = ?` o `FALSE`) se copian sin modificar dentro del `select`. Los tests existentes de `PrismaDepartmentPriceListRepository.test.ts` (stock no se mezcla entre sucursales) deben pasar sin tocarlos.
- HU-1/HU-4: el objeto `where` (incluidos `branchId`, `customerId`, `paymentMethodId`, `saleId: { not: null }`, rango con `endOfDay`) no se toca.
- Permisos: sin cambios (`reports:cash_cut_read`, `reports:customer_collections_read`, `reports:inventory_read`, `payments:report_read`); el cambio no toca controllers.
- Exposición de datos: `select` sólo puede reducir lo leído; no se agrega ningún campo al `Raw*Row`.

### D3 — Equivalencia verificada en dos niveles

1. **Unit (por repositorio)**, con Prisma falso como en `PrismaDepartmentPriceListRepository.test.ts`: (a) la llamada a `findMany` usa `select` y no `include`, con exactamente los campos de la tabla; (b) dado un fixture de filas, el `Raw*Row[]` resultante es idéntico al esperado (casos borde de cada HU: venta nula, producto sin departamento, producto sin precios, pago cancelado).
2. **Snapshot en dev** (QA): antes de tocar código, guardar el JSON de cada reporte con filtros fijos contra la DB dev; después del cambio, repetir y comparar ignorando `generatedAt`. Cubre lo que un Prisma falso no puede: que el `select` real devuelve los mismos valores que el `include` real.

### D4 — Línea base de CPU

Tarea manual (usuario, producción): Active CPU p95 en Vercel Observability de `/api/v1/admin/reports/cash-cut`, `/reports/customer-collections`, `/reports/inventory/stock`, `/reports/inventory/by-department` y `/payments/history` (o la ruta real del historial de pagos), antes y ≥24 h después del deploy.

## Risks / Trade-offs

- **[R1] Campo omitido en el `select` que un consumidor usa** → TypeScript rompe la compilación si el mapeo lo lee; si lo usa un consumidor indirecto vía `Raw*Row`, el tipo del port lo exige igual. Más el snapshot de D3.
- **[R2] Romper el scoping de precios/stock en HU-3** → el `where` se copia literal; tests existentes de scoping obligatorios en verde; snapshot con `branchId` explícito y sin `branchId`.
- **[R3] Cambio de orden de filas** → `orderBy` sin cambios; el snapshot compara arrays en orden.
- **[R4] Ahorro menor al esperado** → por eso D4; el ahorro estimado no se promete en números hasta medir.

## Migration Plan

1. Sin migraciones ni cambios de URL; backward-compatible.
2. Capturar línea base (D4) y snapshots de dev (D3) antes de mergear.
3. Deploy normal. Rollback: revertir el commit (4 archivos de infraestructura).

## Open Questions

- Ruta exacta del reporte de historial de pagos que consume `PrismaPaymentReportRepository` (para D4 y el snapshot): confirmar en `apply`.
