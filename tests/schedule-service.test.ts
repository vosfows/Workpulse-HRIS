import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import {
  bulkPlotSchedules,
  deleteSchedule,
  getWeeklyScheduleGrid,
  upsertSchedule,
} from "@/lib/schedule-service";

describe("Task 4: Schedule plotting, bulk assignment, and historical snapshot protection", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let superAdmin: SessionUser;
  let admin: SessionUser;
  let employee: SessionUser;
  let mayaId: string;
  let danielId: string;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const sa = await db.user.findUniqueOrThrow({ where: { email: "superadmin@company.com" } });
    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const maya = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });
    const daniel = await db.user.findUniqueOrThrow({ where: { email: "daniel.cruz@company.com" } });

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
    employee = { ...superAdmin, id: maya.id, name: maya.name, email: maya.email, role: "EMPLOYEE" };
    mayaId = maya.id;
    danielId = daniel.id;
  });

  afterAll(async () => {
    await cleanup();
  });

  it("upserts day and overnight shifts accurately and warns without altering historical attendance snapshots", async () => {
    const night = await upsertSchedule(
      admin,
      {
        userId: mayaId,
        workDate: "2026-12-28",
        startTime: "22:00",
        endTime: "06:00",
        isRestDay: false,
        notes: "Year-end support coverage",
      },
      db
    );
    expect(night.schedule.isOvernight).toBe(true);
    expect(night.warningExistingAttendance).toBe(false);

    // Maya already has an AttendanceRecord on 2026-12-09 (d1)
    const beforeRec = await db.attendanceRecord.findUniqueOrThrow({
      where: { userId_workDate: { userId: mayaId, workDate: "2026-12-09" } },
    });

    const edited = await upsertSchedule(
      admin,
      {
        userId: mayaId,
        workDate: "2026-12-09",
        startTime: "10:00",
        endTime: "19:00",
        isRestDay: false,
      },
      db
    );
    expect(edited.warningExistingAttendance).toBe(true);

    const afterRec = await db.attendanceRecord.findUniqueOrThrow({
      where: { id: beforeRec.id },
    });
    // Historical snapshot MUST remain untouched
    expect(afterRec.scheduledStartAt.toISOString()).toBe(beforeRec.scheduledStartAt.toISOString());
    expect(afterRec.scheduledEndAt.toISOString()).toBe(beforeRec.scheduledEndAt.toISOString());
  });

  it("bulk plots schedules across date ranges respecting weekdays, skipExisting, skipApprovedLeaves, and 90-day cap", async () => {
    // Reject > 90 days
    await expect(
      bulkPlotSchedules(
        superAdmin,
        {
          userIds: [mayaId],
          startDate: "2027-01-01",
          endDate: "2027-06-01",
          weekdays: [1, 2, 3, 4, 5],
          startTime: "09:00",
          endTime: "18:00",
          isRestDay: false,
          skipExisting: false,
          skipApprovedLeaves: true,
        },
        db
      )
    ).rejects.toThrow(/90/);

    // Daniel has APPROVED leave on 2026-12-10; bulk plot Dec 10-11 with skipApprovedLeaves: true skips Dec 10
    const res = await bulkPlotSchedules(
      admin,
      {
        userIds: [danielId],
        startDate: "2026-12-10",
        endDate: "2026-12-11",
        weekdays: [4, 5], // Thu Dec 10, Fri Dec 11
        startTime: "08:00",
        endTime: "17:00",
        isRestDay: false,
        skipExisting: false,
        skipApprovedLeaves: true,
      },
      db
    );
    expect(res.skippedCount).toBe(1);
    expect(res.updatedCount).toBe(1);

    const dec10 = await db.schedule.findUniqueOrThrow({
      where: { userId_workDate: { userId: danielId, workDate: "2026-12-10" } },
    });
    const dec11 = await db.schedule.findUniqueOrThrow({
      where: { userId_workDate: { userId: danielId, workDate: "2026-12-11" } },
    });
    expect(dec10.startTime).toBe("09:00"); // untouched because skipped
    expect(dec11.startTime).toBe("08:00"); // updated
  });

  it("enforces RBAC on plotting, deleting, and scoping the weekly grid", async () => {
    // Admin cannot plot schedule for another Admin or Super Admin
    await expect(
      upsertSchedule(
        admin,
        {
          userId: superAdmin.id,
          workDate: "2026-12-28",
          startTime: "09:00",
          endTime: "18:00",
          isRestDay: false,
        },
        db
      )
    ).rejects.toThrow(/permission/i);

    // Employee cannot plot schedules at all
    await expect(
      upsertSchedule(
        employee,
        {
          userId: mayaId,
          workDate: "2026-12-28",
          startTime: "09:00",
          endTime: "18:00",
          isRestDay: false,
        },
        db
      )
    ).rejects.toThrow(/permission/i);

    // Employee grid sees only themselves; Admin grid sees active team
    const empGrid = await getWeeklyScheduleGrid(employee, { weekStart: "2026-12-07" }, db);
    expect(empGrid.employees.length).toBe(1);
    expect(empGrid.employees[0].id).toBe(mayaId);

    const adminGrid = await getWeeklyScheduleGrid(admin, { weekStart: "2026-12-07" }, db);
    expect(adminGrid.employees.length).toBeGreaterThan(1);

    // Delete newly created schedule on 2026-12-28 cleanly
    const targetSched = await db.schedule.findUniqueOrThrow({
      where: { userId_workDate: { userId: mayaId, workDate: "2026-12-28" } },
    });
    await deleteSchedule(admin, targetSched.id, db);
    const gone = await db.schedule.findUnique({ where: { id: targetSched.id } });
    expect(gone).toBeNull();
  });
});
