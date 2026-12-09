# HRIS Expansion: Dashboard Announcements, Styled Dropdowns, Attendance Requests & Payslips — Design Specification

**Date:** 2026-12-10  
**Status:** Ready for user approval (builder review complete)  
**Target Directory:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`  
**Branch:** `feat/hris-template`

---

## 1. Intent & Why

Expand the WorkPulse HRIS template into a complete, buyer-ready Philippine-friendly HRIS suite without sacrificing its calm, uncluttered usability:
1. Keep **Clock In / Clock Out** as the very first element after login while adding a real **Events & Announcements** board on the Dashboard.
2. Replace generic browser `<select>` controls with a cohesive custom styled **Select** dropdown component everywhere in the app.
3. Unify employee self-service under **My Attendance Requests** covering all 6 common HR request workflows (**Change Attendance**, **Change Shift**, **Leave**, **Overtime**, **Restday Work**, and **Dispute**) with an Admin/Super Admin approval queue.
4. Add an attendance-linked **Payslips** module so HR can generate/publish semi-monthly payslips incorporating real attendance, tardiness/undertime, approved OT, rest-day work, and PH holiday premiums (`2x` / `+30%`), and employees can view and print/save PDF payslips.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Dashboard (`Dashboard` + `Events & Announcements`):** Clock In / Clock Out hero remains #1 at the top; database-backed Events & Announcements card appears prominently on `/dashboard`, with Admin & Super Admin create/edit/pin/archive actions.
- **Custom Styled Dropdowns:** One zero-dependency accessible `<Select>` component (`src/components/ui/Select.tsx`) replaces every native `<select>` across all pages and modals.
- **Unified My Attendance Requests (`/requests`):**
  - 6 clean sub-tabs: **Change Attendance**, **Change Shift**, **Leave Request**, **Overtime Request**, **Restday Work Request**, and **Dispute Request**.
  - Admin/Super Admin **Approval Queue** across all 6 types with atomic state transitions, required rejection reason, no Admin self-approval, and automatic side-effects for Change Attendance, Change Shift, Leave, and Restday Work.
  - Existing `/leaves` route redirects cleanly to `/requests?tab=leave`.
- **Attendance-Linked Payslips (`/payslips`):**
  - Adds `User.monthlySalary` (editable by Admin for Employees / Super Admin for all) and `CompanySettings` fields (`currencyCode`, `currencySymbol`, `showPhHolidays` DB toggle).
  - Auto-calculates editable semi-monthly earnings, holiday/OT/restday premiums, late/undertime deductions, and statutory PH estimates (SSS, PhilHealth, Pag-IBIG, Withholding Tax).
  - Supports `DRAFT` and `PUBLISHED` lifecycle; employees see only their own `PUBLISHED` payslips and can print / save PDF via crisp `@media print` styling.
  - Pre-seeded with realistic announcements, sample pending/approved attendance requests, and 2 published semi-monthly payslips per demo user.

### Non-Goals
- Direct bank disbursement / ACH file generation, BIR Form 2316 / statutory government portal filing, or multi-currency FX conversion.
- Server-side headless Chromium PDF generation (client-side print stylesheet `window.print()` produces crisp vector PDFs with zero server binary bloat).
- Multi-stage approval chains (single-approver HR workflow remains the v1 standard).
- Rich-text WYSIWYG/file attachments on announcements or dispute tickets (plain multiline text keeps forms fast and safe).

### Anti-Goals
- **Burying Clock In:** Pushing Clock In / Clock Out below announcements or charts.
- **Cluttered sidebar:** Keeping top-level nav clean (5 items Employee, 6 Admin, 7 Super Admin) by consolidating Leave under **My Requests / Requests**.
- **Opaque payroll math:** Every generated payslip line must be previewable and editable by HR before publishing, with clear formula transparency.

---

## 3. Constraints

- **Prisma schema migration & Windows DLL lock:** Adding `Announcement`, `AttendanceRequest`, `Payslip`, `User.monthlySalary`, and `CompanySettings` columns (`currencyCode`, `currencySymbol`, `showPhHolidays`) requires stopping any running `next dev` server briefly before running `npx.cmd prisma generate && npx.cmd prisma db push`.
- **SQLite + PostgreSQL portability:** Keep all new enums as `String` columns validated by Zod.
- **Server-authoritative RBAC & atomicity:** All role checks, approval side-effects, and payslip calculations run server-side inside Prisma transactions where appropriate.

---

## 4. Approaches Considered & Selected

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Unified `AttendanceRequest` + `Announcement` + `Payslip` tables + Zero-Dep `<Select>`** | Keeps `LeaveRequest` intact; adds 3 clean Prisma tables (`Announcement`, `AttendanceRequest` for the 5 new request types, `Payslip`) + one custom accessible `<Select>` component. | Uses optional type-specific columns on `AttendanceRequest` (strictly validated per type by Zod). Cleanest unified Approval Queue, minimal schema/route duplication, zero extra npm packages. | **Selected (approved by user)** |
| **2. 5 Separate Request Tables + Radix UI Select** | Dedicated model & API set per request type + `@radix-ui/react-select`. | Stronger DB-level column isolation per type, but duplicates 5× approval-queue plumbing and adds external UI dependencies. | Rejected |

---

## 5. Detailed Behavioral Design

> Items marked **[My call]** are sensible defaults proposed for review.

### 5.1 Sidebar Navigation
- **Employee (5 items):** `Dashboard` (`/dashboard`), `My Schedule` (`/schedules`), `Attendance` (`/attendance`), `My Requests` (`/requests`), `Payslips` (`/payslips`)
- **Admin (6 items):** `Dashboard`, `Schedules`, `Attendance`, `Requests` *(badge = total pending leaves + attendance requests reviewable by actor)*, `Payslips`, `Employees` (`/people`)
- **Super Admin (7 items):** `Dashboard`, `Schedules`, `Attendance`, `Requests`, `Payslips`, `People`, `Settings`
- `/leaves` server-redirects to `/requests?tab=leave` for backwards compatibility.

### 5.2 Dashboard — Events & Announcements
- **Layout:** `ClockHeroCard` remains #1 at the top of `/dashboard`. Directly below it sits **Events & Announcements** alongside/above Team Pulse (Admin/Super Admin) or personal summary cards (Employee).
- **Model `Announcement`:**
  - `id`, `title` (3–120 chars), `content` (3–1500 chars), `category` (`"ANNOUNCEMENT" | "EVENT" | "MEMO"`), `eventDate` (`"YYYY-MM-DD"`, nullable — required when `category === "EVENT"` **[My call]**), `location` (optional string, max 120 chars), `isPinned` (Boolean, default `false`), `isActive` (Boolean, default `true`), `createdById`, `createdAt`, `updatedAt`.
- **Behavior:**
  - Ordered `isPinned DESC, createdAt DESC` (active items only on Dashboard, up to 6 visible with "View All" modal/expand if more).
  - **Admin & Super Admin** get a `+ Post` button on the Dashboard card to create announcements/events, plus inline Pin/Unpin, Edit, and Archive actions (audited in `AuditLog`). Employees have read-only access.

### 5.3 Styled Dropdown Component (`src/components/ui/Select.tsx`)
- Custom React component supporting: `value`, `onChange`, `options: Array<{ value: string; label: string; description?: string; disabled?: boolean }>`, `placeholder`, `disabled`, `className`, `size` (`"sm" | "md"`), `ariaLabel`.
- Features: rounded trigger matching text inputs, rotating Lucide `ChevronDown`, floating popover with subtle shadow & border, active brand-colored `Check` icon, outside-click dismissal, and keyboard navigation (`ArrowDown`, `ArrowUp`, `Enter`, `Space`, `Escape`).
- Replaces every native `<select>` across all pages and modals (`schedules`, `attendance`, `requests`, `payslips`, `people`, `settings`, `BulkPlotModal`, `FileLeaveModal`, `UserFormModal`, etc.).

### 5.4 My Attendance Requests (`/requests`)
- **Tabs & Scopes:**
  - Employees see **My Requests** with the 6 sub-tabs: `Change Attendance`, `Change Shift`, `Leave`, `Overtime`, `Restday Work`, `Dispute` (plus an optional `All` summary badge per tab).
  - Admins & Super Admins see a top view switcher: **`Approval Queue`** (shows all `PENDING` requests across all 6 types they are authorized to review, filterable by type) | **`All Requests`** | **`My Requests`** (with the same 6 sub-tabs so they can file their own requests too!).
- **Model `AttendanceRequest`** (handles the 5 non-leave types; `LeaveRequest` continues handling `Leave`):
  - `id`, `userId`, `type` (`"CHANGE_ATTENDANCE" | "CHANGE_SHIFT" | "OVERTIME" | "RESTDAY_WORK" | "DISPUTE"`), `targetDate` (`"YYYY-MM-DD"`), `requestedStartTime` (`"HH:mm"` nullable), `requestedEndTime` (`"HH:mm"` nullable), `requestedHours` (`Float` nullable), `disputeCategory` (`String` nullable), `reason` (`String`), `status` (`"PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"`), `reviewedById`, `reviewedAt`, `reviewNote`, `createdAt`, `updatedAt`.
- **Per-Type Validation & Side Effects:**
  1. **`CHANGE_ATTENDANCE`:**
     - Filing requires `targetDate`, `requestedStartTime` (Clock In `HH:mm`), `requestedEndTime` (Clock Out `HH:mm`) **[My call: both required for clean shift completion]**, and `reason`.
     - Validations: Employee must have a non-rest `Schedule` on `targetDate` and no `APPROVED` leave on `targetDate`; no duplicate `PENDING` `CHANGE_ATTENDANCE` request for the same `(userId, targetDate)`.
     - **On Approve (atomic `$transaction`):** Re-checks non-rest `Schedule` & no `APPROVED` leave, converts `requestedStartTime`/`requestedEndTime` in `CompanySettings.timezone` (handling overnight shifts cleanly), upserts `AttendanceRecord` for `(userId, targetDate)`, strictly recalculates `isLate`, `lateMinutes`, `isUndertime`, `undertimeMinutes`, `workedMinutes`, sets `status = "COMPLETED"`, `adjustedById = reviewer.id`, `adjustmentReason = "Approved Change Attendance Request"`, and writes `AuditLog`.
  2. **`CHANGE_SHIFT`:**
     - Filing requires `targetDate`, `requestedStartTime`, `requestedEndTime` (`startTime !== endTime`), and `reason`.
     - Validations **[My call]**: `targetDate` must already have an existing **non-rest `Schedule`** (changing a rest day or unplotted day into work uses `RESTDAY_WORK`, keeping the two types strictly mutually exclusive). Also reject if `targetDate` already has an `AttendanceRecord`, an `APPROVED` leave, or a duplicate `PENDING` `CHANGE_SHIFT` on `targetDate`.
     - **On Approve (atomic `$transaction`):** Re-checks existing non-rest `Schedule`, no `AttendanceRecord`, and no `APPROVED` leave on `targetDate`; updates `Schedule` (`startTime`, `endTime`, `isOvernight = endTime <= startTime`, `isRestDay = false`, `notes = "Approved Change Shift Request"`), and writes `AuditLog`.
  3. **`LEAVE`:** Uses existing `leave-service.ts` verbatim (balances, working-day preview, atomic approve/reject/cancel/revoke).
  4. **`OVERTIME`:**
     - Filing requires `targetDate`, `requestedStartTime`, `requestedEndTime` (`startTime !== endTime`), and `reason`. Server computes `requestedHours` (minutes diff handling midnight rollover / 60, rounded to 2 decimals; must be between `0.5` and `12` hours **[My call]**).
     - Validations: Reject if an `APPROVED` leave covers `targetDate` or if a `PENDING`/`APPROVED` `OVERTIME` request already exists on `targetDate`.
     - **On Approve:** Marks `APPROVED` and writes `AuditLog`; approved `requestedHours` feed into Payslip Generator for that pay period.
  5. **`RESTDAY_WORK`:**
     - Filing requires `targetDate`, `requestedStartTime`, `requestedEndTime` (`startTime !== endTime`), and `reason`.
     - Validations: `targetDate` must currently have NO non-rest work shift (either `isRestDay === true` or no `Schedule` plotted yet), no `APPROVED` leave, and no duplicate `PENDING`/`APPROVED` `RESTDAY_WORK` on `targetDate`.
     - **On Approve (atomic `$transaction`):** Upserts `Schedule` for `(userId, targetDate)` with `isRestDay = false`, `startTime`, `endTime`, `isOvernight`, `notes = "Approved Restday Work"`, enabling the employee to clock in normally on that day, and writes `AuditLog`.
  6. **`DISPUTE`:**
     - Filing requires `targetDate`, `disputeCategory` (`"MISSING_PUNCH" | "LATE_UNDERTIME" | "HOLIDAY_PAY" | "OVERTIME_PAY" | "PAYSLIP_DEDUCTION" | "OTHER"`), and `reason`.
     - **On Approve / Reject:** Marks `APPROVED` (Resolved) or `REJECTED` (Declined; requires non-empty `reviewNote`) and writes `AuditLog`. Does not automatically mutate attendance or payslips so HR makes any explicit adjustment separately with audit visibility.
- **RBAC & Lifecycle:**
  - Same role rules as Leave: Admin reviews **Employees only** (never own requests or Admin/Super Admin requests); Super Admin reviews all (with sole-Super-Admin fallback + audit note).
  - Requester can cancel their own `PENDING` request (`CANCELLED`). Rejection requires non-empty `reviewNote`. Atomic conditional `updateMany({ where: { id, status: "PENDING" } })` prevents double-processing on concurrent clicks.

### 5.5 Attendance-Linked Payslips (`/payslips`)
- **Schema Additions:**
  - `User.monthlySalary Float @default(0)` (editable in `UserFormModal` by Admin for Employees & Super Admin for all; not exposed to peer Employees).
  - `CompanySettings`: add `currencyCode String @default("PHP")`, `currencySymbol String @default("₱")`, and `showPhHolidays Boolean @default(true)`.
    - **Precedence rule [My call]:** `effectiveShowPhHolidays = process.env.SHOW_PH_HOLIDAYS !== "false" && settings.showPhHolidays`. Setting `SHOW_PH_HOLIDAYS="false"` in `.env` acts as a deployment-level hard override (noted in Settings UI); otherwise Super Admins toggle PH holidays live in Settings.
  - `Payslip`: `id`, `userId`, `periodStart`, `periodEnd`, `payDate`, `status` (`"DRAFT" | "PUBLISHED"`), `monthlySalarySnapshot`, `basicPay`, `overtimePay`, `holidayPay`, `restdayPay`, `allowances`, `grossPay`, `daysWorked`, `lateMinutes`, `undertimeMinutes`, `overtimeHours`, `regularHolidayDays`, `specialHolidayDays`, `restdayWorkedDays`, `lateDeduction`, `undertimeDeduction`, `sssDeduction`, `philhealthDeduction`, `pagibigDeduction`, `taxDeduction`, `otherDeductions`, `totalDeductions`, `netPay`, `notes`, `generatedById`, `publishedAt`, `createdAt`, `updatedAt` — `@@unique([userId, periodStart, periodEnd])`.
- **Auto-Calculation Rules (Transparent & Editable Before Save) [My call]:**
  - Base rates: `dailyRate = monthlySalary / 22`, `hourlyRate = dailyRate / 8`, `minuteRate = hourlyRate / 60`.
  - Period span `spanDays = diffCalendarDays(periodStart, periodEnd) + 1` (max 31 days per payslip).
  - `basicPay`: for semi-monthly cutoffs (`spanDays <= 16`), defaults to `round2(monthlySalary / 2)`; for full-month cutoffs (`spanDays > 16`), defaults to `round2(monthlySalary)`. (Editable in the Generate modal if HR wants pro-rating for mid-period hires.)
  - Attendance pull across `[periodStart..periodEnd]` (`AttendanceRecord` with `status === "COMPLETED"`):
    - `daysWorked` = count of completed records.
    - `lateMinutes` / `undertimeMinutes` = sum across completed records; `lateDeduction = round2(lateMinutes * minuteRate)`, `undertimeDeduction = round2(undertimeMinutes * minuteRate)`.
    - **PH Holiday & Restday Premiums [My call]:**
      - When `effectiveShowPhHolidays === true`:
        - Each `COMPLETED` record on a PH **Regular Holiday** adds `+1.0 * dailyRate` to `holidayPay` (on top of `basicPay` = **200% / Double Pay**!).
        - Each `COMPLETED` record on a PH **Special Non-Working Day** adds `+0.30 * dailyRate` to `holidayPay` (**+30% Pay**), or `+0.50 * dailyRate` (**+50% Pay**) if that date ALSO has an `APPROVED` `RESTDAY_WORK` request (PH DOLE Special Holiday on Rest Day rate, with zero stacking onto `restdayPay`).
      - **Restday Work Premium:** Each `APPROVED` `RESTDAY_WORK` request in `[periodStart..periodEnd]` with a `COMPLETED` `AttendanceRecord` on a **non-holiday** date increments `restdayWorkedDays` and adds `+0.30 * dailyRate` to `restdayPay`. (If it falls on any PH holiday, the holiday premium rule above applies instead—never double-counted.)
    - **Approved Overtime Pay [My call]:** Sum of `requestedHours` across `APPROVED` `OVERTIME` requests in `[periodStart..periodEnd]` whose `targetDate` is NOT covered by an `APPROVED` leave; `overtimePay = round2(overtimeHours * hourlyRate * 1.25)`. (Does not strictly require a `COMPLETED` punch so pre-approved/off-punch OT pays smoothly; `POST /api/payslips/preview` includes an informational warning if an approved OT date lacks a completed attendance record.)
    - **Unpaid Leave, `ABSENT`, and `MISSED_CLOCK_OUT` Handling [My call]:**
      - `APPROVED` Unpaid Leave (`LeaveType.isPaid === false`) days falling within `[periodStart..periodEnd]` pre-fill `otherDeductions` with `round2(unpaidLeaveDays * dailyRate)` and an editable note (`"Includes X unpaid leave day(s)"`).
      - Unexcused `ABSENT` days are **not** auto-deducted from `basicPay` (keeps partial/seeded periods transparent; HR can enter manual absence deductions in `otherDeductions` or edit `basicPay`).
      - Any `MISSED_CLOCK_OUT` records in `[periodStart..periodEnd]` are non-blocking: `POST /api/payslips/preview` surfaces them in a `warnings: string[]` banner so HR can either fix them first or proceed.
  - **Default PH Statutory Estimates (PHP-only, editable before save) [My call]:**
    - Computed **only when `CompanySettings.currencyCode === "PHP"`**; for non-PHP currencies (e.g., `USD`), all four statutory fields default to `0` (still editable, and zero-value statutory lines are omitted from the printable payslip view):
    - `sssDeduction`: `round2(Math.min(monthlySalary, 30000) * 0.045 / divisor)` (`divisor = spanDays <= 16 ? 2 : 1`)
    - `philhealthDeduction`: `round2(Math.min(Math.max(monthlySalary, 10000), 100000) * 0.025 / divisor)`
    - `pagibigDeduction`: `round2((monthlySalary > 0 ? 200 : 0) / divisor)`
    - `taxDeduction`: Simplified monthly TRAIN bracket on taxable income (`monthlySalary - monthlyStatutory`): 0% up to ₱20,833, 15% over ₱20,833 up to ₱33,333, 20% over ₱33,333 up to ₱66,667, 25% above ₱66,667, divided by `divisor`.
  - Totals (recomputed authoritatively on the server when saving):
    - `grossPay = round2(basicPay + overtimePay + holidayPay + restdayPay + allowances)`
    - `totalDeductions = round2(lateDeduction + undertimeDeduction + sssDeduction + philhealthDeduction + pagibigDeduction + taxDeduction + otherDeductions)`
    - `netPay = round2(Math.max(0, grossPay - totalDeductions))`
- **Payslip RBAC & Lifecycle:**
  - **Employee:** Sees ONLY own `PUBLISHED` payslips (`DRAFT`s are invisible to employees); can inspect itemized breakdown modal and click **Print / Save PDF** (`@media print` renders a crisp standalone payslip sheet).
  - **Admin:** Can preview, generate (`DRAFT` or `PUBLISHED`), edit `DRAFT`s, publish `DRAFT`s, delete `DRAFT`s, and view payslips for **Employees only** (plus view own `PUBLISHED` payslips; cannot generate/edit/view own draft or peer Admin/Super Admin payslips).
  - **Super Admin:** Full payslip access across all users (including Admins and Super Admins).
  - Once `PUBLISHED`, payslip monetary figures are immutable (to prevent silent post-payout tampering; Super Admin can void/delete only if needed? **[My call]: `PUBLISHED` payslips are immutable in v1; HR can issue an adjustment in the next cutoff or delete only `DRAFT` payslips.**).

---

## 6. What's Left to the Builder

- Exact component structure under `src/components/{announcements,requests,payslips,ui}/`.
- Print stylesheet details (`@media print`) ensuring only the payslip document prints cleanly without sidebar/header chrome.
- Realistic seed data additions (3 announcements/events, 4–5 sample attendance requests across types, realistic PH `monthlySalary` per seeded user, and 2 `PUBLISHED` semi-monthly payslips per demo user).
- Comprehensive Vitest unit & integration test suites covering Announcement RBAC, all 5 AttendanceRequest types + atomic side-effects, Payslip calculation/RBAC/immutability, and live verification.
