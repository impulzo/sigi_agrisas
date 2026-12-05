import type { PrismaClient } from "@prisma/client";
import { PrismaDepartmentPriceListRepository } from "@/modules/reports/infrastructure/repositories/PrismaDepartmentPriceListRepository";

function fakePrisma(hqId: string | null) {
  const queryRaw = jest.fn().mockResolvedValue([]);
  const prisma = {
    branch: { findFirst: jest.fn().mockResolvedValue(hqId ? { id: hqId } : null) },
    product: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: queryRaw,
  };
  return { prisma: prisma as unknown as PrismaClient, queryRaw };
}

describe("PrismaDepartmentPriceListRepository — stock no se mezcla entre sucursales", () => {
  it("sin branchId cae al fallback de sucursal matriz, no suma todas las sucursales", async () => {
    const { prisma, queryRaw } = fakePrisma("hq-branch-id");

    await new PrismaDepartmentPriceListRepository(prisma).findRows({
      branchId: null,
      departmentId: null,
    });

    const fragment = queryRaw.mock.calls[0][1] as { sql: string; values: unknown[] };
    expect(fragment.sql).toBe("branch_id = ?");
    expect(fragment.values).toEqual(["hq-branch-id"]);
  });

  it("sin branchId y sin sucursal matriz configurada, no suma todas las sucursales (fallback a ninguna fila, como ya hacen los precios)", async () => {
    const { prisma, queryRaw } = fakePrisma(null);

    await new PrismaDepartmentPriceListRepository(prisma).findRows({
      branchId: null,
      departmentId: null,
    });

    const fragment = queryRaw.mock.calls[0][1] as { sql: string; values: unknown[] };
    expect(fragment.sql).toBe("FALSE");
  });

  it("con branchId explícito, filtra exactamente por esa sucursal (sin regresión)", async () => {
    const { prisma, queryRaw } = fakePrisma("hq-branch-id");

    await new PrismaDepartmentPriceListRepository(prisma).findRows({
      branchId: "b2",
      departmentId: null,
    });

    const fragment = queryRaw.mock.calls[0][1] as { sql: string; values: unknown[] };
    expect(fragment.sql).toBe("branch_id = ?");
    expect(fragment.values).toEqual(["b2"]);
  });
});

describe("PrismaDepartmentPriceListRepository — select estricto", () => {
  it("consulta productos con select, sin include, y precios acotados a la sucursal resuelta", async () => {
    const { prisma } = fakePrisma("hq-branch-id");

    await new PrismaDepartmentPriceListRepository(prisma).findRows({ branchId: "b2", departmentId: null });

    const args = (prisma.product.findMany as jest.Mock).mock.calls[0][0];
    expect(args.include).toBeUndefined();
    expect(args.select).toEqual({
      id: true,
      code: true,
      name: true,
      unit: true,
      departmentId: true,
      ivaRate: true,
      iepsRate: true,
      acquisitionPrice: true,
      department: { select: { code: true, name: true } },
      prices: {
        where: { branchId: "b2" },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
        select: { id: true, name: true, price: true, minQuantity: true, discountPct: true, isDefault: true },
      },
    });
  });

  it("sin sucursal pedida ni matriz, no trae precios de ninguna sucursal", async () => {
    const { prisma } = fakePrisma(null);

    await new PrismaDepartmentPriceListRepository(prisma).findRows({ branchId: null, departmentId: null });

    const args = (prisma.product.findMany as jest.Mock).mock.calls[0][0];
    expect(args.select.prices.where).toEqual({ id: { in: [] } });
  });

  it("producto sin precios produce una sola fila sin precio", async () => {
    const { prisma } = fakePrisma("hq-branch-id");
    (prisma.product.findMany as jest.Mock).mockResolvedValue([
      {
        id: "p1",
        code: "P001",
        name: "Producto",
        unit: "H87",
        departmentId: "d1",
        ivaRate: null,
        iepsRate: null,
        acquisitionPrice: null,
        department: { code: "AGRO", name: "Agroquímicos" },
        prices: [],
      },
    ]);
    (prisma as unknown as { satUnitOfMeasure: unknown }).satUnitOfMeasure = {
      findMany: jest.fn().mockResolvedValue([]),
    };

    const rows = await new PrismaDepartmentPriceListRepository(prisma).findRows({ branchId: null, departmentId: null });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ productId: "p1", priceId: null, price: null, minQuantity: 1, isDefault: false });
  });
});
