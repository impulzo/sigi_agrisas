import { NextRequest } from "next/server";
import { requirePermission } from "@/modules/rbac/infrastructure/http/requirePermission";
import { branchCatalogPricingController } from "@/modules/products/infrastructure/di/container";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requirePermission(req, "products:read");
  if (guard) return guard;
  return branchCatalogPricingController.get(req, params.id);
}
