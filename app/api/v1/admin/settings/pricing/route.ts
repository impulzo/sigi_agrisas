import { revalidateTag } from "next/cache";
import { NextRequest } from "next/server";
import { requirePermission } from "@/modules/rbac/infrastructure/http/requirePermission";
import { cachedJson } from "@/shared/infrastructure/http/cachedJson";
import { settingsController } from "@/modules/settings/infrastructure/di/container";

export async function GET(req: NextRequest) {
  const guard = await requirePermission(req, "settings:read");
  if (guard) return guard;

  return cachedJson(() => settingsController.getPricing(), ["pricing-settings"], {
    revalidate: 60,
    tags: ["pricing-settings"],
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await requirePermission(req, "settings:write");
  if (guard) return guard;
  const result = await settingsController.updatePricing(req);
  if (result.ok) revalidateTag("pricing-settings");
  return result;
}
