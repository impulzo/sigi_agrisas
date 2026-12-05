import { ProductDosificationDto } from "./ProductDosificationDto";
import { ProductPriceDto } from "./ProductPriceDto";

export interface BranchCatalogPricingResponse {
  prices: ProductPriceDto[];
  dosifications: ProductDosificationDto[];
}
