import { Decimal } from "decimal.js";

type Amount = number | string | { toString(): string };

/**
 * Saldo al inicio de un rango: saldo inicial + cargos previos − abonos previos.
 * Se calcula con decimal.js: en coma flotante un cliente saldado puede quedar en
 * `-4.5e-13`, que se imprime como `-0.0000`.
 */
export function computeOpeningBalance(initialBalance: Amount, debitBefore: Amount, creditBefore: Amount): number {
  return new Decimal(initialBalance.toString())
    .plus(debitBefore.toString())
    .minus(creditBefore.toString())
    .toDecimalPlaces(4, Decimal.ROUND_HALF_EVEN)
    .toNumber();
}
