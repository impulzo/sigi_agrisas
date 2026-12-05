import { revalidateTag } from "next/cache";
import { NextRequest } from "next/server";
import { requirePermission } from "@/modules/rbac/infrastructure/http/requirePermission";
import { cachedJson } from "@/shared/infrastructure/http/cachedJson";
import { paymentMethodsController } from "@/modules/payment-methods/infrastructure/di/container";

export async function GET(req: NextRequest) {
  const guard = await requirePermission(req, "payment_methods:read");
  if (guard) return guard;

  const url = new URL(req.url);
  const page = url.searchParams.get("page") ?? "1";
  const pageSize = url.searchParams.get("pageSize") ?? "20";
  const includeInactive = url.searchParams.get("includeInactive") ?? "false";

  return cachedJson(
    () => paymentMethodsController.list(req),
    ["payment-methods", page, pageSize, includeInactive],
    { revalidate: 60, tags: ["payment-methods"] }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requirePermission(req, "payment_methods:write");
  if (guard) return guard;
  const result = await paymentMethodsController.create(req);
  if (result.ok) revalidateTag("payment-methods");
  return result;
}
