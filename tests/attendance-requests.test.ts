import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/time";
import { performClockIn } from "@/lib/attendance-engine";
import {
  cancelAttendanceRequest,
  createAttendanceRequest,
  reviewAttendanceRequest,
} from "@/lib/attendance-request-service";

const TZ = "Asia/Manila";

describe("Task 3: Unified Attendance Requests (5 types, atomic side-effects, RBAC, concurrency)", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdmin: SessionUser;
  let admin: SessionUser;
  let maya: SessionUser;
  let daniel: SessionUser;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const dan = await db.user.findUniqueOrThrow({ where: { email: "daniel.cruz@company.com" } });

    superAdmin = {
      id: sa.id,
      employeeCode: sa.employeeCode,
      name: sa.name,
      email: sa.email,
      role: "SUPER_ADMIN",
      jobTitle: sa.jobTitle,
      departmentId: sa.departmentId,
      departmentName: null,
      isActive: true,
    };
    admin = { ...superAdmin, id: ad.id, name: ad.name, email: ad.email, role: "ADMIN" };
    maya = { ...superAdmin, id: emp.id, name: emp.name, email: emp.email, role: "EMPLOYEE" };
    daniel = { ...superAdmin, id: dan.id, name: dan.name, email: dan.email, role: "EMPLOYEE" };
  });

  afterAll(async () => {
    await cleanup();
  });

  it("handles CHANGE_ATTENDANCE validation, approval side-effect (upserts & recalculates late/undertime), and concurrent double-approval [Review Focus #1]", async () => {
    // Daniel is on APPROVED leave on 2026-12-10 -> rejected
    await expect(
      createAttendanceRequest(
        daniel,
        {
          type: "CHANGE_ATTENDANCE",
          targetDate: "2026-12-10",
          requestedStartTime: "09:00",
          requestedEndTime: "18:00",
          reason: "On leave conflict",
        },
        db
      )
    ).rejects.toMatchObject({ status: 409 });

    // Maya requests attendance fix on 2026-12-09 (was 08:58 - 17:30 -> change to 09:05 - 18:00)
    const req = await createAttendanceRequest(
      maya,
      {
        type: "CHANGE_ATTENDANCE",
        targetDate: "2026-12-09",
        requestedStartTime: "09:05",
        requestedEndTime: "18:00",
        reason: "Corrected punch from badge log",
      },
      db
    );
    expect(req.status).toBe("PENDING");

    // Review Focus #1: concurrent double-approval succeeds exactly once
    const auditBefore = await db.auditLog.count({ where: { entityId: req.id } });
    const results = await Promise.allSettled([
      reviewAttendanceRequest(admin, req.id, { decision: "APPROVED", reviewNote: "Verified" }, db),
      reviewAttendanceRequest(admin, req.id, { decision: "APPROVED", reviewNote: "Verified" }, db),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(results.filter((r) => r.status === "rejected").length).toBe(1);

    const auditAfter = await db.auditLog.count({ where: { entityId: req.id } });
    expect(auditAfter - auditBefore).toBe(1);

    const updatedRec = await db.attendanceRecord.findUniqueOrThrow({
      where: { userId_workDate: { userId: maya.id, workDate: "2026-12-09" } },
    });
    expect(updatedRec.status).toBe("COMPLETED");
    expect(updatedRec.isLate).toBe(true);
    expect(updatedRec.lateMinutes).toBe(5);
    expect(updatedRec.isUndertime).toBe(false);
    expect(updatedRec.undertimeMinutes).toBe(0);
  });

  it("handles CHANGE_SHIFT mutual exclusivity with Rest Day and stale attendance conflict on approval [Review Focus #2]", async () => {
    // 2026-12-12 is Saturday (Rest Day for Maya) -> CHANGE_SHIFT rejected (must use RESTDAY_WORK)
    await expect(
      createAttendanceRequest(
        maya,
        {
          type: "CHANGE_SHIFT",
          targetDate: "2026-12-12",
          requestedStartTime: "10:00",
          requestedEndTime: "19:00",
          reason: "Weekend switch",
        },
        db
      )
    ).rejects.toMatchObject({ status: 400 });

    // Valid CHANGE_SHIFT on workday 2026-12-11
    const shiftReq = await createAttendanceRequest(
      maya,
      {
        type: "CHANGE_SHIFT",
        targetDate: "2026-12-11",
        requestedStartTime: "10:00",
        requestedEndTime: "19:00",
        reason: "Morning errand",
      },
      db
    );
    await reviewAttendanceRequest(admin, shiftReq.id, { decision: "APPROVED" }, db);
    const dec11Sched = await db.schedule.findUniqueOrThrow({
      where: { userId_workDate: { userId: maya.id, workDate: "2026-12-11" } },
    });
    expect(dec11Sched.startTime).toBe("10:00");
    expect(dec11Sched.endTime).toBe("19:00");

    // Review Focus #2: File CHANGE_SHIFT on 2026-12-10, then Maya clocks in BEFORE HR approves -> approval fails with 409!
    const staleShiftReq = await createAttendanceRequest(
      maya,
      {
        type: "CHANGE_SHIFT",
        targetDate: "2026-12-10",
        requestedStartTime: "11:00",
        requestedEndTime: "20:00",
        reason: "Late shift switch",
      },
      db
    );
    await performClockIn(maya.id, zonedDateTimeToUtc("2026-12-10", "09:00", TZ), db);
    await expect(
      reviewAttendanceRequest(admin, staleShiftReq.id, { decision: "APPROVED" }, db)
    ).rejects.toMatchObject({ status: 409 });
  });

  it("handles RESTDAY_WORK, OVERTIME (including overnight hours), DISPUTE, RBAC, and cancellation", async () => {
    // RESTDAY_WORK rejected on existing workday 2026-12-11
    await expect(
      createAttendanceRequest(
        maya,
        {
          type: "RESTDAY_WORK",
          targetDate: "2026-12-11",
          requestedStartTime: "09:00",
          requestedEndTime: "18:00",
          reason: "Already scheduled",
        },
        db
      )
    ).rejects.toMatchObject({ status: 400 });

    // RESTDAY_WORK on Saturday 2026-12-12 -> approval flips isRestDay = false with requested hours
    const rdReq = await createAttendanceRequest(
      maya,
      {
        type: "RESTDAY_WORK",
        targetDate: "2026-12-12",
        requestedStartTime: "09:00",
        requestedEndTime: "18:00",
        reason: "Weekend product launch support",
      },
      db
    );
    await reviewAttendanceRequest(admin, rdReq.id, { decision: "APPROVED" }, db);
    const satSched = await db.schedule.findUniqueOrThrow({
      where: { userId_workDate: { userId: maya.id, workDate: "2026-12-12" } },
    });
    expect(satSched.isRestDay).toBe(false);
    expect(satSched.startTime).toBe("09:00");
    expect(satSched.endTime).toBe("18:00");

    // OVERTIME: overnight 22:30 -> 01:00 = 2.5 hours
    const otReq = await createAttendanceRequest(
      maya,
      {
        type: "OVERTIME",
        targetDate: "2026-12-11",
        requestedStartTime: "22:30",
        requestedEndTime: "01:00",
        reason: "Late night migration",
      },
      db
    );
    expect(otReq.requestedHours).toBe(2.5);

    // OVERTIME < 0.5h rejected
    await expect(
      createAttendanceRequest(
        maya,
        {
          type: "OVERTIME",
          targetDate: "2026-12-14",
          requestedStartTime: "18:00",
          requestedEndTime: "18:15",
          reason: "Too short",
        },
        db
      )
    ).rejects.toMatchObject({ status: 400 });

    // DISPUTE requires valid category and rejection requires non-empty reviewNote
    const dispute = await createAttendanceRequest(
      maya,
      {
        type: "DISPUTE",
        targetDate: "2026-12-08",
        disputeCategory: "LATE_UNDERTIME",
        reason: "Biometric terminal lagged by 5 minutes",
      },
      db
    );
    await expect(
      reviewAttendanceRequest(admin, dispute.id, { decision: "REJECTED", reviewNote: "" }, db)
    ).rejects.toMatchObject({ status: 400 });
    const rejected = await reviewAttendanceRequest(
      admin,
      dispute.id,
      { decision: "REJECTED", reviewNote: "Server logs show normal sync." },
      db
    );
    expect(rejected.status).toBe("REJECTED");

    // Admin cannot self-approve own OT request; Super Admin can approve Admin's request
    const adminOt = await createAttendanceRequest(
      admin,
      {
        type: "OVERTIME",
        targetDate: "2026-12-11",
        requestedStartTime: "18:00",
        requestedEndTime: "20:00",
        reason: "Payroll prep",
      },
      db
    );
    await expect(
      reviewAttendanceRequest(admin, adminOt.id, { decision: "APPROVED" }, db)
    ).rejects.toMatchObject({ status: 403 });
    const approvedAdminOt = await reviewAttendanceRequest(
      superAdmin,
      adminOt.id,
      { decision: "APPROVED" },
      db
    );
    expect(approvedAdminOt.status).toBe("APPROVED");

    // Requester cancels own PENDING OT
    const cancelled = await cancelAttendanceRequest(maya, otReq.id, db);
    expect(cancelled.status).toBe("CANCELLED");
  });
});
