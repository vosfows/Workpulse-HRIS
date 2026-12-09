import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { bulkPlotSchedules } from "@/lib/schedule-service";
import { HHMM_REGEX, WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const BulkPlotSchema = z.object({
  userIds: z.array(z.string().min(1)).optional(),
  departmentId: z.string().min(1).optional(),
  startDate: z.string().regex(WORK_DATE_REGEX),
  endDate: z.string().regex(WORK_DATE_REGEX),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1),
  startTime: z.string().regex(HHMM_REGEX).default("09:00"),
  endTime: z.string().regex(HHMM_REGEX).default("18:00"),
  isRestDay: z.boolean().default(false),
  notes: z.string().max(240).nullable().optional(),
  skipExisting: z.boolean().default(false),
  skipApprovedLeaves: z.boolean().default(true),
});

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = BulkPlotSchema.parse(await req.json());
    const result = await bulkPlotSchedules(actor, parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
