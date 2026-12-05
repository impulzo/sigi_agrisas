import { ProductPriceRepository } from "../ports/ProductPriceRepository";
import { ProductDosificationRepository } from "../ports/ProductDosificationRepository";
import { BranchCatalogPricingResponse } from "../dto/BranchCatalogPricingResponse";
import { toProductPriceDto } from "../mappers/toProductPriceDto";
import { toProductDosificationDto } from "../mappers/toProductDosificationDto";
import { ProductPriceBranchNotFoundError } from "../../domain/errors/ProductPriceBranchNotFoundError";
import type { PricingSettingsRepository } from "@/modules/settings/application/ports/PricingSettingsRepository";
import { BranchActiveLookup } from "./CreateProductPriceUseCase";

/** Precios y dosificaciones de una sucursal en una sola lectura (sincronización del catálogo offline). */
export class ListBranchCatalogPricingUseCase {
  constructor(
    private readonly priceRepo: ProductPriceRepository,
    private readonly dosificationRepo: ProductDosificationRepository,
    private readonly pricingSettingsRepo: PricingSettingsRepository,
    private readonly branchRepo: BranchActiveLookup
  ) {}

  async execute(branchId: string): Promise<BranchCatalogPricingResponse> {
    const branch = await this.branchRepo.findById(branchId);
    if (!branch) throw new ProductPriceBranchNotFoundError(branchId);

    const [prices, dosifications, pricingSettings] = await Promise.all([
      this.priceRepo.findByBranch(branchId),
      this.dosificationRepo.findAll(),
      this.pricingSettingsRepo.get(),
    ]);

    const defaultByProduct = new Map(prices.filter((p) => p.isDefault).map((p) => [p.productId, p]));

    return {
      prices: prices.map(toProductPriceDto),
      dosifications: dosifications.map((d) =>
        toProductDosificationDto(d, defaultByProduct.get(d.productId), pricingSettings.dosificationSurchargePct)
      ),
    };
  }
}
