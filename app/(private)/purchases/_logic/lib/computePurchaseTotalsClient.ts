import { roundHalfToEven } from "@/shared/domain/services/roundHalfToEven";

export interface PurchaseTotalsLine {
  quantity: number;
  unitCost: number;
  discountPct: number;
  ivaRate: number;
  iepsRate: number;
}

export interface PurchaseComputedLine {
  lineSubtotal: number;
  lineIva: number;
  lineIeps: number;
  lineTotal: number;
}

export interface PurchaseTotalsResult {
  lines: PurchaseComputedLine[];
  subtotal: number;
  ivaTotal: number;
  iepsTotal: number;
  taxTotal: number;
  total: number;
}

export function computePurchaseTotalsClient(lines: PurchaseTotalsLine[]): PurchaseTotalsResult {
  const computed: PurchaseComputedLine[] = [];
  let subtotal = 0;
  let ivaTotal = 0;
  let iepsTotal = 0;
  let total = 0;

  for (const line of lines) {
    // unitCost is the final tax-inclusive cost Agrisas pays; tax is
    // extracted from it (not added on top): lineSubtotal = lineGross / (1 + rates).
    const lineGross = roundHalfToEven(
      line.quantity * line.unitCost * (1 - line.discountPct / 100),
      4
    );
    const divisor = 1 + line.ivaRate + line.iepsRate;
    const lineSubtotal = roundHalfToEven(lineGross / divisor, 4);
    const lineIva = roundHalfToEven(lineSubtotal * line.ivaRate, 4);
    const lineIeps = roundHalfToEven(lineSubtotal * line.iepsRate, 4);
    const lineTotal = lineGross;

    computed.push({ lineSubtotal, lineIva, lineIeps, lineTotal });
    subtotal = roundHalfToEven(subtotal + lineSubtotal, 4);
    ivaTotal = roundHalfToEven(ivaTotal + lineIva, 4);
    iepsTotal = roundHalfToEven(iepsTotal + lineIeps, 4);
    total = roundHalfToEven(total + lineTotal, 4);
  }

  const taxTotal = roundHalfToEven(ivaTotal + iepsTotal, 4);

  return { lines: computed, subtotal, ivaTotal, iepsTotal, taxTotal, total };
}
