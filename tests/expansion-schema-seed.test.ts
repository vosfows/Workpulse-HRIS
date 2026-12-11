import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import { effectiveShowPhHolidays } from "@/lib/ph-holidays";
import { reviewAttendanceRequest } from "@/lib/attendance-request-service";
import type { SessionUser } from "@/lib/auth";

describe("Task 1: Expansion Prisma schema, seed idempotency, and PH holidays precedence", () => {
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

  it("[Review Focus #5] enforces SHOW_PH_HOLIDAYS=false hard override over DB showPhHolidays flag", () => {
    const prev = process.env.SHOW_PH_HOLIDAYS;
    try {
      delete process.env.SHOW_PH_HOLIDAYS;
      expect(effectiveShowPhHolidays(true)).toBe(true);
      expect(effectiveShowPhHolidays(false)).toBe(false);

      process.env.SHOW_PH_HOLIDAYS = "false";
      expect(effectiveShowPhHolidays(true)).toBe(false);
      expect(effectiveShowPhHolidays(false)).toBe(false);

      process.env.SHOW_PH_HOLIDAYS = "true";
      expect(effectiveShowPhHolidays(true)).toBe(true);
      expect(effectiveShowPhHolidays(false)).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.SHOW_PH_HOLIDAYS;
      else process.env.SHOW_PH_HOLIDAYS = prev;
    }
  });

  it("seeds announcements, attendance requests, user salaries, and published payslips idempotently", async () => {
    const ref = new Date("2026-12-10T01:00:00.000Z");
    await seedDatabase(db, ref);

    const settings = await db.companySettings.findUniqueOrThrow({ where: { id: "default" } });
    expect(settings.currencyCode).toBe("PHP");
    expect(settings.currencySymbol).toBe("₱");
    expect(settings.showPhHolidays).toBe(true);

    const announcements = await db.announcement.findMany({ where: { isActive: true } });
    expect(announcements.length).toBeGreaterThanOrEqual(3);
    expect(announcements.some((a) => a.isPinned)).toBe(true);
    expect(announcements.some((a) => a.category === "EVENT" && Boolean(a.eventDate))).toBe(true);
    expect(announcements.every((a) => a.imageUrl?.startsWith("/images/events/"))).toBe(true);

    const attRequests = await db.attendanceRequest.findMany();
    expect(attRequests.length).toBeGreaterThanOrEqual(4);
    expect(attRequests.some((r) => r.status === "PENDING")).toBe(true);

    const users = await db.user.findMany();
    expect(users.every((u) => u.monthlySalary > 0)).toBe(true);

    const maya = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const mayaPayslips = await db.payslip.findMany({
      where: { userId: maya.id, status: "PUBLISHED" },
    });
    expect(mayaPayslips.length).toBeGreaterThanOrEqual(2);
    expect(mayaPayslips.every((p) => p.netPay > 0)).toBe(true);

    const countsBefore = {
      announcements: await db.announcement.count(),
      attRequests: await db.attendanceRequest.count(),
      payslips: await db.payslip.count(),
    };

    // Idempotent second run + [Review Focus #3] cover image backfill on pre-existing announcements
    await db.announcement.updateMany({ data: { imageUrl: null } });
    await seedDatabase(db, ref);
    expect(await db.announcement.count()).toBe(countsBefore.announcements);
    const backfilled = await db.announcement.findMany({ where: { isActive: true } });
    expect(backfilled.every((a) => a.imageUrl?.startsWith("/images/events/"))).toBe(true);
    expect(await db.attendanceRequest.count()).toBe(countsBefore.attRequests);
    expect(await db.payslip.count()).toBe(countsBefore.payslips);

    // Every seeded PENDING AttendanceRequest (including CHANGE_SHIFT on Thursday refDate) must approve cleanly!
    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const superAdmin: SessionUser = {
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
    const pendingReqs = await db.attendanceRequest.findMany({
      where: { status: "PENDING" },
    });
    expect(pendingReqs.length).toBeGreaterThanOrEqual(3);
    for (const pr of pendingReqs) {
      const approved = await reviewAttendanceRequest(
        superAdmin,
        pr.id,
        { decision: "APPROVED", reviewNote: "Seed approval smoke check" },
        db
      );
      expect(approved.status).toBe("APPROVED");
    }
  });
});
