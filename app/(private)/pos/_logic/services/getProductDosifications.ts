import { authFetch, NetworkError } from "../../../../_lib/authFetch";
import type { DosificationOptionDto } from "../types/api";
import { isOnline } from "../../../../_lib/offline/connectivity";
import { getProductDosificationsFromCache } from "../../../../_lib/offline/catalogCache";

/**
 * `branchId` es obligatorio: el precio unitario de una dosificación sale del
 * precio default de esa sucursal, y el backend rechaza la consulta sin sucursal.
 * Devuelve sólo las activas: el endpoint (y la caché offline) incluyen las dadas
 * de baja, que la venta rechaza.
 */
const onlyActive = (items: DosificationOptionDto[]) => items.filter((d) => d.isActive);

const activeFromCache = async (productId: string) => onlyActive(await getProductDosificationsFromCache(productId));

export async function getProductDosifications(
  productId: string,
  branchId?: string | null,
  fetchImpl = authFetch,
): Promise<DosificationOptionDto[]> {
  if (!branchId) return [];
  if (!isOnline()) return activeFromCache(productId);

  let res: Response;
  try {
    res = await fetchImpl(`/api/v1/admin/products/${productId}/dosifications?branchId=${branchId}`);
  } catch (err) {
    if (err instanceof NetworkError) return activeFromCache(productId);
    throw new NetworkError();
  }

  if (!res.ok) throw new NetworkError();

  const json = (await res.json()) as { items: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
  const body = Array.isArray(json) ? json : (json as { items: Array<Record<string, unknown>> }).items ?? [];
  return onlyActive(body.map((d) => ({
    id: d.id as string,
    productId: d.productId as string,
    name: d.name as string,
    numParts: d.numParts as number,
    isActive: d.isActive as boolean,
    computedUnitPrice: d.computedUnitPrice as number | null,
    requiresDefaultPrice: d.requiresDefaultPrice as boolean,
  })));
}
