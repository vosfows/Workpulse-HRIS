import { describe, expect, it } from "vitest";
import {
  getMonthCalendarBounds,
  getPhHolidayForDate,
  getPhHolidaysForYear,
  getPhHolidaysInRange,
} from "@/lib/ph-holidays";

describe("Task 1: Philippine Holiday Engine & Calendar Bounds", () => {
  it("computes official 2026 PH Regular (Double Pay 2x) and Special Non-Working (+30%) holidays", () => {
    const holidays = getPhHolidaysForYear(2026);
    const byDate = new Map(holidays.map((h) => [h.date, h]));

    // Fixed Regular Holidays
    expect(byDate.get("2026-01-01")).toMatchObject({
      name: "New Year's Day",
      type: "REGULAR",
      payTag: "Double Pay (2x)",
    });
    expect(byDate.get("2026-04-09")?.name).toBe("Araw ng Kagitingan");
    expect(byDate.get("2026-05-01")?.name).toBe("Labor Day");
    expect(byDate.get("2026-06-12")?.name).toBe("Independence Day");
    expect(byDate.get("2026-11-30")?.name).toBe("Bonifacio Day");
    expect(byDate.get("2026-12-25")).toMatchObject({
      name: "Christmas Day",
      type: "REGULAR",
      payTag: "Double Pay (2x)",
    });
    expect(byDate.get("2026-12-30")?.name).toBe("Rizal Day");

    // Movable Regular Holidays (2026 Easter = April 5 -> Maundy Thu Apr 2, Good Fri Apr 3; National Heroes Day = Last Mon Aug 31)
    expect(byDate.get("2026-04-02")?.name).toBe("Maundy Thursday");
    expect(byDate.get("2026-04-03")?.name).toBe("Good Friday");
    expect(byDate.get("2026-08-31")?.name).toBe("National Heroes Day");
    expect(byDate.get("2026-03-20")?.name).toBe("Eid'l Fitr");
    expect(byDate.get("2026-05-27")?.name).toBe("Eid'l Adha");

    // Special Non-Working Days (+30% Pay)
    expect(byDate.get("2026-02-17")).toMatchObject({
      name: "Chinese New Year",
      type: "SPECIAL_NON_WORKING",
      payTag: "+30% Pay",
    });
    expect(byDate.get("2026-04-04")?.name).toBe("Black Saturday");
    expect(byDate.get("2026-08-21")?.name).toBe("Ninoy Aquino Day");
    expect(byDate.get("2026-11-01")?.name).toBe("All Saints' Day");
    expect(byDate.get("2026-11-02")?.name).toBe("All Souls' Day");
    expect(byDate.get("2026-12-08")).toMatchObject({
      name: "Feast of the Immaculate Conception",
      type: "SPECIAL_NON_WORKING",
      payTag: "+30% Pay",
    });
    expect(byDate.get("2026-12-24")?.name).toBe("Christmas Eve");
    expect(byDate.get("2026-12-31")?.name).toBe("Last Day of the Year");

    // Range spanning across year boundary (Dec 30 2026 -> Jan 2 2027)
    const crossYear = getPhHolidaysInRange("2026-12-30", "2027-01-02");
    expect(Object.keys(crossYear)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);

    // Non-holiday date returns null
    expect(getPhHolidayForDate("2026-12-10")).toBeNull();
    expect(getPhHolidayForDate("2026-12-25")?.name).toBe("Christmas Day");
  });

  it("[Review Focus #1] builds Mon-Sun aligned calendar grids including leap-year February 2028", () => {
    const dec2026 = getMonthCalendarBounds("2026-12");
    expect(dec2026.firstDate).toBe("2026-12-01");
    expect(dec2026.lastDate).toBe("2026-12-31");
    // Dec 1, 2026 is Tuesday -> grid starts Monday Nov 30, 2026, ends Sunday Jan 3, 2027 (35 days)
    expect(dec2026.gridStartDate).toBe("2026-11-30");
    expect(dec2026.gridEndDate).toBe("2027-01-03");
    expect(dec2026.gridDates.length % 7).toBe(0);
    expect(dec2026.gridDates.length).toBe(35);

    // Leap year Feb 2028 (29 days; Feb 1 2028 is Tuesday, Feb 29 is Tuesday -> ends Sun Mar 5)
    const feb2028 = getMonthCalendarBounds("2028-02");
    expect(feb2028.firstDate).toBe("2028-02-01");
    expect(feb2028.lastDate).toBe("2028-02-29");
    expect(feb2028.gridStartDate).toBe("2028-01-31");
    expect(feb2028.gridEndDate).toBe("2028-03-05");
    expect(feb2028.gridDates.length).toBe(35);
  });
});
