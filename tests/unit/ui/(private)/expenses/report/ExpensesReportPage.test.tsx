/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../../../../../../app/_hooks/useCurrentUser");
jest.mock("../../../../../../app/(private)/expenses/_logic/hooks/useExpensesReport");
jest.mock("../../../../../../app/_hooks/useBranchesOptions", () => ({
  useBranchesOptions: () => ({ options: [] }),
}));
jest.mock("../../../../../../app/(private)/catalogs/_blocks/CatalogPagination", () => ({
  CatalogPagination: () => <div data-testid="pagination" />,
}));

import { useCurrentUser } from "../../../../../../app/_hooks/useCurrentUser";
import { useExpensesReport } from "../../../../../../app/(private)/expenses/_logic/hooks/useExpensesReport";
import { ExpensesReportPage } from "../../../../../../app/(private)/expenses/report/_blocks/ExpensesReportPage";
import { ReportTooLargeError } from "../../../../../../app/_lib/reportTooLarge";

const mockUseCurrentUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const mockUseReport = useExpensesReport as jest.MockedFunction<typeof useExpensesReport>;

function setup(exportError: Error | null) {
  mockUseCurrentUser.mockReturnValue({
    userId: "u1",
    email: "t@t.com",
    roles: [],
    branchId: "b1",
    isLoading: false,
    can: jest.fn(() => true),
    refresh: jest.fn(),
  });
  mockUseReport.mockReturnValue({
    report: {
      items: [],
      totals: { rowCount: 0, totalAmount: "0.0000" },
      page: 1,
      pageSize: 50,
      total: 0,
    } as never,
    isLoading: false,
    error: null,
    isExporting: false,
    exportError,
    refresh: jest.fn(),
    exportPdf: jest.fn(),
    exportXlsx: jest.fn(),
  });
}

describe("ExpensesReportPage — errores de exportación", () => {
  beforeEach(() => jest.clearAllMocks());

  it("muestra el toast con el límite real y sugiere Excel cuando el PDF excede el tope", () => {
    setup(new ReportTooLargeError({ error: "ReportTooLarge", limit: 2000, format: "pdf", suggestion: "xlsx" }));
    render(<ExpensesReportPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El conjunto de datos supera 2,000 registros para PDF. Descarga en Excel o aplica más filtros.",
    );
  });

  it("pide acotar filtros, sin sugerir Excel, cuando el XLSX excede el tope", () => {
    setup(new ReportTooLargeError({ error: "ReportTooLarge", limit: 10000, format: "xlsx" }));
    render(<ExpensesReportPage />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("El conjunto de datos supera 10,000 registros. Aplica más filtros.");
    expect(alert).not.toHaveTextContent("Excel");
  });

  it("no muestra alerta cuando no hay error de exportación", () => {
    setup(null);
    render(<ExpensesReportPage />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
