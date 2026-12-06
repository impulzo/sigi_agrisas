import { authFetch, NetworkError } from "../../../../../_lib/authFetch";
import { buildKardexParams } from "./getKardex";
import { ReportTooLargeError, type ReportTooLargeBody } from "../../../../../_lib/reportTooLarge";
import type { KardexFilters } from "../types/domain";

export async function downloadKardexXlsx(filters: KardexFilters, fetchImpl = authFetch): Promise<Blob> {
  const params = buildKardexParams(filters);
  params.set("format", "xlsx");

  let res: Response;
  try {
    res = await fetchImpl(`/api/v1/admin/inventory/kardex?${params.toString()}`);
  } catch {
    throw new NetworkError();
  }
  if (res.status === 409) {
    const data = (await res.json()) as ReportTooLargeBody;
    if (data.error === "ReportTooLarge") throw new ReportTooLargeError(data);
  }
  if (!res.ok) throw new NetworkError();
  return res.blob();
}
