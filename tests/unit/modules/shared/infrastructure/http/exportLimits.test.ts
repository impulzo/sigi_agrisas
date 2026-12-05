import {
  XLSX_ROW_LIMIT,
  PDF_ROW_LIMIT,
  resolvePdfRowLimit,
  exportRowLimit,
  reportTooLargeResponse,
} from "@/shared/infrastructure/http/exportLimits";

describe("resolvePdfRowLimit", () => {
  it.each([
    [undefined, 2000],
    ["", 2000],
    ["   ", 2000],
    ["abc", 2000],
    ["1.5", 2000],
    ["1000", 1000],
    ["50", 100],
    ["99999", XLSX_ROW_LIMIT],
  ])("raw=%p -> %p", (raw, expected) => {
    expect(resolvePdfRowLimit(raw as string | undefined)).toBe(expected);
  });
});

describe("exportRowLimit", () => {
  it("usa el tope PDF para pdf y 10000 para xlsx", () => {
    expect(exportRowLimit("pdf")).toBe(PDF_ROW_LIMIT);
    expect(exportRowLimit("xlsx")).toBe(10_000);
    expect(PDF_ROW_LIMIT).toBeLessThanOrEqual(XLSX_ROW_LIMIT);
  });
});

describe("reportTooLargeResponse", () => {
  it("pdf que cabe en xlsx incluye suggestion", async () => {
    const res = reportTooLargeResponse("pdf", PDF_ROW_LIMIT + 1);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "ReportTooLarge",
      limit: PDF_ROW_LIMIT,
      format: "pdf",
      suggestion: "xlsx",
    });
  });

  it("pdf que excede incluso xlsx no incluye suggestion", async () => {
    const body = await reportTooLargeResponse("pdf", XLSX_ROW_LIMIT + 1).json();
    expect(body).toEqual({ error: "ReportTooLarge", limit: PDF_ROW_LIMIT, format: "pdf" });
  });

  it("xlsx nunca incluye suggestion", async () => {
    const body = await reportTooLargeResponse("xlsx", XLSX_ROW_LIMIT + 1).json();
    expect(body).toEqual({ error: "ReportTooLarge", limit: XLSX_ROW_LIMIT, format: "xlsx" });
  });

  it("conserva campos extra (tooLarge del kardex) sin exponer el conteo", async () => {
    const body = await reportTooLargeResponse("xlsx", 20_000, { tooLarge: true }).json();
    expect(body.tooLarge).toBe(true);
    expect(JSON.stringify(body)).not.toContain("20000");
  });
});
