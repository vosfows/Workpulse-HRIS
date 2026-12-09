export const WORK_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getWorkDateInTz(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getWeekdayInTz(workDate: string): number {
  const [y, m, d] = workDate.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow; // 1=Mon..7=Sun
}

export function addDaysToWorkDate(workDate: string, deltaDays: number): string {
  const [y, m, d] = workDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function enumerateWorkDates(startDate: string, endDate: string): string[] {
  if (endDate < startDate) return [];
  const dates: string[] = [];
  let current = startDate;
  while (current <= endDate) {
    dates.push(current);
    current = addDaysToWorkDate(current, 1);
  }
  return dates;
}

export function diffCalendarDays(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / 86_400_000);
}

function getTimeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instantMs));

  const num = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = num("hour") === 24 ? 0 : num("hour");
  const wallAsUtc = Date.UTC(
    num("year"),
    num("month") - 1,
    num("day"),
    hour,
    num("minute"),
    num("second")
  );
  return wallAsUtc - instantMs;
}

export function zonedDateTimeToUtc(
  workDate: string,
  hhmm: string,
  timeZone: string
): Date {
  const [y, m, d] = workDate.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guessMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const offset1 = getTimeZoneOffsetMs(guessMs, timeZone);
  const utc1 = guessMs - offset1;
  const offset2 = getTimeZoneOffsetMs(utc1, timeZone);
  return new Date(guessMs - offset2);
}

export function floorToMinute(date: Date): Date {
  const ms = date.getTime();
  return new Date(Math.floor(ms / 60_000) * 60_000);
}

export function computeShiftWindow(
  workDate: string,
  startTime: string,
  endTime: string,
  timeZone: string
): {
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  isOvernight: boolean;
} {
  const isOvernight = endTime <= startTime;
  const endWorkDate = isOvernight ? addDaysToWorkDate(workDate, 1) : workDate;
  const scheduledStartAt = zonedDateTimeToUtc(workDate, startTime, timeZone);
  const scheduledEndAt = zonedDateTimeToUtc(endWorkDate, endTime, timeZone);
  return { scheduledStartAt, scheduledEndAt, isOvernight };
}

export function formatTimeInTz(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatTime24InTz(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h === "24" ? "00" : h}:${m}`;
}

export function formatDateInTz(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatHHmmLabel(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function getMondayOfWeek(workDate: string): string {
  const dow = getWeekdayInTz(workDate); // 1=Mon..7=Sun
  return addDaysToWorkDate(workDate, -(dow - 1));
}
