/**
 * Equivalence test: openingBalance from InMemoryAccountStatementRepository.ledger()
 * must equal the runningBalance of the last movement produced by AccountLedgerBuilder.build()
 * when given all movements strictly BEFORE the `from` date.
 *
 * This validates that the in-memory aggregation (pure JS) is equivalent to the
 * SQL-based aggregation in PrismaAccountStatementRepository.ledger().
 */

import { AccountLedgerBuilder } from "@/modules/reports/domain/services/AccountLedgerBuilder";
import { RawAccountMovement } from "@/modules/reports/domain/value-objects/AccountMovement";
import {
  InMemoryAccountStatementRepository,
  InMemoryStatementCustomer,
  InMemoryStatementMovement,
} from "@/modules/reports/infrastructure/repositories/InMemoryAccountStatementRepository";

// ─── Fixtures ───────────────────────────────────────────────────────────────

const CUSTOMER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const BRANCH_ID = "b1";

function makeCust(over: Partial<InMemoryStatementCustomer> = {}): InMemoryStatementCustomer {
  return {
    id: CUSTOMER_ID,
    code: "C001",
    name: "Agricola Test",
    currentBalance: 0,
    creditLimit: 5000,
    initialBalance: 0,
    ...over,
  };
}

function makeSale(
  id: string,
  amount: number,
  date: Date,
  over: Partial<InMemoryStatementMovement> = {}
): InMemoryStatementMovement {
  return {
    id,
    customerId: CUSTOMER_ID,
    kind: "sale",
    isCredit: true,
    status: "completed",
    amount,
    date,
    folioCode: "TK",
    folioNumber: parseInt(id.replace(/\D/g, "") || "1", 10),
    branchId: BRANCH_ID,
    dueDate: null,
    reference: null,
    paymentMethodCode: "CR",
    paymentStatus: "pending",
    saleId: null,
    ...over,
  };
}

function makePayment(
  id: string,
  amount: number,
  date: Date,
  over: Partial<InMemoryStatementMovement> = {}
): InMemoryStatementMovement {
  return {
    id,
    customerId: CUSTOMER_ID,
    kind: "payment",
    isCredit: false,
    status: "completed",
    amount,
    date,
    folioCode: "RB",
    folioNumber: parseInt(id.replace(/\D/g, "") || "1", 10),
    branchId: BRANCH_ID,
    dueDate: null,
    reference: null,
    paymentMethodCode: "TR",
    paymentStatus: null,
    saleId: null,
    ...over,
  };
}

/** Strips `customerId` from InMemoryStatementMovement for use with AccountLedgerBuilder. */
function toRaw(m: InMemoryStatementMovement): RawAccountMovement {
  const { customerId: _omit, ...rest } = m;
  return rest;
}

/** Helper: computes the openingBalance expectation using AccountLedgerBuilder over movements before `from`. */
function expectedOpeningBalance(
  movements: InMemoryStatementMovement[],
  from: Date,
  initialBalance: number
): number {
  const beforeFrom = movements
    .filter((m) => m.customerId === CUSTOMER_ID)
    .filter((m) => m.date < from)
    .map(toRaw);

  const built = AccountLedgerBuilder.build(beforeFrom, initialBalance);
  return built.length > 0 ? built[built.length - 1].runningBalance : initialBalance;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("openingBalance equivalence: InMemoryRepo.ledger() vs AccountLedgerBuilder", () => {
  const FROM = new Date("2026-07-01T00:00:00Z");

  /**
   * Scenario A — initialBalance = 0, typical credit history.
   *
   * Before `from`:
   *   sale s1  +300  (2026-05-01) → running 300
   *   sale s2  +200  (2026-05-15) → running 500
   *   pay  p1  -120  (2026-06-10) → running 380
   *   pay  p2  -80   (2026-06-20) → running 300
   *
   * After `from` (must NOT affect openingBalance):
   *   sale s3  +150  (2026-07-10)
   *   pay  p3  -50   (2026-08-01)
   */
  describe("Scenario A — initialBalance=0, mixed pre- and post-from movements", () => {
    const movements: InMemoryStatementMovement[] = [
      makeSale("s1", 300, new Date("2026-05-01T10:00:00Z")),
      makeSale("s2", 200, new Date("2026-05-15T10:00:00Z")),
      makePayment("p1", 120, new Date("2026-06-10T10:00:00Z"), { saleId: "s1" }),
      makePayment("p2", 80, new Date("2026-06-20T10:00:00Z"), { saleId: "s2" }),
      makeSale("s3", 150, new Date("2026-07-10T10:00:00Z")),
      makePayment("p3", 50, new Date("2026-08-01T10:00:00Z"), { saleId: "s3" }),
    ];

    it("repo.ledger openingBalance equals AccountLedgerBuilder over pre-from movements", async () => {
      const repo = new InMemoryAccountStatementRepository([makeCust()], movements);
      const result = await repo.ledger(CUSTOMER_ID, { from: FROM, to: null, branchId: null });

      expect(result).not.toBeNull();
      const actual = result!.openingBalance;
      const expected = expectedOpeningBalance(movements, FROM, 0);

      // expected = 300 + 200 - 120 - 80 = 300
      expect(expected).toBe(300);
      expect(actual).toBe(expected);
    });

    it("movements returned are only within the from range (post-from)", async () => {
      const repo = new InMemoryAccountStatementRepository([makeCust()], movements);
      const result = await repo.ledger(CUSTOMER_ID, { from: FROM, to: null, branchId: null });

      const ids = result!.movements.map((m) => m.id).sort();
      expect(ids).toEqual(["p3", "s3"]);
    });
  });

  /**
   * Scenario B — initialBalance > 0 (non-zero base).
   *
   * initialBalance = 500 (customer started with existing debt).
   *
   * Before `from`:
   *   pay p1 -200 (2026-04-01) → running 300
   *   sale s1 +100 (2026-06-15) → running 400
   *
   * After `from`:
   *   pay p2 -150 (2026-07-20)
   */
  describe("Scenario B — initialBalance=500, non-zero base", () => {
    const INITIAL_BALANCE = 500;
    const movements: InMemoryStatementMovement[] = [
      makePayment("p1", 200, new Date("2026-04-01T10:00:00Z")),
      makeSale("s1", 100, new Date("2026-06-15T10:00:00Z")),
      makePayment("p2", 150, new Date("2026-07-20T10:00:00Z"), { saleId: "s1" }),
    ];

    it("repo.ledger openingBalance equals AccountLedgerBuilder over pre-from movements with initialBalance=500", async () => {
      const repo = new InMemoryAccountStatementRepository(
        [makeCust({ initialBalance: INITIAL_BALANCE, currentBalance: INITIAL_BALANCE - 200 + 100 - 150 })],
        movements
      );
      const result = await repo.ledger(CUSTOMER_ID, { from: FROM, to: null, branchId: null });

      expect(result).not.toBeNull();
      const actual = result!.openingBalance;
      const expected = expectedOpeningBalance(movements, FROM, INITIAL_BALANCE);

      // expected = 500 - 200 + 100 = 400
      expect(expected).toBe(400);
      expect(actual).toBe(expected);
    });
  });

  /**
   * Scenario C — no `from` filter.
   * openingBalance must equal customer.initialBalance (not accumulated from movements).
   */
  describe("Scenario C — no from filter", () => {
    const movements: InMemoryStatementMovement[] = [
      makeSale("s1", 300, new Date("2026-05-01T10:00:00Z")),
      makePayment("p1", 100, new Date("2026-06-01T10:00:00Z"), { saleId: "s1" }),
    ];

    it("openingBalance equals initialBalance when no from is provided (initialBalance=0)", async () => {
      const repo = new InMemoryAccountStatementRepository([makeCust()], movements);
      const result = await repo.ledger(CUSTOMER_ID, { from: null, to: null, branchId: null });

      expect(result).not.toBeNull();
      expect(result!.openingBalance).toBe(0);
    });

    it("openingBalance equals initialBalance when no from is provided (initialBalance=250)", async () => {
      const repo = new InMemoryAccountStatementRepository(
        [makeCust({ initialBalance: 250, currentBalance: 250 + 300 - 100 })],
        movements
      );
      const result = await repo.ledger(CUSTOMER_ID, { from: null, to: null, branchId: null });

      expect(result).not.toBeNull();
      expect(result!.openingBalance).toBe(250);
    });
  });

  /**
   * Scenario D — cancelled movements before `from` must NOT contribute to openingBalance.
   * A cancelled credit sale and a cancelled payment are excluded from the aggregation.
   */
  describe("Scenario D — cancelled movements before from are excluded", () => {
    const movements: InMemoryStatementMovement[] = [
      makeSale("s1", 400, new Date("2026-05-01T10:00:00Z")),
      makeSale("s2", 100, new Date("2026-05-20T10:00:00Z"), { status: "cancelled" }),
      makePayment("p1", 150, new Date("2026-06-01T10:00:00Z"), { saleId: "s1" }),
      makePayment("p2", 50, new Date("2026-06-10T10:00:00Z"), { status: "cancelled", saleId: "s1" }),
      makeSale("s3", 200, new Date("2026-07-05T10:00:00Z")),
    ];

    it("cancelled sale/payment before from do not contribute to openingBalance", async () => {
      const repo = new InMemoryAccountStatementRepository([makeCust()], movements);
      const result = await repo.ledger(CUSTOMER_ID, { from: FROM, to: null, branchId: null });

      expect(result).not.toBeNull();
      const actual = result!.openingBalance;
      const expected = expectedOpeningBalance(movements, FROM, 0);

      // s1 active +400, s2 cancelled =0, p1 completed -150, p2 cancelled =0 → 250
      expect(expected).toBe(250);
      expect(actual).toBe(expected);
    });
  });

  /**
   * Scenario E — no movements before `from`.
   * openingBalance must equal initialBalance (default 0 when not set).
   */
  describe("Scenario E — no movements before from", () => {
    const movements: InMemoryStatementMovement[] = [
      makeSale("s1", 500, new Date("2026-07-05T10:00:00Z")),
    ];

    it("openingBalance equals initialBalance when all movements are after from", async () => {
      const repo = new InMemoryAccountStatementRepository([makeCust()], movements);
      const result = await repo.ledger(CUSTOMER_ID, { from: FROM, to: null, branchId: null });

      expect(result).not.toBeNull();
      expect(result!.openingBalance).toBe(0);

      const expected = expectedOpeningBalance(movements, FROM, 0);
      expect(expected).toBe(0);
      expect(result!.openingBalance).toBe(expected);
    });
  });
});
