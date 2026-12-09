import { Prisma, type AttendanceRecord, type PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import {
  DEFAULT_COMPANY_SETTINGS,
  EARLY_CLOCK_IN_WINDOW_HOURS,
  MAX_DTR_RANGE_DAYS,
  STALE_CLOCK_IN_HOURS_AFTER_SHIFT_END,
  type DtrDisplayStatus,
  type Role,
} from "./constants";
import type { SessionUser } from "./auth";
import { canCorrectAttendanceFor, isAdminOrSuper } from "./rbac";
import { recordAuditLog } from "./audit";
import { AppError } from "./http";
import {
  addDaysToWorkDate,
  computeShiftWindow,
  diffCalendarDays,
  enumerateWorkDates,
  floorToMinute,
  formatTimeInTz,
  getWorkDateInTz,
  HHMM_REGEX,
  WORK_DATE_REGEX,
  zonedDateTimeToUtc,
} from "./time";
import {
  effectiveShowPhHolidays,
  getPhHolidayForDate,
  getPhHolidaysInRange,
  type PhHoliday,
  type PhHolidayType,
} from "./ph-holidays";

export type CompanyRules = {
  companyName: string;
  brandColor: string;
  timezone: string;
  lateGraceMinutes: number;
  undertimeCutoffOffsetMinutes: number;
  defaultWorkDays: string;
  currencyCode: string;
  currencySymbol: string;
  showPhHolidays: boolean;
};

export async function getCompanyRules(
  db: PrismaClient = defaultPrisma
): Promise<CompanyRules> {
  const row = await db.companySettings.findUnique({ where: { id: "default" } });
  return row ?? { ...DEFAULT_COMPANY_SETTINGS };
}

export function calculateLate(
  clockInAt: Date,
  scheduledStartAt: Date,
  graceMinutes: number
): { isLate: boolean; lateMinutes: number } {
  const actualMin = floorToMinute(clockInAt).getTime();
  const startMin = floorToMinute(scheduledStartAt).getTime();
  const diffMinutes = Math.floor((actualMin - startMin) / 60_000);
  if (diffMinutes > graceMinutes) {
    return { isLate: true, lateMinutes: diffMinutes };
  }
  return { isLate: false, lateMinutes: 0 };
}

export function calculateUndertime(
  clockOutAt: Date,
  scheduledEndAt: Date,
  cutoffOffsetMinutes: number
): { isUndertime: boolean; undertimeMinutes: number } {
  const actualMin = floorToMinute(clockOutAt).getTime();
  const cutoffMin =
    floorToMinute(scheduledEndAt).getTime() + cutoffOffsetMinutes * 60_000;
  if (actualMin < cutoffMin) {
    const mins = Math.max(1, Math.round((cutoffMin - actualMin) / 60_000));
    return { isUndertime: true, undertimeMinutes: mins };
  }
  return { isUndertime: false, undertimeMinutes: 0 };
}

export function calculateWorkedMinutes(clockInAt: Date, clockOutAt: Date): number {
  return Math.max(0, Math.floor((clockOutAt.getTime() - clockInAt.getTime()) / 60_000));
}

export type TodayMode =
  | "CLOCKED_IN"
  | "COMPLETED"
  | "MISSED_CLOCK_OUT"
  | "CAN_CLOCK_IN"
  | "ON_LEAVE"
  | "NO_SCHEDULE"
  | "REST_DAY"
  | "TOO_EARLY"
  | "SHIFT_ENDED";

export type TodayAttendanceState = {
  mode: TodayMode;
  workDate: string;
  schedule: {
    id: string;
    workDate: string;
    startTime: string;
    endTime: string;
    isOvernight: boolean;
    isRestDay: boolean;
    scheduledStartAt: string;
    scheduledEndAt: string;
  } | null;
  record: {
    id: string;
    workDate: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    clockInAt: string;
    clockOutAt: string | null;
    isLate: boolean;
    lateMinutes: number;
    isUndertime: boolean;
    undertimeMinutes: number;
    undertimeReason: string | null;
    workedMinutes: number;
    status: string;
  } | null;
  leaveInfo: {
    id: string;
    leaveTypeName: string;
    startDate: string;
    endDate: string;
  } | null;
  holiday: PhHoliday | null;
  clockInOpensAt: string | null;
  message: string;
};

function serializeRecord(r: AttendanceRecord) {
  return {
    id: r.id,
    workDate: r.workDate,
    scheduledStartAt: r.scheduledStartAt.toISOString(),
    scheduledEndAt: r.scheduledEndAt.toISOString(),
    clockInAt: r.clockInAt.toISOString(),
    clockOutAt: r.clockOutAt ? r.clockOutAt.toISOString() : null,
    isLate: r.isLate,
    lateMinutes: r.lateMinutes,
    isUndertime: r.isUndertime,
    undertimeMinutes: r.undertimeMinutes,
    undertimeReason: r.undertimeReason,
    workedMinutes: r.workedMinutes,
    status: r.status,
  };
}

async function autoCloseStaleOpenRecords(
  userId: string,
  effectiveNow: Date,
  db: PrismaClient
): Promise<AttendanceRecord | null> {
  const openRecords = await db.attendanceRecord.findMany({
    where: { userId, status: "CLOCKED_IN" },
    orderBy: { clockInAt: "desc" },
  });

  const staleThresholdMs = STALE_CLOCK_IN_HOURS_AFTER_SHIFT_END * 3_600_000;
  let activeOpen: AttendanceRecord | null = null;

  for (const rec of openRecords) {
    if (effectiveNow.getTime() - rec.scheduledEndAt.getTime() > staleThresholdMs) {
      await db.attendanceRecord.update({
        where: { id: rec.id },
        data: { status: "MISSED_CLOCK_OUT" },
      });
    } else if (!activeOpen) {
      activeOpen = rec;
    }
  }

  return activeOpen;
}

async function resolveActiveScheduleForClockIn(
  userId: string,
  effectiveNow: Date,
  timeZone: string,
  db: PrismaClient
) {
  const todayWorkDate = getWorkDateInTz(effectiveNow, timeZone);
  const yesterdayWorkDate = addDaysToWorkDate(todayWorkDate, -1);

  // 1. Check yesterday's overnight shift first
  const yesterdaySchedule = await db.schedule.findUnique({
    where: { userId_workDate: { userId, workDate: yesterdayWorkDate } },
  });
  if (yesterdaySchedule && !yesterdaySchedule.isRestDay && yesterdaySchedule.isOvernight) {
    const win = computeShiftWindow(
      yesterdaySchedule.workDate,
      yesterdaySchedule.startTime,
      yesterdaySchedule.endTime,
      timeZone
    );
    const earlyOpen = win.scheduledStartAt.getTime() - EARLY_CLOCK_IN_WINDOW_HOURS * 3_600_000;
    const yesterdayRec = await db.attendanceRecord.findUnique({
      where: { userId_workDate: { userId, workDate: yesterdayWorkDate } },
    });
    if (
      !yesterdayRec &&
      effectiveNow.getTime() >= earlyOpen &&
      effectiveNow.getTime() <= win.scheduledEndAt.getTime()
    ) {
      return { schedule: yesterdaySchedule, window: win, workDate: yesterdayWorkDate };
    }
  }

  // 2. Otherwise evaluate today's schedule
  const todaySchedule = await db.schedule.findUnique({
    where: { userId_workDate: { userId, workDate: todayWorkDate } },
  });
  if (!todaySchedule) {
    return { schedule: null, window: null, workDate: todayWorkDate };
  }
  const win = computeShiftWindow(
    todaySchedule.workDate,
    todaySchedule.startTime,
    todaySchedule.endTime,
    timeZone
  );
  return { schedule: todaySchedule, window: win, workDate: todayWorkDate };
}

export async function getTodayAttendanceState(
  userId: string,
  effectiveNow: Date,
  db: PrismaClient = defaultPrisma
): Promise<TodayAttendanceState> {
  const rules = await getCompanyRules(db);
  const tz = rules.timezone;

  const resolveHoliday = (wd: string): PhHoliday | null =>
    effectiveShowPhHolidays(rules.showPhHolidays) ? getPhHolidayForDate(wd) : null;

  // 1. Check open CLOCKED_IN record (auto-closing any stale >12h shift)
  const openRec = await autoCloseStaleOpenRecords(userId, effectiveNow, db);
  if (openRec) {
    const sched = openRec.scheduleId
      ? await db.schedule.findUnique({ where: { id: openRec.scheduleId } })
      : await db.schedule.findUnique({
          where: { userId_workDate: { userId, workDate: openRec.workDate } },
        });
    return {
      mode: "CLOCKED_IN",
      workDate: openRec.workDate,
      schedule: sched
        ? {
            id: sched.id,
            workDate: sched.workDate,
            startTime: sched.startTime,
            endTime: sched.endTime,
            isOvernight: sched.isOvernight,
            isRestDay: sched.isRestDay,
            scheduledStartAt: openRec.scheduledStartAt.toISOString(),
            scheduledEndAt: openRec.scheduledEndAt.toISOString(),
          }
        : null,
      record: serializeRecord(openRec),
      leaveInfo: null,
      holiday: resolveHoliday(openRec.workDate),
      clockInOpensAt: null,
      message: openRec.isLate
        ? `Clocked in (${openRec.lateMinutes}m late). Remember to clock out at shift end.`
        : "Clocked in on time. Have a productive shift!",
    };
  }

  // 2. Resolve active schedule (yesterday overnight or today)
  const resolved = await resolveActiveScheduleForClockIn(userId, effectiveNow, tz, db);
  const { schedule, window: shiftWindow, workDate } = resolved;
  const holiday = resolveHoliday(workDate);

  // 3. Check if already completed (or missed) for resolved workDate
  const existingRec = await db.attendanceRecord.findUnique({
    where: { userId_workDate: { userId, workDate } },
  });
  if (existingRec) {
    return {
      mode: existingRec.status === "MISSED_CLOCK_OUT" ? "MISSED_CLOCK_OUT" : "COMPLETED",
      workDate,
      schedule: schedule && shiftWindow
        ? {
            id: schedule.id,
            workDate: schedule.workDate,
            startTime: schedule.startTime,
            endTime: schedule.endTime,
            isOvernight: schedule.isOvernight,
            isRestDay: schedule.isRestDay,
            scheduledStartAt: existingRec.scheduledStartAt.toISOString(),
            scheduledEndAt: existingRec.scheduledEndAt.toISOString(),
          }
        : null,
      record: serializeRecord(existingRec),
      leaveInfo: null,
      holiday,
      clockInOpensAt: null,
      message:
        existingRec.status === "MISSED_CLOCK_OUT"
          ? "Shift flagged as Missed Clock-Out. Contact your Admin for correction."
          : "You have completed your shift for today.",
    };
  }

  // 4. Check approved leave covering workDate
  const approvedLeave = await db.leaveRequest.findFirst({
    where: {
      userId,
      status: "APPROVED",
      startDate: { lte: workDate },
      endDate: { gte: workDate },
    },
    include: { leaveType: true },
  });
  if (approvedLeave) {
    return {
      mode: "ON_LEAVE",
      workDate,
      schedule:
        schedule && shiftWindow
          ? {
              id: schedule.id,
              workDate: schedule.workDate,
              startTime: schedule.startTime,
              endTime: schedule.endTime,
              isOvernight: schedule.isOvernight,
              isRestDay: schedule.isRestDay,
              scheduledStartAt: shiftWindow.scheduledStartAt.toISOString(),
              scheduledEndAt: shiftWindow.scheduledEndAt.toISOString(),
            }
          : null,
      record: null,
      leaveInfo: {
        id: approvedLeave.id,
        leaveTypeName: approvedLeave.leaveType.name,
        startDate: approvedLeave.startDate,
        endDate: approvedLeave.endDate,
      },
      holiday,
      clockInOpensAt: null,
      message: `You are on approved ${approvedLeave.leaveType.name} today.`,
    };
  }

  // 5. Check unplotted or rest day
  if (!schedule || !shiftWindow) {
    return {
      mode: "NO_SCHEDULE",
      workDate,
      schedule: null,
      record: null,
      leaveInfo: null,
      holiday,
      clockInOpensAt: null,
      message: "No shift plotted for today. Contact your Admin if you need to work.",
    };
  }
  if (schedule.isRestDay) {
    return {
      mode: "REST_DAY",
      workDate,
      schedule: {
        id: schedule.id,
        workDate: schedule.workDate,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        isOvernight: schedule.isOvernight,
        isRestDay: true,
        scheduledStartAt: shiftWindow.scheduledStartAt.toISOString(),
        scheduledEndAt: shiftWindow.scheduledEndAt.toISOString(),
      },
      record: null,
      leaveInfo: null,
      holiday,
      clockInOpensAt: null,
      message: "Today is plotted as your Rest Day.",
    };
  }

  const scheduleDto = {
    id: schedule.id,
    workDate: schedule.workDate,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    isOvernight: schedule.isOvernight,
    isRestDay: false,
    scheduledStartAt: shiftWindow.scheduledStartAt.toISOString(),
    scheduledEndAt: shiftWindow.scheduledEndAt.toISOString(),
  };

  // 6. Early clock-in window check (2 hours before shift start)
  const opensAt = new Date(
    shiftWindow.scheduledStartAt.getTime() - EARLY_CLOCK_IN_WINDOW_HOURS * 3_600_000
  );
  if (effectiveNow.getTime() < opensAt.getTime()) {
    return {
      mode: "TOO_EARLY",
      workDate,
      schedule: scheduleDto,
      record: null,
      leaveInfo: null,
      holiday,
      clockInOpensAt: opensAt.toISOString(),
      message: `Clock-in window opens at ${formatTimeInTz(opensAt, tz)}.`,
    };
  }

  // 7. After shift end check
  if (effectiveNow.getTime() > shiftWindow.scheduledEndAt.getTime()) {
    return {
      mode: "SHIFT_ENDED",
      workDate,
      schedule: scheduleDto,
      record: null,
      leaveInfo: null,
      holiday,
      clockInOpensAt: null,
      message: "Your scheduled shift has already ended. Contact your Admin for manual entry.",
    };
  }

  const { isLate, lateMinutes } = calculateLate(
    effectiveNow,
    shiftWindow.scheduledStartAt,
    rules.lateGraceMinutes
  );

  return {
    mode: "CAN_CLOCK_IN",
    workDate,
    schedule: scheduleDto,
    record: null,
    leaveInfo: null,
    holiday,
    clockInOpensAt: null,
    message: isLate
      ? `Clocking in now will be marked as Late (${lateMinutes} min${lateMinutes === 1 ? "" : "s"}).`
      : holiday
        ? `Holiday shift (${holiday.name} — ${holiday.payTag}). Ready to clock in.`
        : "Ready to clock in for your shift.",
  };
}

export async function performClockIn(
  userId: string,
  effectiveNow: Date,
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRecord> {
  const rules = await getCompanyRules(db);
  const state = await getTodayAttendanceState(userId, effectiveNow, db);

  if (
    state.mode === "CLOCKED_IN" ||
    state.mode === "COMPLETED" ||
    state.mode === "MISSED_CLOCK_OUT"
  ) {
    throw new AppError(409, "ALREADY_CLOCKED_IN", "You have already clocked in for this shift");
  }
  if (state.mode === "ON_LEAVE") {
    throw new AppError(
      409,
      "ON_APPROVED_LEAVE",
      "Cannot clock in on a day with an approved leave"
    );
  }
  if (state.mode === "NO_SCHEDULE" || state.mode === "REST_DAY") {
    throw new AppError(409, "NO_ACTIVE_SHIFT", state.message);
  }
  if (state.mode === "TOO_EARLY") {
    throw new AppError(400, "TOO_EARLY", state.message);
  }
  if (state.mode === "SHIFT_ENDED" || !state.schedule) {
    throw new AppError(400, "SHIFT_ENDED", state.message);
  }

  const scheduledStartAt = new Date(state.schedule.scheduledStartAt);
  const scheduledEndAt = new Date(state.schedule.scheduledEndAt);
  const { isLate, lateMinutes } = calculateLate(
    effectiveNow,
    scheduledStartAt,
    rules.lateGraceMinutes
  );

  try {
    return await db.attendanceRecord.create({
      data: {
        userId,
        scheduleId: state.schedule.id,
        workDate: state.workDate,
        scheduledStartAt,
        scheduledEndAt,
        clockInAt: effectiveNow,
        isLate,
        lateMinutes,
        status: "CLOCKED_IN",
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(409, "ALREADY_CLOCKED_IN", "You have already clocked in for this shift");
    }
    throw err;
  }
}

export type ClockOutResult =
  | { status: "OK"; record: AttendanceRecord }
  | {
      status: "REQUIRES_UNDERTIME_CONFIRMATION";
      undertimeMinutes: number;
      scheduledEndAt: Date;
      serverTime: Date;
    };

export async function performClockOut(
  userId: string,
  effectiveNow: Date,
  options: { confirmUndertime?: boolean; undertimeReason?: string },
  db: PrismaClient = defaultPrisma
): Promise<ClockOutResult> {
  const rules = await getCompanyRules(db);
  const openRec = await autoCloseStaleOpenRecords(userId, effectiveNow, db);

  if (!openRec) {
    throw new AppError(
      409,
      "NOT_CLOCKED_IN",
      "You do not have an active shift to clock out from"
    );
  }

  if (effectiveNow.getTime() < openRec.clockInAt.getTime()) {
    throw new AppError(
      400,
      "INVALID_CLOCK_OUT_TIME",
      "Clock-out time cannot be earlier than clock-in time"
    );
  }

  const { isUndertime, undertimeMinutes } = calculateUndertime(
    effectiveNow,
    openRec.scheduledEndAt,
    rules.undertimeCutoffOffsetMinutes
  );

  if (isUndertime && !options.confirmUndertime) {
    return {
      status: "REQUIRES_UNDERTIME_CONFIRMATION",
      undertimeMinutes,
      scheduledEndAt: openRec.scheduledEndAt,
      serverTime: effectiveNow,
    };
  }

  const workedMinutes = calculateWorkedMinutes(openRec.clockInAt, effectiveNow);
  const reason = options.undertimeReason?.trim() || null;

  const updated = await db.$transaction(async (tx) => {
    const res = await tx.attendanceRecord.updateMany({
      where: { id: openRec.id, status: "CLOCKED_IN" },
      data: {
        clockOutAt: effectiveNow,
        isUndertime,
        undertimeMinutes,
        undertimeReason: isUndertime ? reason : null,
        workedMinutes,
        status: "COMPLETED",
      },
    });
    if (res.count !== 1) {
      throw new AppError(409, "ALREADY_CLOCKED_OUT", "Shift was already clocked out");
    }
    return tx.attendanceRecord.findUniqueOrThrow({ where: { id: openRec.id } });
  });

  return { status: "OK", record: updated };
}

export type ManualCreateInput = {
  userId: string;
  workDate: string;
  clockInTime: string; // "HH:mm"
  clockOutTime?: string | null; // "HH:mm"
  adjustmentReason: string;
};

export async function createManualAttendance(
  actor: SessionUser,
  input: ManualCreateInput,
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRecord> {
  if (!WORK_DATE_REGEX.test(input.workDate)) {
    throw new AppError(400, "INVALID_DATE", "workDate must be YYYY-MM-DD");
  }
  if (!HHMM_REGEX.test(input.clockInTime)) {
    throw new AppError(400, "INVALID_TIME", "clockInTime must be HH:mm");
  }
  if (input.clockOutTime && !HHMM_REGEX.test(input.clockOutTime)) {
    throw new AppError(400, "INVALID_TIME", "clockOutTime must be HH:mm");
  }
  const reason = input.adjustmentReason.trim();
  if (!reason) {
    throw new AppError(400, "REASON_REQUIRED", "An adjustment reason is required");
  }

  const target = await db.user.findUnique({ where: { id: input.userId } });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Employee not found");
  }
  if (!canCorrectAttendanceFor(actor, { id: target.id, role: target.role as Role })) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to modify this employee's attendance"
    );
  }

  const schedule = await db.schedule.findUnique({
    where: { userId_workDate: { userId: target.id, workDate: input.workDate } },
  });
  if (!schedule || schedule.isRestDay) {
    throw new AppError(
      400,
      "NO_SCHEDULE",
      "Employee has no active shift plotted on this date"
    );
  }

  const approvedLeave = await db.leaveRequest.findFirst({
    where: {
      userId: target.id,
      status: "APPROVED",
      startDate: { lte: input.workDate },
      endDate: { gte: input.workDate },
    },
  });
  if (approvedLeave) {
    throw new AppError(
      409,
      "ON_APPROVED_LEAVE",
      "Cannot add attendance on a date covered by an approved leave"
    );
  }

  const rules = await getCompanyRules(db);
  const { scheduledStartAt, scheduledEndAt, isOvernight } = computeShiftWindow(
    schedule.workDate,
    schedule.startTime,
    schedule.endTime,
    rules.timezone
  );

  // For overnight shifts, if clockInTime < startTime by a wide margin (after midnight), place on next day
  const clockInDate =
    isOvernight && input.clockInTime < "12:00"
      ? addDaysToWorkDate(input.workDate, 1)
      : input.workDate;
  const clockInAt = zonedDateTimeToUtc(clockInDate, input.clockInTime, rules.timezone);

  let clockOutAt: Date | null = null;
  if (input.clockOutTime) {
    const outDate =
      isOvernight && input.clockOutTime <= input.clockInTime
        ? addDaysToWorkDate(clockInDate, 1)
        : isOvernight && clockInDate === input.workDate && input.clockOutTime < "12:00"
          ? addDaysToWorkDate(input.workDate, 1)
          : clockInDate;
    clockOutAt = zonedDateTimeToUtc(outDate, input.clockOutTime, rules.timezone);
    if (clockOutAt.getTime() < clockInAt.getTime()) {
      throw new AppError(
        400,
        "INVALID_RANGE",
        "Clock-out time must be after clock-in time"
      );
    }
  }

  const late = calculateLate(clockInAt, scheduledStartAt, rules.lateGraceMinutes);
  const ut = clockOutAt
    ? calculateUndertime(clockOutAt, scheduledEndAt, rules.undertimeCutoffOffsetMinutes)
    : { isUndertime: false, undertimeMinutes: 0 };
  const workedMinutes = clockOutAt ? calculateWorkedMinutes(clockInAt, clockOutAt) : 0;

  return db.$transaction(async (tx) => {
    const existing = await tx.attendanceRecord.findUnique({
      where: { userId_workDate: { userId: target.id, workDate: input.workDate } },
    });
    if (existing) {
      throw new AppError(
        409,
        "RECORD_EXISTS",
        "An attendance record already exists for this date; edit it instead"
      );
    }

    const created = await tx.attendanceRecord.create({
      data: {
        userId: target.id,
        scheduleId: schedule.id,
        workDate: input.workDate,
        scheduledStartAt,
        scheduledEndAt,
        clockInAt,
        clockOutAt,
        isLate: late.isLate,
        lateMinutes: late.lateMinutes,
        isUndertime: ut.isUndertime,
        undertimeMinutes: ut.undertimeMinutes,
        workedMinutes,
        status: clockOutAt ? "COMPLETED" : "CLOCKED_IN",
        adjustedById: actor.id,
        adjustmentReason: reason,
      },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ATTENDANCE_MANUAL_CREATE",
        entityType: "AttendanceRecord",
        entityId: created.id,
        summary: `Added manual attendance for ${target.name} on ${input.workDate}: ${reason}`,
        metadata: { workDate: input.workDate, clockInTime: input.clockInTime, clockOutTime: input.clockOutTime ?? null },
      },
      tx
    );

    return created;
  });
}

export type ManualEditInput = {
  clockInAt: string; // ISO
  clockOutAt?: string | null; // ISO
  adjustmentReason: string;
};

export async function updateManualAttendance(
  actor: SessionUser,
  recordId: string,
  input: ManualEditInput,
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRecord> {
  const reason = input.adjustmentReason.trim();
  if (!reason) {
    throw new AppError(400, "REASON_REQUIRED", "An adjustment reason is required");
  }

  const existing = await db.attendanceRecord.findUnique({
    where: { id: recordId },
    include: { user: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Attendance record not found");
  }
  if (
    !canCorrectAttendanceFor(actor, {
      id: existing.user.id,
      role: existing.user.role as Role,
    })
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to edit this attendance record"
    );
  }

  const clockInAt = new Date(input.clockInAt);
  if (Number.isNaN(clockInAt.getTime())) {
    throw new AppError(400, "INVALID_TIME", "Invalid clockInAt timestamp");
  }
  let clockOutAt: Date | null = null;
  if (input.clockOutAt) {
    clockOutAt = new Date(input.clockOutAt);
    if (Number.isNaN(clockOutAt.getTime())) {
      throw new AppError(400, "INVALID_TIME", "Invalid clockOutAt timestamp");
    }
    if (clockOutAt.getTime() < clockInAt.getTime()) {
      throw new AppError(
        400,
        "INVALID_RANGE",
        "Clock-out time must be after clock-in time"
      );
    }
  }

  const rules = await getCompanyRules(db);
  const late = calculateLate(clockInAt, existing.scheduledStartAt, rules.lateGraceMinutes);
  const ut = clockOutAt
    ? calculateUndertime(
        clockOutAt,
        existing.scheduledEndAt,
        rules.undertimeCutoffOffsetMinutes
      )
    : { isUndertime: false, undertimeMinutes: 0 };
  const workedMinutes = clockOutAt ? calculateWorkedMinutes(clockInAt, clockOutAt) : 0;

  return db.$transaction(async (tx) => {
    const updated = await tx.attendanceRecord.update({
      where: { id: existing.id },
      data: {
        clockInAt,
        clockOutAt,
        isLate: late.isLate,
        lateMinutes: late.lateMinutes,
        isUndertime: ut.isUndertime,
        undertimeMinutes: ut.undertimeMinutes,
        workedMinutes,
        status: clockOutAt ? "COMPLETED" : "CLOCKED_IN",
        adjustedById: actor.id,
        adjustmentReason: reason,
      },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ATTENDANCE_MANUAL_EDIT",
        entityType: "AttendanceRecord",
        entityId: updated.id,
        summary: `Corrected attendance for ${existing.user.name} on ${existing.workDate}: ${reason}`,
        metadata: {
          workDate: existing.workDate,
          previousClockInAt: existing.clockInAt.toISOString(),
          previousClockOutAt: existing.clockOutAt?.toISOString() ?? null,
          newClockInAt: clockInAt.toISOString(),
          newClockOutAt: clockOutAt?.toISOString() ?? null,
        },
      },
      tx
    );

    return updated;
  });
}

export type DtrRow = {
  rowKey: string;
  recordId: string | null;
  scheduleId: string | null;
  userId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  workDate: string;
  shiftStart: string | null;
  shiftEnd: string | null;
  isOvernight: boolean;
  clockInAt: string | null;
  clockOutAt: string | null;
  displayStatus: DtrDisplayStatus;
  isLate: boolean;
  lateMinutes: number;
  isUndertime: boolean;
  undertimeMinutes: number;
  undertimeReason: string | null;
  workedMinutes: number;
  adjustmentReason: string | null;
  leaveTypeName: string | null;
  holidayName: string | null;
  holidayType: PhHolidayType | null;
  holidayPayTag: string | null;
};

export type DtrQueryParams = {
  actor: SessionUser;
  startDate: string;
  endDate: string;
  effectiveNow: Date;
  departmentId?: string;
  userId?: string;
  statusFilter?: string;
  search?: string;
  page?: number;
  pageSize?: number;
};

export async function getMergedDtrRows(
  params: DtrQueryParams,
  db: PrismaClient = defaultPrisma
): Promise<{ rows: DtrRow[]; total: number }> {
  const { actor, startDate, endDate, effectiveNow } = params;
  if (!WORK_DATE_REGEX.test(startDate) || !WORK_DATE_REGEX.test(endDate)) {
    throw new AppError(400, "INVALID_DATE", "Dates must use YYYY-MM-DD format");
  }
  if (endDate < startDate) {
    throw new AppError(400, "INVALID_RANGE", "End date cannot precede start date");
  }
  const spanDays = diffCalendarDays(startDate, endDate) + 1;
  if (spanDays > MAX_DTR_RANGE_DAYS) {
    throw new AppError(
      400,
      "RANGE_TOO_LARGE",
      `Date range cannot exceed ${MAX_DTR_RANGE_DAYS} days`
    );
  }

  const rules = await getCompanyRules(db);
  const canViewAll = isAdminOrSuper(actor.role);
  const scopedUserId = canViewAll ? params.userId : actor.id;

  const userWhere: Prisma.UserWhereInput = {
    ...(scopedUserId ? { id: scopedUserId } : {}),
    ...(canViewAll && params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(canViewAll && params.search
      ? {
          OR: [
            { name: { contains: params.search } },
            { employeeCode: { contains: params.search } },
            { email: { contains: params.search } },
          ],
        }
      : {}),
  };

  const users = await db.user.findMany({
    where: userWhere,
    include: { department: true },
    orderBy: [{ name: "asc" }],
  });
  const userIds = users.map((u) => u.id);
  if (userIds.length === 0) {
    return { rows: [], total: 0 };
  }

  const [schedules, records, approvedLeaves] = await Promise.all([
    db.schedule.findMany({
      where: {
        userId: { in: userIds },
        workDate: { gte: startDate, lte: endDate },
        isRestDay: false,
      },
    }),
    db.attendanceRecord.findMany({
      where: {
        userId: { in: userIds },
        workDate: { gte: startDate, lte: endDate },
      },
    }),
    db.leaveRequest.findMany({
      where: {
        userId: { in: userIds },
        status: "APPROVED",
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      include: { leaveType: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const scheduleMap = new Map(schedules.map((s) => [`${s.userId}:${s.workDate}`, s]));
  const recordMap = new Map(records.map((r) => [`${r.userId}:${r.workDate}`, r]));

  const leaveMap = new Map<string, string>();
  for (const lv of approvedLeaves) {
    const clampedStart = lv.startDate < startDate ? startDate : lv.startDate;
    const clampedEnd = lv.endDate > endDate ? endDate : lv.endDate;
    for (const d of enumerateWorkDates(clampedStart, clampedEnd)) {
      leaveMap.set(`${lv.userId}:${d}`, lv.leaveType.name);
    }
  }

  const keySet = new Set<string>();
  for (const k of scheduleMap.keys()) keySet.add(k);
  for (const k of recordMap.keys()) keySet.add(k);
  for (const k of leaveMap.keys()) keySet.add(k);

  const holidaysByDate = effectiveShowPhHolidays(rules.showPhHolidays)
    ? getPhHolidaysInRange(startDate, endDate)
    : {};

  const merged: DtrRow[] = [];

  for (const key of keySet) {
    const [uid, workDate] = key.split(":");
    const u = userMap.get(uid);
    if (!u) continue;
    const sched = scheduleMap.get(key) ?? null;
    const rec = recordMap.get(key) ?? null;
    const leaveTypeName = leaveMap.get(key) ?? null;
    const holiday = holidaysByDate[workDate] ?? null;

    let displayStatus: DtrDisplayStatus;
    if (rec) {
      displayStatus = rec.status as DtrDisplayStatus;
    } else if (leaveTypeName) {
      displayStatus = "ON_LEAVE";
    } else if (sched) {
      const win = computeShiftWindow(
        sched.workDate,
        sched.startTime,
        sched.endTime,
        rules.timezone
      );
      displayStatus =
        effectiveNow.getTime() > win.scheduledEndAt.getTime()
          ? "ABSENT"
          : "NOT_CLOCKED_IN";
    } else {
      continue;
    }

    merged.push({
      rowKey: key,
      recordId: rec?.id ?? null,
      scheduleId: sched?.id ?? rec?.scheduleId ?? null,
      userId: u.id,
      employeeCode: u.employeeCode,
      employeeName: u.name,
      departmentName: u.department?.name ?? "Unassigned",
      workDate,
      shiftStart: sched?.startTime ?? null,
      shiftEnd: sched?.endTime ?? null,
      isOvernight: sched?.isOvernight ?? false,
      clockInAt: rec ? rec.clockInAt.toISOString() : null,
      clockOutAt: rec?.clockOutAt ? rec.clockOutAt.toISOString() : null,
      displayStatus,
      isLate: rec?.isLate ?? false,
      lateMinutes: rec?.lateMinutes ?? 0,
      isUndertime: rec?.isUndertime ?? false,
      undertimeMinutes: rec?.undertimeMinutes ?? 0,
      undertimeReason: rec?.undertimeReason ?? null,
      workedMinutes: rec?.workedMinutes ?? 0,
      adjustmentReason: rec?.adjustmentReason ?? null,
      leaveTypeName,
      holidayName: holiday?.name ?? null,
      holidayType: holiday?.type ?? null,
      holidayPayTag: holiday?.payTag ?? null,
    });
  }

  // Sort newest date first, then employee name ascending
  merged.sort((a, b) => {
    if (a.workDate !== b.workDate) return b.workDate.localeCompare(a.workDate);
    return a.employeeName.localeCompare(b.employeeName);
  });

  // Apply status filter (supports virtual statuses + LATE / UNDERTIME shortcuts)
  let filtered = merged;
  if (params.statusFilter && params.statusFilter !== "ALL") {
    if (params.statusFilter === "LATE") {
      filtered = merged.filter((r) => r.isLate);
    } else if (params.statusFilter === "UNDERTIME") {
      filtered = merged.filter((r) => r.isUndertime);
    } else {
      filtered = merged.filter((r) => r.displayStatus === params.statusFilter);
    }
  }

  const total = filtered.length;
  if (params.page && params.pageSize) {
    const startIdx = (params.page - 1) * params.pageSize;
    filtered = filtered.slice(startIdx, startIdx + params.pageSize);
  }

  return { rows: filtered, total };
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const formulaUnsafe = /^[=+\-@\t\r]/.test(str);
  const safe = formulaUnsafe ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function serializeDtrCsv(rows: DtrRow[], timeZone: string): string {
  const headers = [
    "Employee Code",
    "Employee Name",
    "Department",
    "Work Date",
    "Holiday",
    "Shift Start",
    "Shift End",
    "Clock In",
    "Clock Out",
    "Status",
    "Late (mins)",
    "Undertime (mins)",
    "Undertime Reason",
    "Worked (mins)",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.employeeCode,
        r.employeeName,
        r.departmentName,
        r.workDate,
        r.holidayName ? `${r.holidayName} (${r.holidayPayTag})` : "",
        r.shiftStart ?? "",
        r.shiftEnd ?? "",
        r.clockInAt ? formatTimeInTz(new Date(r.clockInAt), timeZone) : "",
        r.clockOutAt ? formatTimeInTz(new Date(r.clockOutAt), timeZone) : "",
        r.displayStatus,
        r.lateMinutes,
        r.undertimeMinutes,
        r.undertimeReason ?? "",
        r.workedMinutes,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return lines.join("\r\n");
}
