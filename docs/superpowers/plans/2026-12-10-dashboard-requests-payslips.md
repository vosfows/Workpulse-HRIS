# HRIS Expansion Implementation Plan: Dashboard Announcements, Styled Dropdowns, Attendance Requests & Payslips

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native — previously selected by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Dashboard Events & Announcements, custom styled `<Select>` dropdowns everywhere, a unified 6-tab My Attendance Requests hub (Change Attendance, Change Shift, Leave, Overtime, Restday Work, Dispute) with approval queue & atomic side effects, and an Attendance-Linked PH Payslip generator + printable viewer.

**Architecture:** Extend the existing Next.js 15 + Prisma 6 (SQLite, Postgres-ready) codebase with 3 new models (`Announcement`, `AttendanceRequest`, `Payslip`), `User.monthlySalary`, and `CompanySettings` fields (`currencyCode`, `currencySymbol`, `showPhHolidays`). Build pure domain services (`announcement-service.ts`, `attendance-request-service.ts`, `payslip-service.ts`), a zero-dependency accessible `Select` UI component, and clean App Router pages (`/requests`, `/payslips`, upgraded `/dashboard`, `/settings`, `/people`).

**Tech Stack:** Next.js 15, React 19, TypeScript 5, Tailwind CSS 4, Prisma 6, SQLite (Postgres-ready), Zod 3, Lucide React, Vitest 3.

**Spec:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template\docs\superpowers\specs\2026-12-10-dashboard-requests-payslips-design.md`

---

## Global Constraints

- Target repo: `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`, branch `feat/hris-template`.
- Windows Node v24 + `npm.cmd` / `npx.cmd`; stop any active `next dev` process before `prisma generate && prisma db push` so Windows releases `query_engine-windows.dll.node`.
- Keep all new enums as `String` columns in Prisma validated by Zod (100% SQLite & PostgreSQL portable).
- Clock In / Clock Out remains the #1 top-most element on `/dashboard` immediately after login.
- Sidebar caps: 5 items Employee (`Dashboard`, `My Schedule`, `Attendance`, `My Requests`, `Payslips`), 6 Admin (`+ Employees`), 7 Super Admin (`+ Settings`); `/leaves` redirects to `/requests?tab=leave`.
- `effectiveShowPhHolidays(settings) = process.env.SHOW_PH_HOLIDAYS !== "false" && settings.showPhHolidays`.
- Zero native `<select>` elements remaining in `src/` after Task 5.
- Published payslips are immutable; Employees only ever see their own `PUBLISHED` payslips.

---

## Review Focus

1. **Concurrent double-approval on `CHANGE_ATTENDANCE` / `CHANGE_SHIFT` / `RESTDAY_WORK`:** Simultaneous approval calls must succeed once, reject the second with `409`, and write exactly one `AuditLog`. *(Pinned in Task 3.)*
2. **Stale conflict between filing and approving `CHANGE_SHIFT`:** If an employee clocks in on `targetDate` after filing `CHANGE_SHIFT` and before HR approves it, approval must reject with `409` instead of rewriting a shift with existing attendance. *(Pinned in Task 3.)*
3. **Employee direct access to own `DRAFT` payslip (`getPayslipById`):** An Employee requesting their own `DRAFT` payslip by exact ID must be denied (`404`/`403`) until it is `PUBLISHED`. *(Pinned in Task 4.)*
4. **Non-PHP currency payslip defaults (`currencyCode = "USD"`):** Generating a payslip when currency is `USD` must default SSS, PhilHealth, Pag-IBIG, and TRAIN tax to `0` rather than applying PHP peso thresholds. *(Pinned in Task 4.)*
5. **`.env` hard kill-switch precedence (`SHOW_PH_HOLIDAYS="false"` vs DB `showPhHolidays = true`):** `effectiveShowPhHolidays` must return `false` when `.env` sets `"false"`, even after `CompanySettings.showPhHolidays` is populated as `true` in SQLite. *(Pinned in Task 1.)*

---

## File Structure

```text
prisma/
  schema.prisma                             # + Announcement, AttendanceRequest, Payslip, User.monthlySalary, CompanySettings fields
  seed.ts                                   # + seeded announcements, attendance requests, salaries, published payslips
src/
  lib/
    constants.ts                            # + request types, dispute categories, announcement categories, payslip statuses
    ph-holidays.ts                          # + effectiveShowPhHolidays(settingsShowFlag?)
    announcement-service.ts                 # CRUD + pinning + RBAC + audit
    attendance-request-service.ts           # 5 non-leave request types + atomic approval side-effects + RBAC
    payslip-service.ts                      # Attendance-linked PH/generic calculation, draft/publish lifecycle, RBAC
    select-utils.ts                         # Pure keyboard navigation index helper for custom <Select>
  components/
    ui/Select.tsx                           # Accessible custom styled dropdown replacing all native <select>
    dashboard/AnnouncementsSection.tsx      # Dashboard Events & Announcements feed + manager controls
    dashboard/AnnouncementFormModal.tsx     # Post/Edit Event or Announcement modal
    requests/AttendanceRequestModal.tsx     # Filing modal tailored per request type (5 types)
    requests/AttendanceRequestReviewModal.tsx # Approve/Reject modal with required rejection note
    payslips/GeneratePayslipModal.tsx       # Live preview + editable earnings/deductions + Draft/Publish
    payslips/PayslipViewerModal.tsx         # Crisp itemized breakdown + @media print sheet
  app/
    (app)/leaves/page.tsx                   # Server redirect to /requests?tab=leave
    (app)/requests/page.tsx                 # Unified 6-tab My Attendance Requests + Admin Approval Queue
    (app)/payslips/page.tsx                 # Employee published payslips + Admin/SA generator & manager
    api/announcements/{route,[id]/route}.ts
    api/attendance-requests/{route,[id]/review/route,[id]/cancel/route}.ts
    api/payslips/{route,preview/route,[id]/route}.ts
tests/
  expansion-schema-seed.test.ts
  announcements.test.ts
  attendance-requests.test.ts
  payslip-service.test.ts
  select-utils.test.ts
```

---

### Task 1: Schema Migration, Settings Fields & Realistic Seed Expansion

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/constants.ts`, `src/lib/ph-holidays.ts`, `src/lib/attendance-engine.ts`, `src/lib/schedule-service.ts`, `src/lib/admin-service.ts`, `src/app/api/settings/route.ts`, `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`
- Test: `tests/expansion-schema-seed.test.ts`

**Interfaces:**
- Produces:
  - Prisma models `Announcement`, `AttendanceRequest`, `Payslip`; columns `User.monthlySalary`, `CompanySettings.currencyCode`, `CompanySettings.currencySymbol`, `CompanySettings.showPhHolidays`.
  - `src/lib/ph-holidays.ts`: `effectiveShowPhHolidays(dbFlag?: boolean): boolean`.
  - `src/lib/constants.ts`: `ANNOUNCEMENT_CATEGORIES`, `ATTENDANCE_REQUEST_TYPES`, `DISPUTE_CATEGORIES`, `PAYSLIP_STATUSES`.

- [ ] **Step 1: Write failing test `tests/expansion-schema-seed.test.ts`**
  - Assert `seedDatabase(db, refDate)` seeds >= 3 active `Announcement`s (with >= 1 pinned & >= 1 `EVENT` with `eventDate`), >= 4 `AttendanceRequest`s across types, non-zero `monthlySalary` on all 9 users, and >= 2 `PUBLISHED` `Payslip` rows for `employee@company.com`, idempotently on second run.
  - Assert `[Review Focus #5]` `effectiveShowPhHolidays(true)` is `true` normally, `effectiveShowPhHolidays(false)` is `false`, and when `process.env.SHOW_PH_HOLIDAYS = "false"`, `effectiveShowPhHolidays(true)` returns `false`.
- [ ] **Step 2: Run test to verify RED failure** (`npx.cmd vitest run tests/expansion-schema-seed.test.ts`)
- [ ] **Step 3: Update `prisma/schema.prisma`, run `npx.cmd prisma generate && npx.cmd prisma db push`, and update `constants.ts`, `ph-holidays.ts`, `attendance-engine.ts`, `schedule-service.ts`, `admin-service.ts`, `/api/settings`, `/api/users*`, and `prisma/seed.ts`**
  - In `schedule-service.ts` and `attendance-engine.ts`, pass `rules.showPhHolidays` into `effectiveShowPhHolidays(rules.showPhHolidays)`.
  - In `/api/users` and `/api/users/[id]`, accept & return `monthlySalary` for Admin/Super Admin (and own profile); never expose peer salaries to Employees.
- [ ] **Step 4: Run full Vitest suite (`npx.cmd vitest run`) to confirm GREEN, re-seed `prisma/dev.db`, and commit.**

---

### Task 2: Events & Announcements Service + APIs

**Files:**
- Create: `src/lib/announcement-service.ts`, `src/app/api/announcements/route.ts`, `src/app/api/announcements/[id]/route.ts`
- Test: `tests/announcements.test.ts`

**Interfaces:**
- Consumes: `prisma`, `auth.ts`, `audit.ts`, `AppError`, `WORK_DATE_REGEX`.
- Produces:
  - `listAnnouncements(options?: { includeArchived?: boolean; limit?: number }, db?)`
  - `createAnnouncement(actor, input, db?)`
  - `updateAnnouncement(actor, id, input, db?)`
  - `deleteAnnouncement(actor, id, db?)` (soft-archives `isActive = false` + logs `AuditLog`)

- [ ] **Step 1: Write failing test `tests/announcements.test.ts`**
  - Assert `createAnnouncement` enforces Admin/Super Admin only (`403` for Employee), requires `eventDate` when `category === "EVENT"` (`400`), writes `AuditLog`.
  - Assert `listAnnouncements` orders `isPinned DESC, createdAt DESC` and excludes archived items by default.
  - Assert `updateAnnouncement` toggles `isPinned` and `deleteAnnouncement` soft-archives item.
- [ ] **Step 2: Run test to confirm RED failure** (`npx.cmd vitest run tests/announcements.test.ts`)
- [ ] **Step 3: Implement `src/lib/announcement-service.ts` and `/api/announcements` routes**
- [ ] **Step 4: Run full Vitest suite (`npx.cmd vitest run`) to confirm GREEN and commit.**

---

### Task 3: Unified Attendance Requests Service + APIs

**Files:**
- Create: `src/lib/attendance-request-service.ts`, `src/app/api/attendance-requests/route.ts`, `src/app/api/attendance-requests/[id]/review/route.ts`, `src/app/api/attendance-requests/[id]/cancel/route.ts`
- Test: `tests/attendance-requests.test.ts`

**Interfaces:**
- Consumes: `prisma`, `auth.ts`, `rbac.ts`, `time.ts`, `attendance-engine.ts` (`calculateLate`, `calculateUndertime`, `calculateWorkedMinutes`, `getCompanyRules`), `audit.ts`.
- Produces:
  - `createAttendanceRequest(actor, input, db?)`
  - `reviewAttendanceRequest(actor, requestId, { decision, reviewNote? }, db?)`
  - `cancelAttendanceRequest(actor, requestId, db?)`
  - `listAttendanceRequests(actor, filters, db?)`
  - `countReviewablePendingRequests(actor, db?)` (combined `LeaveRequest` + `AttendanceRequest` pending count for sidebar badge!)

- [ ] **Step 1: Write failing test `tests/attendance-requests.test.ts`**
  - Assert `CHANGE_ATTENDANCE` requires existing non-rest `Schedule` & no `APPROVED` leave; approving creates/updates `AttendanceRecord` with recalculated `isLate`/`isUndertime`/`workedMinutes` and `status = "COMPLETED"`.
  - Assert `CHANGE_SHIFT` requires existing non-rest `Schedule` (rejects rest day with `400`), updates `Schedule` on approve; `[Review Focus #2]` if an `AttendanceRecord` is created before approval, approval fails with `409`.
  - Assert `RESTDAY_WORK` requires rest/unplotted day (rejects existing work shift with `400`), flips `isRestDay = false` with requested hours on approve.
  - Assert `OVERTIME` computes `requestedHours` (including midnight rollover, rejects `< 0.5h` or `> 12h`), blocks approved-leave dates and duplicates.
  - Assert `DISPUTE` accepts valid category and resolves with review note without mutating attendance.
  - Assert `[Review Focus #1]` concurrent `Promise.allSettled([review, review])` succeeds once, rejects second with `409`, writes exactly 1 `AuditLog`; Admin cannot self-approve (`403`); rejection requires non-empty `reviewNote` (`400`); requester cancels own `PENDING`.
- [ ] **Step 2: Run test to confirm RED failure** (`npx.cmd vitest run tests/attendance-requests.test.ts`)
- [ ] **Step 3: Implement `src/lib/attendance-request-service.ts` and `/api/attendance-requests*` routes**
  - Acquire per-user serialization lock inside `db.$transaction` and use conditional `updateMany({ where: { id, status: "PENDING" } })` for atomic approval/rejection.
- [ ] **Step 4: Run full Vitest suite (`npx.cmd vitest run`) to confirm GREEN and commit.**

---

### Task 4: Attendance-Linked Payslip Engine + APIs

**Files:**
- Create: `src/lib/payslip-service.ts`, `src/app/api/payslips/route.ts`, `src/app/api/payslips/preview/route.ts`, `src/app/api/payslips/[id]/route.ts`
- Test: `tests/payslip-service.test.ts`

**Interfaces:**
- Consumes: `prisma`, `auth.ts`, `rbac.ts`, `time.ts`, `ph-holidays.ts`, `attendance-engine.ts` (`getCompanyRules`), `audit.ts`.
- Produces:
  - `previewPayslip(actor, { userId, periodStart, periodEnd }, db?)`
  - `createPayslip(actor, input, db?)`
  - `updatePayslip(actor, id, input, db?)`
  - `deleteDraftPayslip(actor, id, db?)`
  - `listPayslips(actor, filters, db?)`
  - `getPayslipById(actor, id, db?)`

- [ ] **Step 1: Write failing test `tests/payslip-service.test.ts`**
  - Assert PH semi-monthly auto-calculation (`monthlySalary = 44000` -> `dailyRate = 2000`, `hourlyRate = 250`, `basicPay = 22000`): pulls completed attendance (`daysWorked`, `lateMinutes` -> `lateDeduction`, `undertimeMinutes` -> `undertimeDeduction`), Regular Holiday worked (`+2000` = 2x total), Special Holiday worked (`+600`), Special Holiday + Approved Restday Work (`+1000`, zero stacking on `restdayPay`), non-holiday Approved Restday Work (`+600`), Approved OT (`2h * 250 * 1.25 = 625`, excluding dates with approved leave), Unpaid Leave pre-filled deduction, and returns warning string when `MISSED_CLOCK_OUT` exists in period.
  - Assert `[Review Focus #4]` when `CompanySettings.currencyCode = "USD"`, statutory deductions (`sss`, `philhealth`, `pagibig`, `tax`) default to `0`.
  - Assert `[Review Focus #3]` Employee gets `404`/`403` when calling `getPayslipById` on their own `DRAFT` payslip, succeeds once `PUBLISHED`; editing or deleting a `PUBLISHED` payslip fails with `400`/`409`; Admin gets `403` generating/viewing Admin or Super Admin payslips; duplicate `(userId, periodStart, periodEnd)` returns `409`.
- [ ] **Step 2: Run test to confirm RED failure** (`npx.cmd vitest run tests/payslip-service.test.ts`)
- [ ] **Step 3: Implement `src/lib/payslip-service.ts` and `/api/payslips*` routes**
- [ ] **Step 4: Run full Vitest suite (`npx.cmd vitest run`) to confirm GREEN and commit.**

---

### Task 5: Custom Styled `<Select>`, Full Dropdown Upgrade, Settings & Navigation Update

**Files:**
- Create: `src/lib/select-utils.ts`, `src/components/ui/Select.tsx`, `tests/select-utils.test.ts`
- Modify: `src/components/layout/AppShell.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/leaves/page.tsx`
- Modify (replace all native `<select>` + add Salary / Currency / PH Holidays UI): `src/app/(app)/schedules/page.tsx`, `src/app/(app)/attendance/page.tsx`, `src/app/(app)/people/page.tsx`, `src/app/(app)/settings/page.tsx`, `src/components/schedules/BulkPlotModal.tsx`, `src/components/leaves/FileLeaveModal.tsx`, `src/components/people/UserFormModal.tsx`, `src/components/people/EmployeeDetailDrawer.tsx`

- [ ] **Step 1: Write failing test `tests/select-utils.test.ts` for keyboard index wrap/skip-disabled logic, confirm RED, implement `src/lib/select-utils.ts` & `src/components/ui/Select.tsx`, confirm GREEN.**
- [ ] **Step 2: Upgrade every native `<select>` across all pages and modals to `<Select>`, add `Monthly Salary` input to `UserFormModal` & display in `EmployeeDetailDrawer`, and add `Currency` + `Show Philippine Holidays` toggle to `/settings`.**
- [ ] **Step 3: Update `AppShell.tsx` & `(app)/layout.tsx` navigation (`Dashboard`, `Schedules`/`My Schedule`, `Attendance`, `My Requests`/`Requests` with combined pending badge, `Payslips`, `People`/`Employees`, `Settings`) and redirect `/leaves` -> `/requests?tab=leave`.**
- [ ] **Step 4: Verify zero native `<select` tags remain in `src/`, run `npx.cmd tsc --noEmit` + `npx.cmd vitest run`, and commit.**

---

### Task 6: Dashboard Events & Announcements UI + Unified `/requests` 6-Tab Workspace

**Files:**
- Create: `src/components/dashboard/AnnouncementFormModal.tsx`, `src/components/dashboard/AnnouncementsSection.tsx`
- Modify: `src/app/(app)/dashboard/page.tsx`
- Create: `src/components/requests/AttendanceRequestModal.tsx`, `src/components/requests/AttendanceRequestReviewModal.tsx`, `src/app/(app)/requests/page.tsx`
- Modify: `src/components/dashboard/TeamPulseSection.tsx` (update Pending Requests link to `/requests`)

- [ ] **Step 1: Build `AnnouncementsSection` + `AnnouncementFormModal` and add to `/dashboard` directly beneath `ClockHeroCard` (keeping Clock In / Clock Out #1).**
  - Category badges (`Event`, `Announcement`, `Memo`), pin indicators, event date & location chips, and Admin/Super Admin `+ Post`, Pin/Unpin, Edit, Archive actions.
- [ ] **Step 2: Build `/requests` (`My Attendance Requests` with 6 sub-tabs + Admin/Super Admin `Approval Queue` & `All Requests`)**
  - 6 clean sub-tabs under My Requests: **Change Attendance**, **Change Shift**, **Leave Request** (reusing `LeaveBalanceStrip`, `FileLeaveModal`, `LeaveReviewModal`), **Overtime Request**, **Restday Work Request**, and **Dispute Request**.
  - `AttendanceRequestModal` renders tailored fields for each of the 5 non-leave types using `<Select>` for Shift Templates / Dispute Categories.
  - `Approval Queue` shows all pending leaves + attendance requests reviewable by the actor with styled type filter and instant Approve/Reject modals.
- [ ] **Step 3: Run `npx.cmd tsc --noEmit` and commit.**

---

### Task 7: Payslips Workspace UI, Printable PDF Sheet, README & Final Full Verification

**Files:**
- Create: `src/components/payslips/GeneratePayslipModal.tsx`, `src/components/payslips/PayslipViewerModal.tsx`, `src/app/(app)/payslips/page.tsx`
- Modify: `src/app/globals.css` (`@media print` payslip sheet rules), `README.md`

- [ ] **Step 1: Build `GeneratePayslipModal` + `PayslipViewerModal` + `/payslips` page**
  - Admin/Super Admin: `Team Payslips` + `My Payslips` tabs, `+ Generate Payslip` modal calling `POST /api/payslips/preview` live when employee/period changes (displaying amber `MISSED_CLOCK_OUT` warnings if any, editable earnings/deductions, `Save as Draft` or `Publish Immediately`), inline `Publish` and `Delete Draft` actions.
  - Employee: clean list of published payslips + `View / Print` opening `PayslipViewerModal` with company branding, attendance summary, itemized Earnings & Deductions (hiding zero statutory lines for non-PHP currencies), Net Pay callout, and `Print / Save PDF` button.
- [ ] **Step 2: Add `@media print` isolation styles to `src/app/globals.css` and update `README.md`.**
- [ ] **Step 3: Run full `npx.cmd tsc --noEmit`, `npx.cmd vitest run`, `npm.cmd run build`, live production server E2E verification across Announcements + all 6 Request types + Payslips, reset dev DB, and commit.**
