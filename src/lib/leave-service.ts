import { Prisma, type LeaveBalance, type LeaveRequest, type PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import type { Role } from "./constants";
import type { SessionUser } from "./auth";
import { canAdjustLeaveBalanceFor, canReviewLeaveFor } from "./rbac";
import { recordAuditLog } from "./audit";
import { getCompanyRules } from "./attendance-engine";
import { AppError } from "./http";
import {
  enumerateWorkDates,
  getWeekdayInTz,
  getWorkDateInTz,
  WORK_DATE_REGEX,
} from "./time";

export type LeaveBalanceView = {
  id: string;
  leaveTypeId: string;
  leaveTypeName: string;
  code: string;
  isPaid: boolean;
  year: number;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number;
  availableDays: number | null; // null = unlimited (unpaid / 0 cap)
};

function isCappedLeaveType(lt: { isPaid: boolean; annualAllowance: number }): boolean {
  return lt.isPaid || lt.annualAllowance > 0;
}

export async function ensureLeaveBalancesForYear(
  userId: string,
  year: number,
  db: PrismaClient | Prisma.TransactionClient = defaultPrisma
): Promise<void> {
  const activeTypes = await db.leaveType.findMany({ where: { isActive: true } });
  const existing = await db.leaveBalance.findMany({
    where: { userId, year },
    select: { leaveTypeId: true },
  });
  const existingIds = new Set(existing.map((e) => e.leaveTypeId));

  for (const lt of activeTypes) {
    if (!existingIds.has(lt.id)) {
      try {
        await db.leaveBalance.upsert({
          where: {
            userId_leaveTypeId_year: { userId, leaveTypeId: lt.id, year },
          },
          update: {},
          create: {
            userId,
            leaveTypeId: lt.id,
            year,
            allocatedDays: lt.annualAllowance,
            usedDays: 0,
          },
        });
      } catch (err) {
        if (
          !(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
        ) {
          throw err;
        }
      }
    }
  }
}

export async function getLeaveBalancesWithPending(
  userId: string,
  year: number,
  db: PrismaClient = defaultPrisma
): Promise<LeaveBalanceView[]> {
  await ensureLeaveBalancesForYear(userId, year, db);

  const [balances, pendingRequests] = await Promise.all([
    db.leaveBalance.findMany({
      where: { userId, year, leaveType: { isActive: true } },
      include: { leaveType: true },
      orderBy: { leaveType: { name: "asc" } },
    }),
    db.leaveRequest.findMany({
      where: {
        userId,
        status: "PENDING",
        startDate: { gte: `${year}-01-01`, lte: `${year}-12-31` },
      },
      select: { leaveTypeId: true, daysCount: true },
    }),
  ]);

  const pendingByType = new Map<string, number>();
  for (const pr of pendingRequests) {
    pendingByType.set(pr.leaveTypeId, (pendingByType.get(pr.leaveTypeId) ?? 0) + pr.daysCount);
  }

  return balances.map((b) => {
    const pendingDays = pendingByType.get(b.leaveTypeId) ?? 0;
    const capped = isCappedLeaveType(b.leaveType);
    const availableDays = capped
      ? Math.max(0, b.allocatedDays - b.usedDays - pendingDays)
      : null;

    return {
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: b.leaveType.name,
      code: b.leaveType.code,
      isPaid: b.leaveType.isPaid,
      year: b.year,
      allocatedDays: b.allocatedDays,
      usedDays: b.usedDays,
      pendingDays,
      availableDays,
    };
  });
}

export async function calculateLeaveDays(
  userId: string,
  startDate: string,
  endDate: string,
  db: PrismaClient = defaultPrisma
): Promise<{ daysCount: number; countedDates: string[]; year: number }> {
  if (!WORK_DATE_REGEX.test(startDate) || !WORK_DATE_REGEX.test(endDate)) {
    throw new AppError(400, "INVALID_DATE", "Dates must use YYYY-MM-DD format");
  }
  if (endDate < startDate) {
    throw new AppError(400, "INVALID_RANGE", "End date cannot be before start date");
  }
  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endDate.slice(0, 4));
  if (startYear !== endYear) {
    throw new AppError(
      400,
      "CROSS_YEAR_NOT_ALLOWED",
      "Leave requests cannot span two calendar years — please file separate requests for each year."
    );
  }

  const rules = await getCompanyRules(db);
  const defaultWorkDaySet = new Set(
    rules.defaultWorkDays
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => n >= 1 && n <= 7)
  );

  const schedules = await db.schedule.findMany({
    where: {
      userId,
      workDate: { gte: startDate, lte: endDate },
    },
  });
  const scheduleByDate = new Map(schedules.map((s) => [s.workDate, s]));

  const allDates = enumerateWorkDates(startDate, endDate);
  const countedDates: string[] = [];

  for (const d of allDates) {
    const sched = scheduleByDate.get(d);
    if (sched) {
      if (!sched.isRestDay) countedDates.push(d);
    } else if (defaultWorkDaySet.has(getWeekdayInTz(d))) {
      countedDates.push(d);
    }
  }

  return { daysCount: countedDates.length, countedDates, year: startYear };
}

export async function fileLeaveRequest(
  actor: SessionUser,
  input: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
  },
  db: PrismaClient = defaultPrisma
): Promise<LeaveRequest> {
  const reason = input.reason.trim();
  if (!reason) {
    throw new AppError(400, "REASON_REQUIRED", "Please provide a reason for your leave request");
  }

  const leaveType = await db.leaveType.findUnique({ where: { id: input.leaveTypeId } });
  if (!leaveType || !leaveType.isActive) {
    throw new AppError(404, "LEAVE_TYPE_NOT_FOUND", "Selected leave type is unavailable");
  }

  const { daysCount, countedDates, year } = await calculateLeaveDays(
    actor.id,
    input.startDate,
    input.endDate,
    db
  );
  if (daysCount <= 0) {
    throw new AppError(
      400,
      "ZERO_WORKDAYS",
      "Selected dates contain no scheduled workdays or company workdays"
    );
  }

  return db.$transaction(async (tx) => {
    // Acquire per-user serialization lock (SQLite write lock / Postgres row lock)
    await tx.user.update({
      where: { id: actor.id },
      data: { updatedAt: new Date() },
    });

    // Check overlapping PENDING or APPROVED leave
    const overlap = await tx.leaveRequest.findFirst({
      where: {
        userId: actor.id,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: input.endDate },
        endDate: { gte: input.startDate },
      },
    });
    if (overlap) {
      throw new AppError(
        409,
        "LEAVE_OVERLAP",
        `Selected dates overlap an existing ${overlap.status.toLowerCase()} leave (${overlap.startDate} to ${overlap.endDate})`
      );
    }

    // Check existing attendance records on requested dates
    const attendanceConflict = await tx.attendanceRecord.findFirst({
      where: {
        userId: actor.id,
        workDate: { in: countedDates },
      },
    });
    if (attendanceConflict) {
      throw new AppError(
        409,
        "ATTENDANCE_CONFLICT",
        `You already have an attendance record on ${attendanceConflict.workDate}`
      );
    }

    // Ensure and check leave balance atomically (accounting for pending requests)
    await ensureLeaveBalancesForYear(actor.id, year, tx);
    if (isCappedLeaveType(leaveType)) {
      const balance = await tx.leaveBalance.findUniqueOrThrow({
        where: {
          userId_leaveTypeId_year: {
            userId: actor.id,
            leaveTypeId: leaveType.id,
            year,
          },
        },
      });
      const pendingRows = await tx.leaveRequest.findMany({
        where: {
          userId: actor.id,
          leaveTypeId: leaveType.id,
          status: "PENDING",
          startDate: { gte: `${year}-01-01`, lte: `${year}-12-31` },
        },
        select: { daysCount: true },
      });
      const pendingDays = pendingRows.reduce((acc, r) => acc + r.daysCount, 0);
      const available = Math.max(0, balance.allocatedDays - balance.usedDays - pendingDays);
      if (daysCount > available) {
        throw new AppError(
          400,
          "INSUFFICIENT_BALANCE",
          `Insufficient ${leaveType.name} balance (${available} day${available === 1 ? "" : "s"} available, ${daysCount} requested)`
        );
      }
    }

    return tx.leaveRequest.create({
      data: {
        userId: actor.id,
        leaveTypeId: leaveType.id,
        startDate: input.startDate,
        endDate: input.endDate,
        daysCount,
        reason,
        status: "PENDING",
      },
    });
  });
}

export async function reviewLeaveRequest(
  actor: SessionUser,
  requestId: string,
  input: { decision: "APPROVED" | "REJECTED"; reviewNote?: string },
  db: PrismaClient = defaultPrisma
): Promise<LeaveRequest> {
  const note = input.reviewNote?.trim() || "";
  if (input.decision === "REJECTED" && !note) {
    throw new AppError(
      400,
      "REJECTION_REASON_REQUIRED",
      "A reason is required when rejecting a leave request"
    );
  }

  const req = await db.leaveRequest.findUnique({
    where: { id: requestId },
    include: { user: true, leaveType: true },
  });
  if (!req) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found");
  }
  if (req.status !== "PENDING") {
    throw new AppError(
      409,
      "ALREADY_REVIEWED",
      `Leave request is already ${req.status.toLowerCase()}`
    );
  }

  const activeSuperAdminCount = await db.user.count({
    where: { role: "SUPER_ADMIN", isActive: true },
  });
  if (
    !canReviewLeaveFor(
      actor,
      { id: req.user.id, role: req.user.role as Role },
      activeSuperAdminCount
    )
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to review this leave request"
    );
  }

  const year = Number(req.startDate.slice(0, 4));
  const isSoleSuperAdminSelfApproval =
    actor.id === req.user.id && actor.role === "SUPER_ADMIN" && activeSuperAdminCount <= 1;

  return db.$transaction(async (tx) => {
    // Acquire per-user serialization lock so concurrent approvals of different requests cannot exceed allocatedDays
    await tx.user.update({
      where: { id: req.userId },
      data: { updatedAt: new Date() },
    });

    if (input.decision === "APPROVED") {
      // Re-verify no attendance conflict was created since filing
      const attendanceConflict = await tx.attendanceRecord.findFirst({
        where: {
          userId: req.userId,
          workDate: { gte: req.startDate, lte: req.endDate },
        },
      });
      if (attendanceConflict) {
        throw new AppError(
          409,
          "ATTENDANCE_CONFLICT",
          `Employee already has an attendance record on ${attendanceConflict.workDate}`
        );
      }

      await ensureLeaveBalancesForYear(req.userId, year, tx);
      const balance = await tx.leaveBalance.findUniqueOrThrow({
        where: {
          userId_leaveTypeId_year: {
            userId: req.userId,
            leaveTypeId: req.leaveTypeId,
            year,
          },
        },
      });

      if (
        isCappedLeaveType(req.leaveType) &&
        balance.usedDays + req.daysCount > balance.allocatedDays
      ) {
        throw new AppError(
          400,
          "INSUFFICIENT_BALANCE",
          "Employee no longer has enough leave balance to approve this request"
        );
      }

      // Atomic conditional state transition prevents double deduction on concurrent clicks
      const transitioned = await tx.leaveRequest.updateMany({
        where: { id: req.id, status: "PENDING" },
        data: {
          status: "APPROVED",
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: note || null,
        },
      });
      if (transitioned.count !== 1) {
        throw new AppError(409, "ALREADY_REVIEWED", "Leave request was already processed");
      }

      await tx.leaveBalance.update({
        where: { id: balance.id },
        data: { usedDays: { increment: req.daysCount } },
      });
    } else {
      const transitioned = await tx.leaveRequest.updateMany({
        where: { id: req.id, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: note,
        },
      });
      if (transitioned.count !== 1) {
        throw new AppError(409, "ALREADY_REVIEWED", "Leave request was already processed");
      }
    }

    const finalRecord = await tx.leaveRequest.findUniqueOrThrow({ where: { id: req.id } });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: input.decision === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
        entityType: "LeaveRequest",
        entityId: req.id,
        summary: `${input.decision === "APPROVED" ? "Approved" : "Rejected"} ${req.user.name}'s ${req.leaveType.name} (${req.startDate} to ${req.endDate}, ${req.daysCount}d)${isSoleSuperAdminSelfApproval ? " [sole Super Admin fallback]" : ""}`,
        metadata: { decision: input.decision, reviewNote: note || null, daysCount: req.daysCount },
      },
      tx
    );

    return finalRecord;
  });
}

export async function cancelOrRevokeLeaveRequest(
  actor: SessionUser,
  requestId: string,
  reason?: string,
  db: PrismaClient = defaultPrisma,
  effectiveNow: Date = new Date()
): Promise<LeaveRequest> {
  const req = await db.leaveRequest.findUnique({
    where: { id: requestId },
    include: { user: true, leaveType: true },
  });
  if (!req) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found");
  }

  // Case 1: Requester cancels their own PENDING request
  if (req.status === "PENDING") {
    if (req.userId !== actor.id) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only the requester can cancel a pending leave request"
      );
    }
    const res = await db.leaveRequest.updateMany({
      where: { id: req.id, status: "PENDING" },
      data: { status: "CANCELLED", reviewNote: reason?.trim() || "Cancelled by requester" },
    });
    if (res.count !== 1) {
      throw new AppError(409, "ALREADY_PROCESSED", "Leave request is no longer pending");
    }
    return db.leaveRequest.findUniqueOrThrow({ where: { id: req.id } });
  }

  // Case 2: Admin / Super Admin revokes a future APPROVED request within role scope
  if (req.status === "APPROVED") {
    const activeSuperAdminCount = await db.user.count({
      where: { role: "SUPER_ADMIN", isActive: true },
    });
    if (
      !canReviewLeaveFor(
        actor,
        { id: req.user.id, role: req.user.role as Role },
        activeSuperAdminCount
      )
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have permission to revoke an approved leave"
      );
    }

    const rules = await getCompanyRules(db);
    const today = getWorkDateInTz(effectiveNow, rules.timezone);
    if (req.startDate < today) {
      throw new AppError(
        400,
        "PAST_LEAVE",
        "Only upcoming approved leaves can be revoked"
      );
    }

    const year = Number(req.startDate.slice(0, 4));
    return db.$transaction(async (tx) => {
      const transitioned = await tx.leaveRequest.updateMany({
        where: { id: req.id, status: "APPROVED" },
        data: {
          status: "CANCELLED",
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: reason?.trim() || "Approved leave revoked by HR",
        },
      });
      if (transitioned.count !== 1) {
        throw new AppError(409, "ALREADY_PROCESSED", "Leave was already modified");
      }

      const bal = await tx.leaveBalance.findUnique({
        where: {
          userId_leaveTypeId_year: {
            userId: req.userId,
            leaveTypeId: req.leaveTypeId,
            year,
          },
        },
      });
      if (bal) {
        const nextUsed = Math.max(0, bal.usedDays - req.daysCount);
        await tx.leaveBalance.update({
          where: { id: bal.id },
          data: { usedDays: nextUsed },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "LEAVE_REVOKED",
          entityType: "LeaveRequest",
          entityId: req.id,
          summary: `Revoked approved ${req.leaveType.name} for ${req.user.name} (${req.startDate} to ${req.endDate}) and restored ${req.daysCount}d`,
          metadata: { reason: reason?.trim() || null, daysRestored: req.daysCount },
        },
        tx
      );

      return tx.leaveRequest.findUniqueOrThrow({ where: { id: req.id } });
    });
  }

  throw new AppError(
    400,
    "INVALID_STATE",
    `Cannot cancel a leave request with status ${req.status}`
  );
}

export async function adjustLeaveBalance(
  actor: SessionUser,
  input: {
    targetUserId: string;
    leaveTypeId: string;
    year: number;
    allocatedDays: number;
    reason: string;
  },
  db: PrismaClient = defaultPrisma
): Promise<LeaveBalance> {
  const reason = input.reason.trim();
  if (!reason) {
    throw new AppError(400, "REASON_REQUIRED", "An adjustment reason is required");
  }
  if (input.allocatedDays < 0 || input.allocatedDays > 365) {
    throw new AppError(400, "INVALID_ALLOCATION", "Allocated days must be between 0 and 365");
  }

  const target = await db.user.findUnique({ where: { id: input.targetUserId } });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Employee not found");
  }
  if (!canAdjustLeaveBalanceFor(actor, { id: target.id, role: target.role as Role })) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to adjust this user's leave balance"
    );
  }

  await ensureLeaveBalancesForYear(target.id, input.year, db);

  const balances = await getLeaveBalancesWithPending(target.id, input.year, db);
  const current = balances.find((b) => b.leaveTypeId === input.leaveTypeId);
  if (!current) {
    throw new AppError(404, "BALANCE_NOT_FOUND", "Leave balance entry not found");
  }

  const minimumAllowed = current.usedDays + current.pendingDays;
  if (input.allocatedDays < minimumAllowed) {
    throw new AppError(
      400,
      "BELOW_USED_AND_PENDING",
      `Allocation cannot be set below used + pending days (${minimumAllowed})`
    );
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.leaveBalance.update({
      where: { id: current.id },
      data: { allocatedDays: input.allocatedDays },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "LEAVE_BALANCE_ADJUSTED",
        entityType: "LeaveBalance",
        entityId: updated.id,
        summary: `Adjusted ${target.name}'s ${current.leaveTypeName} (${input.year}) from ${current.allocatedDays}d to ${input.allocatedDays}d: ${reason}`,
        metadata: {
          previousAllocated: current.allocatedDays,
          newAllocated: input.allocatedDays,
          reason,
        },
      },
      tx
    );

    return updated;
  });
}
