import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/time";
import {
  ensureLeaveBalancesForYear,
  fileLeaveRequest,
  reviewLeaveRequest,
} from "@/lib/leave-service";
import { getTodayAttendanceState } from "@/lib/attendance-engine";
import { bulkPlotSchedules, upsertSchedule } from "@/lib/schedule-service";
import {
  buildPaginationMeta,
  fetchWithAuthRedirect,
  shouldResetModalFields,
} from "@/lib/client-utils";

describe("Final Review Fix Pass: TDD Regression Suite", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let admin: SessionUser;
  let maya: SessionUser;
  let vlId: string;
  let elId: string;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const vl = await db.leaveType.findUniqueOrThrow({ where: { code: "VL" } });
    const el = await db.leaveType.findUniqueOrThrow({ where: { code: "EL" } });

    admin = {
      id: ad.id,
      employeeCode: ad.employeeCode,
      name: ad.name,
      email: ad.email,
      role: "ADMIN",
      jobTitle: ad.jobTitle,
      departmentId: ad.departmentId,
      departmentName: null,
      isActive: true,
    };
    maya = {
      id: emp.id,
      employeeCode: emp.employeeCode,
      name: emp.name,
      email: emp.email,
      role: "EMPLOYEE",
      jobTitle: emp.jobTitle,
      departmentId: emp.departmentId,
      departmentName: null,
      isActive: true,
    };
    vlId = vl.id;
    elId = el.id;
  });

  afterAll(async () => {
    await cleanup();
  });

  it("Fix #3: fileLeaveRequest & reviewLeaveRequest prevent concurrent duplicate filings and balance over-deduction", async () => {
    // 1. Concurrent overlapping filings must create at most ONE request
    const filingResults = await Promise.allSettled([
      fileLeaveRequest(
        maya,
        {
          leaveTypeId: elId,
          startDate: "2026-12-21",
          endDate: "2026-12-23", // 3 days of 5 EL
          reason: "Concurrent filing test A",
        },
        db
      ),
      fileLeaveRequest(
        maya,
        {
          leaveTypeId: elId,
          startDate: "2026-12-21",
          endDate: "2026-12-23",
          reason: "Concurrent filing test B",
        },
        db
      ),
    ]);
    expect(filingResults.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(filingResults.filter((r) => r.status === "rejected").length).toBe(1);

    // 2. Concurrent approval of two separate PENDING requests whose sum exceeds allocatedDays must never push usedDays > allocatedDays
    // Create two 3-day EL requests for another employee (Sofia has 5 EL allocated, 0 used)
    const sofiaRow = await db.user.findUniqueOrThrow({
      where: { email: "sofia.reyes@company.com" },
    });
    const r1 = await db.leaveRequest.create({
      data: {
        userId: sofiaRow.id,
        leaveTypeId: elId,
        startDate: "2026-12-21",
        endDate: "2026-12-23",
        daysCount: 3,
        reason: "First 3d",
        status: "PENDING",
      },
    });
    const r2 = await db.leaveRequest.create({
      data: {
        userId: sofiaRow.id,
        leaveTypeId: elId,
        startDate: "2026-12-28",
        endDate: "2026-12-30",
        daysCount: 3,
        reason: "Second 3d (sum 6 > 5 allocated)",
        status: "PENDING",
      },
    });

    const approveResults = await Promise.allSettled([
      reviewLeaveRequest(admin, r1.id, { decision: "APPROVED" }, db),
      reviewLeaveRequest(admin, r2.id, { decision: "APPROVED" }, db),
    ]);
    expect(approveResults.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(approveResults.filter((r) => r.status === "rejected").length).toBe(1);

    const sofiaBal = await db.leaveBalance.findUniqueOrThrow({
      where: {
        userId_leaveTypeId_year: { userId: sofiaRow.id, leaveTypeId: elId, year: 2026 },
      },
    });
    expect(sofiaBal.usedDays).toBeLessThanOrEqual(sofiaBal.allocatedDays);
    expect(sofiaBal.usedDays).toBe(3);
  });

  it("Fix #4: ensureLeaveBalancesForYear is upsert-safe under concurrent calls for a new calendar year", async () => {
    const results = await Promise.allSettled([
      ensureLeaveBalancesForYear(maya.id, 2028, db),
      ensureLeaveBalancesForYear(maya.id, 2028, db),
      ensureLeaveBalancesForYear(maya.id, 2028, db),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);

    const rows = await db.leaveBalance.findMany({
      where: { userId: maya.id, year: 2028 },
    });
    expect(rows.length).toBe(4);
  });

  it("Fix #6 (re-graded): getTodayAttendanceState returns mode MISSED_CLOCK_OUT instead of COMPLETED", async () => {
    const liam = await db.user.findUniqueOrThrow({
      where: { email: "liam.chen@company.com" },
    });
    // Seed placed a MISSED_CLOCK_OUT record for Liam on 2026-12-08
    const dec8Noon = zonedDateTimeToUtc("2026-12-08", "12:00", "Asia/Manila");
    // Delete Liam's Dec 10 CLOCKED_IN record temporarily for this isolated check on Dec 8
    await db.attendanceRecord.deleteMany({
      where: { userId: liam.id, workDate: "2026-12-10" },
    });
    const state = await getTodayAttendanceState(liam.id, dec8Noon, db);
    expect(state.mode).toBe("MISSED_CLOCK_OUT");
  });

  it("Fix #7 (re-graded): upsertSchedule and bulkPlotSchedules reject identical startTime and endTime", async () => {
    await expect(
      upsertSchedule(
        admin,
        {
          userId: maya.id,
          workDate: "2026-12-29",
          startTime: "09:00",
          endTime: "09:00",
          isRestDay: false,
        },
        db
      )
    ).rejects.toMatchObject({ status: 400, code: "INVALID_SHIFT" });

    await expect(
      bulkPlotSchedules(
        admin,
        {
          userIds: [maya.id],
          startDate: "2026-12-29",
          endDate: "2026-12-30",
          weekdays: [2, 3],
          startTime: "09:00",
          endTime: "09:00",
          isRestDay: false,
          skipExisting: false,
          skipApprovedLeaves: true,
        },
        db
      )
    ).rejects.toMatchObject({ status: 400, code: "INVALID_SHIFT" });
  });

  it("Fix #1, #2, #5: client utilities handle modal open-only reset, pagination bounds, and 401 redirect", async () => {
    // Fix #1: only reset on false -> true transition
    expect(shouldResetModalFields(false, true)).toBe(true);
    expect(shouldResetModalFields(true, true)).toBe(false);
    expect(shouldResetModalFields(true, false)).toBe(false);

    // Fix #2: pagination bounds for 65 rows at pageSize 50
    expect(buildPaginationMeta(1, 50, 65)).toEqual({
      page: 1,
      totalPages: 2,
      startItem: 1,
      endItem: 50,
      hasPrev: false,
      hasNext: true,
    });
    expect(buildPaginationMeta(2, 50, 65)).toEqual({
      page: 2,
      totalPages: 2,
      startItem: 51,
      endItem: 65,
      hasPrev: true,
      hasNext: false,
    });
    expect(buildPaginationMeta(1, 50, 0)).toEqual({
      page: 1,
      totalPages: 1,
      startItem: 0,
      endItem: 0,
      hasPrev: false,
      hasNext: false,
    });

    // Fix #5: fetchWithAuthRedirect triggers onUnauthorized on HTTP 401 only
    const onUnauth = vi.fn();
    const res401 = await fetchWithAuthRedirect(
      async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
      onUnauth
    );
    expect(res401.status).toBe(401);
    expect(onUnauth).toHaveBeenCalledTimes(1);

    const res200 = await fetchWithAuthRedirect(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      onUnauth
    );
    expect(res200.status).toBe(200);
    expect(onUnauth).toHaveBeenCalledTimes(1); // not called again
  });
});
