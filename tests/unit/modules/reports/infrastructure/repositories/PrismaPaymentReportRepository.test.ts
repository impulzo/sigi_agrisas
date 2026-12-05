import type { PrismaClient } from "@prisma/client";
import { PrismaPaymentReportRepository } from "@/modules/reports/infrastructure/repositories/PrismaPaymentReportRepository";

function fakePrisma(rows: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  return { prisma: { customerPayment: { findMany } } as unknown as PrismaClient, findMany };
}

const paymentDate = new Date("2026-10-10T23:30:00Z");

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "p1",
  folioCode: "RB-",
  folioNumber: 7,
  saleId: "s1",
  customerId: "c1",
  branchId: "b1",
  amount: "100.0000",
  createdAt: paymentDate,
  status: "completed",
  userId: "u1",
  cancelledAt: null,
  cancellationReason: null,
  sale: { folioCode: "TK-", folioNumber: 42 },
  customer: { code: "CLI001", name: "Cliente Uno" },
  branch: { code: "MATRIZ" },
  user: { email: "cajero@example.com" },
  ...overrides,
});

describe("PrismaPaymentReportRepository — select estricto", () => {
  it("consulta con select de sólo los campos mapeados, sin include", async () => {
    const { prisma, findMany } = fakePrisma([]);

    await new PrismaPaymentReportRepository(prisma).findPayments({ branchId: "b1" });

    const args = findMany.mock.calls[0][0];
    expect(args.include).toBeUndefined();
    expect(args.select).toEqual({
      id: true,
      folioCode: true,
      folioNumber: true,
      saleId: true,
      customerId: true,
      branchId: true,
      amount: true,
      createdAt: true,
      status: true,
      userId: true,
      cancelledAt: true,
      cancellationReason: true,
      sale: { select: { folioCode: true, folioNumber: true } },
      customer: { select: { code: true, name: true } },
      branch: { select: { code: true } },
      user: { select: { email: true } },
    });
    expect(args.where.branchId).toBe("b1");
  });

  it("endDate cubre el día completo", async () => {
    const { prisma, findMany } = fakePrisma([]);

    await new PrismaPaymentReportRepository(prisma).findPayments({ endDate: new Date("2026-10-10T00:00:00Z") });

    expect(findMany.mock.calls[0][0].where.createdAt.lte.toISOString()).toBe("2026-10-10T23:59:59.999Z");
  });

  it("mapea la fila igual que antes", async () => {
    const { prisma } = fakePrisma([row()]);

    const [mapped] = await new PrismaPaymentReportRepository(prisma).findPayments({});

    expect(mapped).toEqual({
      paymentId: "p1",
      folioNumber: "RB--7",
      saleId: "s1",
      saleFolioNumber: "TK--42",
      customerId: "c1",
      customerCode: "CLI001",
      customerName: "Cliente Uno",
      branchId: "b1",
      branchCode: "MATRIZ",
      amount: "100.0000",
      paymentDate,
      status: "completed",
      registeredBy: "u1",
      registeredByEmail: "cajero@example.com",
      cancelledAt: null,
      cancellationReason: null,
    });
  });

  it("pago sin venta devuelve saleFolioNumber null", async () => {
    const { prisma } = fakePrisma([row({ saleId: null, sale: null })]);

    const [mapped] = await new PrismaPaymentReportRepository(prisma).findPayments({});

    expect(mapped.saleFolioNumber).toBeNull();
  });

  it("pago cancelado conserva fecha y motivo de cancelación", async () => {
    const cancelledAt = new Date("2026-10-11T10:00:00Z");
    const { prisma } = fakePrisma([row({ status: "cancelled", cancelledAt, cancellationReason: "Error de captura" })]);

    const [mapped] = await new PrismaPaymentReportRepository(prisma).findPayments({});

    expect(mapped.cancelledAt).toEqual(cancelledAt);
    expect(mapped.cancellationReason).toBe("Error de captura");
  });
});
