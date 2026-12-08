## ADDED Requirements

### Requirement: Redondeo de totales en cliente igual al del servidor (Devoluciones)
El cálculo de totales en cliente de Devoluciones SHALL redondear con la misma función pura `roundHalfToEven` (`src/shared/domain/services/roundHalfToEven.ts`) que usa el servidor, sin copias locales.

#### Scenario: Caso de medio exacto o casi exacto
- **WHEN** un importe cae en `.5` exacto, o a una distancia de `.5` menor que la tolerancia, en el quinto decimal
- **THEN** el valor mostrado en cliente es el mismo que calcula el servidor
