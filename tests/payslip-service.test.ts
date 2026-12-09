import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/time";
import {
  createPayslip,
  deleteDraftPayslip,
  getPayslipById,
  listPayslips,
  previewPayslip,
  updatePayslip,
} from "@/lib/payslip-service";

const TZ = "Asia/Manila";

describe("Task 4: Attendance-linked Payslip Engine, PH/Non-PH Statutory Rules & RBAC", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdmin: SessionUser;
  let admin: SessionUser;
  let maya: SessionUser;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });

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
  });

  afterAll(async () => {
    await cleanup();
  });

  it("auto-calculates semi-monthly PH payslip with Regular Holiday (2x), Special Holiday (+30%), Special+Restday (+50%), Restday (+30%), OT (1.25x), Unpaid Leave, and MISSED_CLOCK_OUT warning", async () => {
    // Set Maya to exact 44,000 PHP/mo -> daily = 2,000, hourly = 250, basicPay(semi) = 22,000
    await db.user.update({ where: { id: maya.id }, data: { monthlySalary: 44000 } });

    // Create a clean cutoff Dec 16..Dec 31 2026 (16 days -> semi-monthly)
    // 1. Dec 25 (Christmas Day - Regular Holiday): completed work -> +2000 (Double Pay 2x)
    // 2. Dec 24 (Christmas Eve - Special Non-Working): completed work -> +600 (+30%)
    // 3. Dec 31 (Last Day of Year - Special Non-Working) WITH approved RESTDAY_WORK: completed -> +1000 (+50%, NO stack on restdayPay)
    // 4. Dec 19 (Saturday non-holiday) WITH approved RESTDAY_WORK: completed -> restdayPay +600 (+30%)
    // 5. Dec 22 (Normal workday): completed with 60m late -> lateDeduction = 250; plus MISSED_CLOCK_OUT on Dec 23 -> triggers warning
    // 6. Approved OT 2h on Dec 22 -> overtimePay = 2 * 250 * 1.25 = 625
    // 7. Approved Unpaid Leave 1 day on Dec 28 -> pre-fills otherDeductions = 2000
    const ulType = await db.leaveType.findUniqueOrThrow({ where: { code: "UL" } });

    const makeCompleted = async (date: string, lateMins = 0) => {
      await db.attendanceRecord.upsert({
        where: { userId_workDate: { userId: maya.id, workDate: date } },
        update: {},
        create: {
          userId: maya.id,
          workDate: date,
          scheduledStartAt: zonedDateTimeToUtc(date, "09:00", TZ),
          scheduledEndAt: zonedDateTimeToUtc(date, "18:00", TZ),
          clockInAt: zonedDateTimeToUtc(date, lateMins === 60 ? "10:00" : "09:00", TZ),
          clockOutAt: zonedDateTimeToUtc(date, "18:00", TZ),
          isLate: lateMins > 0,
          lateMinutes: lateMins,
          isUndertime: false,
          undertimeMinutes: 0,
          workedMinutes: 540 - lateMins,
          status: "COMPLETED",
        },
      });
    };

    await makeCompleted("2026-12-25"); // Regular Holiday (+2000)
    await makeCompleted("2026-12-24"); // Special Holiday (+600)
    await makeCompleted("2026-12-31"); // Special Holiday + Restday (+1000)
    await makeCompleted("2026-12-19"); // Non-holiday Restday (+600)
    await makeCompleted("2026-12-22", 60); // 60m late (-250)

    // Missed clock-out on Dec 23 -> non-blocking warning
    await db.attendanceRecord.create({
      data: {
        userId: maya.id,
        workDate: "2026-12-23",
        scheduledStartAt: zonedDateTimeToUtc("2026-12-23", "09:00", TZ),
        scheduledEndAt: zonedDateTimeToUtc("2026-12-23", "18:00", TZ),
        clockInAt: zonedDateTimeToUtc("2026-12-23", "09:00", TZ),
        status: "MISSED_CLOCK_OUT",
      },
    });

    await db.attendanceRequest.createMany({
      data: [
        {
          userId: maya.id,
          type: "RESTDAY_WORK",
          targetDate: "2026-12-31",
          requestedStartTime: "09:00",
          requestedEndTime: "18:00",
          reason: "Year-end deployment",
          status: "APPROVED",
        },
        {
          userId: maya.id,
          type: "RESTDAY_WORK",
          targetDate: "2026-12-19",
          requestedStartTime: "09:00",
          requestedEndTime: "18:00",
          reason: "Saturday rollout",
          status: "APPROVED",
        },
        {
          userId: maya.id,
          type: "OVERTIME",
          targetDate: "2026-12-22",
          requestedStartTime: "18:00",
          requestedEndTime: "20:00",
          requestedHours: 2,
          reason: "Sprint wrap-up",
          status: "APPROVED",
        },
      ],
    });

    await db.leaveRequest.create({
      data: {
        userId: maya.id,
        leaveTypeId: ulType.id,
        startDate: "2026-12-28",
        endDate: "2026-12-28",
        daysCount: 1,
        reason: "Unpaid personal day",
        status: "APPROVED",
      },
    });

    const prev = await previewPayslip(
      admin,
      { userId: maya.id, periodStart: "2026-12-16", periodEnd: "2026-12-31" },
      db
    );

    expect(prev.basicPay).toBe(22000);
    expect(prev.holidayPay).toBe(3600); // 2000 (Reg) + 600 (Spec) + 1000 (Spec+RD)
    expect(prev.restdayPay).toBe(600); // 600 (Dec 19 only; Dec 31 did not double-stack!)
    expect(prev.restdayWorkedDays).toBe(1);
    expect(prev.overtimeHours).toBe(2);
    expect(prev.overtimePay).toBe(625);
    expect(prev.lateMinutes).toBe(60);
    expect(prev.lateDeduction).toBe(250);
    expect(prev.otherDeductions).toBe(2000); // 1 unpaid leave day
    expect(prev.sssDeduction).toBeGreaterThan(0);
    expect(prev.philhealthDeduction).toBeGreaterThan(0);
    expect(prev.pagibigDeduction).toBe(100);
    expect(prev.warnings.some((w) => /missed clock-out/i.test(w))).toBe(true);
  });

  it("[Review Focus #3 & #4] enforces DRAFT invisibility to Employees, PUBLISHED immutability, Admin RBAC, and USD zero statutory defaults", async () => {
    // Switch company currency to USD -> statutory deductions must default to 0!
    await db.companySettings.update({
      where: { id: "default" },
      data: { currencyCode: "USD", currencySymbol: "$" },
    });

    const usdPreview = await previewPayslip(
      admin,
      { userId: maya.id, periodStart: "2027-01-01", periodEnd: "2027-01-15" },
      db
    );
    expect(usdPreview.sssDeduction).toBe(0);
    expect(usdPreview.philhealthDeduction).toBe(0);
    expect(usdPreview.pagibigDeduction).toBe(0);
    expect(usdPreview.taxDeduction).toBe(0);

    // Restore PHP
    await db.companySettings.update({
      where: { id: "default" },
      data: { currencyCode: "PHP", currencySymbol: "₱" },
    });

    // Admin creates a DRAFT payslip for Maya
    const draft = await createPayslip(
      admin,
      {
        userId: maya.id,
        periodStart: "2027-01-01",
        periodEnd: "2027-01-15",
        payDate: "2027-01-15",
        status: "DRAFT",
        basicPay: 22000,
        overtimePay: 0,
        holidayPay: 0,
        restdayPay: 0,
        allowances: 1500,
        lateDeduction: 0,
        undertimeDeduction: 0,
        sssDeduction: 675,
        philhealthDeduction: 550,
        pagibigDeduction: 100,
        taxDeduction: 1200,
        otherDeductions: 0,
        notes: "Draft check",
      },
      db
    );
    expect(draft.status).toBe("DRAFT");
    expect(draft.grossPay).toBe(23500);
    expect(draft.netPay).toBe(20975);

    // Duplicate period rejected with 409
    await expect(
      createPayslip(
        admin,
        {
          userId: maya.id,
          periodStart: "2027-01-01",
          periodEnd: "2027-01-15",
          payDate: "2027-01-15",
          status: "DRAFT",
          basicPay: 22000,
        },
        db
      )
    ).rejects.toMatchObject({ status: 409 });

    // Review Focus #3: Employee CANNOT see DRAFT in list or fetch directly by ID!
    const empListBefore = await listPayslips(maya, { scope: "mine" }, db);
    expect(empListBefore.some((p) => p.id === draft.id)).toBe(false);
    await expect(getPayslipById(maya, draft.id, db)).rejects.toMatchObject({ status: 404 });

    // Admin publishes draft -> now Employee can read it, and it becomes immutable
    const published = await updatePayslip(
      admin,
      draft.id,
      { status: "PUBLISHED", allowances: 2000 },
      db
    );
    expect(published.status).toBe("PUBLISHED");
    expect(published.grossPay).toBe(24000);

    const empView = await getPayslipById(maya, draft.id, db);
    expect(empView.id).toBe(draft.id);

    // Published payslip cannot be edited or deleted
    await expect(
      updatePayslip(superAdmin, draft.id, { basicPay: 100 }, db)
    ).rejects.toMatchObject({ status: 409 });
    await expect(deleteDraftPayslip(superAdmin, draft.id, db)).rejects.toMatchObject({
      status: 409,
    });

    // Admin CANNOT generate payslip for Super Admin (403)
    await expect(
      previewPayslip(
        admin,
        { userId: superAdmin.id, periodStart: "2027-01-01", periodEnd: "2027-01-15" },
        db
      )
    ).rejects.toMatchObject({ status: 403 });

    // Draft deletion works for DRAFT
    const draft2 = await createPayslip(
      admin,
      {
        userId: maya.id,
        periodStart: "2027-01-16",
        periodEnd: "2027-01-31",
        payDate: "2027-01-31",
        status: "DRAFT",
        basicPay: 22000,
      },
      db
    );
    await deleteDraftPayslip(admin, draft2.id, db);
    expect(await db.payslip.findUnique({ where: { id: draft2.id } })).toBeNull();
  });

  it("excludes weekend/rest days from multi-day unpaid leave deductions, respects explicit null notes, and preserves PUBLISHED immutability under concurrency", async () => {
    await db.user.update({ where: { id: maya.id }, data: { monthlySalary: 44000 } });
    const ulType = await db.leaveType.findUniqueOrThrow({ where: { code: "UL" } });

    // Multi-day unpaid leave spanning Fri 2027-02-05 through Mon 2027-02-08 (4 calendar days, ONLY 2 workdays!)
    await db.leaveRequest.create({
      data: {
        userId: maya.id,
        leaveTypeId: ulType.id,
        startDate: "2027-02-05",
        endDate: "2027-02-08",
        daysCount: 2,
        reason: "Weekend-spanning unpaid leave",
        status: "APPROVED",
      },
    });

    const prev = await previewPayslip(
      admin,
      { userId: maya.id, periodStart: "2027-02-01", periodEnd: "2027-02-15" },
      db
    );
    expect(prev.otherDeductions).toBe(4000); // 2 workdays * 2000/day (NOT 4 * 2000 = 8000!)

    // Explicit notes: null must NOT be overwritten with suggestedNotes
    const clearedNotesDraft = await createPayslip(
      admin,
      {
        userId: maya.id,
        periodStart: "2027-02-01",
        periodEnd: "2027-02-15",
        payDate: "2027-02-15",
        status: "DRAFT",
        basicPay: 22000,
        notes: null,
      },
      db
    );
    expect(clearedNotesDraft.notes).toBeNull();

    // Concurrent double-publish succeeds once, rejects second with 409, and logs 1 PAYSLIP_PUBLISHED audit
    const pubAuditBefore = await db.auditLog.count({
      where: { entityId: clearedNotesDraft.id, action: "PAYSLIP_PUBLISHED" },
    });
    const pubResults = await Promise.allSettled([
      updatePayslip(admin, clearedNotesDraft.id, { status: "PUBLISHED" }, db),
      updatePayslip(admin, clearedNotesDraft.id, { status: "PUBLISHED" }, db),
    ]);
    expect(pubResults.filter((r) => r.status === "fulfilled").length).toBe(1);
    const pubRejected = pubResults.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected"
    );
    expect(pubRejected.length).toBe(1);
    expect(pubRejected[0].reason).toMatchObject({ status: 409 });
    expect(
      (await db.auditLog.count({
        where: { entityId: clearedNotesDraft.id, action: "PAYSLIP_PUBLISHED" },
      })) - pubAuditBefore
    ).toBe(1);

    // Concurrent publish + draft-edit race must NEVER revert a PUBLISHED payslip back to DRAFT
    const raceDraft = await createPayslip(
      admin,
      {
        userId: maya.id,
        periodStart: "2027-02-16",
        periodEnd: "2027-02-28",
        payDate: "2027-02-28",
        status: "DRAFT",
        basicPay: 22000,
      },
      db
    );
    await Promise.allSettled([
      updatePayslip(admin, raceDraft.id, { status: "PUBLISHED" }, db),
      updatePayslip(admin, raceDraft.id, { status: "DRAFT", allowances: 9999 }, db),
    ]);
    const finalRace = await db.payslip.findUniqueOrThrow({ where: { id: raceDraft.id } });
    // Either edit ran first then publish won (PUBLISHED + 9999), or publish ran first then edit rejected 409 (PUBLISHED + 0).
    // In BOTH valid serializations, status MUST be PUBLISHED (never reverted to DRAFT)!
    expect(finalRace.status).toBe("PUBLISHED");

    // Concurrent publish + delete race must NEVER delete a PUBLISHED payslip
    const raceDeleteDraft = await createPayslip(
      admin,
      {
        userId: maya.id,
        periodStart: "2027-03-01",
        periodEnd: "2027-03-15",
        payDate: "2027-03-15",
        status: "DRAFT",
        basicPay: 22000,
      },
      db
    );
    const delRace = await Promise.allSettled([
      updatePayslip(admin, raceDeleteDraft.id, { status: "PUBLISHED" }, db),
      deleteDraftPayslip(admin, raceDeleteDraft.id, db),
    ]);
    // Exactly one of publish or delete succeeded; if publish succeeded, record MUST still exist as PUBLISHED!
    const pubWon = delRace[0].status === "fulfilled";
    const delWon = delRace[1].status === "fulfilled";
    expect(pubWon && delWon).toBe(false);
    expect(pubWon || delWon).toBe(true);
    if (pubWon) {
      const stillThere = await db.payslip.findUnique({ where: { id: raceDeleteDraft.id } });
      expect(stillThere?.status).toBe("PUBLISHED");
    }
  });
});
