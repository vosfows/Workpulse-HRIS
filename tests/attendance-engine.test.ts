import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/time";
import {
  calculateLate,
  calculateUndertime,
  createManualAttendance,
  getMergedDtrRows,
  getTodayAttendanceState,
  performClockIn,
  performClockOut,
  serializeDtrCsv,
  updateManualAttendance,
} from "@/lib/attendance-engine";

const TZ = "Asia/Manila";

describe("Task 3: Attendance engine, Undertime modal gate, and Schedule-joined DTR", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdminUser: SessionUser;
  let adminUser: SessionUser;
  let mayaId: string;
  let ariaId: string;
  let danielId: string;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const maya = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const aria = await db.user.findUniqueOrThrow({ where: { email: "aria.lim@company.com" } });
    const daniel = await db.user.findUniqueOrThrow({ where: { email: "daniel.cruz@company.com" } });

    superAdminUser = {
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
    adminUser = {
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
    mayaId = maya.id;
    ariaId = aria.id;
    danielId = daniel.id;
  });

  afterAll(async () => {
    await cleanup();
  });

  it("calculates exact late and undertime minutes including 9:00:59 vs 9:01:00 and +1m cutoff offset", () => {
    const shiftStart = zonedDateTimeToUtc("2026-12-10", "09:00", TZ);
    const shiftEnd = zonedDateTimeToUtc("2026-12-10", "18:00", TZ);

    // 9:00:59 AM -> still On Time (09:00 clock)
    const nineFiftyNine = new Date(shiftStart.getTime() + 59_000);
    expect(calculateLate(nineFiftyNine, shiftStart, 0)).toEqual({
      isLate: false,
      lateMinutes: 0,
    });

    // 9:01:00 AM -> Late by 1 minute!
    const nineZeroOne = zonedDateTimeToUtc("2026-12-10", "09:01", TZ);
    expect(calculateLate(nineZeroOne, shiftStart, 0)).toEqual({
      isLate: true,
      lateMinutes: 1,
    });

    // With 5-minute grace period
    const nineOhFive59 = new Date(zonedDateTimeToUtc("2026-12-10", "09:05", TZ).getTime() + 59_000);
    expect(calculateLate(nineOhFive59, shiftStart, 5)).toEqual({
      isLate: false,
      lateMinutes: 0,
    });
    const nineFifteen = new Date(zonedDateTimeToUtc("2026-12-10", "09:15", TZ).getTime() + 30_000);
    expect(calculateLate(nineFifteen, shiftStart, 5)).toEqual({
      isLate: true,
      lateMinutes: 15,
    });

    // Undertime with default offset 0 (6:00 PM is on-time, 5:59:59 PM is 1m undertime)
    const fiveFiftyNine59 = new Date(
      zonedDateTimeToUtc("2026-12-10", "17:59", TZ).getTime() + 59_000
    );
    expect(calculateUndertime(fiveFiftyNine59, shiftEnd, 0)).toEqual({
      isUndertime: true,
      undertimeMinutes: 1,
    });
    expect(calculateUndertime(shiftEnd, shiftEnd, 0)).toEqual({
      isUndertime: false,
      undertimeMinutes: 0,
    });

    // Undertime with strict +1 minute offset (requires 6:01 PM)
    const sixFiftyNineSec = new Date(shiftEnd.getTime() + 59_000);
    expect(calculateUndertime(sixFiftyNineSec, shiftEnd, 1)).toEqual({
      isUndertime: true,
      undertimeMinutes: 1,
    });
    const sixZeroOne = zonedDateTimeToUtc("2026-12-10", "18:01", TZ);
    expect(calculateUndertime(sixZeroOne, shiftEnd, 1)).toEqual({
      isUndertime: false,
      undertimeMinutes: 0,
    });
  });

  it("enforces clock-in late flagging, 409 undertime confirmation modal gate, and duplicate clock-in protection [Review Focus #1]", async () => {
    const nineOhFive = zonedDateTimeToUtc("2026-12-10", "09:05", TZ);

    // Review Focus #1: concurrent double-click clock-in must produce exactly 1 record
    const results = await Promise.allSettled([
      performClockIn(mayaId, nineOhFive, db),
      performClockIn(mayaId, nineOhFive, db),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const rec = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof performClockIn>>>).value;
    expect(rec.isLate).toBe(true);
    expect(rec.lateMinutes).toBe(5);
    expect(rec.status).toBe("CLOCKED_IN");

    // Attempting clock-out at 5:30 PM WITHOUT confirmUndertime must return REQUIRES_UNDERTIME_CONFIRMATION
    const fiveThirty = zonedDateTimeToUtc("2026-12-10", "17:30", TZ);
    const earlyCheck = await performClockOut(mayaId, fiveThirty, {}, db);
    expect(earlyCheck.status).toBe("REQUIRES_UNDERTIME_CONFIRMATION");
    if (earlyCheck.status === "REQUIRES_UNDERTIME_CONFIRMATION") {
      expect(earlyCheck.undertimeMinutes).toBe(30);
    }

    // Record must still be CLOCKED_IN
    const stillOpen = await db.attendanceRecord.findUniqueOrThrow({ where: { id: rec.id } });
    expect(stillOpen.status).toBe("CLOCKED_IN");
    expect(stillOpen.clockOutAt).toBeNull();

    // Confirming undertime completes record with both Late AND Undertime preserved
    const confirmed = await performClockOut(
      mayaId,
      fiveThirty,
      { confirmUndertime: true, undertimeReason: "Doctor appointment" },
      db
    );
    expect(confirmed.status).toBe("OK");
    if (confirmed.status === "OK") {
      expect(confirmed.record.status).toBe("COMPLETED");
      expect(confirmed.record.isLate).toBe(true);
      expect(confirmed.record.lateMinutes).toBe(5);
      expect(confirmed.record.isUndertime).toBe(true);
      expect(confirmed.record.undertimeMinutes).toBe(30);
      expect(confirmed.record.undertimeReason).toBe("Doctor appointment");
      expect(confirmed.record.workedMinutes).toBe(505);
    }
  });

  it("[Review Focus #2] resolves overnight 22:00-06:00 late clock-in after midnight to yesterday's shift", async () => {
    // Aria has 22:00-06:00 shift plotted on 2026-12-10; arrives at 00:15 AM on 2026-12-11
    const afterMidnight = zonedDateTimeToUtc("2026-12-11", "00:15", TZ);
    const state = await getTodayAttendanceState(ariaId, afterMidnight, db);
    expect(state.mode).toBe("CAN_CLOCK_IN");
    expect(state.schedule?.workDate).toBe("2026-12-10");
    expect(state.schedule?.isOvernight).toBe(true);

    const rec = await performClockIn(ariaId, afterMidnight, db);
    expect(rec.workDate).toBe("2026-12-10");
    expect(rec.isLate).toBe(true);
    expect(rec.lateMinutes).toBe(135);

    // Clocking out at 05:30 AM on Dec 11 triggers 30m undertime modal
    const fiveThirtyAm = zonedDateTimeToUtc("2026-12-11", "05:30", TZ);
    const gate = await performClockOut(ariaId, fiveThirtyAm, {}, db);
    expect(gate.status).toBe("REQUIRES_UNDERTIME_CONFIRMATION");
    if (gate.status === "REQUIRES_UNDERTIME_CONFIRMATION") {
      expect(gate.undertimeMinutes).toBe(30);
    }
  });

  it("auto-flags stale >12h open shift as MISSED_CLOCK_OUT and blocks leave/rest/window edge cases", async () => {
    // Daniel has APPROVED leave on 2026-12-10 -> cannot clock in
    const nineAm = zonedDateTimeToUtc("2026-12-10", "09:00", TZ);
    const danielState = await getTodayAttendanceState(danielId, nineAm, db);
    expect(danielState.mode).toBe("ON_LEAVE");
    await expect(performClockIn(danielId, nineAm, db)).rejects.toThrow(/approved leave/i);

    // Too early (> 2 hours before 09:00 shift -> 06:30 AM)
    const sixThirty = zonedDateTimeToUtc("2026-12-10", "06:30", TZ);
    const adminStateEarly = await getTodayAttendanceState(adminUser.id, sixThirty, db);
    expect(adminStateEarly.mode).toBe("TOO_EARLY");
    await expect(performClockIn(adminUser.id, sixThirty, db)).rejects.toThrow(/window/i);

    // After shift end (18:30 on 09:00-18:00 shift)
    const sixThirtyPm = zonedDateTimeToUtc("2026-12-10", "18:30", TZ);
    await expect(performClockIn(adminUser.id, sixThirtyPm, db)).rejects.toThrow(/ended/i);

    // Stale open shift: clock admin in on 2026-12-11 at 09:00, then check state 25 hours later (Dec 12 10:00 -> >12h past Dec 11 18:00)
    const dec11Nine = zonedDateTimeToUtc("2026-12-11", "09:00", TZ);
    const openRec = await performClockIn(adminUser.id, dec11Nine, db);
    expect(openRec.status).toBe("CLOCKED_IN");

    // Ensure Dec 12 is a workday for admin in test
    await db.schedule.upsert({
      where: { userId_workDate: { userId: adminUser.id, workDate: "2026-12-12" } },
      update: { isRestDay: false, startTime: "09:00", endTime: "18:00", isOvernight: false },
      create: {
        userId: adminUser.id,
        workDate: "2026-12-12",
        startTime: "09:00",
        endTime: "18:00",
        isOvernight: false,
        isRestDay: false,
      },
    });

    const dec12Ten = zonedDateTimeToUtc("2026-12-12", "10:00", TZ);
    const nextDayState = await getTodayAttendanceState(adminUser.id, dec12Ten, db);
    expect(nextDayState.mode).toBe("CAN_CLOCK_IN");
    const flagged = await db.attendanceRecord.findUniqueOrThrow({ where: { id: openRec.id } });
    expect(flagged.status).toBe("MISSED_CLOCK_OUT");
  });

  it("enforces manual attendance corrections RBAC, recalculates flags, and blocks leave conflicts", async () => {
    const liam = await db.user.findUniqueOrThrow({ where: { email: "liam.chen@company.com" } });
    const missedRec = await db.attendanceRecord.findFirstOrThrow({
      where: { userId: liam.id, status: "MISSED_CLOCK_OUT" },
    });

    // Admin fixes Liam's MISSED_CLOCK_OUT with 09:10 AM in and 17:45 PM out -> strictly recalculates Late 10m + Undertime 15m
    const updated = await updateManualAttendance(
      adminUser,
      missedRec.id,
      {
        clockInAt: zonedDateTimeToUtc(missedRec.workDate, "09:10", TZ).toISOString(),
        clockOutAt: zonedDateTimeToUtc(missedRec.workDate, "17:45", TZ).toISOString(),
        adjustmentReason: "Verified via office badge log",
      },
      db
    );
    expect(updated.status).toBe("COMPLETED");
    expect(updated.isLate).toBe(true);
    expect(updated.lateMinutes).toBe(10);
    expect(updated.isUndertime).toBe(true);
    expect(updated.undertimeMinutes).toBe(15);
    expect(updated.adjustmentReason).toBe("Verified via office badge log");

    // Admin cannot create manual attendance for themselves or Super Admin
    await expect(
      createManualAttendance(
        adminUser,
        {
          userId: superAdminUser.id,
          workDate: "2026-12-10",
          clockInTime: "09:00",
          clockOutTime: "18:00",
          adjustmentReason: "Test",
        },
        db
      )
    ).rejects.toThrow(/permission/i);

    // Cannot create manual attendance on an APPROVED leave date (Daniel on 2026-12-10)
    await expect(
      createManualAttendance(
        superAdminUser,
        {
          userId: danielId,
          workDate: "2026-12-10",
          clockInTime: "09:00",
          clockOutTime: "18:00",
          adjustmentReason: "Test conflict",
        },
        db
      )
    ).rejects.toThrow(/approved leave/i);
  });

  it("builds schedule-joined DTR rows, enforces 90-day limit, and escapes CSV formula injection [Review Focus #4]", async () => {
    const now = zonedDateTimeToUtc("2026-12-10", "12:00", TZ);

    // Reject > 90-day span
    await expect(
      getMergedDtrRows(
        {
          actor: superAdminUser,
          startDate: "2026-01-01",
          endDate: "2026-06-01",
          effectiveNow: now,
        },
        db
      )
    ).rejects.toThrow(/90/);

    const { rows } = await getMergedDtrRows(
      {
        actor: superAdminUser,
        startDate: "2026-12-08",
        endDate: "2026-12-10",
        effectiveNow: now,
      },
      db
    );

    // Includes Daniel's ON_LEAVE row on 2026-12-10
    expect(rows.some((r) => r.userId === danielId && r.workDate === "2026-12-10" && r.displayStatus === "ON_LEAVE")).toBe(true);
    // Includes NOT_CLOCKED_IN for Elena (Super Admin) on 2026-12-10 at 12:00 PM
    expect(rows.some((r) => r.userId === superAdminUser.id && r.workDate === "2026-12-10" && r.displayStatus === "NOT_CLOCKED_IN")).toBe(true);
    // Includes ABSENT for past scheduled non-rest workday with no attendance/leave
    expect(rows.some((r) => r.displayStatus === "ABSENT")).toBe(true);

    // Review Focus #4: CSV formula injection protection
    const csv = serializeDtrCsv(
      [
        {
          rowKey: "x",
          recordId: "r1",
          scheduleId: "s1",
          userId: "u1",
          employeeCode: "EMP-999",
          employeeName: '=cmd|" /C calc"!A0',
          departmentName: "+Ops",
          workDate: "2026-12-10",
          shiftStart: "09:00",
          shiftEnd: "18:00",
          isOvernight: false,
          clockInAt: zonedDateTimeToUtc("2026-12-10", "09:05", TZ).toISOString(),
          clockOutAt: zonedDateTimeToUtc("2026-12-10", "17:30", TZ).toISOString(),
          displayStatus: "COMPLETED",
          isLate: true,
          lateMinutes: 5,
          isUndertime: true,
          undertimeMinutes: 30,
          undertimeReason: "@SUM(A1:A2)",
          workedMinutes: 505,
          adjustmentReason: null,
          leaveTypeName: null,
          holidayName: null,
          holidayType: null,
          holidayPayTag: null,
        },
      ],
      TZ
    );

    expect(csv).toContain(`"'=cmd|"" /C calc""!A0"`);
    expect(csv).toContain(`"'+Ops"`);
    expect(csv).toContain(`"'@SUM(A1:A2)"`);
  });
});
