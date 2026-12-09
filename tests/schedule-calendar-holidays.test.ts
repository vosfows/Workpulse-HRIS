import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/time";
import {
  getMonthlyScheduleCalendar,
  getWeeklyScheduleGrid,
  upsertSchedule,
} from "@/lib/schedule-service";
import {
  getMergedDtrRows,
  getTodayAttendanceState,
  performClockIn,
  performClockOut,
  serializeDtrCsv,
} from "@/lib/attendance-engine";

const TZ = "Asia/Manila";

describe("Task 2: Month Schedule Calendar, Holiday Work (Double Pay 2x), and DTR Holiday Metadata", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let admin: SessionUser;
  let maya: SessionUser;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });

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
  });

  afterAll(async () => {
    await cleanup();
  });

  it("returns full month Mon-Sun calendar grid with December 2026 PH Holidays and weekly holiday map", async () => {
    const cal = await getMonthlyScheduleCalendar(
      maya,
      { month: "2026-12", todayWorkDate: "2026-12-10" },
      db
    );
    expect(cal.phHolidaysEnabled).toBe(true);
    expect(cal.month).toBe("2026-12");
    expect(cal.gridDates.length).toBe(35);
    expect(cal.holidaysByDate["2026-12-08"]?.name).toBe("Feast of the Immaculate Conception");
    expect(cal.holidaysByDate["2026-12-24"]?.name).toBe("Christmas Eve");
    expect(cal.holidaysByDate["2026-12-25"]?.name).toBe("Christmas Day");
    expect(cal.holidaysByDate["2026-12-30"]?.name).toBe("Rizal Day");
    expect(cal.holidaysByDate["2026-12-31"]?.name).toBe("Last Day of the Year");
    expect(cal.summary.phHolidaysCount).toBe(5);

    const weekGrid = await getWeeklyScheduleGrid(admin, { weekStart: "2026-12-21" }, db);
    expect(weekGrid.holidaysByDate["2026-12-24"]?.name).toBe("Christmas Eve");
    expect(weekGrid.holidaysByDate["2026-12-25"]?.payTag).toBe("Double Pay (2x)");
  });

  it("[Review Focus #2] allows plotting and working on Christmas Day (Regular Holiday Double Pay 2x) with full DTR & CSV tagging", async () => {
    // Plot a shift for Maya on Christmas Day 2026-12-25
    await upsertSchedule(
      admin,
      {
        userId: maya.id,
        workDate: "2026-12-25",
        startTime: "09:00",
        endTime: "18:00",
        isRestDay: false,
        notes: "Holiday support coverage",
      },
      db
    );

    const xmasNine = zonedDateTimeToUtc("2026-12-25", "09:00", TZ);
    const stateBefore = await getTodayAttendanceState(maya.id, xmasNine, db);
    expect(stateBefore.mode).toBe("CAN_CLOCK_IN");
    expect(stateBefore.holiday).toMatchObject({
      name: "Christmas Day",
      type: "REGULAR",
      payTag: "Double Pay (2x)",
    });

    // Employee clocks in 5m LATE on Christmas Day & tries early clock-out at 5:30 PM -> undertime modal still triggers!
    const xmasNineOhFive = zonedDateTimeToUtc("2026-12-25", "09:05", TZ);
    const clockInRec = await performClockIn(maya.id, xmasNineOhFive, db);
    expect(clockInRec.isLate).toBe(true);
    expect(clockInRec.lateMinutes).toBe(5);

    const xmasFiveThirty = zonedDateTimeToUtc("2026-12-25", "17:30", TZ);
    const earlyGate = await performClockOut(maya.id, xmasFiveThirty, {}, db);
    expect(earlyGate.status).toBe("REQUIRES_UNDERTIME_CONFIRMATION");
    if (earlyGate.status === "REQUIRES_UNDERTIME_CONFIRMATION") {
      expect(earlyGate.undertimeMinutes).toBe(30);
    }

    const xmasSixPm = zonedDateTimeToUtc("2026-12-25", "18:00", TZ);
    const outRes = await performClockOut(maya.id, xmasSixPm, {}, db);
    expect(outRes.status).toBe("OK");

    // Verify DTR & CSV export tag Christmas Day with Double Pay (2x)
    const { rows } = await getMergedDtrRows(
      {
        actor: maya,
        startDate: "2026-12-25",
        endDate: "2026-12-25",
        effectiveNow: xmasSixPm,
      },
      db
    );
    expect(rows.length).toBe(1);
    expect(rows[0].holidayName).toBe("Christmas Day");
    expect(rows[0].holidayType).toBe("REGULAR");
    expect(rows[0].holidayPayTag).toBe("Double Pay (2x)");

    const csv = serializeDtrCsv(rows, TZ);
    expect(csv).toContain(`"Holiday"`);
    expect(csv).toContain(`"Christmas Day (Double Pay (2x))"`);

    // Monthly summary counts worked/plotted holiday shifts
    const cal = await getMonthlyScheduleCalendar(
      maya,
      { month: "2026-12", todayWorkDate: "2026-12-10" },
      db
    );
    expect(cal.summary.holidayShiftsCount).toBeGreaterThanOrEqual(1);
  });

  it("[Review Focus #3] hides PH holidays across calendar, clock-in state, and DTR when SHOW_PH_HOLIDAYS=false", async () => {
    const prev = process.env.SHOW_PH_HOLIDAYS;
    try {
      process.env.SHOW_PH_HOLIDAYS = "false";

      const cal = await getMonthlyScheduleCalendar(
        maya,
        { month: "2026-12", todayWorkDate: "2026-12-10" },
        db
      );
      expect(cal.phHolidaysEnabled).toBe(false);
      expect(cal.holidaysByDate).toEqual({});
      expect(cal.summary.phHolidaysCount).toBe(0);

      const xmasSixPm = zonedDateTimeToUtc("2026-12-25", "18:00", TZ);
      const state = await getTodayAttendanceState(maya.id, xmasSixPm, db);
      expect(state.holiday).toBeNull();

      const { rows } = await getMergedDtrRows(
        {
          actor: maya,
          startDate: "2026-12-25",
          endDate: "2026-12-25",
          effectiveNow: xmasSixPm,
        },
        db
      );
      expect(rows[0].holidayName).toBeNull();
      expect(rows[0].holidayPayTag).toBeNull();
    } finally {
      process.env.SHOW_PH_HOLIDAYS = prev;
    }
  });
});
