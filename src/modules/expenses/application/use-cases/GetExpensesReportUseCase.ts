import { ExpenseRepository, HistoryFilters, HistoryResult } from "@/modules/expenses/application/ports/ExpenseRepository";

export interface ExpensesReportInput {
  filters: HistoryFilters;
  page: number;
  pageSize: number;
  exportRowLimit?: number;
}

export interface ExpensesReportResult extends HistoryResult {
  tooLarge: boolean;
  page: number;
  pageSize: number;
}

export class GetExpensesReportUseCase {
  constructor(private readonly repo: ExpenseRepository) {}

  async execute(input: ExpensesReportInput): Promise<ExpensesReportResult> {
    if (input.exportRowLimit !== undefined) {
      const result = await this.repo.findHistory(input.filters);
      const tooLarge = result.total > input.exportRowLimit;
      return { ...result, tooLarge, page: 1, pageSize: result.total };
    }

    const result = await this.repo.findHistory(input.filters, {
      page: input.page,
      pageSize: input.pageSize,
    });
    return { ...result, tooLarge: false, page: input.page, pageSize: input.pageSize };
  }
}
