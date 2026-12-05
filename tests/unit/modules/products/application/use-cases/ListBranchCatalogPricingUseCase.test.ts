import { InMemoryProductRepository } from "@/modules/products/infrastructure/repositories/InMemoryProductRepository";
import { InMemoryProductPriceRepository } from "@/modules/products/infrastructure/repositories/InMemoryProductPriceRepository";
import { InMemoryProductDosificationRepository } from "@/modules/products/infrastructure/repositories/InMemoryProductDosificationRepository";
import { ListBranchCatalogPricingUseCase } from "@/modules/products/application/use-cases/ListBranchCatalogPricingUseCase";
import { ListProductPricesUseCase } from "@/modules/products/application/use-cases/ListProductPricesUseCase";
import { ListProductDosificationsUseCase } from "@/modules/products/application/use-cases/ListProductDosificationsUseCase";
import { ProductPriceBranchNotFoundError } from "@/modules/products/domain/errors/ProductPriceBranchNotFoundError";
import type { PricingSettingsRepository } from "@/modules/settings/application/ports/PricingSettingsRepository";

const DEPT = "11111111-1111-1111-1111-111111111111";
const BRANCH_A = "22222222-2222-2222-2222-222222222222";
const BRANCH_B = "33333333-3333-3333-3333-333333333333";
const UNKNOWN = "44444444-4444-4444-4444-444444444444";

const branches = { findById: async (id: string) => (id === BRANCH_A || id === BRANCH_B ? { isActive: true } : null) };
const settings = { get: async () => ({ dosificationSurchargePct: 7 }) } as unknown as PricingSettingsRepository;

async function makeSut() {
  const productRepo = new InMemoryProductRepository();
  const priceRepo = new InMemoryProductPriceRepository();
  const dosRepo = new InMemoryProductDosificationRepository();

  const { product: withDefault } = await productRepo.create({ code: "P1", name: "Uno", unit: "kg", departmentId: DEPT });
  const { product: withoutDefault } = await productRepo.create({ code: "P2", name: "Dos", unit: "kg", departmentId: DEPT });

  await priceRepo.create({ productId: withDefault.id, branchId: BRANCH_A, name: "Publico", price: 100, minQuantity: 1, isDefault: true });
  await priceRepo.create({ productId: withDefault.id, branchId: BRANCH_A, name: "Mayoreo", price: 90, minQuantity: 5, isDefault: false });
  await priceRepo.create({ productId: withDefault.id, branchId: BRANCH_B, name: "Publico", price: 500, minQuantity: 1, isDefault: true });
  await priceRepo.create({ productId: withoutDefault.id, branchId: BRANCH_B, name: "Publico", price: 40, minQuantity: 1, isDefault: true });
  await dosRepo.create({ productId: withDefault.id, name: "Cuarto", numParts: 4, isActive: true });
  await dosRepo.create({ productId: withoutDefault.id, name: "Mitad", numParts: 2, isActive: true });

  return {
    productIds: [withDefault.id, withoutDefault.id],
    withoutDefaultId: withoutDefault.id,
    bulk: new ListBranchCatalogPricingUseCase(priceRepo, dosRepo, settings, branches),
    prices: new ListProductPricesUseCase(productRepo, priceRepo, branches),
    dosifications: new ListProductDosificationsUseCase(productRepo, priceRepo, dosRepo, settings),
  };
}

describe("ListBranchCatalogPricingUseCase", () => {
  it("devuelve por producto lo mismo que los use cases por producto", async () => {
    const sut = await makeSut();
    const result = await sut.bulk.execute(BRANCH_A);

    for (const id of sut.productIds) {
      expect(result.prices.filter((p) => p.productId === id)).toEqual((await sut.prices.execute(id, BRANCH_A)).items);
      expect(result.dosifications.filter((d) => d.productId === id)).toEqual((await sut.dosifications.execute(id, BRANCH_A)).items);
    }
    expect(result.prices.every((p) => p.branchId === BRANCH_A)).toBe(true);
  });

  it("sin precio default en la sucursal: computedUnitPrice null", async () => {
    const sut = await makeSut();
    const result = await sut.bulk.execute(BRANCH_A);
    const dos = result.dosifications.find((d) => d.productId === sut.withoutDefaultId);

    expect(dos).toMatchObject({ computedUnitPrice: null, requiresDefaultPrice: true });
  });

  it("sucursal inexistente lanza ProductPriceBranchNotFoundError", async () => {
    const sut = await makeSut();
    await expect(sut.bulk.execute(UNKNOWN)).rejects.toThrow(ProductPriceBranchNotFoundError);
  });
});
