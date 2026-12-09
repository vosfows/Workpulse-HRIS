import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import {
  adjustLeaveBalance,
  calculateLeaveDays,
  cancelOrRevokeLeaveRequest,
  fileLeaveRequest,
  getLeaveBalancesWithPending,
  reviewLeaveRequest,
} from "@/lib/leave-service";

describe("Task 5: Leave management, working-day calculation, and atomic balance ledger", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdmin: SessionUser;
  let admin: SessionUser;
  let maya: SessionUser;
  let vlId: string;
  let ulId: string;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const vl = await db.leaveType.findUniqueOrThrow({ where: { code: "VL" } });
    const ul = await db.leaveType.findUniqueOrThrow({ where: { code: "UL" } });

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
    vlId = vl.id;
    ulId = ul.id;
  });

  afterAll(async () => {
    await cleanup();
  });

  it("counts working days using plotted schedules with defaultWorkDays fallback and rejects cross-year spans", async () => {
    // Reject cross-year span
    await expect(
      calculateLeaveDays(maya.id, "2026-12-30", "2027-01-02", db)
    ).rejects.toThrow(/calendar year/i);

    // Dec 11 (Fri) - Dec 14 (Mon): Sat Dec 12 & Sun Dec 13 are rest days -> counts 2 days
    const calc = await calculateLeaveDays(maya.id, "2026-12-11", "2026-12-14", db);
    expect(calc.daysCount).toBe(2);
    expect(calc.countedDates).toEqual(["2026-12-11", "2026-12-14"]);

    // Future unplotted dates Dec 24 (Thu) - Dec 28 (Mon): falls back to Mon-Fri -> Thu, Fri, Mon = 3 days
    const futureCalc = await calculateLeaveDays(maya.id, "2026-12-24", "2026-12-28", db);
    expect(futureCalc.daysCount).toBe(3);
  });

  it("validates overlaps, existing attendance conflicts, pending balance protection, and unlimited unpaid leave", async () => {
    // Maya has existing AttendanceRecord on 2026-12-09 -> cannot file leave covering it
    await expect(
      fileLeaveRequest(
        maya,
        {
          leaveTypeId: vlId,
          startDate: "2026-12-09",
          endDate: "2026-12-09",
          reason: "Retroactive conflict",
        },
        db
      )
    ).rejects.toThrow(/attendance/i);

    // Maya already has seeded PENDING VL on 2026-12-14..2026-12-15 -> overlap rejected
    await expect(
      fileLeaveRequest(
        maya,
        {
          leaveTypeId: vlId,
          startDate: "2026-12-15",
          endDate: "2026-12-16",
          reason: "Overlapping request",
        },
        db
      )
    ).rejects.toThrow(/overlap/i);

    // Unpaid leave (annualAllowance = 0, isPaid = false) allowed without balance cap
    const unpaid = await fileLeaveRequest(
      maya,
      {
        leaveTypeId: ulId,
        startDate: "2026-12-29",
        endDate: "2026-12-30",
        reason: "Extended personal travel",
      },
      db
    );
    expect(unpaid.status).toBe("PENDING");
    expect(unpaid.daysCount).toBe(2);

    // Cancel own PENDING unpaid request cleanly
    const cancelled = await cancelOrRevokeLeaveRequest(maya, unpaid.id, undefined, db);
    expect(cancelled.status).toBe("CANCELLED");

    // Exhaust balance guard: try requesting 15 days when 2 VL days are already PENDING (available = 13)
    await expect(
      fileLeaveRequest(
        maya,
        {
          leaveTypeId: vlId,
          startDate: "2026-07-01",
          endDate: "2026-07-22", // 16 weekdays > 13 available
          reason: "Too long",
        },
        db
      )
    ).rejects.toThrow(/balance/i);
  });

  it("handles atomic approval with concurrent double-click protection [Review Focus #1], required rejection reason, and revocation", async () => {
    const req = await fileLeaveRequest(
      maya,
      {
        leaveTypeId: vlId,
        startDate: "2026-12-21",
        endDate: "2026-12-22",
        reason: "Holiday prep",
      },
      db
    );
    expect(req.daysCount).toBe(2);

    // Rejection without reason fails with 400
    await expect(
      reviewLeaveRequest(admin, req.id, { decision: "REJECTED", reviewNote: "   " }, db)
    ).rejects.toThrow(/reason/i);

    const beforeBalances = await getLeaveBalancesWithPending(maya.id, 2026, db);
    const beforeVl = beforeBalances.find((b) => b.leaveTypeId === vlId)!;

    // Review Focus #1: concurrent double approval must succeed once and increment usedDays exactly once (+2)
    const results = await Promise.allSettled([
      reviewLeaveRequest(admin, req.id, { decision: "APPROVED", reviewNote: "Approved" }, db),
      reviewLeaveRequest(admin, req.id, { decision: "APPROVED", reviewNote: "Approved" }, db),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(results.filter((r) => r.status === "rejected").length).toBe(1);

    const afterBalances = await getLeaveBalancesWithPending(maya.id, 2026, db);
    const afterVl = afterBalances.find((b) => b.leaveTypeId === vlId)!;
    expect(afterVl.usedDays).toBe(beforeVl.usedDays + 2);

    // Employee cannot revoke APPROVED leave
    await expect(
      cancelOrRevokeLeaveRequest(maya, req.id, "Changed mind", db)
    ).rejects.toThrow(/permission|approved/i);

    // Admin revokes future APPROVED leave -> restores usedDays atomically
    const revoked = await cancelOrRevokeLeaveRequest(
      admin,
      req.id,
      "Employee cancelled trip",
      db,
      new Date("2026-12-10T01:00:00.000Z")
    );
    expect(revoked.status).toBe("CANCELLED");

    const restoredBalances = await getLeaveBalancesWithPending(maya.id, 2026, db);
    const restoredVl = restoredBalances.find((b) => b.leaveTypeId === vlId)!;
    expect(restoredVl.usedDays).toBe(beforeVl.usedDays);
  });

  it("enforces Admin no-self-approval, Super Admin approval of Admin leave, and leave balance adjustment guard", async () => {
    const adminLeave = await fileLeaveRequest(
      admin,
      {
        leaveTypeId: vlId,
        startDate: "2026-12-23",
        endDate: "2026-12-23",
        reason: "Personal day",
      },
      db
    );

    // Admin cannot approve own leave
    await expect(
      reviewLeaveRequest(admin, adminLeave.id, { decision: "APPROVED" }, db)
    ).rejects.toThrow(/permission/i);

    // Super Admin approves Admin's leave cleanly
    const approved = await reviewLeaveRequest(
      superAdmin,
      adminLeave.id,
      { decision: "APPROVED", reviewNote: "Enjoy!" },
      db
    );
    expect(approved.status).toBe("APPROVED");

    // Balance adjustment lower-bound guard: Maya has 2 pending VL days -> cannot set allocatedDays below used + pending
    await expect(
      adjustLeaveBalance(
        admin,
        {
          targetUserId: maya.id,
          leaveTypeId: vlId,
          year: 2026,
          allocatedDays: 1,
          reason: "Invalid lower bound",
        },
        db
      )
    ).rejects.toThrow(/below/i);

    // Valid adjustment works and logs AuditLog
    const adjusted = await adjustLeaveBalance(
      admin,
      {
        targetUserId: maya.id,
        leaveTypeId: vlId,
        year: 2026,
        allocatedDays: 18,
        reason: "Tenure anniversary bonus (+3 days)",
      },
      db
    );
    expect(adjusted.allocatedDays).toBe(18);
  });
});
