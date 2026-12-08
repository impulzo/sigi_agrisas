import { NextRequest } from "next/server";
import { reportsController } from "@/modules/reports/infrastructure/di/container";

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  return reportsController.getDepartmentPriceListReport(req);
}
