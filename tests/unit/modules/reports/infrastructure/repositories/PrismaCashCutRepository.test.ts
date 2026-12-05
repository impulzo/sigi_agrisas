import type { PrismaClient } from "@prisma/client";
import { PrismaCashCutRepository } from "@/modules/reports/infrastructure/repositories/PrismaCashCutRepository";

const filters = {
  branchId: "b1",
  customerId: null,
  paymentMethodId: null,
  from: new Date("2026-10-01T00:00:00Z"),
  to: new Date("2026-10-31T00:00:00Z"),
};

function fakePrisma(rows: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  return { prisma: { customerPayment: { findMany } } as unknown as PrismaClient, findMany };
}

describe("PrismaCashCutRepository — select estricto", () => {
  it("consulta con select de sólo los campos mapeados, sin include", async () => {
    const { prisma, findMany } = fakePrisma([]);

    await new PrismaCashCutRepository(prisma).findRows(filters);

    const args = findMany.mock.calls[0][0];
    expect(args.include).toBeUndefined();
    expect(args.select).toEqual({
      id: true,
      saleId: true,
      customerId: true,
      folioCode: true,
      amount: true,
      paymentMethodId: true,
      notes: true,
      createdAt: true,
      sale: { select: { folioCode: true, createdAt: true, taxTotal: true, subtotal: true, total: true } },
      customer: { select: { code: true, name: true } },
      paymentMethod: { select: { code: true, name: true } },
    });
  });

  it("conserva el where: completed, con venta, sucursal y fin de día", async () => {
    const { prisma, findMany } = fakePrisma([]);

    await new PrismaCashCutRepository(prisma).findRows(filters);

    const { where } = findMany.mock.calls[0][0];
    expect(where.status).toBe("completed");
    expect(where.saleId).toEqual({ not: null });
    expect(where.branchId).toBe("b1");
    expect(where.createdAt.lte.toISOString()).toBe("2026-10-31T23:59:59.999Z");
  });

  it("mapea la fila a CashCutRawRow igual que antes", async () => {
    const collectedAt = new Date("2026-10-10T15:00:00Z");
    const facturaDate = new Date("2026-10-01T12:00:00Z");
    const { prisma } = fakePrisma([
      {
        id: "p1",
        saleId: "s1",
        customerId: "c1",
        folioCode: "RB-",
        amount: "100.0000",
        paymentMethodId: "pm1",
        notes: "ref-1",
        createdAt: collectedAt,
        sale: { folioCode: "TK-", createdAt: facturaDate, taxTotal: "16.0000", subtotal: "100.0000", total: "116.0000" },
        customer: { code: "CLI001", name: "Cliente Uno" },
        paymentMethod: { code: "EFECTIVO", name: "Efectivo" },
      },
    ]);

    const rows = await new PrismaCashCutRepository(prisma).findRows(filters);

    expect(rows).toEqual([
      {
        paymentId: "p1",
        saleId: "s1",
        customerId: "c1",
        customerCode: "CLI001",
        docto: "RB-",
        factura: "TK-",
        customerName: "Cliente Uno",
        facturaDate,
        amount: 100,
        paymentMethodId: "pm1",
        paymentMethodCode: "EFECTIVO",
        paymentMethodName: "Efectivo",
        reference: "ref-1",
        collectedAt,
        saleTaxTotal: 16,
        saleSubtotal: 100,
        saleTotal: 116,
      },
    ]);
  });

  it("rango sin abonos devuelve lista vacía", async () => {
    const { prisma } = fakePrisma([]);
    await expect(new PrismaCashCutRepository(prisma).findRows(filters)).resolves.toEqual([]);
  });
});
