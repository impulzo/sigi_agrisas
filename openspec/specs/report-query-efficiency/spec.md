# report-query-efficiency Specification

## Purpose
Reglas para que los repositorios de reportes lean de la base sólo las columnas que mapean (select estricto), sin cambiar la salida, los filtros ni el scoping por sucursal.
## Requirements
### Requirement: Corte de caja y cobranza leen sólo columnas usadas
`PrismaCashCutRepository` SHALL consultar `customer_payments` con `select` estricto (sin `include` de entidades completas), leyendo únicamente los campos que mapea a `CashCutRawRow`. La salida de `GET /api/v1/admin/reports/cash-cut` y `GET /api/v1/admin/reports/customer-collections` (JSON, PDF y XLSX) SHALL ser idéntica a la previa para los mismos filtros. El `where` (sucursal, cliente, método de pago, rango con fin de día, `saleId` no nulo) y los permisos SHALL permanecer sin cambios.

#### Scenario: Mismo reporte de corte de caja para los mismos filtros
- **WHEN** se pide el corte de caja de un rango con abonos de varios clientes y métodos de pago
- **THEN** el JSON resultante (sin `generatedAt`) es idéntico al obtenido antes del cambio, incluidos los totales de IVA prorrateado calculados por `CashCutAssembler`

#### Scenario: Abonos sin venta siguen excluidos
- **WHEN** en el rango existe un abono a saldo general (`saleId = null`)
- **THEN** ese abono no aparece en el corte de caja ni en la cobranza

#### Scenario: Rango sin abonos
- **WHEN** se pide el corte de caja de un rango sin abonos
- **THEN** el sistema responde con un reporte vacío y sin error

#### Scenario: La consulta no hidrata entidades completas
- **WHEN** el repositorio consulta los abonos
- **THEN** la llamada a Prisma usa `select` con sólo los campos de `customer`, `sale` y `paymentMethod` que se mapean; no expone columnas nuevas como RFC o balances

### Requirement: Reporte de stock lee sólo columnas usadas
`PrismaInventoryReportRepository` SHALL consultar `branch_inventory` con `select` estricto sobre `product`, `department` y `branch`. El orden (sucursal → departamento → producto), el filtro por sucursal y la precisión decimal de las cantidades SHALL permanecer iguales.

#### Scenario: Mismas filas y orden
- **WHEN** se pide `GET /api/v1/admin/reports/inventory/stock` con y sin `branchId`
- **THEN** las filas, su orden y sus valores son idénticos a los previos al cambio

#### Scenario: Stock en cero excluido igual que antes
- **WHEN** se pide el reporte con `includeZeroStock=false`
- **THEN** el resultado es idéntico al previo

#### Scenario: Producto sin departamento
- **WHEN** un producto del inventario no tiene departamento
- **THEN** su fila muestra código y nombre de departamento vacíos, igual que antes

#### Scenario: Cantidades conservan precisión
- **WHEN** una cantidad tiene decimales (ej. `12.5000`)
- **THEN** el reporte muestra el mismo valor con la misma precisión

### Requirement: Lista de precios por departamento lee sólo columnas usadas sin mezclar sucursales
`PrismaDepartmentPriceListRepository` SHALL consultar productos con `select` estricto de producto, departamento y precios. La resolución de sucursal (pedida → matriz → ninguna), el filtro de precios por esa sucursal y el cálculo de stock por esa sucursal SHALL permanecer idénticos; precios y stock MUST NOT mezclarse entre sucursales.

#### Scenario: Mismos productos, precios, stock y orden
- **WHEN** se pide `GET /api/v1/admin/reports/inventory/by-department` con un `branchId` explícito
- **THEN** el resultado es idéntico al previo al cambio

#### Scenario: Producto sin precios en la sucursal
- **WHEN** un producto no tiene precios en la sucursal resuelta
- **THEN** aparece una sola fila sin precio (`priceId` nulo, `minQuantity` 1), igual que antes

#### Scenario: Sin sucursal pedida usa la matriz
- **WHEN** se pide el reporte sin `branchId` y existe una sucursal matriz
- **THEN** precios y stock corresponden únicamente a la matriz

#### Scenario: Sin sucursal pedida ni matriz
- **WHEN** se pide el reporte sin `branchId` y no hay sucursal matriz
- **THEN** el stock es 0 y no hay precios para ningún producto, igual que antes

### Requirement: Historial de pagos lee sólo columnas usadas
`PrismaPaymentReportRepository.findPayments` SHALL consultar `customer_payments` con `select` estricto de `sale`, `customer`, `branch` y `user`. Cada `RawPaymentRow` SHALL ser idéntico al previo; el filtro por sucursal SHALL permanecer igual y el único dato del usuario expuesto SHALL seguir siendo su email.

#### Scenario: Mismo historial campo por campo
- **WHEN** se pide el historial de pagos de un rango
- **THEN** cada fila tiene los mismos valores que antes del cambio

#### Scenario: Pago sin venta
- **WHEN** un pago no está ligado a una venta
- **THEN** su fila tiene `saleFolioNumber: null`

#### Scenario: Pago cancelado
- **WHEN** un pago del rango está cancelado
- **THEN** su fila conserva `cancelledAt` y `cancellationReason`

#### Scenario: Fin de día en el rango
- **WHEN** se filtra con `endDate` y hay un pago a las 23:30 de ese día
- **THEN** el pago aparece en el historial

#### Scenario: Scoping por sucursal
- **WHEN** se pide el historial con `branchId`
- **THEN** sólo aparecen pagos de esa sucursal, igual que antes
