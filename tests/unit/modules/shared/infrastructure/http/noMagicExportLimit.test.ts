import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../../../../../..");

const EXPORT_FILES = [
  "src/modules/payments/infrastructure/http/PaymentsController.ts",
  "src/modules/payments/application/use-cases/GetPaymentHistoryReportUseCase.ts",
  "src/modules/expenses/infrastructure/http/ExpensesController.ts",
  "src/modules/expenses/application/use-cases/GetExpensesReportUseCase.ts",
  "src/modules/inventory/infrastructure/http/InventoryMovementsController.ts",
  "src/modules/reports/infrastructure/http/ReportsController.ts",
  "src/modules/reports/application/use-cases/GetPurchasesReportUseCase.ts",
  "src/modules/reports/application/use-cases/GetProviderPaymentsReportUseCase.ts",
  "src/modules/reports/application/use-cases/GetSalesByProductReportUseCase.ts",
];

const MAGIC_LIMIT = /\b10[_,]?000\b/;

describe("topes de export: sin literales fuera de exportLimits.ts", () => {
  it.each(EXPORT_FILES)("%s no declara un tope numérico propio", (file) => {
    const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split("\n");
    const offenders = lines
      .map((text, i) => ({ line: i + 1, text }))
      .filter(({ text }) => MAGIC_LIMIT.test(text) && !/^\s*\/\//.test(text));
    expect(offenders.map((o) => `${file}:${o.line}: ${o.text.trim()}`)).toEqual([]);
  });
});
