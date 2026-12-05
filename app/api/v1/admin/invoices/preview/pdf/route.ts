import { NextRequest } from "next/server";
import { billingController } from "@/modules/billing/infrastructure/di/container";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return billingController.previewPdf(req);
}
