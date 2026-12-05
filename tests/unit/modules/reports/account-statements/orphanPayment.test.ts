/**
 * Scenario: payment in-range whose related sale falls BEFORE `from`.
 *
 * PrismaAccountStatementRepository.ledger() now loads only movements within
 * [from, to] via SQL. When a payment references a sale that is outside the
 * date range, the sale is NOT present in movements[]. The LedgerGrouper must
 * still surface the payment in groups[] as an orphan group with sale: null.
 */

import { GetAccountStatementLedgerUseCase } from "@/modules/reports/application/use-cases/GetAccountStatementLedgerUseCase";
import {
  InMemoryAccountStatementRepository,
  InMemoryStatementCustomer,
  InMemoryStatementMovement,
} from "@/modules/reports/infrastructure/repositories/InMemoryAccountStatementRepository";

// ─── Fixtures ───────────────────────────────────────────────────────────────

const CUSTOMER_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const BRANCH_ID = "b1";
const SALE_ID = "sale-sep-15";
const PAYMENT_ID = "pay-oct-10";

const customer: InMemoryStatementCustomer = {
  id: CUSTOMER_ID,
  code: "C002",
  name: "Cliente Deuda Anterior",
  currentBalance: 300,
  creditLimit: 5000,
  initialBalance: 0,
};

/** Credit sale on 2026-09-15 — BEFORE from=2026-10-01 */
const saleBeforeRange: InMemoryStatementMovement = {
  id: SALE_ID,
  customerId: CUSTOMER_ID,
  kind: "sale",
  isCredit: true,
  status: "completed",
  amount: 500,
  date: new Date("2026-09-15T10:00:00Z"),
  folioCode: "TK",
  folioNumber: 42,
  branchId: BRANCH_ID,
  dueDate: null,
  reference: null,
  paymentMethodCode: "CR",
  paymentStatus: "pending",
  saleId: null,
};

/** Payment on 2026-10-10 — WITHIN range, referencing the pre-range sale */
const paymentInRange: InMemoryStatementMovement = {
  id: PAYMENT_ID,
  customerId: CUSTOMER_ID,
  kind: "payment",
  isCredit: false,
  status: "completed",
  amount: 200,
  date: new Date("2026-10-10T10:00:00Z"),
  folioCode: "RB",
  folioNumber: 7,
  branchId: BRANCH_ID,
  dueDate: null,
  reference: null,
  paymentMethodCode: "TR",
  paymentStatus: null,
  saleId: SALE_ID,
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("LedgerGrouper — abono sin venta visible en el rango aparece con sale: null", () => {
  const FROM = new Date("2026-10-01T00:00:00Z");
  const TO = new Date("2026-10-31T00:00:00Z");

  /**
   * Data layout:
   *   saleBeforeRange  2026-09-15  amount=500  (BEFORE from → openingBalance contribution only)
   *   paymentInRange   2026-10-10  amount=200  saleId=SALE_ID  (IN range)
   *
   * Expected openingBalance = 0 + 500 = 500 (pre-range credit sale).
   * Expected movements[]    = [paymentInRange] only.
   * Expected groups[]       = [{ sale: null, payments: [paymentInRange] }].
   */
  describe("Scenario F — abono en rango cuya venta está antes de `from`", () => {
    let result: Awaited<ReturnType<GetAccountStatementLedgerUseCase["execute"]>>;

    beforeAll(async () => {
      const repo = new InMemoryAccountStatementRepository(
        [customer],
        [saleBeforeRange, paymentInRange]
      );
      const useCase = new GetAccountStatementLedgerUseCase(repo);
      result = await useCase.execute({
        customerId: CUSTOMER_ID,
        branchId: null,
        from: FROM,
        to: TO,
        history: true,
        sort: "date",
        generatedBy: { userId: "u1", email: "test@example.com" },
      });
    });

    it("movements[] contains only the in-range payment — the pre-range sale is absent", () => {
      expect(result.movements).toHaveLength(1);
      expect(result.movements[0].id).toBe(PAYMENT_ID);
    });

    it("the pre-range sale id does not appear in movements[]", () => {
      const ids = result.movements.map((m) => m.id);
      expect(ids).not.toContain(SALE_ID);
    });

    it("groups[] has exactly 1 group with sale: null (orphan group)", () => {
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].sale).toBeNull();
    });

    it("the orphan group contains exactly the in-range payment", () => {
      const group = result.groups[0];
      expect(group.payments).toHaveLength(1);
      expect(group.payments[0].id).toBe(PAYMENT_ID);
    });
  });
});
