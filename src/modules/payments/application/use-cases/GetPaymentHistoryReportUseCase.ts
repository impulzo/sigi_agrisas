import { PaymentRepository, HistoryFilters, HistoryResult } from "../ports/PaymentRepository";

export interface HistoryReportInput {
  filters: HistoryFilters;
  page: number;
  pageSize: number;
  exportRowLimit?: number;
}

export interface HistoryReportResult extends HistoryResult {
  tooLarge: boolean;
  page: number;
  pageSize: number;
}

export class GetPaymentHistoryReportUseCase {
  constructor(private readonly repo: PaymentRepository) {}

  async execute(input: HistoryReportInput): Promise<HistoryReportResult> {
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
