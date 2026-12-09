import type { AttendanceRequest, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import {
  DISPUTE_CATEGORIES,
  type AttendanceRequestType,
  type DisputeCategory,
  type Role,
} from "./constants";
import type { SessionUser } from "./auth";
import { canReviewLeaveFor, isAdminOrSuper } from "./rbac";
import { recordAuditLog } from "./audit";
import {
  calculateLate,
  calculateUndertime,
  calculateWorkedMinutes,
  getCompanyRules,
} from "./attendance-engine";
import {
  addDaysToWorkDate,
  computeShiftWindow,
  HHMM_REGEX,
  WORK_DATE_REGEX,
  zonedDateTimeToUtc,
} from "./time";
import { AppError } from "./http";

export type CreateAttendanceRequestInput = {
  type: AttendanceRequestType;
  targetDate: string;
  requestedStartTime?: string | null;
  requestedEndTime?: string | null;
  disputeCategory?: DisputeCategory | null;
  reason: string;
};

function computeHoursBetweenHHmm(startHHmm: string, endHHmm: string): number {
  const [sh, sm] = startHHmm.split(":").map(Number);
  const [eh, em] = endHHmm.split(":").map(Number);
  let diffMins = eh * 60 + em - (sh * 60 + sm);
  if (diffMins <= 0) diffMins += 24 * 60;
  return Math.round((diffMins / 60) * 100) / 100;
}

export async function createAttendanceRequest(
  actor: SessionUser,
  input: CreateAttendanceRequestInput,
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRequest> {
  if (!WORK_DATE_REGEX.test(input.targetDate)) {
    throw new AppError(400, "INVALID_DATE", "Target date must use YYYY-MM-DD format");
  }
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new AppError(400, "REASON_REQUIRED", "Please provide a brief reason");
  }

  const startTime = input.requestedStartTime?.trim() || null;
  const endTime = input.requestedEndTime?.trim() || null;
  let requestedHours: number | null = null;
  let disputeCategory: string | null = null;

  if (input.type === "DISPUTE") {
    if (
      !input.disputeCategory ||
      !DISPUTE_CATEGORIES.includes(input.disputeCategory)
    ) {
      throw new AppError(400, "CATEGORY_REQUIRED", "Select a valid dispute category");
    }
    disputeCategory = input.disputeCategory;
  } else {
    if (!startTime || !endTime || !HHMM_REGEX.test(startTime) || !HHMM_REGEX.test(endTime)) {
      throw new AppError(
        400,
        "TIME_REQUIRED",
        "Both start time and end time (HH:mm) are required"
      );
    }
    if (startTime === endTime) {
      throw new AppError(400, "INVALID_TIME_RANGE", "Start and end times cannot be identical");
    }
    if (input.type === "OVERTIME") {
      requestedHours = computeHoursBetweenHHmm(startTime, endTime);
      if (requestedHours < 0.5 || requestedHours > 12) {
        throw new AppError(
          400,
          "INVALID_OT_HOURS",
          "Overtime duration must be between 0.5 and 12 hours"
        );
      }
    }
  }

  return db.$transaction(async (tx) => {
    // Per-user serialization lock
    await tx.user.update({
      where: { id: actor.id },
      data: { updatedAt: new Date() },
    });

    const approvedLeave = await tx.leaveRequest.findFirst({
      where: {
        userId: actor.id,
        status: "APPROVED",
        startDate: { lte: input.targetDate },
        endDate: { gte: input.targetDate },
      },
    });

    const schedule = await tx.schedule.findUnique({
      where: { userId_workDate: { userId: actor.id, workDate: input.targetDate } },
    });

    const attendance = await tx.attendanceRecord.findUnique({
      where: { userId_workDate: { userId: actor.id, workDate: input.targetDate } },
    });

    if (input.type === "CHANGE_ATTENDANCE") {
      if (approvedLeave) {
        throw new AppError(
          409,
          "ON_APPROVED_LEAVE",
          "Cannot request attendance change on an approved leave date"
        );
      }
      if (!schedule || schedule.isRestDay) {
        throw new AppError(
          400,
          "NO_SCHEDULE",
          "No active work shift is plotted for that date"
        );
      }
      if (!schedule.isOvernight && endTime! <= startTime!) {
        throw new AppError(
          400,
          "INVALID_TIME_RANGE",
          "Clock-out time must be later than clock-in time for a day shift"
        );
      }
      const dup = await tx.attendanceRequest.findFirst({
        where: {
          userId: actor.id,
          type: "CHANGE_ATTENDANCE",
          targetDate: input.targetDate,
          status: "PENDING",
        },
      });
      if (dup) {
        throw new AppError(
          409,
          "DUPLICATE_REQUEST",
          "You already have a pending Change Attendance request for that date"
        );
      }
    }

    if (input.type === "CHANGE_SHIFT") {
      if (approvedLeave) {
        throw new AppError(
          409,
          "ON_APPROVED_LEAVE",
          "Cannot change shift on an approved leave date"
        );
      }
      if (!schedule || schedule.isRestDay) {
        throw new AppError(
          400,
          "REST_OR_UNPLOTTED",
          "Change Shift only applies to an existing work shift — use Restday Work for rest days"
        );
      }
      if (attendance) {
        throw new AppError(
          409,
          "ATTENDANCE_EXISTS",
          "Cannot change shift for a date that already has an attendance log"
        );
      }
      const dup = await tx.attendanceRequest.findFirst({
        where: {
          userId: actor.id,
          type: "CHANGE_SHIFT",
          targetDate: input.targetDate,
          status: "PENDING",
        },
      });
      if (dup) {
        throw new AppError(
          409,
          "DUPLICATE_REQUEST",
          "You already have a pending Change Shift request for that date"
        );
      }
    }

    if (input.type === "RESTDAY_WORK") {
      if (approvedLeave) {
        throw new AppError(
          409,
          "ON_APPROVED_LEAVE",
          "Cannot request restday work on an approved leave date"
        );
      }
      if (schedule && !schedule.isRestDay) {
        throw new AppError(
          400,
          "ALREADY_SCHEDULED",
          "You already have a regular work shift plotted on that date — use Change Shift instead"
        );
      }
      const dup = await tx.attendanceRequest.findFirst({
        where: {
          userId: actor.id,
          type: "RESTDAY_WORK",
          targetDate: input.targetDate,
          status: { in: ["PENDING", "APPROVED"] },
        },
      });
      if (dup) {
        throw new AppError(
          409,
          "DUPLICATE_REQUEST",
          "A Restday Work request already exists for that date"
        );
      }
    }

    if (input.type === "OVERTIME") {
      if (approvedLeave) {
        throw new AppError(
          409,
          "ON_APPROVED_LEAVE",
          "Cannot file overtime on an approved leave date"
        );
      }
      const dup = await tx.attendanceRequest.findFirst({
        where: {
          userId: actor.id,
          type: "OVERTIME",
          targetDate: input.targetDate,
          status: { in: ["PENDING", "APPROVED"] },
        },
      });
      if (dup) {
        throw new AppError(
          409,
          "DUPLICATE_REQUEST",
          "An Overtime request already exists for that date"
        );
      }
    }

    return tx.attendanceRequest.create({
      data: {
        userId: actor.id,
        type: input.type,
        targetDate: input.targetDate,
        requestedStartTime: startTime,
        requestedEndTime: endTime,
        requestedHours,
        disputeCategory,
        reason,
        status: "PENDING",
      },
    });
  });
}

export async function reviewAttendanceRequest(
  actor: SessionUser,
  requestId: string,
  input: { decision: "APPROVED" | "REJECTED"; reviewNote?: string },
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRequest> {
  const note = input.reviewNote?.trim() || "";
  if (input.decision === "REJECTED" && !note) {
    throw new AppError(
      400,
      "REJECTION_REASON_REQUIRED",
      "A reason is required when rejecting a request"
    );
  }

  const req = await db.attendanceRequest.findUnique({
    where: { id: requestId },
    include: { user: true },
  });
  if (!req) {
    throw new AppError(404, "NOT_FOUND", "Attendance request not found");
  }
  if (req.status !== "PENDING") {
    throw new AppError(
      409,
      "ALREADY_REVIEWED",
      `Request is already ${req.status.toLowerCase()}`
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
      "You do not have permission to review this request"
    );
  }

  const rules = await getCompanyRules(db);
  const isSoleSuperAdminSelfApproval =
    actor.id === req.user.id && actor.role === "SUPER_ADMIN" && activeSuperAdminCount <= 1;

  return db.$transaction(async (tx) => {
    // Serialize per target user
    await tx.user.update({
      where: { id: req.userId },
      data: { updatedAt: new Date() },
    });

    if (input.decision === "APPROVED") {
      if (req.type === "CHANGE_ATTENDANCE") {
        const leaveConflict = await tx.leaveRequest.findFirst({
          where: {
            userId: req.userId,
            status: "APPROVED",
            startDate: { lte: req.targetDate },
            endDate: { gte: req.targetDate },
          },
        });
        if (leaveConflict) {
          throw new AppError(
            409,
            "ON_APPROVED_LEAVE",
            "Employee now has an approved leave on this date"
          );
        }
        const schedule = await tx.schedule.findUnique({
          where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
        });
        if (!schedule || schedule.isRestDay || !req.requestedStartTime || !req.requestedEndTime) {
          throw new AppError(
            409,
            "NO_SCHEDULE",
            "No active shift exists on this date to apply the attendance change"
          );
        }

        const win = computeShiftWindow(
          schedule.workDate,
          schedule.startTime,
          schedule.endTime,
          rules.timezone
        );

        if (!win.isOvernight && req.requestedEndTime <= req.requestedStartTime) {
          throw new AppError(
            400,
            "INVALID_TIME_RANGE",
            "Clock-out time must be later than clock-in time for a day shift"
          );
        }

        const inDate =
          win.isOvernight && req.requestedStartTime < "12:00"
            ? addDaysToWorkDate(req.targetDate, 1)
            : req.targetDate;
        const clockInAt = zonedDateTimeToUtc(inDate, req.requestedStartTime, rules.timezone);
        const outDate =
          win.isOvernight &&
          (req.requestedEndTime <= req.requestedStartTime ||
            (inDate === req.targetDate && req.requestedEndTime < "12:00"))
            ? addDaysToWorkDate(inDate, 1)
            : inDate;
        const clockOutAt = zonedDateTimeToUtc(outDate, req.requestedEndTime, rules.timezone);

        const late = calculateLate(clockInAt, win.scheduledStartAt, rules.lateGraceMinutes);
        const ut = calculateUndertime(
          clockOutAt,
          win.scheduledEndAt,
          rules.undertimeCutoffOffsetMinutes
        );
        const workedMinutes = calculateWorkedMinutes(clockInAt, clockOutAt);

        const existingRec = await tx.attendanceRecord.findUnique({
          where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
        });

        const transitioned = await tx.attendanceRequest.updateMany({
          where: { id: req.id, status: "PENDING" },
          data: {
            status: "APPROVED",
            reviewedById: actor.id,
            reviewedAt: new Date(),
            reviewNote: note || null,
          },
        });
        if (transitioned.count !== 1) {
          throw new AppError(409, "ALREADY_REVIEWED", "Request was already processed");
        }

        await tx.attendanceRecord.upsert({
          where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          update: {
            scheduleId: schedule.id,
            scheduledStartAt: win.scheduledStartAt,
            scheduledEndAt: win.scheduledEndAt,
            clockInAt,
            clockOutAt,
            isLate: late.isLate,
            lateMinutes: late.lateMinutes,
            isUndertime: ut.isUndertime,
            undertimeMinutes: ut.undertimeMinutes,
            undertimeReason: ut.isUndertime ? existingRec?.undertimeReason ?? null : null,
            workedMinutes,
            status: "COMPLETED",
            adjustedById: actor.id,
            adjustmentReason: `Approved Change Attendance Request (${req.reason})`,
          },
          create: {
            userId: req.userId,
            scheduleId: schedule.id,
            workDate: req.targetDate,
            scheduledStartAt: win.scheduledStartAt,
            scheduledEndAt: win.scheduledEndAt,
            clockInAt,
            clockOutAt,
            isLate: late.isLate,
            lateMinutes: late.lateMinutes,
            isUndertime: ut.isUndertime,
            undertimeMinutes: ut.undertimeMinutes,
            workedMinutes,
            status: "COMPLETED",
            adjustedById: actor.id,
            adjustmentReason: `Approved Change Attendance Request (${req.reason})`,
          },
        });
      } else if (req.type === "CHANGE_SHIFT") {
        const [schedule, attendance, leaveConflict] = await Promise.all([
          tx.schedule.findUnique({
            where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          }),
          tx.attendanceRecord.findUnique({
            where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          }),
          tx.leaveRequest.findFirst({
            where: {
              userId: req.userId,
              status: "APPROVED",
              startDate: { lte: req.targetDate },
              endDate: { gte: req.targetDate },
            },
          }),
        ]);
        if (attendance) {
          throw new AppError(
            409,
            "ATTENDANCE_EXISTS",
            "Employee already clocked in on this date — cannot change shift retroactively"
          );
        }
        if (leaveConflict) {
          throw new AppError(
            409,
            "ON_APPROVED_LEAVE",
            "Employee has an approved leave on this date"
          );
        }
        if (!schedule || schedule.isRestDay || !req.requestedStartTime || !req.requestedEndTime) {
          throw new AppError(
            409,
            "NO_SCHEDULE",
            "No existing work shift found on this date"
          );
        }

        const transitioned = await tx.attendanceRequest.updateMany({
          where: { id: req.id, status: "PENDING" },
          data: {
            status: "APPROVED",
            reviewedById: actor.id,
            reviewedAt: new Date(),
            reviewNote: note || null,
          },
        });
        if (transitioned.count !== 1) {
          throw new AppError(409, "ALREADY_REVIEWED", "Request was already processed");
        }

        await tx.schedule.update({
          where: { id: schedule.id },
          data: {
            startTime: req.requestedStartTime,
            endTime: req.requestedEndTime,
            isOvernight: req.requestedEndTime <= req.requestedStartTime,
            isRestDay: false,
            notes: "Approved Change Shift Request",
            createdById: actor.id,
          },
        });
      } else if (req.type === "RESTDAY_WORK") {
        const [schedule, attendance, leaveConflict] = await Promise.all([
          tx.schedule.findUnique({
            where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          }),
          tx.attendanceRecord.findUnique({
            where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          }),
          tx.leaveRequest.findFirst({
            where: {
              userId: req.userId,
              status: "APPROVED",
              startDate: { lte: req.targetDate },
              endDate: { gte: req.targetDate },
            },
          }),
        ]);
        if (attendance) {
          throw new AppError(
            409,
            "ATTENDANCE_EXISTS",
            "Employee already has an attendance log on this date"
          );
        }
        if (schedule && !schedule.isRestDay) {
          throw new AppError(
            409,
            "ALREADY_SCHEDULED",
            "A regular work shift is already plotted on this date"
          );
        }
        if (leaveConflict) {
          throw new AppError(
            409,
            "ON_APPROVED_LEAVE",
            "Employee has an approved leave on this date"
          );
        }
        if (!req.requestedStartTime || !req.requestedEndTime) {
          throw new AppError(400, "TIME_REQUIRED", "Missing shift times");
        }

        const transitioned = await tx.attendanceRequest.updateMany({
          where: { id: req.id, status: "PENDING" },
          data: {
            status: "APPROVED",
            reviewedById: actor.id,
            reviewedAt: new Date(),
            reviewNote: note || null,
          },
        });
        if (transitioned.count !== 1) {
          throw new AppError(409, "ALREADY_REVIEWED", "Request was already processed");
        }

        await tx.schedule.upsert({
          where: { userId_workDate: { userId: req.userId, workDate: req.targetDate } },
          update: {
            startTime: req.requestedStartTime,
            endTime: req.requestedEndTime,
            isOvernight: req.requestedEndTime <= req.requestedStartTime,
            isRestDay: false,
            notes: "Approved Restday Work",
            createdById: actor.id,
          },
          create: {
            userId: req.userId,
            workDate: req.targetDate,
            startTime: req.requestedStartTime,
            endTime: req.requestedEndTime,
            isOvernight: req.requestedEndTime <= req.requestedStartTime,
            isRestDay: false,
            notes: "Approved Restday Work",
            createdById: actor.id,
          },
        });
      } else {
        // OVERTIME and DISPUTE
        const transitioned = await tx.attendanceRequest.updateMany({
          where: { id: req.id, status: "PENDING" },
          data: {
            status: "APPROVED",
            reviewedById: actor.id,
            reviewedAt: new Date(),
            reviewNote: note || null,
          },
        });
        if (transitioned.count !== 1) {
          throw new AppError(409, "ALREADY_REVIEWED", "Request was already processed");
        }
      }
    } else {
      const transitioned = await tx.attendanceRequest.updateMany({
        where: { id: req.id, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: note,
        },
      });
      if (transitioned.count !== 1) {
        throw new AppError(409, "ALREADY_REVIEWED", "Request was already processed");
      }
    }

    const finalRecord = await tx.attendanceRequest.findUniqueOrThrow({
      where: { id: req.id },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action:
          input.decision === "APPROVED"
            ? `REQUEST_${req.type}_APPROVED`
            : `REQUEST_${req.type}_REJECTED`,
        entityType: "AttendanceRequest",
        entityId: req.id,
        summary: `${input.decision === "APPROVED" ? "Approved" : "Rejected"} ${req.user.name}'s ${req.type} request for ${req.targetDate}${isSoleSuperAdminSelfApproval ? " [sole Super Admin fallback]" : ""}`,
        metadata: { type: req.type, targetDate: req.targetDate, reviewNote: note || null },
      },
      tx
    );

    return finalRecord;
  });
}

export async function cancelAttendanceRequest(
  actor: SessionUser,
  requestId: string,
  db: PrismaClient = defaultPrisma
): Promise<AttendanceRequest> {
  const existing = await db.attendanceRequest.findUnique({ where: { id: requestId } });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Attendance request not found");
  }
  if (existing.userId !== actor.id) {
    throw new AppError(403, "FORBIDDEN", "Only the requester can cancel this request");
  }
  if (existing.status !== "PENDING") {
    throw new AppError(400, "NOT_PENDING", "Only pending requests can be cancelled");
  }

  const res = await db.attendanceRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: { status: "CANCELLED", reviewNote: "Cancelled by requester" },
  });
  if (res.count !== 1) {
    throw new AppError(409, "ALREADY_PROCESSED", "Request is no longer pending");
  }
  return db.attendanceRequest.findUniqueOrThrow({ where: { id: requestId } });
}

export async function listAttendanceRequests(
  actor: SessionUser,
  filters: {
    scope?: "mine" | "queue" | "all";
    type?: string;
    status?: string;
  },
  db: PrismaClient = defaultPrisma
) {
  const adminView = isAdminOrSuper(actor.role);
  const effectiveScope = adminView ? filters.scope ?? "queue" : "mine";

  const activeSuperAdminCount = await db.user.count({
    where: { role: "SUPER_ADMIN", isActive: true },
  });

  const rows = await db.attendanceRequest.findMany({
    where: {
      ...(effectiveScope === "mine" ? { userId: actor.id } : {}),
      ...(effectiveScope === "queue" ? { status: "PENDING" } : {}),
      ...(effectiveScope === "all" && filters.status && filters.status !== "ALL"
        ? { status: filters.status }
        : {}),
      ...(filters.type && filters.type !== "ALL" ? { type: filters.type } : {}),
    },
    include: {
      user: { include: { department: true } },
      reviewedBy: { select: { name: true, role: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 200,
  });

  const mapped = rows
    .map((r) => {
      const canReview =
        r.status === "PENDING" &&
        canReviewLeaveFor(
          actor,
          { id: r.user.id, role: r.user.role as Role },
          activeSuperAdminCount
        );
      const canCancel = r.status === "PENDING" && r.userId === actor.id;

      return {
        id: r.id,
        userId: r.userId,
        employeeCode: r.user.employeeCode,
        employeeName: r.user.name,
        employeeRole: r.user.role,
        departmentName: r.user.department?.name ?? "Unassigned",
        type: r.type as AttendanceRequestType,
        targetDate: r.targetDate,
        requestedStartTime: r.requestedStartTime,
        requestedEndTime: r.requestedEndTime,
        requestedHours: r.requestedHours,
        disputeCategory: r.disputeCategory,
        reason: r.reason,
        status: r.status,
        reviewedByName: r.reviewedBy?.name ?? null,
        reviewedAt: r.reviewedAt?.toISOString() ?? null,
        reviewNote: r.reviewNote,
        createdAt: r.createdAt.toISOString(),
        canReview,
        canCancel,
      };
    })
    .filter((r) => (effectiveScope === "queue" ? r.canReview : true));

  return mapped;
}

export async function countReviewablePendingRequests(
  actor: SessionUser,
  db: PrismaClient = defaultPrisma
): Promise<{ leavePending: number; attendancePending: number; totalPending: number }> {
  if (!isAdminOrSuper(actor.role)) {
    return { leavePending: 0, attendancePending: 0, totalPending: 0 };
  }
  const activeSuperAdminCount = await db.user.count({
    where: { role: "SUPER_ADMIN", isActive: true },
  });

  const [pendingLeaves, pendingAtt] = await Promise.all([
    db.leaveRequest.findMany({
      where: { status: "PENDING" },
      include: { user: { select: { id: true, role: true } } },
    }),
    db.attendanceRequest.findMany({
      where: { status: "PENDING" },
      include: { user: { select: { id: true, role: true } } },
    }),
  ]);

  const leavePending = pendingLeaves.filter((r) =>
    canReviewLeaveFor(
      actor,
      { id: r.user.id, role: r.user.role as Role },
      activeSuperAdminCount
    )
  ).length;
  const attendancePending = pendingAtt.filter((r) =>
    canReviewLeaveFor(
      actor,
      { id: r.user.id, role: r.user.role as Role },
      activeSuperAdminCount
    )
  ).length;

  return {
    leavePending,
    attendancePending,
    totalPending: leavePending + attendancePending,
  };
}
