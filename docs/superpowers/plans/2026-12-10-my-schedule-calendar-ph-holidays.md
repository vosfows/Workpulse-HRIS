# My Schedule Calendar & Philippine Holidays Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native — previously selected by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Employee single-row schedule strip with a full monthly calendar displaying Philippine Regular & Special Holidays (with 2x / +30% pay badges for holiday work), add a `My Calendar` tab + weekly header badges for Admins/Super Admins, and surface PH Holidays on the Clock-In card, DTR/CSV export, and Company Settings toggle.

**Architecture:** Add a pure TypeScript holiday engine (`src/lib/ph-holidays.ts`) + `CompanySettings.showPhHolidays` flag, extend schedule/attendance services and APIs to return `holidaysByDate` and month calendar grids, and build a crisp `MonthlyScheduleCalendar` UI component integrated into `/schedules`, `/dashboard`, `/attendance`, and `/settings`.

**Tech Stack:** Next.js 15, React 19, TypeScript 5, Tailwind CSS 4, Prisma 6 (SQLite), Vitest 3.

**Spec:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template\docs\superpowers\specs\2026-12-10-my-schedule-calendar-ph-holidays-design.md`

## Global Constraints
- Target repo: `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template` on branch `feat/hris-template`.
- Offline-safe: zero external network calls for holiday computation.
- Holidays NEVER block clock-in when a shift is plotted (employees working on Regular Holidays earn Double Pay `2x`, Special Non-Working Days `+30%`).
- `CompanySettings.showPhHolidays` defaults to `true` and hides all PH holiday badges/tags when set to `false`.

## Review Focus
1. **Leap-year & month-boundary calendar grids (e.g., Feb 2028, Dec 2026):** Leading/trailing padding cells outside the active month must align accurately with Mon–Sun headers and never mis-key dates or holidays. *(Pinned in Task 1 & Task 2 tests.)*
2. **Working on a PH Regular Holiday (`2026-12-25`):** Clocking in and out on a plotted Christmas Day shift must succeed normally (never blocked), flag the holiday on `TodayAttendanceState` and DTR/CSV export with `Regular Holiday (2x Pay)`, and still enforce Late/Undertime rules accurately. *(Pinned in Task 2 tests.)*
3. **Disabling `showPhHolidays` in Company Settings:** When toggled off, `holidaysByDate`, `todayHoliday`, and DTR holiday columns return empty/null cleanly across all endpoints. *(Pinned in Task 2 tests.)*

---

### Task 1: Philippine Holiday Engine & Schema Toggle

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/constants.ts`, `src/lib/attendance-engine.ts`, `src/lib/admin-service.ts`, `src/app/api/settings/route.ts`
- Create: `src/lib/ph-holidays.ts`
- Test: `tests/ph-holidays.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/ph-holidays.ts`:
    - `export type PhHolidayType = "REGULAR" | "SPECIAL_NON_WORKING"`
    - `export type PhHoliday = { date: string; name: string; type: PhHolidayType; payTag: string }` (`"Double Pay (2x)"` for `REGULAR`, `"+30% Pay"` for `SPECIAL_NON_WORKING`)
    - `export function getPhHolidaysForYear(year: number): PhHoliday[]`
    - `export function getPhHolidaysInRange(startDate: string, endDate: string): Record<string, PhHoliday>`
    - `export function getPhHolidayForDate(workDate: string): PhHoliday | null`
    - `export function getMonthCalendarBounds(monthYYYYMM: string): { month: string; firstDate: string; lastDate: string; gridStartDate: string; gridEndDate: string; gridDates: string[] }`

- [ ] **Step 1: Write failing test `tests/ph-holidays.test.ts`**
  - Assert 2026 PH holidays include fixed Regular (`2026-01-01` New Year's Day, `2026-04-09` Araw ng Kagitingan, `2026-05-01` Labor Day, `2026-06-12` Independence Day, `2026-11-30` Bonifacio Day, `2026-12-25` Christmas Day, `2026-12-30` Rizal Day), movable 2026 Regular (`2026-04-02` Maundy Thursday, `2026-04-03` Good Friday, `2026-08-31` National Heroes Day, `2026-03-20` Eid'l Fitr, `2026-05-27` Eid'l Adha), and 2026 Special Non-Working (`2026-02-17` Chinese New Year, `2026-04-04` Black Saturday, `2026-08-21` Ninoy Aquino Day, `2026-11-01` All Saints' Day, `2026-11-02` All Souls' Day, `2026-12-08` Feast of the Immaculate Conception, `2026-12-24` Christmas Eve, `2026-12-31` Last Day of the Year), with exact `payTag` values.
  - Assert `[Review Focus #1]` `getMonthCalendarBounds("2026-12")` and `getMonthCalendarBounds("2028-02")` (leap year -> `lastDate: "2028-02-29"`) return multiples of 7 starting on Monday and ending on Sunday.
- [ ] **Step 2: Run test to confirm RED failure** (`npx.cmd vitest run tests/ph-holidays.test.ts`)
- [ ] **Step 3: Implement `src/lib/ph-holidays.ts` and add `showPhHolidays Boolean @default(true)` to `prisma/schema.prisma`, `CompanyRules`, `admin-service.ts`, and `/api/settings`**
  - Run `npx.cmd prisma generate && npx.cmd prisma db push`.
- [ ] **Step 4: Run test suite (`npx.cmd vitest run`) to confirm GREEN and commit.**

---

### Task 2: Month Schedule API, Holiday Clock-In Awareness & DTR/CSV Holiday Column

**Files:**
- Modify: `src/lib/schedule-service.ts`, `src/app/api/schedules/route.ts`
- Modify: `src/lib/attendance-engine.ts`, `src/app/api/attendance/today/route.ts`
- Test: `tests/schedule-calendar-holidays.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/schedule-service.ts`: `getMonthlyScheduleCalendar(actor: SessionUser, params: { month: string; userId?: string }, db?: PrismaClient)` returning `{ month, firstDate, lastDate, gridDates, todayWorkDate, employee, schedulesByDate, leavesByDate, attendanceByDate, holidaysByDate, summary }`; `getWeeklyScheduleGrid` also returns `holidaysByDate`.
  - `src/lib/attendance-engine.ts`: `TodayAttendanceState` includes `holiday: PhHoliday | null`; `DtrRow` includes `holidayName: string | null`, `holidayType: PhHolidayType | null`, `holidayPayTag: string | null`; `serializeDtrCsv` includes `Holiday` column.

- [ ] **Step 1: Write failing test `tests/schedule-calendar-holidays.test.ts`**
  - Assert `getMonthlyScheduleCalendar(employee, { month: "2026-12" })` returns 35/42 Mon–Sun grid dates with Dec 8, 24, 25, 30, 31 in `holidaysByDate` and accurate `summary` counts.
  - Assert `[Review Focus #2]` Plotting a `09:00–18:00` shift on `2026-12-25` (Christmas Day) allows `performClockIn` & `performClockOut` normally (not blocked!), populates `todayState.holiday` (`Christmas Day`, `Double Pay (2x)`), includes `holidayName` & `holidayPayTag` on `getMergedDtrRows`, and outputs `"Christmas Day (Double Pay (2x))"` in `serializeDtrCsv`.
  - Assert `[Review Focus #3]` Setting `showPhHolidays: false` in `CompanySettings` causes `holidaysByDate` to be `{}`, `todayState.holiday` to be `null`, and DTR holiday fields to be `null`.
- [ ] **Step 2: Run test to confirm RED failure** (`npx.cmd vitest run tests/schedule-calendar-holidays.test.ts`)
- [ ] **Step 3: Implement `getMonthlyScheduleCalendar`, weekly `holidaysByDate`, `GET /api/schedules?view=month&month=YYYY-MM`, and holiday metadata in `attendance-engine.ts` + `/api/attendance/today`**
- [ ] **Step 4: Run full Vitest suite (`npx.cmd vitest run`) to confirm GREEN and commit.**

---

### Task 3: Monthly Calendar UI, Holiday Badges Across App & Settings Toggle

**Files:**
- Create: `src/components/schedules/MonthlyScheduleCalendar.tsx`
- Modify: `src/app/(app)/schedules/page.tsx`
- Modify: `src/components/dashboard/ClockHeroCard.tsx`
- Modify: `src/app/(app)/attendance/page.tsx`
- Modify: `src/app/(app)/settings/page.tsx`

- [ ] **Step 1: Build `MonthlyScheduleCalendar.tsx`**
  - Full 7-column Mon–Sun month calendar grid with `< Prev`, `Month Year` title, `Next >`, `Today` button, and compact summary chips (`Workdays`, `Rest Days`, `On Leave`, `PH Holidays`, `Holiday Shifts (2x/+30%)`).
  - Each day cell renders: day number (highlighted ring on Today), PH Holiday chip (`Regular · 2x` rose / `Special · +30%` violet with full holiday name), plotted shift pill (`09:00–18:00` + overnight moon, or `Rest Day`), approved leave pill, and attendance status (`Logged`, `Late`, `UT`). Clicking any day selects it in a clean bottom/side day detail strip (especially helpful on mobile & for long holiday names!).
- [ ] **Step 2: Integrate into `/schedules`, `/dashboard` (`ClockHeroCard`), `/attendance`, and `/settings`**
  - On `/schedules`: Employees default directly to `MonthlyScheduleCalendar` (`My Schedule`); Admins & Super Admins get a sleek **`Team Weekly Grid` | `My Calendar`** tab switch, and the Team Weekly Grid column headers display PH Holiday chips so HR spots holidays while plotting.
  - On `ClockHeroCard`: When `todayState.holiday` is present, show a crisp holiday badge (`Christmas Day · Double Pay (2x)` or `Special Non-Working (+30%)`) right beside today's shift pill.
  - On `/attendance`: Show a compact holiday pill under the date/status when a DTR row falls on a PH holiday (`2x Pay` / `+30%`).
  - On `/settings` (Company & Rules tab): Add a clean **Show Philippine Holidays (Regular 2x / Special +30%)** checkbox toggle wired to `PATCH /api/settings`.
- [ ] **Step 3: Run `npx.cmd tsc --noEmit`, full `npx.cmd vitest run`, `npm.cmd run build`, live production E2E verification, reset demo DB, and commit.**
