import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import {
  getMonthlyScheduleCalendar,
  getWeeklyScheduleGrid,
  upsertSchedule,
} from "@/lib/schedule-service";
import { getMondayOfWeek, getWorkDateInTz, HHMM_REGEX, WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const UpsertScheduleSchema = z.object({
  userId: z.string().min(1),
  workDate: z.string().regex(WORK_DATE_REGEX),
  startTime: z.string().regex(HHMM_REGEX).default("09:00"),
  endTime: z.string().regex(HHMM_REGEX).default("18:00"),
  isRestDay: z.boolean().default(false),
  notes: z.string().max(240).nullable().optional(),
});

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const today = getWorkDateInTz(now, rules.timezone);

    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "week";

    if (view === "month") {
      const month = searchParams.get("month") || today.slice(0, 7);
      const userId = searchParams.get("userId") || undefined;
      const calendar = await getMonthlyScheduleCalendar(actor, {
        month,
        userId,
        todayWorkDate: today,
      });
      return NextResponse.json({ ...calendar, timezone: rules.timezone });
    }

    const weekStart = searchParams.get("weekStart") || getMondayOfWeek(today);
    const departmentId = searchParams.get("departmentId") || undefined;
    const search = searchParams.get("search") || undefined;

    const grid = await getWeeklyScheduleGrid(actor, {
      weekStart,
      departmentId,
      search,
    });
    return NextResponse.json({ ...grid, todayWorkDate: today });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = UpsertScheduleSchema.parse(await req.json());
    const result = await upsertSchedule(actor, parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
