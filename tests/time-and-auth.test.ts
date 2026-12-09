import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import {
  addDaysToWorkDate,
  computeShiftWindow,
  enumerateWorkDates,
  floorToMinute,
  getWorkDateInTz,
  isValidTimeZone,
  zonedDateTimeToUtc,
} from "@/lib/time";
import {
  parseDemoClockCookie,
  resolveEffectiveNowFromCookie,
  signDemoTimestamp,
} from "@/lib/demo-clock";
import {
  createSession,
  destroyAllUserSessions,
  destroySessionByToken,
  getSessionUserByToken,
  type SessionUser,
} from "@/lib/auth";
import {
  canAdjustLeaveBalanceFor,
  canCorrectAttendanceFor,
  canManageUser,
  canPlotScheduleFor,
  canReviewLeaveFor,
} from "@/lib/rbac";

describe("Task 2: Timezone engine, Demo Clock, DB Sessions, and RBAC", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));
  });

  afterAll(async () => {
    await cleanup();
  });

  it("converts zoned date-times accurately and handles overnight shifts", () => {
    expect(isValidTimeZone("Asia/Manila")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Mars/Phobos")).toBe(false);

    const nineAmManila = zonedDateTimeToUtc("2026-12-10", "09:00", "Asia/Manila");
    expect(nineAmManila.toISOString()).toBe("2026-12-10T01:00:00.000Z");
    expect(getWorkDateInTz(nineAmManila, "Asia/Manila")).toBe("2026-12-10");

    // Midnight boundary in Manila: 2026-12-10T16:30:00Z is 00:30 on 2026-12-11 Manila
    expect(getWorkDateInTz(new Date("2026-12-10T16:30:00.000Z"), "Asia/Manila")).toBe(
      "2026-12-11"
    );

    expect(addDaysToWorkDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(enumerateWorkDates("2026-12-10", "2026-12-12")).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);

    const floored = floorToMinute(new Date("2026-12-10T01:00:59.999Z"));
    expect(floored.toISOString()).toBe("2026-12-10T01:00:00.000Z");

    const dayShift = computeShiftWindow("2026-12-10", "09:00", "18:00", "Asia/Manila");
    expect(dayShift.isOvernight).toBe(false);
    expect(dayShift.scheduledStartAt.toISOString()).toBe("2026-12-10T01:00:00.000Z");
    expect(dayShift.scheduledEndAt.toISOString()).toBe("2026-12-10T10:00:00.000Z");

    const nightShift = computeShiftWindow("2026-12-10", "22:00", "06:00", "Asia/Manila");
    expect(nightShift.isOvernight).toBe(true);
    expect(nightShift.scheduledStartAt.toISOString()).toBe("2026-12-10T14:00:00.000Z");
    expect(nightShift.scheduledEndAt.toISOString()).toBe("2026-12-10T22:00:00.000Z");
  });

  it("[Review Focus #5] ignores forged or valid demo clock cookies when DEMO_MODE is false and rejects tampered cookies", () => {
    const prevDemo = process.env.DEMO_MODE;
    try {
      process.env.DEMO_MODE = "true";
      const validIso = "2026-12-10T01:05:00.000Z";
      const signed = signDemoTimestamp(validIso);

      const parsed = parseDemoClockCookie(signed);
      expect(parsed?.toISOString()).toBe(validIso);

      const tampered = signed.slice(0, -2) + "ff";
      expect(parseDemoClockCookie(tampered)).toBeNull();

      // Now disable DEMO_MODE (production)
      process.env.DEMO_MODE = "false";
      expect(parseDemoClockCookie(signed)).toBeNull();
      const effective = resolveEffectiveNowFromCookie(signed);
      expect(effective.isSimulated).toBe(false);
      expect(Math.abs(effective.now.getTime() - Date.now())).toBeLessThan(5000);
    } finally {
      process.env.DEMO_MODE = prevDemo;
    }
  });

  it("[Review Focus #3] revokes sessions immediately on logout or user deactivation", async () => {
    const emp = await db.user.findUniqueOrThrow({
      where: { email: "employee@company.com" },
    });

    const { rawToken } = await createSession(emp.id, db);
    const active = await getSessionUserByToken(rawToken, db);
    expect(active?.email).toBe("employee@company.com");

    // Deactivating the user must immediately invalidate even before session row deletion
    await db.user.update({ where: { id: emp.id }, data: { isActive: false } });
    expect(await getSessionUserByToken(rawToken, db)).toBeNull();

    // Reactivate, destroy all sessions, verify revoked
    await db.user.update({ where: { id: emp.id }, data: { isActive: true } });
    await destroyAllUserSessions(emp.id, db);
    expect(await getSessionUserByToken(rawToken, db)).toBeNull();

    // Logout single session
    const s2 = await createSession(emp.id, db);
    expect(await getSessionUserByToken(s2.rawToken, db)).not.toBeNull();
    await destroySessionByToken(s2.rawToken, db);
    expect(await getSessionUserByToken(s2.rawToken, db)).toBeNull();
  });

  it("enforces the complete RBAC matrix for Super Admin, Admin, and Employee", () => {
    const superAdmin: SessionUser = {
      id: "sa-1",
      employeeCode: "EMP-001",
      name: "SA",
      email: "sa@c.com",
      role: "SUPER_ADMIN",
      jobTitle: "VP",
      departmentId: null,
      departmentName: null,
      isActive: true,
    };
    const admin: SessionUser = { ...superAdmin, id: "ad-1", role: "ADMIN" };
    const employee: SessionUser = { ...superAdmin, id: "em-1", role: "EMPLOYEE" };

    // User management
    expect(canManageUser(superAdmin, "SUPER_ADMIN")).toBe(true);
    expect(canManageUser(superAdmin, "ADMIN")).toBe(true);
    expect(canManageUser(superAdmin, "EMPLOYEE")).toBe(true);
    expect(canManageUser(admin, "EMPLOYEE")).toBe(true);
    expect(canManageUser(admin, "ADMIN")).toBe(false);
    expect(canManageUser(admin, "SUPER_ADMIN")).toBe(false);
    expect(canManageUser(employee, "EMPLOYEE")).toBe(false);

    // Schedule plotting
    expect(canPlotScheduleFor(superAdmin, "ADMIN")).toBe(true);
    expect(canPlotScheduleFor(admin, "EMPLOYEE")).toBe(true);
    expect(canPlotScheduleFor(admin, "ADMIN")).toBe(false);
    expect(canPlotScheduleFor(admin, "SUPER_ADMIN")).toBe(false);
    expect(canPlotScheduleFor(employee, "EMPLOYEE")).toBe(false);

    // Attendance corrections & leave balance adjustments
    expect(canCorrectAttendanceFor(admin, { id: "em-1", role: "EMPLOYEE" })).toBe(true);
    expect(canCorrectAttendanceFor(admin, { id: "ad-1", role: "ADMIN" })).toBe(false);
    expect(canCorrectAttendanceFor(admin, { id: "ad-2", role: "ADMIN" })).toBe(false);
    expect(canCorrectAttendanceFor(superAdmin, { id: "ad-1", role: "ADMIN" })).toBe(true);
    expect(canAdjustLeaveBalanceFor(admin, { id: "em-1", role: "EMPLOYEE" })).toBe(true);
    expect(canAdjustLeaveBalanceFor(admin, { id: "ad-1", role: "ADMIN" })).toBe(false);

    // Leave review (including no self-approval + sole Super Admin fallback)
    expect(canReviewLeaveFor(admin, { id: "em-1", role: "EMPLOYEE" }, 1)).toBe(true);
    expect(canReviewLeaveFor(admin, { id: "ad-1", role: "ADMIN" }, 1)).toBe(false);
    expect(canReviewLeaveFor(admin, { id: "ad-2", role: "ADMIN" }, 1)).toBe(false);
    expect(canReviewLeaveFor(superAdmin, { id: "ad-1", role: "ADMIN" }, 1)).toBe(true);
    expect(canReviewLeaveFor(superAdmin, { id: "sa-1", role: "SUPER_ADMIN" }, 2)).toBe(false);
    expect(canReviewLeaveFor(superAdmin, { id: "sa-1", role: "SUPER_ADMIN" }, 1)).toBe(true);
    expect(canReviewLeaveFor(employee, { id: "em-2", role: "EMPLOYEE" }, 1)).toBe(false);
  });
});
