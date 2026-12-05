## MODIFIED Requirements

### Requirement: Opening balance and date range
El endpoint de desglose SHALL aceptar `?from` y `?to`. Con `from` presente, el sistema SHALL calcular `openingBalance` como `customer.initialBalance` más la suma de ventas a crédito vigentes menos abonos `completed` con fecha anterior a `from`, **mediante una query SQL de agregación (`SUM`) ejecutada en la base de datos — no cargando todos los movimientos al lambda para filtrar en JavaScript**. El sistema SHALL cargar al lambda únicamente los movimientos cuya `createdAt` esté dentro del rango `[from, to]`. El `runningBalance` SHALL arrancar en ese `openingBalance` listando solo los movimientos del rango. Sin `from`, `openingBalance` SHALL ser igual a `customer.initialBalance` (no `0` fijo) y se listan todos los movimientos desde el inicio; en este caso el sistema PUEDE aplicar un límite defensivo (`take`) para evitar cargas excesivas en clientes con historial muy largo.

#### Scenario: Rango con saldo inicial
- **WHEN** se envía `?from=2026-07-01&to=2026-07-31` y el cliente tenía saldo previo (incluyendo su `initialBalance`)
- **THEN** `openingBalance` refleja `initialBalance` más los movimientos de crédito previos al `from`, y el primer `runningBalance` del rango parte de ese valor

#### Scenario: Histórico completo con initialBalance en cero
- **WHEN** no se envía `from` y el cliente tiene `initialBalance = 0` (comportamiento por defecto para clientes sin deuda migrada)
- **THEN** `openingBalance` es `0` y se listan todos los movimientos desde el primero

#### Scenario: Histórico completo con deuda inicial capturada
- **WHEN** no se envía `from` y el cliente tiene `initialBalance = 1500` (deuda histórica capturada al migrar)
- **THEN** `openingBalance` es `1500` y el `runningBalance` del primer movimiento parte de esa base

#### Scenario: openingBalance SQL coincide con cálculo JS sobre el histórico completo
- **WHEN** se consulta el ledger con `?from=F` y los resultados incluyen `openingBalance`
- **THEN** el `openingBalance` es idéntico al que produciría `AccountLedgerBuilder.build(todos_los_movimientos_hasta_F)` sobre los mismos datos (sin diferencia de redondeo)

#### Scenario: Lambda no carga movimientos fuera del rango
- **WHEN** un cliente tiene 5 000 movimientos históricos y se consulta con `?from=2026-10-01&to=2026-10-31`
- **THEN** solo los movimientos de octubre llegan al lambda; los 4 900+ movimientos anteriores no se hidratan en memoria

#### Scenario: Abono sin venta visible en el rango
- **WHEN** se consulta con `?from=` y un abono del rango pertenece a una venta anterior a `from` (folded en `openingBalance`, ausente de `movements[]`)
- **THEN** ese abono aparece en un único grupo final de `groups[]` con `sale: null`, junto a cualquier otro abono en la misma situación
