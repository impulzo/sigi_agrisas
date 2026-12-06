/**
 * @jest-environment jsdom
 */
jest.mock("../../../../app/_lib/offline/catalogCache", () => ({
  getProductDosificationsFromCache: jest.fn(),
}));

import { getProductDosifications } from "../../../../app/(private)/pos/_logic/services/getProductDosifications";
import { getProductDosificationsFromCache } from "../../../../app/_lib/offline/catalogCache";
import { resetConnectivityForTests } from "../../../../app/_lib/offline/connectivity";

const fromCache = getProductDosificationsFromCache as jest.Mock;

const dosification = (id: string, isActive: boolean) => ({
  id, productId: "p1", name: id, numParts: 2, isActive, computedUnitPrice: 10, requiresDefaultPrice: false,
});
const rows = [dosification("activa", true), dosification("inactiva", false)];

describe("getProductDosifications — sólo activas", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fromCache.mockResolvedValue(rows);
  });

  it("en línea descarta las inactivas", async () => {
    resetConnectivityForTests(true);
    const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ items: rows }) });

    const result = await getProductDosifications("p1", "b1", fetchImpl);

    expect(result.map((d) => d.id)).toEqual(["activa"]);
  });

  it("sin conexión descarta las inactivas de la caché", async () => {
    resetConnectivityForTests(false);

    const result = await getProductDosifications("p1", "b1", jest.fn());

    expect(result.map((d) => d.id)).toEqual(["activa"]);
  });
});
