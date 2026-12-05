import { NextResponse } from "next/server";

export type ExportFormat = "pdf" | "xlsx";
export type ReportFormat = ExportFormat | "json";

export const XLSX_ROW_LIMIT = 10_000;

const PDF_ROW_LIMIT_DEFAULT = 2_000;
const PDF_ROW_LIMIT_MIN = 100;

export function resolvePdfRowLimit(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return PDF_ROW_LIMIT_DEFAULT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return PDF_ROW_LIMIT_DEFAULT;
  return Math.min(Math.max(parsed, PDF_ROW_LIMIT_MIN), XLSX_ROW_LIMIT);
}

export const PDF_ROW_LIMIT = resolvePdfRowLimit(process.env.REPORT_PDF_ROW_LIMIT);

export function exportRowLimit(format: ReportFormat): number {
  return format === "pdf" ? PDF_ROW_LIMIT : XLSX_ROW_LIMIT;
}

export function reportTooLargeResponse(
  format: ReportFormat,
  total: number,
  extra: Record<string, unknown> = {}
): NextResponse {
  const body: Record<string, unknown> = {
    error: "ReportTooLarge",
    limit: exportRowLimit(format),
    format,
    ...extra,
  };
  if (format === "pdf" && total <= XLSX_ROW_LIMIT) body.suggestion = "xlsx";
  return NextResponse.json(body, { status: 409 });
}
