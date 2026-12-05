import { NextRequest, NextResponse } from "next/server";

// Mimics unstable_cache: memoizes by key, never stores a result when the callback throws.
const mockStore = new Map<string, unknown>();
jest.mock("next/cache", () => ({
  unstable_cache: jest.fn(
    (cb: () => Promise<unknown>, keyParts: string[]) => async () => {
      const key = keyParts.join("|");
      if (mockStore.has(key)) return mockStore.get(key);
      const value = await cb();
      mockStore.set(key, value);
      return value;
    }
  ),
  revalidateTag: jest.fn(),
}));

jest.mock("@/modules/rbac/infrastructure/http/requirePermission", () => ({
  requirePermission: jest.fn(),
}));
jest.mock("@/modules/payment-methods/infrastructure/di/container", () => ({
  paymentMethodsController: { list: jest.fn(), create: jest.fn() },
}));
jest.mock("@/modules/settings/infrastructure/di/container", () => ({
  settingsController: { getPricing: jest.fn(), updatePricing: jest.fn() },
}));
jest.mock("@/modules/folios/infrastructure/di/container", () => ({
  foliosController: { list: jest.fn(), create: jest.fn() },
}));

import { unstable_cache } from "next/cache";
import { requirePermission } from "@/modules/rbac/infrastructure/http/requirePermission";
import { paymentMethodsController } from "@/modules/payment-methods/infrastructure/di/container";
import { settingsController } from "@/modules/settings/infrastructure/di/container";
import { foliosController } from "@/modules/folios/infrastructure/di/container";
import { cachedJson } from "@/shared/infrastructure/http/cachedJson";
import { GET as getPaymentMethods } from "../../../../../../app/api/v1/admin/payment-methods/route";
import { GET as getPricing } from "../../../../../../app/api/v1/admin/settings/pricing/route";
import { GET as getFolios } from "../../../../../../app/api/v1/admin/folios/route";

const requirePermissionMock = requirePermission as jest.Mock;
const listPaymentMethods = paymentMethodsController.list as jest.Mock;
const getPricingSettings = settingsController.getPricing as jest.Mock;
const listFolios = foliosController.list as jest.Mock;

const req = (path: string) => new NextRequest(`http://localhost${path}`);

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  requirePermissionMock.mockResolvedValue(null);
});

describe("cachedJson", () => {
  it("caches ok responses and serves the second call from cache", async () => {
    const load = jest.fn().mockResolvedValue(NextResponse.json({ items: [1] }));
    const opts = { revalidate: 60, tags: ["t"] };

    const first = await cachedJson(load, ["k"], opts);
    const second = await cachedJson(load, ["k"], opts);

    expect(first.status).toBe(200);
    expect(await second.json()).toEqual({ items: [1] });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("returns the original error response and does not cache it", async () => {
    const load = jest
      .fn()
      .mockResolvedValueOnce(NextResponse.json({ error: "bad" }, { status: 400 }))
      .mockResolvedValueOnce(NextResponse.json({ items: [] }));
    const opts = { revalidate: 60, tags: ["t"] };

    const failed = await cachedJson(load, ["k"], opts);
    expect(failed.status).toBe(400);
    expect(await failed.json()).toEqual({ error: "bad" });

    const ok = await cachedJson(load, ["k"], opts);
    expect(ok.status).toBe(200);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("rethrows unexpected errors", async () => {
    const load = jest.fn().mockRejectedValue(new Error("boom"));
    await expect(cachedJson(load, ["k"], { revalidate: 60, tags: ["t"] })).rejects.toThrow("boom");
  });
});

describe("GET /api/v1/admin/payment-methods", () => {
  it("propagates a 400 from the controller with its body instead of a 500", async () => {
    listPaymentMethods.mockResolvedValue(
      NextResponse.json({ error: "pageSize must be <= 100" }, { status: 400 })
    );

    const res = await getPaymentMethods(req("/api/v1/admin/payment-methods?pageSize=500"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "pageSize must be <= 100" });
    expect(mockStore.size).toBe(0);
  });

  it("does not touch the cache when the permission guard rejects", async () => {
    requirePermissionMock.mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));

    const res = await getPaymentMethods(req("/api/v1/admin/payment-methods"));

    expect(res.status).toBe(403);
    expect(unstable_cache).not.toHaveBeenCalled();
    expect(listPaymentMethods).not.toHaveBeenCalled();
  });

  it("keys the cache by page, pageSize and includeInactive", async () => {
    listPaymentMethods.mockImplementation(async () => NextResponse.json({ items: [] }));

    await getPaymentMethods(req("/api/v1/admin/payment-methods?page=1&pageSize=20"));
    await getPaymentMethods(req("/api/v1/admin/payment-methods?page=1&pageSize=20&includeInactive=true"));

    expect(listPaymentMethods).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/v1/admin/settings/pricing", () => {
  it("returns the controller error unchanged and retries on the next request", async () => {
    getPricingSettings
      .mockResolvedValueOnce(NextResponse.json({ error: "Internal server error" }, { status: 500 }))
      .mockResolvedValueOnce(NextResponse.json({ dosificationSurchargePct: 5 }));

    const failed = await getPricing(req("/api/v1/admin/settings/pricing"));
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "Internal server error" });

    const ok = await getPricing(req("/api/v1/admin/settings/pricing"));
    expect(await ok.json()).toEqual({ dosificationSurchargePct: 5 });
    expect(getPricingSettings).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/v1/admin/folios", () => {
  it("reads straight from the controller without server cache", async () => {
    listFolios
      .mockResolvedValueOnce(NextResponse.json({ items: [{ code: "TK", currentNumber: 10 }] }))
      .mockResolvedValueOnce(NextResponse.json({ items: [{ code: "TK", currentNumber: 11 }] }));

    await getFolios(req("/api/v1/admin/folios?scope=POS"));
    const second = await getFolios(req("/api/v1/admin/folios?scope=POS"));

    expect(await second.json()).toEqual({ items: [{ code: "TK", currentNumber: 11 }] });
    expect(listFolios).toHaveBeenCalledTimes(2);
    expect(unstable_cache).not.toHaveBeenCalled();
  });
});
