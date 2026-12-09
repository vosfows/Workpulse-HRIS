import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { previewPayslip } from "@/lib/payslip-service";
import { WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const PreviewSchema = z.object({
  userId: z.string().min(1),
  periodStart: z.string().regex(WORK_DATE_REGEX),
  periodEnd: z.string().regex(WORK_DATE_REGEX),
  payDate: z.string().regex(WORK_DATE_REGEX).optional(),
});

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = PreviewSchema.parse(await req.json());
    const preview = await previewPayslip(actor, parsed);
    return NextResponse.json({ preview });
  } catch (err) {
    return handleApiError(err);
  }
}
