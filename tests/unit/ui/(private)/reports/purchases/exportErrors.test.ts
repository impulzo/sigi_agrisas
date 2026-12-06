/**
 * @jest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";

jest.mock("../../../../../../app/_lib/authFetch", () => ({
  ...jest.requireActual("../../../../../../app/_lib/authFetch"),
  authFetch: jest.fn(),
}));

import { authFetch } from "../../../../../../app/_lib/authFetch";
import { ReportTooLargeError } from "../../../../../../app/_lib/reportTooLarge";
import {
  downloadPurchasesPdf,
  downloadProviderPaymentsPdf,
} from "../../../../../../app/(private)/reports/purchases/_logic/services";
import { usePurchasesReport } from "../../../../../../app/(private)/reports/purchases/_logic/hooks/usePurchasesReport";
import { useProviderPaymentsReport } from "../../../../../../app/(private)/reports/purchases/_logic/hooks/useProviderPaymentsReport";
import { downloadKardexPdf } from "../../../../../../app/(private)/inventory/kardex/_logic/services/downloadKardexPdf";
import { downloadKardexXlsx } from "../../../../../../app/(private)/inventory/kardex/_logic/services/downloadKardexXlsx";

const mockFetch = authFetch as jest.Mock;
const tooLarge = {
  ok: false,
  status: 409,
  json: async () => ({ error: "ReportTooLarge", limit: 2000, format: "pdf", suggestion: "xlsx" }),
} as unknown as Response;
const filters = { page: 1, pageSize: 20 };
const kardexFilters = { productId: "p1", from: "2026-01-01", to: "2026-01-31" };

beforeEach(() => {
  mockFetch.mockReset();
  mockFetch.mockResolvedValue(tooLarge);
});

describe("exportaciones sobre el tope — servicios", () => {
  it.each([
    ["compras", () => downloadPurchasesPdf(filters, mockFetch)],
    ["pagos a proveedores", () => downloadProviderPaymentsPdf(filters, mockFetch)],
    ["kardex PDF", () => downloadKardexPdf(kardexFilters, mockFetch)],
    ["kardex Excel", () => downloadKardexXlsx(kardexFilters, mockFetch)],
  ])("%s lanza ReportTooLargeError con el límite", async (_name, download) => {
    await expect(download()).rejects.toThrow(ReportTooLargeError);
    await expect(download()).rejects.toThrow("2,000");
  });
});

describe("exportaciones sobre el tope — hooks", () => {
  it.each([
    ["compras", usePurchasesReport],
    ["pagos a proveedores", useProviderPaymentsReport],
  ])("%s expone exportError sin propagar el rechazo", async (_name, useReport) => {
    const { result } = renderHook(() => useReport(filters, false));

    await act(async () => {
      await result.current.exportPdf();
    });

    expect(result.current.exportError?.message).toContain("Excel");
  });
});
