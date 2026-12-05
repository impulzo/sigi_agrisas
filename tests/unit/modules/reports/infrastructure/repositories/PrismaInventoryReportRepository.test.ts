import type { PrismaClient } from "@prisma/client";
import { PrismaInventoryReportRepository } from "@/modules/reports/infrastructure/repositories/PrismaInventoryReportRepository";

function fakePrisma(rows: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  const prisma = {
    branchInventory: { findMany },
    satUnitOfMeasure: { findMany: jest.fn().mockResolvedValue([{ code: "H87", description: "Pieza" }]) },
  };
  return { prisma: prisma as unknown as PrismaClient, findMany };
}

const row = (overrides: Record<string, unknown> = {}) => ({
  branchId: "b1",
  productId: "p1",
  quantity: "12.5000",
  reservedQuantity: "0.0000",
  reorderPoint: "3.0000",
  product: {
    code: "P001",
    name: "Producto",
    unit: "H87",
    departmentId: "d1",
    department: { code: "AGRO", name: "Agroquímicos" },
  },
  branch: { code: "MATRIZ", name: "Matriz", isHeadquarters: true },
  ...overrides,
});

describe("PrismaInventoryReportRepository — select estricto", () => {
  it("consulta con select de sólo los campos mapeados, sin include, y conserva el orden", async () => {
    const { prisma, findMany } = fakePrisma([]);

    await new PrismaInventoryReportRepository(prisma).findStockGrouped({ branchId: "b1", includeZeroStock: true });

    const args = findMany.mock.calls[0][0];
    expect(args.include).toBeUndefined();
    expect(args.select).toEqual({
      branchId: true,
      productId: true,
      quantity: true,
      reservedQuantity: true,
      reorderPoint: true,
      product: {
        select: {
          code: true,
          name: true,
          unit: true,
          departmentId: true,
          department: { select: { code: true, name: true } },
        },
      },
      branch: { select: { code: true, name: true, isHeadquarters: true } },
    });
    expect(args.where).toEqual({ branchId: "b1" });
    expect(args.orderBy).toEqual([
      { branch: { name: "asc" } },
      { product: { department: { name: "asc" } } },
      { product: { name: "asc" } },
    ]);
  });

  it("mapea la fila conservando la cantidad decimal y la descripción de unidad", async () => {
    const { prisma } = fakePrisma([row()]);

    const [mapped] = await new PrismaInventoryReportRepository(prisma).findStockGrouped({ includeZeroStock: true });

    expect(mapped).toEqual({
      branchId: "b1",
      branchCode: "MATRIZ",
      branchName: "Matriz",
      isHeadquarters: true,
      departmentId: "d1",
      departmentCode: "AGRO",
      departmentName: "Agroquímicos",
      productId: "p1",
      code: "P001",
      name: "Producto",
      unit: "H87",
      unitDescription: "Pieza",
      quantity: "12.5000",
      reservedQuantity: "0.0000",
      reorderPoint: "3.0000",
    });
  });

  it("producto sin departamento deja código y nombre vacíos", async () => {
    const { prisma } = fakePrisma([
      row({ product: { code: "P002", name: "Sin depto", unit: "H87", departmentId: null, department: null } }),
    ]);

    const [mapped] = await new PrismaInventoryReportRepository(prisma).findStockGrouped({ includeZeroStock: true });

    expect(mapped.departmentCode).toBe("");
    expect(mapped.departmentName).toBe("");
  });
});
