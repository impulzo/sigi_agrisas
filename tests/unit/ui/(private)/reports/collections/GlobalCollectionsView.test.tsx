/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../../../../../../app/_hooks/useCurrentUser");
jest.mock("../../../../../../app/_hooks/useBranchesOptions");
jest.mock("../../../../../../app/(private)/reports/collections/_logic/global/hooks/useCashCut");

import { useCurrentUser } from "../../../../../../app/_hooks/useCurrentUser";
import { useBranchesOptions } from "../../../../../../app/_hooks/useBranchesOptions";
import { useCashCut } from "../../../../../../app/(private)/reports/collections/_logic/global/hooks/useCashCut";
import { GlobalCollectionsView } from "../../../../../../app/(private)/reports/collections/_blocks/global/GlobalCollectionsView";

const mockUseCurrentUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const mockUseBranchesOptions = useBranchesOptions as jest.MockedFunction<typeof useBranchesOptions>;
const mockUseCashCut = useCashCut as jest.MockedFunction<typeof useCashCut>;

function hook(overrides: Partial<ReturnType<typeof useCashCut>> = {}): ReturnType<typeof useCashCut> {
  return {
    report: null, isLoading: false, error: null, isExportingPdf: false, isExportingXlsx: false,
    exportError: null, refresh: jest.fn(),
    exportPdf: jest.fn().mockResolvedValue(undefined), exportXlsx: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("GlobalCollectionsView — errores de exportación", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseCurrentUser.mockReturnValue({
      userId: "u1", email: "admin@test.com", roles: ["admin"], branchId: null,
      isLoading: false, can: () => true, refresh: jest.fn(),
    });
    mockUseBranchesOptions.mockReturnValue({ options: [], isLoading: false, refresh: jest.fn() });
  });

  it("muestra el toast con exportError del hook (regresión: antes se perdía en silencio)", () => {
    mockUseCashCut.mockReturnValue(hook({ exportError: new Error("Falló la exportación") }));
    render(<GlobalCollectionsView />);
    expect(screen.getByRole("alert")).toHaveTextContent("Falló la exportación");
  });

  it("no muestra toast cuando no hay error de exportación", () => {
    mockUseCashCut.mockReturnValue(hook());
    render(<GlobalCollectionsView />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
