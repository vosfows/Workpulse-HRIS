import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getCompanyRules, updateManualAttendance } from "@/lib/attendance-engine";
import { addDaysToWorkDate, HHMM_REGEX, zonedDateTimeToUtc } from "@/lib/time";
import { AppError, handleApiError } from "@/lib/http";

const ManualEditSchema = z.union([
  z.object({
    clockInAt: z.string().datetime(),
    clockOutAt: z.string().datetime().nullable().optional(),
    adjustmentReason: z.string().min(1, "Adjustment reason is required").max(300),
  }),
  z.object({
    clockInTime: z.string().regex(HHMM_REGEX, "Clock-in time must be HH:mm"),
    clockOutTime: z.string().regex(HHMM_REGEX).nullable().optional(),
    adjustmentReason: z.string().min(1, "Adjustment reason is required").max(300),
  }),
]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = ManualEditSchema.parse(await req.json());

    let clockInAt: string;
    let clockOutAt: string | null | undefined;

    if ("clockInAt" in parsed) {
      clockInAt = parsed.clockInAt;
      clockOutAt = parsed.clockOutAt;
    } else {
      const existing = await prisma.attendanceRecord.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError(404, "NOT_FOUND", "Attendance record not found");
      }
      const rules = await getCompanyRules();
      const isOvernight =
        existing.scheduledEndAt.getTime() - existing.scheduledStartAt.getTime() > 0 &&
        existing.workDate !==
          new Intl.DateTimeFormat("en-CA", {
            timeZone: rules.timezone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(existing.scheduledEndAt);

      const inDate =
        isOvernight && parsed.clockInTime < "12:00"
          ? addDaysToWorkDate(existing.workDate, 1)
          : existing.workDate;
      clockInAt = zonedDateTimeToUtc(inDate, parsed.clockInTime, rules.timezone).toISOString();

      if (parsed.clockOutTime) {
        const outDate =
          isOvernight && parsed.clockOutTime <= parsed.clockInTime
            ? addDaysToWorkDate(inDate, 1)
            : isOvernight && inDate === existing.workDate && parsed.clockOutTime < "12:00"
              ? addDaysToWorkDate(existing.workDate, 1)
              : inDate;
        clockOutAt = zonedDateTimeToUtc(
          outDate,
          parsed.clockOutTime,
          rules.timezone
        ).toISOString();
      } else {
        clockOutAt = null;
      }
    }

    const record = await updateManualAttendance(actor, id, {
      clockInAt,
      clockOutAt,
      adjustmentReason: parsed.adjustmentReason,
    });
    return NextResponse.json({ record });
  } catch (err) {
    return handleApiError(err);
  }
}

