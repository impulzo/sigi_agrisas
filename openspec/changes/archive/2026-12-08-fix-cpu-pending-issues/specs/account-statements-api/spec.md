## ADDED Requirements

### Requirement: Saldo inicial del rango sin residuo de coma flotante
El `openingBalance` de un estado de cuenta filtrado desde una fecha SHALL calcularse con aritmética decimal a 4 decimales.

#### Scenario: Cliente saldado antes del rango
- **WHEN** el saldo inicial del cliente más sus cargos previos es igual a sus abonos previos
- **THEN** `openingBalance` es `"0.0000"`, nunca `"-0.0000"`
