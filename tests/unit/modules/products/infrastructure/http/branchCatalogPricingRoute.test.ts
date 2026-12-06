import { NextRequest, NextResponse } from "next/server";

jest.mock("@/modules/rbac/infrastructure/http/requirePermission", () => ({
  requirePermission: jest.fn(),
}));
jest.mock("@/modules/products/infrastructure/di/container", () => ({
  branchCatalogPricingController: { get: jest.fn() },
}));

import { requirePermission } from "@/modules/rbac/infrastructure/http/requirePermission";
import { branchCatalogPricingController } from "@/modules/products/infrastructure/di/container";
import { GET } from "../../../../../../app/api/v1/admin/branches/[id]/catalog-pricing/route";

const requirePermissionMock = requirePermission as jest.Mock;
const getPricing = branchCatalogPricingController.get as jest.Mock;
const request = () => new NextRequest("http://localhost/api/v1/admin/branches/b1/catalog-pricing");

describe("GET /branches/[id]/catalog-pricing — permiso", () => {
  beforeEach(() => jest.clearAllMocks());

  it("exige products:read y no llega al controller si se deniega", async () => {
    requirePermissionMock.mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));

    const res = await GET(request(), { params: { id: "b1" } });

    expect(res.status).toBe(403);
    expect(requirePermissionMock).toHaveBeenCalledWith(expect.anything(), "products:read");
    expect(getPricing).not.toHaveBeenCalled();
  });

  it("con permiso delega en el controller con el id de la sucursal", async () => {
    requirePermissionMock.mockResolvedValue(null);
    getPricing.mockResolvedValue(NextResponse.json({ prices: [], dosifications: [] }));

    const res = await GET(request(), { params: { id: "b1" } });

    expect(res.status).toBe(200);
    expect(getPricing).toHaveBeenCalledWith(expect.anything(), "b1");
  });
});
