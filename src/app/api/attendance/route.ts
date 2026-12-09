import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import {
  createManualAttendance,
  getCompanyRules,
  getMergedDtrRows,
} from "@/lib/attendance-engine";
import { addDaysToWorkDate, getWorkDateInTz, HHMM_REGEX, WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const ManualCreateSchema = z.object({
  userId: z.string().min(1),
  workDate: z.string().regex(WORK_DATE_REGEX),
  clockInTime: z.string().regex(HHMM_REGEX),
  clockOutTime: z.string().regex(HHMM_REGEX).nullable().optional(),
  adjustmentReason: z.string().min(1, "Adjustment reason is required").max(300),
});

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const today = getWorkDateInTz(now, rules.timezone);

    const { searchParams } = new URL(req.url);
    const endDate = searchParams.get("endDate") || today;
    const startDate = searchParams.get("startDate") || addDaysToWorkDate(endDate, -13);
    const departmentId = searchParams.get("departmentId") || undefined;
    const userId = searchParams.get("userId") || undefined;
    const statusFilter = searchParams.get("status") || "ALL";
    const search = searchParams.get("search") || undefined;
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || 50)));

    const result = await getMergedDtrRows({
      actor,
      startDate,
      endDate,
      effectiveNow: now,
      departmentId,
      userId,
      statusFilter,
      search,
      page,
      pageSize,
    });

    return NextResponse.json({
      ...result,
      startDate,
      endDate,
      page,
      pageSize,
      timezone: rules.timezone,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = ManualCreateSchema.parse(await req.json());
    const record = await createManualAttendance(actor, parsed);
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
