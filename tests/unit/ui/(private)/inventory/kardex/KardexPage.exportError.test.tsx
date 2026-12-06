/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../../../../../../app/_hooks/useCurrentUser");
jest.mock("../../../../../../app/_hooks/useBranchesOptions");
jest.mock("../../../../../../app/(private)/inventory/kardex/_logic/hooks/useKardex");
jest.mock("../../../../../../app/(private)/inventory/kardex/_blocks/KardexFilters", () => ({
  KardexFilters: () => null,
}));
jest.mock("../../../../../../app/_components/organisms/PageShell", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { useCurrentUser } from "../../../../../../app/_hooks/useCurrentUser";
import { useBranchesOptions } from "../../../../../../app/_hooks/useBranchesOptions";
import { useKardex } from "../../../../../../app/(private)/inventory/kardex/_logic/hooks/useKardex";
import { KardexPage } from "../../../../../../app/(private)/inventory/kardex/_blocks/KardexPage";

describe("KardexPage — error de exportación", () => {
  it("muestra el mensaje de exportError", () => {
    (useCurrentUser as jest.Mock).mockReturnValue({ can: () => true, branchId: null });
    (useBranchesOptions as jest.Mock).mockReturnValue({ options: [], isLoading: false });
    (useKardex as jest.Mock).mockReturnValue({
      report: null, isLoading: false, error: null, isExporting: false, isRebuilding: false,
      rebuildError: null, rebuildResult: null, exportError: new Error("Supera el límite"),
      fetchReport: jest.fn(), exportXlsx: jest.fn(), exportPdf: jest.fn(), rebuild: jest.fn(),
    });

    render(<KardexPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("Supera el límite");
  });
});
