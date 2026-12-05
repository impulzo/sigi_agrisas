export interface ReportTooLargeBody {
  error?: string;
  limit?: number;
  format?: "pdf" | "xlsx" | "json";
  suggestion?: "xlsx";
}

export class ReportTooLargeError extends Error {
  readonly limit?: number;
  readonly suggestion?: "xlsx";

  constructor(body: ReportTooLargeBody = {}) {
    super(formatReportTooLargeMessage(body));
    this.name = "ReportTooLargeError";
    this.limit = typeof body.limit === "number" ? body.limit : undefined;
    this.suggestion = body.suggestion === "xlsx" ? "xlsx" : undefined;
  }
}

export function formatReportTooLargeMessage(body: ReportTooLargeBody): string {
  const limit = typeof body.limit === "number" ? body.limit.toLocaleString("es-MX") : null;
  const subject = limit ? `El conjunto de datos supera ${limit} registros` : "El conjunto de datos supera el límite de exportación";
  const scoped = limit && body.format === "pdf" ? `${subject} para PDF.` : `${subject}.`;
  return body.suggestion === "xlsx" ? `${scoped} Descarga en Excel o aplica más filtros.` : `${scoped} Aplica más filtros.`;
}
