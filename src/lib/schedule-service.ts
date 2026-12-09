import type { PrismaClient, Schedule } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import { MAX_DTR_RANGE_DAYS, type Role } from "./constants";
import type { SessionUser } from "./auth";
import { canPlotScheduleFor, isAdminOrSuper } from "./rbac";
import { recordAuditLog } from "./audit";
import { AppError } from "./http";
import {
  addDaysToWorkDate,
  diffCalendarDays,
  enumerateWorkDates,
  getMondayOfWeek,
  getWeekdayInTz,
  HHMM_REGEX,
  WORK_DATE_REGEX,
} from "./time";
import {
  effectiveShowPhHolidays,
  getMonthCalendarBounds,
  getPhHolidaysInRange,
  MONTH_YYYYMM_REGEX,
  type PhHoliday,
} from "./ph-holidays";
import { getCompanyRules } from "./attendance-engine";

export type UpsertScheduleInput = {
  userId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  isRestDay: boolean;
  notes?: string | null;
};

export type BulkPlotInput = {
  userIds?: string[];
  departmentId?: string;
  startDate: string;
  endDate: string;
  weekdays: number[]; // 1=Mon..7=Sun
  startTime: string;
  endTime: string;
  isRestDay: boolean;
  notes?: string | null;
  skipExisting: boolean;
  skipApprovedLeaves: boolean;
};

export async function getWeeklyScheduleGrid(
  actor: SessionUser,
  params: { weekStart: string; departmentId?: string; search?: string },
  db: PrismaClient = defaultPrisma
) {
  if (!WORK_DATE_REGEX.test(params.weekStart)) {
    throw new AppError(400, "INVALID_DATE", "weekStart must be YYYY-MM-DD");
  }
  const monday = getMondayOfWeek(params.weekStart);
  const weekDates = enumerateWorkDates(monday, addDaysToWorkDate(monday, 6));
  const sunday = weekDates[6];
  const adminView = isAdminOrSuper(actor.role);

  const employees = await db.user.findMany({
    where: {
      isActive: true,
      ...(adminView ? {} : { id: actor.id }),
      ...(adminView && params.departmentId ? { departmentId: params.departmentId } : {}),
      ...(adminView && params.search
        ? {
            OR: [
              { name: { contains: params.search } },
              { employeeCode: { contains: params.search } },
            ],
          }
        : {}),
    },
    include: { department: true },
    orderBy: [{ role: "desc" }, { name: "asc" }],
  });

  const userIds = employees.map((e) => e.id);
  const [schedules, leaves, attendance] = await Promise.all([
    db.schedule.findMany({
      where: {
        userId: { in: userIds },
        workDate: { gte: monday, lte: sunday },
      },
    }),
    db.leaveRequest.findMany({
      where: {
        userId: { in: userIds },
        status: "APPROVED",
        startDate: { lte: sunday },
        endDate: { gte: monday },
      },
      include: { leaveType: true },
    }),
    db.attendanceRecord.findMany({
      where: {
        userId: { in: userIds },
        workDate: { gte: monday, lte: sunday },
      },
      select: { id: true, userId: true, workDate: true, status: true, isLate: true, isUndertime: true },
    }),
  ]);

  const schedulesByUserDate: Record<string, Schedule> = {};
  for (const s of schedules) {
    schedulesByUserDate[`${s.userId}:${s.workDate}`] = s;
  }

  const leavesByUserDate: Record<string, { leaveTypeName: string; code: string }> = {};
  for (const l of leaves) {
    const start = l.startDate < monday ? monday : l.startDate;
    const end = l.endDate > sunday ? sunday : l.endDate;
    for (const d of enumerateWorkDates(start, end)) {
      leavesByUserDate[`${l.userId}:${d}`] = {
        leaveTypeName: l.leaveType.name,
        code: l.leaveType.code,
      };
    }
  }

  const attendanceByUserDate: Record<
    string,
    { id: string; status: string; isLate: boolean; isUndertime: boolean }
  > = {};
  for (const a of attendance) {
    attendanceByUserDate[`${a.userId}:${a.workDate}`] = {
      id: a.id,
      status: a.status,
      isLate: a.isLate,
      isUndertime: a.isUndertime,
    };
  }

  const rules = await getCompanyRules(db);
  const phHolidaysEnabled = effectiveShowPhHolidays(rules.showPhHolidays);
  const holidaysByDate: Record<string, PhHoliday> = phHolidaysEnabled
    ? getPhHolidaysInRange(monday, sunday)
    : {};

  return {
    weekStart: monday,
    weekDates,
    employees: employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: e.name,
      role: e.role as Role,
      jobTitle: e.jobTitle,
      departmentId: e.departmentId,
      departmentName: e.department?.name ?? "Unassigned",
      canEdit: canPlotScheduleFor(actor, e.role as Role),
    })),
    schedulesByUserDate,
    leavesByUserDate,
    attendanceByUserDate,
    holidaysByDate,
    phHolidaysEnabled,
  };
}

export async function getMonthlyScheduleCalendar(
  actor: SessionUser,
  params: { month: string; userId?: string; todayWorkDate: string },
  db: PrismaClient = defaultPrisma
) {
  if (!MONTH_YYYYMM_REGEX.test(params.month)) {
    throw new AppError(400, "INVALID_MONTH", "month must use YYYY-MM format");
  }

  const targetUserId =
    isAdminOrSuper(actor.role) && params.userId ? params.userId : actor.id;

  const employee = await db.user.findUnique({
    where: { id: targetUserId },
    include: { department: true },
  });
  if (!employee) {
    throw new AppError(404, "USER_NOT_FOUND", "Employee not found");
  }

  const bounds = getMonthCalendarBounds(params.month);
  const { firstDate, lastDate, gridStartDate, gridEndDate, gridDates } = bounds;

  const [schedules, leaves, attendance] = await Promise.all([
    db.schedule.findMany({
      where: {
        userId: employee.id,
        workDate: { gte: gridStartDate, lte: gridEndDate },
      },
    }),
    db.leaveRequest.findMany({
      where: {
        userId: employee.id,
        status: "APPROVED",
        startDate: { lte: gridEndDate },
        endDate: { gte: gridStartDate },
      },
      include: { leaveType: true },
    }),
    db.attendanceRecord.findMany({
      where: {
        userId: employee.id,
        workDate: { gte: gridStartDate, lte: gridEndDate },
      },
      select: {
        id: true,
        workDate: true,
        status: true,
        isLate: true,
        lateMinutes: true,
        isUndertime: true,
        undertimeMinutes: true,
        clockInAt: true,
        clockOutAt: true,
      },
    }),
  ]);

  const schedulesByDate: Record<string, Schedule> = {};
  for (const s of schedules) {
    schedulesByDate[s.workDate] = s;
  }

  const leavesByDate: Record<string, { leaveTypeName: string; code: string }> = {};
  for (const lv of leaves) {
    const start = lv.startDate < gridStartDate ? gridStartDate : lv.startDate;
    const end = lv.endDate > gridEndDate ? gridEndDate : lv.endDate;
    for (const d of enumerateWorkDates(start, end)) {
      leavesByDate[d] = {
        leaveTypeName: lv.leaveType.name,
        code: lv.leaveType.code,
      };
    }
  }

  const attendanceByDate: Record<
    string,
    {
      id: string;
      status: string;
      isLate: boolean;
      lateMinutes: number;
      isUndertime: boolean;
      undertimeMinutes: number;
      clockInAt: string;
      clockOutAt: string | null;
    }
  > = {};
  for (const a of attendance) {
    attendanceByDate[a.workDate] = {
      id: a.id,
      status: a.status,
      isLate: a.isLate,
      lateMinutes: a.lateMinutes,
      isUndertime: a.isUndertime,
      undertimeMinutes: a.undertimeMinutes,
      clockInAt: a.clockInAt.toISOString(),
      clockOutAt: a.clockOutAt ? a.clockOutAt.toISOString() : null,
    };
  }

  const rules = await getCompanyRules(db);
  const phHolidaysEnabled = effectiveShowPhHolidays(rules.showPhHolidays);
  const holidaysByDate: Record<string, PhHoliday> = phHolidaysEnabled
    ? getPhHolidaysInRange(gridStartDate, gridEndDate)
    : {};

  // Compute monthly summary strictly for dates within [firstDate..lastDate]
  const monthDates = enumerateWorkDates(firstDate, lastDate);
  let workdaysCount = 0;
  let restDaysCount = 0;
  let leaveDaysCount = 0;
  let phHolidaysCount = 0;
  let holidayShiftsCount = 0;

  for (const d of monthDates) {
    const sched = schedulesByDate[d];
    const leave = leavesByDate[d];
    const holiday = holidaysByDate[d];

    if (holiday) phHolidaysCount++;
    if (leave) {
      leaveDaysCount++;
    } else if (sched) {
      if (sched.isRestDay) {
        restDaysCount++;
      } else {
        workdaysCount++;
        if (holiday) holidayShiftsCount++;
      }
    }
  }

  return {
    month: params.month,
    firstDate,
    lastDate,
    gridDates,
    todayWorkDate: params.todayWorkDate,
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      name: employee.name,
      role: employee.role as Role,
      jobTitle: employee.jobTitle,
      departmentName: employee.department?.name ?? "Unassigned",
    },
    schedulesByDate,
    leavesByDate,
    attendanceByDate,
    holidaysByDate,
    phHolidaysEnabled,
    summary: {
      workdaysCount,
      restDaysCount,
      leaveDaysCount,
      phHolidaysCount,
      holidayShiftsCount,
    },
  };
}

export async function upsertSchedule(
  actor: SessionUser,
  input: UpsertScheduleInput,
  db: PrismaClient = defaultPrisma
): Promise<{ schedule: Schedule; warningExistingAttendance: boolean }> {
  if (!WORK_DATE_REGEX.test(input.workDate)) {
    throw new AppError(400, "INVALID_DATE", "workDate must be YYYY-MM-DD");
  }
  if (!input.isRestDay) {
    if (!HHMM_REGEX.test(input.startTime) || !HHMM_REGEX.test(input.endTime)) {
      throw new AppError(400, "INVALID_TIME", "Shift times must use HH:mm format");
    }
    if (input.startTime === input.endTime) {
      throw new AppError(400, "INVALID_SHIFT", "Start and end times cannot be identical");
    }
  }

  const target = await db.user.findUnique({ where: { id: input.userId } });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Employee not found");
  }
  if (!canPlotScheduleFor(actor, target.role as Role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to plot schedules for this user"
    );
  }

  const startTime = input.isRestDay ? "00:00" : input.startTime;
  const endTime = input.isRestDay ? "00:00" : input.endTime;
  const isOvernight = input.isRestDay ? false : endTime <= startTime;

  const existingAttendance = await db.attendanceRecord.findUnique({
    where: { userId_workDate: { userId: target.id, workDate: input.workDate } },
    select: { id: true },
  });

  const schedule = await db.schedule.upsert({
    where: { userId_workDate: { userId: target.id, workDate: input.workDate } },
    update: {
      startTime,
      endTime,
      isOvernight,
      isRestDay: input.isRestDay,
      notes: input.notes?.trim() || null,
      createdById: actor.id,
    },
    create: {
      userId: target.id,
      workDate: input.workDate,
      startTime,
      endTime,
      isOvernight,
      isRestDay: input.isRestDay,
      notes: input.notes?.trim() || null,
      createdById: actor.id,
    },
  });

  return {
    schedule,
    warningExistingAttendance: existingAttendance !== null,
  };
}

export async function bulkPlotSchedules(
  actor: SessionUser,
  input: BulkPlotInput,
  db: PrismaClient = defaultPrisma
): Promise<{ createdCount: number; updatedCount: number; skippedCount: number }> {
  if (!isAdminOrSuper(actor.role)) {
    throw new AppError(403, "FORBIDDEN", "Only Admins and Super Admins can bulk plot schedules");
  }
  if (!WORK_DATE_REGEX.test(input.startDate) || !WORK_DATE_REGEX.test(input.endDate)) {
    throw new AppError(400, "INVALID_DATE", "Dates must use YYYY-MM-DD format");
  }
  if (input.endDate < input.startDate) {
    throw new AppError(400, "INVALID_RANGE", "End date cannot precede start date");
  }
  const spanDays = diffCalendarDays(input.startDate, input.endDate) + 1;
  if (spanDays > MAX_DTR_RANGE_DAYS) {
    throw new AppError(
      400,
      "RANGE_TOO_LARGE",
      `Bulk plot range cannot exceed ${MAX_DTR_RANGE_DAYS} days`
    );
  }
  if (input.weekdays.length === 0) {
    throw new AppError(400, "WEEKDAYS_REQUIRED", "Select at least one day of the week");
  }
  if (!input.isRestDay) {
    if (!HHMM_REGEX.test(input.startTime) || !HHMM_REGEX.test(input.endTime)) {
      throw new AppError(400, "INVALID_TIME", "Shift times must use HH:mm format");
    }
    if (input.startTime === input.endTime) {
      throw new AppError(400, "INVALID_SHIFT", "Start and end times cannot be identical");
    }
  }

  let targetUsers = await db.user.findMany({
    where: {
      isActive: true,
      ...(input.userIds && input.userIds.length > 0
        ? { id: { in: input.userIds } }
        : input.departmentId
          ? { departmentId: input.departmentId }
          : {}),
    },
  });

  if (input.userIds && input.userIds.length > 0) {
    for (const u of targetUsers) {
      if (!canPlotScheduleFor(actor, u.role as Role)) {
        throw new AppError(
          403,
          "FORBIDDEN",
          `You do not have permission to plot schedules for ${u.name}`
        );
      }
    }
  } else {
    // Department/company bulk select filters down to roles the actor is allowed to plot
    targetUsers = targetUsers.filter((u) => canPlotScheduleFor(actor, u.role as Role));
  }

  if (targetUsers.length === 0) {
    throw new AppError(400, "NO_TARGET_USERS", "No eligible employees selected for bulk plotting");
  }

  const weekdaySet = new Set(input.weekdays);
  const candidateDates = enumerateWorkDates(input.startDate, input.endDate).filter((d) =>
    weekdaySet.has(getWeekdayInTz(d))
  );
  if (candidateDates.length === 0) {
    return { createdCount: 0, updatedCount: 0, skippedCount: 0 };
  }

  const userIds = targetUsers.map((u) => u.id);
  const [existingSchedules, approvedLeaves] = await Promise.all([
    db.schedule.findMany({
      where: {
        userId: { in: userIds },
        workDate: { gte: input.startDate, lte: input.endDate },
      },
      select: { userId: true, workDate: true },
    }),
    input.skipApprovedLeaves
      ? db.leaveRequest.findMany({
          where: {
            userId: { in: userIds },
            status: "APPROVED",
            startDate: { lte: input.endDate },
            endDate: { gte: input.startDate },
          },
        })
      : Promise.resolve([]),
  ]);

  const existingSet = new Set(existingSchedules.map((s) => `${s.userId}:${s.workDate}`));
  const leaveSet = new Set<string>();
  for (const lv of approvedLeaves) {
    const s = lv.startDate < input.startDate ? input.startDate : lv.startDate;
    const e = lv.endDate > input.endDate ? input.endDate : lv.endDate;
    for (const d of enumerateWorkDates(s, e)) {
      leaveSet.add(`${lv.userId}:${d}`);
    }
  }

  const startTime = input.isRestDay ? "00:00" : input.startTime;
  const endTime = input.isRestDay ? "00:00" : input.endTime;
  const isOvernight = input.isRestDay ? false : endTime <= startTime;

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  await db.$transaction(async (tx) => {
    for (const u of targetUsers) {
      for (const workDate of candidateDates) {
        const key = `${u.id}:${workDate}`;
        if (input.skipApprovedLeaves && leaveSet.has(key)) {
          skippedCount++;
          continue;
        }
        const exists = existingSet.has(key);
        if (input.skipExisting && exists) {
          skippedCount++;
          continue;
        }

        await tx.schedule.upsert({
          where: { userId_workDate: { userId: u.id, workDate } },
          update: {
            startTime,
            endTime,
            isOvernight,
            isRestDay: input.isRestDay,
            notes: input.notes?.trim() || null,
            createdById: actor.id,
          },
          create: {
            userId: u.id,
            workDate,
            startTime,
            endTime,
            isOvernight,
            isRestDay: input.isRestDay,
            notes: input.notes?.trim() || null,
            createdById: actor.id,
          },
        });

        if (exists) updatedCount++;
        else createdCount++;
      }
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "SCHEDULE_BULK_PLOT",
        entityType: "Schedule",
        entityId: `${input.startDate}..${input.endDate}`,
        summary: `Bulk plotted ${createdCount + updatedCount} shifts (${input.isRestDay ? "Rest Day" : `${startTime}-${endTime}`}) for ${targetUsers.length} user(s)`,
        metadata: { createdCount, updatedCount, skippedCount },
      },
      tx
    );
  });

  return { createdCount, updatedCount, skippedCount };
}

export async function deleteSchedule(
  actor: SessionUser,
  scheduleId: string,
  db: PrismaClient = defaultPrisma
): Promise<void> {
  const existing = await db.schedule.findUnique({
    where: { id: scheduleId },
    include: { user: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Schedule not found");
  }
  if (!canPlotScheduleFor(actor, existing.user.role as Role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to clear this schedule"
    );
  }
  await db.schedule.delete({ where: { id: scheduleId } });
}
