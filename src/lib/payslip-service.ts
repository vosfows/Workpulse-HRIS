import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import type { PayslipStatus, Role } from "./constants";
import type { SessionUser } from "./auth";
import { canManageUser, isAdminOrSuper } from "./rbac";
import { recordAuditLog } from "./audit";
import { getCompanyRules } from "./attendance-engine";
import { effectiveShowPhHolidays, getPhHolidaysInRange } from "./ph-holidays";
import {
  diffCalendarDays,
  enumerateWorkDates,
  getWeekdayInTz,
  WORK_DATE_REGEX,
} from "./time";
import { AppError } from "./http";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function canManagePayslipFor(
  actor: SessionUser,
  target: { id: string; role: Role }
): boolean {
  if (actor.role === "SUPER_ADMIN") return true;
  if (actor.role === "ADMIN") {
    return target.role === "EMPLOYEE" && target.id !== actor.id;
  }
  return false;
}

export type PayslipPreviewDto = {
  userId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  jobTitle: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  currencyCode: string;
  currencySymbol: string;
  monthlySalarySnapshot: number;
  basicPay: number;
  overtimePay: number;
  holidayPay: number;
  restdayPay: number;
  allowances: number;
  grossPay: number;
  daysWorked: number;
  lateMinutes: number;
  undertimeMinutes: number;
  overtimeHours: number;
  regularHolidayDays: number;
  specialHolidayDays: number;
  restdayWorkedDays: number;
  unpaidLeaveDays: number;
  lateDeduction: number;
  undertimeDeduction: number;
  sssDeduction: number;
  philhealthDeduction: number;
  pagibigDeduction: number;
  taxDeduction: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
  suggestedNotes: string;
  warnings: string[];
};

export async function previewPayslip(
  actor: SessionUser,
  input: { userId: string; periodStart: string; periodEnd: string; payDate?: string },
  db: PrismaClient = defaultPrisma
): Promise<PayslipPreviewDto> {
  if (!WORK_DATE_REGEX.test(input.periodStart) || !WORK_DATE_REGEX.test(input.periodEnd)) {
    throw new AppError(400, "INVALID_DATE", "Period dates must use YYYY-MM-DD format");
  }
  if (input.periodEnd < input.periodStart) {
    throw new AppError(400, "INVALID_RANGE", "Period end cannot precede period start");
  }
  const spanDays = diffCalendarDays(input.periodStart, input.periodEnd) + 1;
  if (spanDays > 31) {
    throw new AppError(400, "RANGE_TOO_LARGE", "Payslip period cannot exceed 31 days");
  }

  const target = await db.user.findUnique({
    where: { id: input.userId },
    include: { department: true },
  });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Employee not found");
  }
  if (!canManagePayslipFor(actor, { id: target.id, role: target.role as Role })) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to generate payslips for this user"
    );
  }

  const rules = await getCompanyRules(db);
  const showHolidays = effectiveShowPhHolidays(rules.showPhHolidays);
  const holidaysByDate = showHolidays
    ? getPhHolidaysInRange(input.periodStart, input.periodEnd)
    : {};

  const [records, approvedOt, approvedRestday, approvedLeaves, schedules] =
    await Promise.all([
      db.attendanceRecord.findMany({
        where: {
          userId: target.id,
          workDate: { gte: input.periodStart, lte: input.periodEnd },
        },
      }),
      db.attendanceRequest.findMany({
        where: {
          userId: target.id,
          type: "OVERTIME",
          status: "APPROVED",
          targetDate: { gte: input.periodStart, lte: input.periodEnd },
        },
      }),
      db.attendanceRequest.findMany({
        where: {
          userId: target.id,
          type: "RESTDAY_WORK",
          status: "APPROVED",
          targetDate: { gte: input.periodStart, lte: input.periodEnd },
        },
      }),
      db.leaveRequest.findMany({
        where: {
          userId: target.id,
          status: "APPROVED",
          startDate: { lte: input.periodEnd },
          endDate: { gte: input.periodStart },
        },
        include: { leaveType: true },
      }),
      db.schedule.findMany({
        where: {
          userId: target.id,
          workDate: { gte: input.periodStart, lte: input.periodEnd },
        },
      }),
    ]);

  const defaultWorkDaySet = new Set(
    rules.defaultWorkDays
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => n >= 1 && n <= 7)
  );
  const scheduleByDate = new Map(schedules.map((s) => [s.workDate, s]));

  const warnings: string[] = [];
  const monthlySalary = target.monthlySalary;
  if (monthlySalary <= 0) {
    warnings.push(
      "Employee monthly salary is set to 0 — update their profile under People or enter earnings manually."
    );
  }

  const dailyRate = monthlySalary / 22;
  const hourlyRate = dailyRate / 8;
  const minuteRate = hourlyRate / 60;
  const divisor = spanDays <= 16 ? 2 : 1;
  const basicPay = round2(monthlySalary / divisor);

  const completedRecords = records.filter((r) => r.status === "COMPLETED");
  const missedRecords = records.filter((r) => r.status === "MISSED_CLOCK_OUT");
  if (missedRecords.length > 0) {
    warnings.push(
      `${missedRecords.length} shift${missedRecords.length === 1 ? " has" : "s have"} Missed Clock-Out in this period (${missedRecords.map((m) => m.workDate).join(", ")}) — correct them first or proceed as-is.`
    );
  }

  const completedDates = new Set(completedRecords.map((r) => r.workDate));
  const approvedRestdayDates = new Set(approvedRestday.map((r) => r.targetDate));

  const approvedLeaveDates = new Set<string>();
  const unpaidLeaveDateSet = new Set<string>();
  for (const lv of approvedLeaves) {
    const start = lv.startDate < input.periodStart ? input.periodStart : lv.startDate;
    const end = lv.endDate > input.periodEnd ? input.periodEnd : lv.endDate;
    for (const d of enumerateWorkDates(start, end)) {
      approvedLeaveDates.add(d);
      if (!lv.leaveType.isPaid) {
        const sched = scheduleByDate.get(d);
        const isWorkday = sched
          ? !sched.isRestDay
          : defaultWorkDaySet.has(getWeekdayInTz(d));
        if (isWorkday) unpaidLeaveDateSet.add(d);
      }
    }
  }

  let lateMinutes = 0;
  let undertimeMinutes = 0;
  let regularHolidayDays = 0;
  let specialHolidayDays = 0;
  let restdayWorkedDays = 0;
  let holidayPayRaw = 0;
  let restdayPayRaw = 0;

  for (const rec of completedRecords) {
    lateMinutes += rec.lateMinutes;
    undertimeMinutes += rec.undertimeMinutes;

    const holiday = holidaysByDate[rec.workDate];
    const isApprovedRestday = approvedRestdayDates.has(rec.workDate);

    if (holiday) {
      if (holiday.type === "REGULAR") {
        regularHolidayDays++;
        holidayPayRaw += dailyRate * 1.0; // +100% on top of basic = Double Pay (2x)
      } else {
        specialHolidayDays++;
        // PH DOLE: Special Holiday on Rest Day = +50%; regular Special Holiday = +30% (no stacking onto restdayPay)
        holidayPayRaw += dailyRate * (isApprovedRestday ? 0.5 : 0.3);
      }
    } else if (isApprovedRestday) {
      restdayWorkedDays++;
      restdayPayRaw += dailyRate * 0.3;
    }
  }

  let overtimeHours = 0;
  for (const ot of approvedOt) {
    if (approvedLeaveDates.has(ot.targetDate)) continue;
    overtimeHours += ot.requestedHours ?? 0;
    if (!completedDates.has(ot.targetDate)) {
      warnings.push(
        `Approved OT on ${ot.targetDate} (${ot.requestedHours}h) has no completed attendance punch — included automatically.`
      );
    }
  }
  overtimeHours = round2(overtimeHours);

  const overtimePay = round2(overtimeHours * hourlyRate * 1.25);
  const holidayPay = round2(holidayPayRaw);
  const restdayPay = round2(restdayPayRaw);
  const allowances = 0;
  const grossPay = round2(basicPay + overtimePay + holidayPay + restdayPay + allowances);

  const lateDeduction = round2(lateMinutes * minuteRate);
  const undertimeDeduction = round2(undertimeMinutes * minuteRate);

  const unpaidLeaveDays = unpaidLeaveDateSet.size;
  const otherDeductions = round2(unpaidLeaveDays * dailyRate);

  // PH Statutory estimates apply ONLY when company currency is PHP
  let sssDeduction = 0;
  let philhealthDeduction = 0;
  let pagibigDeduction = 0;
  let taxDeduction = 0;

  if (rules.currencyCode === "PHP" && monthlySalary > 0) {
    sssDeduction = round2((Math.min(monthlySalary, 30000) * 0.045) / divisor);
    philhealthDeduction = round2(
      (Math.min(Math.max(monthlySalary, 10000), 100000) * 0.025) / divisor
    );
    pagibigDeduction = round2(200 / divisor);

    const monthlyStatutory =
      Math.min(monthlySalary, 30000) * 0.045 +
      Math.min(Math.max(monthlySalary, 10000), 100000) * 0.025 +
      200;
    const monthlyTaxable = Math.max(0, monthlySalary - monthlyStatutory);
    let monthlyTax = 0;
    if (monthlyTaxable > 66667) {
      monthlyTax = 8541.8 + (monthlyTaxable - 66667) * 0.25;
    } else if (monthlyTaxable > 33333) {
      monthlyTax = 1875 + (monthlyTaxable - 33333) * 0.2;
    } else if (monthlyTaxable > 20833) {
      monthlyTax = (monthlyTaxable - 20833) * 0.15;
    }
    taxDeduction = round2(monthlyTax / divisor);
  }

  const totalDeductions = round2(
    lateDeduction +
      undertimeDeduction +
      sssDeduction +
      philhealthDeduction +
      pagibigDeduction +
      taxDeduction +
      otherDeductions
  );
  const netPay = round2(Math.max(0, grossPay - totalDeductions));

  const noteParts: string[] = [];
  if (regularHolidayDays > 0) {
    noteParts.push(`${regularHolidayDays} Regular Holiday (2x Pay)`);
  }
  if (specialHolidayDays > 0) {
    noteParts.push(`${specialHolidayDays} Special Holiday`);
  }
  if (restdayWorkedDays > 0) {
    noteParts.push(`${restdayWorkedDays} Restday Work (+30%)`);
  }
  if (overtimeHours > 0) {
    noteParts.push(`${overtimeHours}h Approved OT`);
  }
  if (unpaidLeaveDays > 0) {
    noteParts.push(`Includes ${unpaidLeaveDays} unpaid leave day(s) deduction`);
  }

  return {
    userId: target.id,
    employeeName: target.name,
    employeeCode: target.employeeCode,
    departmentName: target.department?.name ?? "Unassigned",
    jobTitle: target.jobTitle,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    payDate: input.payDate ?? input.periodEnd,
    currencyCode: rules.currencyCode,
    currencySymbol: rules.currencySymbol,
    monthlySalarySnapshot: monthlySalary,
    basicPay,
    overtimePay,
    holidayPay,
    restdayPay,
    allowances,
    grossPay,
    daysWorked: completedRecords.length,
    lateMinutes,
    undertimeMinutes,
    overtimeHours,
    regularHolidayDays,
    specialHolidayDays,
    restdayWorkedDays,
    unpaidLeaveDays,
    lateDeduction,
    undertimeDeduction,
    sssDeduction,
    philhealthDeduction,
    pagibigDeduction,
    taxDeduction,
    otherDeductions,
    totalDeductions,
    netPay,
    suggestedNotes: noteParts.join(" • "),
    warnings,
  };
}

export type CreatePayslipInput = {
  userId: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  status: PayslipStatus;
  basicPay?: number;
  overtimePay?: number;
  holidayPay?: number;
  restdayPay?: number;
  allowances?: number;
  lateDeduction?: number;
  undertimeDeduction?: number;
  sssDeduction?: number;
  philhealthDeduction?: number;
  pagibigDeduction?: number;
  taxDeduction?: number;
  otherDeductions?: number;
  notes?: string | null;
};

export async function createPayslip(
  actor: SessionUser,
  input: CreatePayslipInput,
  db: PrismaClient = defaultPrisma
) {
  if (!WORK_DATE_REGEX.test(input.payDate)) {
    throw new AppError(400, "INVALID_DATE", "Pay date must use YYYY-MM-DD format");
  }

  const preview = await previewPayslip(
    actor,
    {
      userId: input.userId,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      payDate: input.payDate,
    },
    db
  );

  const num = (override: number | undefined, fallback: number) =>
    round2(Math.max(0, override !== undefined ? override : fallback));

  const basicPay = num(input.basicPay, preview.basicPay);
  const overtimePay = num(input.overtimePay, preview.overtimePay);
  const holidayPay = num(input.holidayPay, preview.holidayPay);
  const restdayPay = num(input.restdayPay, preview.restdayPay);
  const allowances = num(input.allowances, preview.allowances);
  const grossPay = round2(basicPay + overtimePay + holidayPay + restdayPay + allowances);

  const lateDeduction = num(input.lateDeduction, preview.lateDeduction);
  const undertimeDeduction = num(input.undertimeDeduction, preview.undertimeDeduction);
  const sssDeduction = num(input.sssDeduction, preview.sssDeduction);
  const philhealthDeduction = num(input.philhealthDeduction, preview.philhealthDeduction);
  const pagibigDeduction = num(input.pagibigDeduction, preview.pagibigDeduction);
  const taxDeduction = num(input.taxDeduction, preview.taxDeduction);
  const otherDeductions = num(input.otherDeductions, preview.otherDeductions);
  const totalDeductions = round2(
    lateDeduction +
      undertimeDeduction +
      sssDeduction +
      philhealthDeduction +
      pagibigDeduction +
      taxDeduction +
      otherDeductions
  );
  const netPay = round2(Math.max(0, grossPay - totalDeductions));

  try {
    return await db.$transaction(async (tx) => {
      const created = await tx.payslip.create({
        data: {
          userId: input.userId,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          payDate: input.payDate,
          status: input.status,
          monthlySalarySnapshot: preview.monthlySalarySnapshot,
          basicPay,
          overtimePay,
          holidayPay,
          restdayPay,
          allowances,
          grossPay,
          daysWorked: preview.daysWorked,
          lateMinutes: preview.lateMinutes,
          undertimeMinutes: preview.undertimeMinutes,
          overtimeHours: preview.overtimeHours,
          regularHolidayDays: preview.regularHolidayDays,
          specialHolidayDays: preview.specialHolidayDays,
          restdayWorkedDays: preview.restdayWorkedDays,
          lateDeduction,
          undertimeDeduction,
          sssDeduction,
          philhealthDeduction,
          pagibigDeduction,
          taxDeduction,
          otherDeductions,
          totalDeductions,
          netPay,
          notes:
            input.notes !== undefined
              ? input.notes?.trim() || null
              : preview.suggestedNotes || null,
          generatedById: actor.id,
          publishedAt: input.status === "PUBLISHED" ? new Date() : null,
        },
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: input.status === "PUBLISHED" ? "PAYSLIP_PUBLISHED" : "PAYSLIP_DRAFTED",
          entityType: "Payslip",
          entityId: created.id,
          summary: `${input.status === "PUBLISHED" ? "Published" : "Drafted"} payslip for ${preview.employeeName} (${input.periodStart} to ${input.periodEnd}, Net ${preview.currencySymbol}${netPay.toFixed(2)})`,
        },
        tx
      );

      return created;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_PAYSLIP",
        "A payslip already exists for this employee and pay period"
      );
    }
    throw err;
  }
}

export type UpdatePayslipInput = {
  status?: PayslipStatus;
  payDate?: string;
  basicPay?: number;
  overtimePay?: number;
  holidayPay?: number;
  restdayPay?: number;
  allowances?: number;
  lateDeduction?: number;
  undertimeDeduction?: number;
  sssDeduction?: number;
  philhealthDeduction?: number;
  pagibigDeduction?: number;
  taxDeduction?: number;
  otherDeductions?: number;
  notes?: string | null;
};

export async function updatePayslip(
  actor: SessionUser,
  id: string,
  input: UpdatePayslipInput,
  db: PrismaClient = defaultPrisma
) {
  const initial = await db.payslip.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!initial) {
    throw new AppError(404, "NOT_FOUND", "Payslip not found");
  }
  if (
    !canManagePayslipFor(actor, {
      id: initial.user.id,
      role: initial.user.role as Role,
    })
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to edit this payslip"
    );
  }
  if (initial.status === "PUBLISHED") {
    throw new AppError(
      409,
      "PAYSLIP_IMMUTABLE",
      "Published payslips cannot be modified"
    );
  }

  return db.$transaction(async (tx) => {
    // Serialize concurrent mutations on this employee's payslips
    await tx.user.update({
      where: { id: initial.userId },
      data: { updatedAt: new Date() },
    });

    const existing = await tx.payslip.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Payslip not found");
    }
    if (existing.status === "PUBLISHED") {
      throw new AppError(
        409,
        "PAYSLIP_IMMUTABLE",
        "Published payslips cannot be modified"
      );
    }

    const num = (override: number | undefined, current: number) =>
      round2(Math.max(0, override !== undefined ? override : current));

    const basicPay = num(input.basicPay, existing.basicPay);
    const overtimePay = num(input.overtimePay, existing.overtimePay);
    const holidayPay = num(input.holidayPay, existing.holidayPay);
    const restdayPay = num(input.restdayPay, existing.restdayPay);
    const allowances = num(input.allowances, existing.allowances);
    const grossPay = round2(basicPay + overtimePay + holidayPay + restdayPay + allowances);

    const lateDeduction = num(input.lateDeduction, existing.lateDeduction);
    const undertimeDeduction = num(input.undertimeDeduction, existing.undertimeDeduction);
    const sssDeduction = num(input.sssDeduction, existing.sssDeduction);
    const philhealthDeduction = num(input.philhealthDeduction, existing.philhealthDeduction);
    const pagibigDeduction = num(input.pagibigDeduction, existing.pagibigDeduction);
    const taxDeduction = num(input.taxDeduction, existing.taxDeduction);
    const otherDeductions = num(input.otherDeductions, existing.otherDeductions);
    const totalDeductions = round2(
      lateDeduction +
        undertimeDeduction +
        sssDeduction +
        philhealthDeduction +
        pagibigDeduction +
        taxDeduction +
        otherDeductions
    );
    const netPay = round2(Math.max(0, grossPay - totalDeductions));
    const nextStatus = input.status ?? (existing.status as PayslipStatus);

    const transitioned = await tx.payslip.updateMany({
      where: { id, status: "DRAFT" },
      data: {
        status: nextStatus,
        ...(input.payDate ? { payDate: input.payDate } : {}),
        basicPay,
        overtimePay,
        holidayPay,
        restdayPay,
        allowances,
        grossPay,
        lateDeduction,
        undertimeDeduction,
        sssDeduction,
        philhealthDeduction,
        pagibigDeduction,
        taxDeduction,
        otherDeductions,
        totalDeductions,
        netPay,
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        publishedAt: nextStatus === "PUBLISHED" ? new Date() : null,
      },
    });
    if (transitioned.count !== 1) {
      throw new AppError(
        409,
        "PAYSLIP_IMMUTABLE",
        "Published payslips cannot be modified"
      );
    }

    const updated = await tx.payslip.findUniqueOrThrow({ where: { id } });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: nextStatus === "PUBLISHED" ? "PAYSLIP_PUBLISHED" : "PAYSLIP_UPDATED",
        entityType: "Payslip",
        entityId: updated.id,
        summary: `${nextStatus === "PUBLISHED" ? "Published" : "Updated"} payslip for ${existing.user.name} (${existing.periodStart} to ${existing.periodEnd})`,
      },
      tx
    );

    return updated;
  });
}

export async function deleteDraftPayslip(
  actor: SessionUser,
  id: string,
  db: PrismaClient = defaultPrisma
) {
  const initial = await db.payslip.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!initial) {
    throw new AppError(404, "NOT_FOUND", "Payslip not found");
  }
  if (
    !canManagePayslipFor(actor, {
      id: initial.user.id,
      role: initial.user.role as Role,
    })
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to delete this payslip"
    );
  }
  if (initial.status === "PUBLISHED") {
    throw new AppError(
      409,
      "PAYSLIP_IMMUTABLE",
      "Published payslips cannot be deleted"
    );
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: initial.userId },
      data: { updatedAt: new Date() },
    });

    const deleted = await tx.payslip.deleteMany({
      where: { id, status: "DRAFT" },
    });
    if (deleted.count !== 1) {
      const current = await tx.payslip.findUnique({ where: { id } });
      if (current) {
        throw new AppError(
          409,
          "PAYSLIP_IMMUTABLE",
          "Published payslips cannot be deleted"
        );
      }
      throw new AppError(404, "NOT_FOUND", "Payslip not found");
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "PAYSLIP_DRAFT_DELETED",
        entityType: "Payslip",
        entityId: id,
        summary: `Deleted draft payslip for ${initial.user.name} (${initial.periodStart} to ${initial.periodEnd})`,
      },
      tx
    );
  });
}

function serializePayslip(
  p: Prisma.PayslipGetPayload<{
    include: {
      user: { include: { department: true } };
      generatedBy: { select: { name: true } };
    };
  }>,
  actor: SessionUser
) {
  const canManage = canManagePayslipFor(actor, {
    id: p.user.id,
    role: p.user.role as Role,
  });
  return {
    id: p.id,
    userId: p.userId,
    employeeCode: p.user.employeeCode,
    employeeName: p.user.name,
    employeeRole: p.user.role,
    jobTitle: p.user.jobTitle,
    departmentName: p.user.department?.name ?? "Unassigned",
    periodStart: p.periodStart,
    periodEnd: p.periodEnd,
    payDate: p.payDate,
    status: p.status as PayslipStatus,
    monthlySalarySnapshot: p.monthlySalarySnapshot,
    basicPay: p.basicPay,
    overtimePay: p.overtimePay,
    holidayPay: p.holidayPay,
    restdayPay: p.restdayPay,
    allowances: p.allowances,
    grossPay: p.grossPay,
    daysWorked: p.daysWorked,
    lateMinutes: p.lateMinutes,
    undertimeMinutes: p.undertimeMinutes,
    overtimeHours: p.overtimeHours,
    regularHolidayDays: p.regularHolidayDays,
    specialHolidayDays: p.specialHolidayDays,
    restdayWorkedDays: p.restdayWorkedDays,
    lateDeduction: p.lateDeduction,
    undertimeDeduction: p.undertimeDeduction,
    sssDeduction: p.sssDeduction,
    philhealthDeduction: p.philhealthDeduction,
    pagibigDeduction: p.pagibigDeduction,
    taxDeduction: p.taxDeduction,
    otherDeductions: p.otherDeductions,
    totalDeductions: p.totalDeductions,
    netPay: p.netPay,
    notes: p.notes,
    generatedByName: p.generatedBy?.name ?? null,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    canManage,
  };
}

export async function listPayslips(
  actor: SessionUser,
  filters: { scope?: "mine" | "team"; userId?: string; status?: string },
  db: PrismaClient = defaultPrisma
) {
  const manager = isAdminOrSuper(actor.role);
  const scope = manager ? filters.scope ?? "team" : "mine";

  const rows = await db.payslip.findMany({
    where:
      scope === "mine"
        ? { userId: actor.id, status: "PUBLISHED" }
        : {
            ...(actor.role === "ADMIN" ? { user: { role: "EMPLOYEE" } } : {}),
            ...(filters.userId ? { userId: filters.userId } : {}),
            ...(filters.status && filters.status !== "ALL"
              ? { status: filters.status }
              : {}),
          },
    include: {
      user: { include: { department: true } },
      generatedBy: { select: { name: true } },
    },
    orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
    take: 200,
  });

  return rows.map((r) => serializePayslip(r, actor));
}

export async function getPayslipById(
  actor: SessionUser,
  id: string,
  db: PrismaClient = defaultPrisma
) {
  const row = await db.payslip.findUnique({
    where: { id },
    include: {
      user: { include: { department: true } },
      generatedBy: { select: { name: true } },
    },
  });
  if (!row) {
    throw new AppError(404, "NOT_FOUND", "Payslip not found");
  }

  const isOwn = row.userId === actor.id;
  const canManage = canManagePayslipFor(actor, {
    id: row.user.id,
    role: row.user.role as Role,
  });

  if (isOwn && row.status === "PUBLISHED") {
    return serializePayslip(row, actor);
  }
  if (canManage) {
    return serializePayslip(row, actor);
  }
  // Hide existence of own DRAFTs or peer payslips cleanly with 404
  throw new AppError(404, "NOT_FOUND", "Payslip not found");
}

export function canUserGeneratePayslipFor(actor: SessionUser, targetRole: Role): boolean {
  return canManageUser(actor, targetRole);
}
