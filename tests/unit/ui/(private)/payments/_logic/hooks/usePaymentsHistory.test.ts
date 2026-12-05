/**
 * @jest-environment jsdom
 */
import { renderHook, waitFor, act } from "@testing-library/react";

jest.mock("../../../../../../../app/(private)/payments/_logic/services", () => ({
  getPaymentsHistory: jest.fn(),
  downloadPaymentsHistoryPdf: jest.fn(),
  downloadPaymentsHistoryXlsx: jest.fn(),
}));

import * as services from "../../../../../../../app/(private)/payments/_logic/services";
import { usePaymentsHistory } from "../../../../../../../app/(private)/payments/_logic/hooks/usePaymentsHistory";

const mockGet = services.getPaymentsHistory as jest.Mock;
const mockPdf = services.downloadPaymentsHistoryPdf as jest.Mock;

describe("usePaymentsHistory — exportError", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({ items: [], totals: {}, page: 1, pageSize: 50, total: 0 });
    (URL as unknown as { createObjectURL: jest.Mock }).createObjectURL = jest.fn(() => "blob:x");
    (URL as unknown as { revokeObjectURL: jest.Mock }).revokeObjectURL = jest.fn();
  });

  it("captura el error de exportación en exportError sin relanzarlo", async () => {
    mockPdf.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => usePaymentsHistory({}));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await expect(result.current.exportPdf()).resolves.toBeUndefined();
    });

    expect(result.current.exportError?.message).toBe("boom");
    expect(result.current.isExporting).toBe(false);
  });

  it("limpia exportError al iniciar un nuevo intento de exportación", async () => {
    mockPdf.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => usePaymentsHistory({}));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await result.current.exportPdf(); });
    expect(result.current.exportError).not.toBeNull();

    mockPdf.mockResolvedValueOnce(new Blob(["x"]));
    await act(async () => { await result.current.exportPdf(); });

    expect(result.current.exportError).toBeNull();
  });
});
