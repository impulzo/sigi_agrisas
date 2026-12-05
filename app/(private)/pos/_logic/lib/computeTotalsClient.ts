import { roundHalfToEven } from "@/shared/domain/services/roundHalfToEven";

export interface TotalsLine {
  quantity: number;
  unitPrice: number;
  discountPct: number;
  discountAmount?: number;
  ivaRate: number;
  iepsRate: number;
  isTaxable?: boolean;
  /** Dosification lines already carry their own surcharge baked into `unitPrice` — never re-surcharged. */
  isDosificationLine?: boolean;
}

/** Mirrors `src/modules/products/domain/services/isFractionalQuantity.ts` — duplicated here
 * because `app/` (frontend) may not import runtime code from `src/modules/` (backend-only). */
export function isFractionalQuantity(quantity: number): boolean {
  return Math.round(quantity * 10000) % 10000 !== 0;
}

export interface ComputedLine {
  lineSubtotal: number;
  lineIva: number;
  lineIeps: number;
  lineTotal: number;
}

export interface TotalsResult {
  lines: ComputedLine[];
  subtotal: number;
  ivaTotal: number;
  iepsTotal: number;
  taxTotal: number;
  total: number;
}

export function computeTotalsClient(lines: TotalsLine[], surchargePct = 0): TotalsResult {
  const computed: ComputedLine[] = [];
  let subtotal = 0;
  let ivaTotal = 0;
  let iepsTotal = 0;
  let total = 0;

  for (const line of lines) {
    // ?? true: pre-migration items lack isTaxable; default taxable preserves prior behavior
    const isTaxable = line.isTaxable ?? true;
    const effectiveIvaRate = isTaxable ? line.ivaRate : 0;
    const effectiveIepsRate = isTaxable ? line.iepsRate : 0;

    // Fractional-quantity surcharge preview (mirrors CreateSaleUseCase/CreateQuoteUseCase):
    // only applies to normal-price lines, never to dosification lines (already recharged server-side).
    const effectiveUnitPrice =
      !line.isDosificationLine && isFractionalQuantity(line.quantity)
        ? line.unitPrice * (1 + surchargePct / 100)
        : line.unitPrice;

    // unitPrice is the final tax-inclusive price the customer pays; tax is
    // extracted from it (not added on top): lineSubtotal = lineGross / (1 + rates).
    const lineGross = Math.max(
      0,
      roundHalfToEven(line.quantity * effectiveUnitPrice * (1 - line.discountPct / 100), 4) -
        (line.discountAmount ?? 0)
    );
    const divisor = 1 + effectiveIvaRate + effectiveIepsRate;
    const lineSubtotal = roundHalfToEven(lineGross / divisor, 4);
    const lineIva = roundHalfToEven(lineSubtotal * effectiveIvaRate, 4);
    const lineIeps = roundHalfToEven(lineSubtotal * effectiveIepsRate, 4);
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
