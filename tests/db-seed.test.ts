import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { seedDatabase } from "../prisma/seed";

describe("Task 1: Password hashing & idempotent HRIS database seed", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
  });

  afterAll(async () => {
    await cleanup();
  });

  it("hashes passwords with scrypt random salt and verifies accurately", async () => {
    const hash1 = await hashPassword("Secret123!");
    const hash2 = await hashPassword("Secret123!");

    expect(hash1).not.toBe("Secret123!");
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("Secret123!", hash1)).toBe(true);
    expect(await verifyPassword("WrongPassword!", hash1)).toBe(false);
  });

  it("seeds realistic HRIS data idempotently with all 3 demo roles and today shifts", async () => {
    const referenceDate = new Date("2026-12-10T01:00:00.000Z"); // 09:00 Asia/Manila
    await seedDatabase(db, referenceDate);

    const settings = await db.companySettings.findUnique({ where: { id: "default" } });
    expect(settings).not.toBeNull();
    expect(settings?.timezone).toBe("Asia/Manila");
    expect(settings?.lateGraceMinutes).toBe(0);
    expect(settings?.undertimeCutoffOffsetMinutes).toBe(0);

    const [depts, templates, leaveTypes, users] = await Promise.all([
      db.department.count(),
      db.shiftTemplate.count(),
      db.leaveType.count(),
      db.user.findMany(),
    ]);

    expect(depts).toBe(4);
    expect(templates).toBe(4);
    expect(leaveTypes).toBe(4);
    expect(users.length).toBe(9);
    expect(users.filter((u) => u.role === "SUPER_ADMIN").length).toBe(1);
    expect(users.filter((u) => u.role === "ADMIN").length).toBe(2);
    expect(users.filter((u) => u.role === "EMPLOYEE").length).toBe(6);

    for (const demoEmail of [
      "superadmin@company.com",
      "admin@company.com",
      "employee@company.com",
    ]) {
      const user = await db.user.findUnique({ where: { email: demoEmail } });
      expect(user).not.toBeNull();
      expect(await verifyPassword("Password123!", user!.passwordHash)).toBe(true);

      const todaySchedule = await db.schedule.findUnique({
        where: { userId_workDate: { userId: user!.id, workDate: "2026-12-10" } },
      });
      expect(todaySchedule).not.toBeNull();
      expect(todaySchedule?.startTime).toBe("09:00");
      expect(todaySchedule?.endTime).toBe("18:00");
      expect(todaySchedule?.isRestDay).toBe(false);
    }

    const records = await db.attendanceRecord.findMany();
    expect(records.some((r) => !r.isLate && !r.isUndertime && r.status === "COMPLETED")).toBe(true);
    expect(records.some((r) => r.isLate)).toBe(true);
    expect(records.some((r) => r.isUndertime)).toBe(true);
    expect(records.some((r) => r.status === "MISSED_CLOCK_OUT")).toBe(true);

    const leaves = await db.leaveRequest.findMany();
    expect(leaves.some((l) => l.status === "PENDING")).toBe(true);
    expect(leaves.some((l) => l.status === "APPROVED")).toBe(true);
    expect(leaves.some((l) => l.status === "REJECTED")).toBe(true);

    const countsBefore = {
      users: await db.user.count(),
      schedules: await db.schedule.count(),
      attendance: await db.attendanceRecord.count(),
      leaves: await db.leaveRequest.count(),
      balances: await db.leaveBalance.count(),
    };

    // Re-running seed must be completely idempotent
    await seedDatabase(db, referenceDate);

    expect(await db.user.count()).toBe(countsBefore.users);
    expect(await db.schedule.count()).toBe(countsBefore.schedules);
    expect(await db.attendanceRecord.count()).toBe(countsBefore.attendance);
    expect(await db.leaveRequest.count()).toBe(countsBefore.leaves);
    expect(await db.leaveBalance.count()).toBe(countsBefore.balances);
  });
});
