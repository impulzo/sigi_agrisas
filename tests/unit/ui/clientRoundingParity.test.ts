import { computeTotalsClient } from "../../../app/(private)/pos/_logic/lib/computeTotalsClient";
import { computePurchaseTotalsClient } from "../../../app/(private)/purchases/_logic/lib/computePurchaseTotalsClient";
import { computeReturnTotalsClient } from "../../../app/(private)/returns/_logic/lib/computeReturnTotalsClient";
import { roundHalfToEven } from "@/shared/domain/services/roundHalfToEven";

// Medio exacto, casi medio dentro de la tolerancia del servidor, y claramente por encima/debajo.
const AMOUNTS = [0.00025, 0.00035, 0.000250000000030, 0.000249999999970, 0.000250000010000, 0.000249999990000];

describe("redondeo en cliente igual al del servidor", () => {
  it.each(AMOUNTS)("importe %p", (amount) => {
    const expected = roundHalfToEven(amount, 4);
    const base = { quantity: 1, discountPct: 0, ivaRate: 0, iepsRate: 0 };

    expect(computeTotalsClient([{ ...base, unitPrice: amount }]).total).toBe(expected);
    expect(computePurchaseTotalsClient([{ ...base, unitCost: amount }]).total).toBe(expected);
    expect(computeReturnTotalsClient([{ ...base, unitPrice: amount }]).total).toBe(expected);
  });
});
