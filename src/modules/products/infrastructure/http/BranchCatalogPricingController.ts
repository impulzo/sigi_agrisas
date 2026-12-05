import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ListBranchCatalogPricingUseCase } from "../../application/use-cases/ListBranchCatalogPricingUseCase";
import { ProductPriceBranchNotFoundError } from "../../domain/errors/ProductPriceBranchNotFoundError";
import { enforceBranchScope } from "@/modules/rbac/infrastructure/http/enforceBranchScope";
import { AuthorizationService } from "@/modules/rbac/application/ports/AuthorizationService";

const branchIdSchema = z.string().uuid("Invalid branchId");

export class BranchCatalogPricingController {
  constructor(
    private readonly listUseCase: ListBranchCatalogPricingUseCase,
    private readonly authz?: AuthorizationService
  ) {}

  async get(req: NextRequest, branchId: string): Promise<NextResponse> {
    const parsed = branchIdSchema.safeParse(branchId);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0].message }, { status: 400 });
    }
    const denied = await enforceBranchScope(req, parsed.data, this.authz);
    if (denied) return denied;
    try {
      return NextResponse.json(await this.listUseCase.execute(parsed.data));
    } catch (err) {
      if (err instanceof ProductPriceBranchNotFoundError) {
        return NextResponse.json({ error: "Branch not found" }, { status: 404 });
      }
      throw err;
    }
  }
}
