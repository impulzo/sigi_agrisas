import { ReportTooLargeError, formatReportTooLargeMessage } from "../../../../app/_lib/reportTooLarge";

describe("formatReportTooLargeMessage", () => {
  it("pdf con suggestion usa el límite real y sugiere Excel", () => {
    expect(formatReportTooLargeMessage({ limit: 2000, format: "pdf", suggestion: "xlsx" })).toBe(
      "El conjunto de datos supera 2,000 registros para PDF. Descarga en Excel o aplica más filtros."
    );
  });

  it("xlsx sin suggestion sólo pide más filtros", () => {
    expect(formatReportTooLargeMessage({ limit: 10000, format: "xlsx" })).toBe(
      "El conjunto de datos supera 10,000 registros. Aplica más filtros."
    );
  });

  it("backend viejo sin limit no inventa un número", () => {
    const msg = formatReportTooLargeMessage({ error: "ReportTooLarge" });
    expect(msg).toBe("El conjunto de datos supera el límite de exportación. Aplica más filtros.");
    expect(msg).not.toMatch(/\d/);
  });
});

describe("ReportTooLargeError", () => {
  it("propaga name, limit y suggestion", () => {
    const err = new ReportTooLargeError({ limit: 2000, format: "pdf", suggestion: "xlsx" });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("ReportTooLargeError");
    expect(err.limit).toBe(2000);
    expect(err.suggestion).toBe("xlsx");
  });

  it("limit y suggestion son opcionales", () => {
    const err = new ReportTooLargeError();
    expect(err.limit).toBeUndefined();
    expect(err.suggestion).toBeUndefined();
  });
});
