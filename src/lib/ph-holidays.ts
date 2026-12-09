import { addDaysToWorkDate, enumerateWorkDates, getWeekdayInTz } from "./time";

export type PhHolidayType = "REGULAR" | "SPECIAL_NON_WORKING";

export type PhHoliday = {
  date: string; // "YYYY-MM-DD"
  name: string;
  type: PhHolidayType;
  payTag: string;
};

const REGULAR_PAY_TAG = "Double Pay (2x)";
const SPECIAL_PAY_TAG = "+30% Pay";

export const MONTH_YYYYMM_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isPhHolidaysEnabled(): boolean {
  return process.env.SHOW_PH_HOLIDAYS !== "false";
}

export function effectiveShowPhHolidays(dbShowPhHolidays: boolean = true): boolean {
  if (process.env.SHOW_PH_HOLIDAYS === "false") return false;
  return dbShowPhHolidays;
}

/**
 * Anonymous Gregorian algorithm for Easter Sunday (accurate for all Gregorian years).
 */
function computeEasterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Mar, 4=Apr
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function computeLastMondayOfAugust(year: number): string {
  let cursor = `${year}-08-31`;
  while (getWeekdayInTz(cursor) !== 1) {
    cursor = addDaysToWorkDate(cursor, -1);
  }
  return cursor;
}

const KNOWN_LUNAR_ISLAMIC_BY_YEAR: Record<
  number,
  Array<{ date: string; name: string; type: PhHolidayType }>
> = {
  2025: [
    { date: "2025-01-29", name: "Chinese New Year", type: "SPECIAL_NON_WORKING" },
    { date: "2025-03-31", name: "Eid'l Fitr", type: "REGULAR" },
    { date: "2025-06-06", name: "Eid'l Adha", type: "REGULAR" },
  ],
  2026: [
    { date: "2026-02-17", name: "Chinese New Year", type: "SPECIAL_NON_WORKING" },
    { date: "2026-03-20", name: "Eid'l Fitr", type: "REGULAR" },
    { date: "2026-05-27", name: "Eid'l Adha", type: "REGULAR" },
  ],
  2027: [
    { date: "2027-02-06", name: "Chinese New Year", type: "SPECIAL_NON_WORKING" },
    { date: "2027-03-10", name: "Eid'l Fitr", type: "REGULAR" },
    { date: "2027-05-16", name: "Eid'l Adha", type: "REGULAR" },
  ],
  2028: [
    { date: "2028-01-26", name: "Chinese New Year", type: "SPECIAL_NON_WORKING" },
    { date: "2028-02-27", name: "Eid'l Fitr", type: "REGULAR" },
    { date: "2028-05-05", name: "Eid'l Adha", type: "REGULAR" },
  ],
};

function makeHoliday(
  date: string,
  name: string,
  type: PhHolidayType
): PhHoliday {
  return {
    date,
    name,
    type,
    payTag: type === "REGULAR" ? REGULAR_PAY_TAG : SPECIAL_PAY_TAG,
  };
}

export function getPhHolidaysForYear(year: number): PhHoliday[] {
  const easter = computeEasterSunday(year);
  const maundyThursday = addDaysToWorkDate(easter, -3);
  const goodFriday = addDaysToWorkDate(easter, -2);
  const blackSaturday = addDaysToWorkDate(easter, -1);
  const nationalHeroesDay = computeLastMondayOfAugust(year);

  const list: PhHoliday[] = [
    // Fixed Regular Holidays
    makeHoliday(`${year}-01-01`, "New Year's Day", "REGULAR"),
    makeHoliday(`${year}-04-09`, "Araw ng Kagitingan", "REGULAR"),
    makeHoliday(`${year}-05-01`, "Labor Day", "REGULAR"),
    makeHoliday(`${year}-06-12`, "Independence Day", "REGULAR"),
    makeHoliday(`${year}-11-30`, "Bonifacio Day", "REGULAR"),
    makeHoliday(`${year}-12-25`, "Christmas Day", "REGULAR"),
    makeHoliday(`${year}-12-30`, "Rizal Day", "REGULAR"),

    // Movable Regular Holidays
    makeHoliday(maundyThursday, "Maundy Thursday", "REGULAR"),
    makeHoliday(goodFriday, "Good Friday", "REGULAR"),
    makeHoliday(nationalHeroesDay, "National Heroes Day", "REGULAR"),

    // Fixed & Movable Special Non-Working Days
    makeHoliday(blackSaturday, "Black Saturday", "SPECIAL_NON_WORKING"),
    makeHoliday(`${year}-08-21`, "Ninoy Aquino Day", "SPECIAL_NON_WORKING"),
    makeHoliday(`${year}-11-01`, "All Saints' Day", "SPECIAL_NON_WORKING"),
    makeHoliday(`${year}-11-02`, "All Souls' Day", "SPECIAL_NON_WORKING"),
    makeHoliday(
      `${year}-12-08`,
      "Feast of the Immaculate Conception",
      "SPECIAL_NON_WORKING"
    ),
    makeHoliday(`${year}-12-24`, "Christmas Eve", "SPECIAL_NON_WORKING"),
    makeHoliday(`${year}-12-31`, "Last Day of the Year", "SPECIAL_NON_WORKING"),
  ];

  const extra = KNOWN_LUNAR_ISLAMIC_BY_YEAR[year] ?? [];
  for (const item of extra) {
    list.push(makeHoliday(item.date, item.name, item.type));
  }

  // Deduplicate by date (prefer REGULAR if two holidays ever coincide on same day)
  const map = new Map<string, PhHoliday>();
  for (const h of list) {
    const prev = map.get(h.date);
    if (!prev || (prev.type !== "REGULAR" && h.type === "REGULAR")) {
      map.set(h.date, h);
    }
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function getPhHolidaysInRange(
  startDate: string,
  endDate: string
): Record<string, PhHoliday> {
  if (endDate < startDate) return {};
  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endDate.slice(0, 4));
  const result: Record<string, PhHoliday> = {};

  for (let y = startYear; y <= endYear; y++) {
    for (const h of getPhHolidaysForYear(y)) {
      if (h.date >= startDate && h.date <= endDate) {
        result[h.date] = h;
      }
    }
  }
  return result;
}

export function getPhHolidayForDate(workDate: string): PhHoliday | null {
  const year = Number(workDate.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  return getPhHolidaysForYear(year).find((h) => h.date === workDate) ?? null;
}

export function getMonthCalendarBounds(monthYYYYMM: string): {
  month: string;
  firstDate: string;
  lastDate: string;
  gridStartDate: string;
  gridEndDate: string;
  gridDates: string[];
} {
  const [yStr, mStr] = monthYYYYMM.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const firstDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDate = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  // Align grid Mon (1) .. Sun (7)
  const firstDow = getWeekdayInTz(firstDate); // 1=Mon..7=Sun
  const lastDow = getWeekdayInTz(lastDate);
  const gridStartDate = addDaysToWorkDate(firstDate, -(firstDow - 1));
  const gridEndDate = addDaysToWorkDate(lastDate, 7 - lastDow);
  const gridDates = enumerateWorkDates(gridStartDate, gridEndDate);

  return {
    month: monthYYYYMM,
    firstDate,
    lastDate,
    gridStartDate,
    gridEndDate,
    gridDates,
  };
}
