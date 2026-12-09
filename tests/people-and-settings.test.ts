import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import { createSession, getSessionUserByToken, type SessionUser } from "@/lib/auth";
import {
  createDepartment,
  createUserAccount,
  updateCompanySettings,
  updateLeaveType,
  updateUserAccount,
} from "@/lib/admin-service";

describe("Task 6: People management, session kill on deactivation, settings, and non-retroactive leave types", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdmin: SessionUser;
  let admin: SessionUser;
  let employee: SessionUser;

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
    employee = { ...superAdmin, id: emp.id, name: emp.name, email: emp.email, role: "EMPLOYEE" };
  });

  afterAll(async () => {
    await cleanup();
  });

  it("creates user accounts with auto-initialized leave balances and enforces duplicate and role guards", async () => {
    const dept = await db.department.findFirstOrThrow();

    // Admin can create an EMPLOYEE
    const created = await createUserAccount(
      admin,
      {
        employeeCode: "EMP-101",
        name: "Jules Navarro",
        email: "jules.navarro@company.com",
        password: "Password123!",
        role: "EMPLOYEE",
        jobTitle: "Backend Engineer",
        departmentId: dept.id,
      },
      2026,
      db
    );
    expect(created.email).toBe("jules.navarro@company.com");

    // Current-year LeaveBalance rows auto-initialized for all 4 active LeaveTypes
    const balances = await db.leaveBalance.findMany({
      where: { userId: created.id, year: 2026 },
    });
    expect(balances.length).toBe(4);

    // Duplicate email rejected with 409
    await expect(
      createUserAccount(
        admin,
        {
          employeeCode: "EMP-102",
          name: "Dup User",
          email: "jules.navarro@company.com",
          password: "Password123!",
          role: "EMPLOYEE",
          jobTitle: "Engineer",
        },
        2026,
        db
      )
    ).rejects.toThrow(/already exists/i);

    // Admin CANNOT create ADMIN or SUPER_ADMIN
    await expect(
      createUserAccount(
        admin,
        {
          employeeCode: "EMP-103",
          name: "New Admin",
          email: "new.admin@company.com",
          password: "Password123!",
          role: "ADMIN",
          jobTitle: "HR Lead",
        },
        2026,
        db
      )
    ).rejects.toThrow(/permission/i);

    // Employee CANNOT create users
    await expect(
      createUserAccount(
        employee,
        {
          employeeCode: "EMP-104",
          name: "Unauthorized",
          email: "nope@company.com",
          password: "Password123!",
          role: "EMPLOYEE",
          jobTitle: "Intern",
        },
        2026,
        db
      )
    ).rejects.toThrow(/permission/i);
  });

  it("[Review Focus #3] immediately kills active sessions on deactivation and protects the sole active Super Admin", async () => {
    const target = await db.user.findUniqueOrThrow({
      where: { email: "jules.navarro@company.com" },
    });
    const { rawToken } = await createSession(target.id, db);
    expect(await getSessionUserByToken(rawToken, db)).not.toBeNull();

    // Admin deactivates employee -> sessions immediately deleted
    await updateUserAccount(admin, target.id, { isActive: false }, db);
    const sessionCount = await db.session.count({ where: { userId: target.id } });
    expect(sessionCount).toBe(0);
    expect(await getSessionUserByToken(rawToken, db)).toBeNull();

    // Cannot deactivate or demote the last active SUPER_ADMIN
    await expect(
      updateUserAccount(superAdmin, superAdmin.id, { isActive: false }, db)
    ).rejects.toThrow(/last active Super Admin/i);

    await expect(
      updateUserAccount(superAdmin, superAdmin.id, { role: "ADMIN" }, db)
    ).rejects.toThrow(/last active Super Admin/i);

    // Admin cannot edit a Super Admin
    await expect(
      updateUserAccount(admin, superAdmin.id, { jobTitle: "Hacked" }, db)
    ).rejects.toThrow(/permission/i);
  });

  it("enforces Super Admin-only settings/departments/leave-types and keeps LeaveType edits non-retroactive", async () => {
    // Non-Super Admin blocked from Departments, LeaveTypes, and Settings
    await expect(
      createDepartment(admin, { name: "Finance", description: "Money" }, db)
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      updateCompanySettings(admin, { companyName: "Nope" }, db)
    ).rejects.toMatchObject({ status: 403 });

    // Super Admin creates department cleanly
    const finance = await createDepartment(
      superAdmin,
      { name: "Finance", description: "Accounting & Treasury" },
      db
    );
    expect(finance.name).toBe("Finance");

    // Invalid IANA timezone rejected
    await expect(
      updateCompanySettings(superAdmin, { timezone: "Mars/Phobos" }, db)
    ).rejects.toThrow(/timezone/i);

    // Valid company settings update
    const updatedSettings = await updateCompanySettings(
      superAdmin,
      {
        companyName: "Acme Corp HRIS",
        timezone: "America/New_York",
        lateGraceMinutes: 5,
        undertimeCutoffOffsetMinutes: 1,
      },
      db
    );
    expect(updatedSettings.companyName).toBe("Acme Corp HRIS");
    expect(updatedSettings.undertimeCutoffOffsetMinutes).toBe(1);

    // Editing LeaveType.annualAllowance does NOT overwrite existing current-year LeaveBalance rows
    const vl = await db.leaveType.findUniqueOrThrow({ where: { code: "VL" } });
    const mayaBalBefore = await db.leaveBalance.findUniqueOrThrow({
      where: {
        userId_leaveTypeId_year: {
          userId: employee.id,
          leaveTypeId: vl.id,
          year: 2026,
        },
      },
    });
    expect(mayaBalBefore.allocatedDays).toBe(15);

    await updateLeaveType(superAdmin, vl.id, { annualAllowance: 20 }, db);

    const mayaBalAfter = await db.leaveBalance.findUniqueOrThrow({
      where: { id: mayaBalBefore.id },
    });
    expect(mayaBalAfter.allocatedDays).toBe(15); // unchanged for existing current-year row!

    // Newly created user gets the new 20-day default
    const fresh = await createUserAccount(
      superAdmin,
      {
        employeeCode: "EMP-110",
        name: "Fresh Hire",
        email: "fresh.hire@company.com",
        password: "Password123!",
        role: "EMPLOYEE",
        jobTitle: "Analyst",
      },
      2026,
      db
    );
    const freshVl = await db.leaveBalance.findUniqueOrThrow({
      where: {
        userId_leaveTypeId_year: { userId: fresh.id, leaveTypeId: vl.id, year: 2026 },
      },
    });
    expect(freshVl.allocatedDays).toBe(20);
  });
});
