# Company HRIS Template — Design Specification

**Date:** 2026-12-10  
**Status:** Ready for user approval (builder review complete)  
**Target Directory:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`

---

## 1. Intent & Why

Build a **sellable, white-label, full-stack company HRIS starter template**. Prospective buyers—small-to-midsize companies, agencies building internal tools for clients, or developers purchasing a working HRIS codebase—need a system they can clone, launch locally in minutes with realistic pre-seeded accounts, rebrand with their company name and policies, and deploy for real daily HR use.

The product North Star is **completeness without clutter**: every core day-to-day HR workflow (role-based administration, shift schedule plotting, time-tracked attendance with late/undertime rules, and leave management) must feel finished and trustworthy, while staying clean, approachable, and effortless to use. Crucially, **Clock In / Clock Out must be the very first thing shown immediately after any user logs in**.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Role-based access control (RBAC)** across three distinct roles: **Super Admin**, **Admin**, and **Employee**, enforced strictly on the server.
- **Clock-In-First landing experience:** Every logged-in user lands directly on the Today / Clock In–Out hero panel before any analytics or tables.
- **Schedule plotting:** Super Admins and Admins can plot individual or bulk weekly shifts (using reusable shift templates or custom hours, including overnight shifts and rest days).
- **Attendance rules tied directly to plotted schedules:**
  - Clocking in past shift start (+ configurable grace period, default `0` min) is permitted and automatically flagged as **Late / Tardiness** with exact `lateMinutes` (e.g., `9:01 AM` on a `9:00 AM–6:00 PM` shift = Late, `1 min`).
  - Attempting to clock out before shift end triggers a **confirmation modal** warning that clocking out early counts as **Undertime** with exact `undertimeMinutes`, an optional reason, and explicit Cancel / Confirm actions.
- **Leave management:** Employees (and Admins) can file leave against tracked leave balances; Admins and Super Admins review, approve, or reject requests with automatic balance deduction and attendance integration.
- **Template sellability:** White-label Company Settings, Employee Directory & Departments, Attendance/DTR CSV export, pre-seeded demo accounts for all 3 roles, and an env-gated **Demo Clock Simulator** so buyers can test On-Time, 9:01 AM Late, and Early Clock-Out Undertime modal at any hour of the day.

### Non-Goals (Out of Scope for v1)
- Payroll computation, tax/government statutory deductions, and payslip generation.
- Recruitment / ATS, performance reviews, onboarding workflows, or 201-file document uploads.
- Multi-tenant SaaS billing/subscriptions (single-company white-label deployment per instance).
- Biometric hardware, GPS geofencing, selfie capture, SSO/OAuth providers, or outbound SMTP email notifications (in-app status indicators only for v1).

### Anti-Goals (Failure Modes to Avoid)
- **Enterprise ERP bloat:** Deep nested sidebars, 30+ field forms, or intimidating configuration screens that make clocking in or plotting a week's shifts tedious.
- **Buried clock-in:** Showing KPI charts or generic welcome banners above the Clock In / Clock Out action on login.
- **High-friction demo setup:** Requiring external cloud services (Supabase, remote Postgres, SMTP keys) before a buyer can run and preview the app locally.
- **Client-trusted attendance or permissions:** Relying on the browser clock or client-sent status flags to compute lateness/undertime or enforce RBAC.

---

## 3. Constraints

- **Local runtime environment:** Windows with Node.js v24.18.0, npm 11.16.0 (`npm.cmd`), Git 2.55.0. Zero external database server required locally.
- **Single-command local setup:** Must run cleanly with SQLite out of the box (`npm install`, DB push/seed, `npm run dev`), while keeping the Prisma schema compatible with a quick switch to PostgreSQL for production hosting.
  - *Builder call:* Store enums as `String` columns in Prisma validated by Zod/TypeScript unions so the exact same schema and migrations work identically on SQLite and PostgreSQL without provider-specific enum quirks.
- **Zero native C++ build headaches on Windows:** Use Node's built-in `crypto.scrypt` for password hashing instead of native `bcrypt`, and pure-JS/Prisma-managed SQLite tooling where possible.
- **Server-authoritative business logic:** All permission checks, effective timestamps, late/undertime math, and leave balance updates must run on the server.

---

## 4. Approaches Considered & Selected

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Next.js (App Router, TS) + Tailwind CSS + Prisma + SQLite (Postgres-ready)** | Unified full-stack TypeScript repo with HTTP-only DB sessions, server-enforced APIs, local SQLite for instant preview, and Prisma portability to Postgres. | Opinionated Next.js conventions; requires Node/container hosting (not PHP shared hosts). Highest market demand for sellable templates and simplest single-app deployment. | **Selected (approved by user)** |
| **2. Vite React Frontend + Express REST API + Prisma/SQLite** | Separate `/client` SPA and `/server` Express API. | Easier if a buyer later attaches a mobile app; avoids Next.js App Router conventions. Requires configuring/hosting two processes and CORS/cookie plumbing. | Rejected |
| **3. Next.js + Supabase (Auth & Postgres)** | Managed auth and hosted Postgres. | Strong managed scaling, but breaks 2-minute local demo flow because buyers must provision a Supabase project and keys before logging in. | Rejected |

---

## 5. Product & Behavioral Design

> Items marked **[My call]** are sensible defaults proposed for user review; everything else directly reflects user requirements.

### 5.1 Role & Permission Matrix

| Capability | Super Admin | Admin | Employee |
|---|:---:|:---:|:---:|
| Clock In / Clock Out (own shifts) | Yes | Yes | Yes |
| View own schedule, attendance & leave balances | Yes | Yes | Yes |
| File own leave request / cancel own `PENDING` leave | Yes | Yes | Yes |
| View employee directory & departments | All users | All users | Own profile only **[My call]** |
| Add / edit / deactivate **Employee** accounts | Yes | Yes | No |
| Add / edit / deactivate **Admin** & **Super Admin** accounts / change roles | Yes *(cannot demote/deactivate last active Super Admin)* | No | No |
| Plot / edit / bulk-assign schedules | All users | Employees only *(cannot edit Admin/Super Admin shifts)* **[My call]** | Read-only (own) |
| Manage Shift Templates | Yes | Yes **[My call]** | No |
| View company-wide attendance & export CSV/DTR | Yes | Yes | Own CSV export only |
| Manual attendance correction / add missing log (audited with required reason) | All users **[My call]** | Employees only *(cannot edit own or Admin/Super Admin logs)* **[My call]** | No |
| Edit per-employee current-year leave balance (audited) | All users **[My call]** | Employees only **[My call]** | No |
| Approve / reject **Employee** leave requests | Yes | Yes | No |
| Approve / reject **Admin** leave requests | Yes | No *(no self-approval)* **[My call]** | No |
| Approve / reject **Super Admin** leave requests | Yes *(another Super Admin, or sole Super Admin fallback with audit note)* **[My call]** | No | No |
| Edit Company Settings, Departments, Leave Types | Yes | No | No |
| View Audit Log | Yes **[My call]** | No | No |

### 5.2 Authentication, Sessions & Post-Login Landing
- **Auth mechanism [My call]:** Email + password login (`crypto.scrypt` with per-user random salt) issuing a cryptographically random session token whose SHA-256 hash is stored in the `Session` table (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production, 7-day rolling expiry). Deactivating a user immediately deletes their active sessions.
- **Seeded Demo Quick-Login [My call]:** Controlled by `DEMO_MODE=true` (on by default in `.env.example`, toggle to `false` for production). On `/login`, displays 3 clean one-click demo credential pills (Super Admin, Admin, Employee) that fill or sign in immediately so buyers can test every role effortlessly.
- **Clock-In-First Landing (User Requirement):**
  - Logging in redirects every role to `/dashboard` (`Today`).
  - The **top-most, primary hero card** on `/dashboard` is **My Shift & Clock In / Clock Out**, showing:
    - Live digital clock in the company's configured timezone (tabular numerals) and current date.
    - Today's plotted shift (e.g., `Regular Day · 9:00 AM – 6:00 PM`) or clear state (`On Approved Leave`, `Rest Day`, `No Shift Plotted`).
    - Current attendance status badge (`Not Clocked In`, `Clocked In · On Time`, `Clocked In · Late 12m`, `Shift Completed`).
    - Large, unmistakable primary action button: **Clock In Now** or **Clock Out**.
  - **Below the hero card:**
    - *Employee:* 4 compact stat cards (Days Present, Late Instances, Undertime Instances this month, Total Leave Balance) + Upcoming Shifts (next 7 days) + Recent Attendance (last 5 entries).
    - *Admin / Super Admin:* Compact **Today's Team Pulse** (Present / Clocked In, Late Today, Undertime Today, On Leave, Pending Leaves with direct "Review" link) + Live Today's Attendance table.

### 5.3 Navigation Structure ("Feels Complete, Not Complicated")
Clean left sidebar (collapses to slide-over drawer on mobile), maximum 6 top-level items:
- **Employee (4 items):** `Today`, `My Schedule`, `Attendance`, `Leaves`
- **Admin (5 items):** `Today`, `Schedules`, `Attendance`, `Leaves`, `Employees`
- **Super Admin (6 items):** `Today`, `Schedules`, `Attendance`, `Leaves`, `People`, `Settings`
  - `Settings` organizes infrequently changed configuration into 4 clean tabs: **Company & Rules**, **Departments**, **Leave Types**, **Audit Log** (plus **Shift Templates** accessible from both `Schedules` and `Settings`).
  - Top bar stays minimal: current page title, optional **Demo Time Simulator** pill (only when `DEMO_MODE=true`), and user avatar menu (Profile / Change Password / Sign Out).

### 5.4 Schedule Plotting Rules
- **Shift Templates:** Reusable presets (seeded with `Regular Day 09:00–18:00`, `Early Shift 07:00–16:00`, `Mid Shift 13:00–22:00`, `Night Shift 22:00–06:00`). Admins and Super Admins can add/edit/archive templates or pick custom `startTime` / `endTime`.
- **Per-Day Schedule (`Schedule`):** Unique per `(userId, workDate)` where `workDate` is `"YYYY-MM-DD"` in the company timezone.
  - `isOvernight` is computed automatically when `endTime <= startTime` (shift ends on `workDate + 1`).
  - `isRestDay` marks an explicit day off (distinct from "unplotted").
- **Weekly Schedule Grid & Bulk Plotting [My call]:**
  - Main `Schedules` screen displays a **Weekly Grid** (Mon–Sun columns × employee rows, filterable by department and search, with Previous/Current/Next week navigation).
  - Clicking any cell opens a compact popover/modal to assign a shift template, enter custom hours, mark Rest Day, or clear the day.
  - A **"Plot Schedules" (Bulk Assign)** button lets Admins/Super Admins select one or more employees (or an entire department), choose a date range (e.g. 1–4 weeks), select days of week (e.g. Mon–Fri), pick a shift template (or custom hours), and apply in one operation (with an option to skip dates that already have schedules or approved leaves).
- **Historical Integrity Guardrail [My call]:** Editing a schedule on a date where an `AttendanceRecord` already exists shows a warning and does **not** retroactively overwrite the `scheduledStartAt` / `scheduledEndAt` snapshot already captured on that attendance record.

### 5.5 Clock In, Tardiness (Late), Clock Out & Undertime Rules
- **Company Timezone & Effective Time:**
  - All schedule timestamps and date boundaries evaluate in `CompanySettings.timezone` (default `Asia/Manila` **[My call]**, configurable to any valid IANA timezone in Settings).
  - Server resolves `effectiveNow`: in production (`DEMO_MODE=false`), always `new Date()`. When `DEMO_MODE=true`, a signed/validated demo-time cookie (set via the unobtrusive top-bar Demo Clock Simulator with presets like `08:55 AM`, `09:05 AM`, `05:30 PM`, `06:00 PM` + custom date/time + `Reset to Live`) overrides `effectiveNow` for the current browser session only, clearly badged as `DEMO TIME`.
- **Eligible Shift Resolution:**
  1. First check if the user already has an open `AttendanceRecord` (`status === "CLOCKED_IN"`).
     - If its `scheduledEndAt` is more than **12 hours** in the past **[My call]**, auto-close/flag it as `MISSED_CLOCK_OUT` (needs Admin/Super Admin correction) so the employee isn't permanently blocked on future shifts.
     - Otherwise, present **Clock Out** for that open record.
  2. Otherwise, determine the active `Schedule`:
     - Check yesterday's `Schedule` first if `isOvernight === true` and `effectiveNow` is still within `[scheduledStartAt - 2h, scheduledEndAt]` and no attendance record exists for yesterday's `workDate`.
     - Otherwise check today's `Schedule` for `todayWorkDate`.
  3. **Blocked Clock-In States:**
     - Completed shift already exists for that `workDate` → show completed summary (one clock-in/out per shift).
     - An `APPROVED` leave covers that `workDate` → show "On Approved Leave" banner; disable Clock In.
     - No schedule exists or `isRestDay === true` → show "No shift plotted for today" (unscheduled clock-in blocked by default **[My call]** so late/undertime rules always anchor to a plotted shift).
     - Too early (`effectiveNow < scheduledStartAt - 2 hours`) **[My call]** → disable Clock In and show when the clock-in window opens.
- **Late / Tardiness Calculation (Exact):**
  - Compare minute-floored `effectiveNow` against `scheduledStartAt` (ignoring seconds so `9:00:45 AM` matches the displayed `9:00 AM` and is still On Time, while `9:01:00 AM` immediately triggers Late):
    - `actualMinute = floorToMinute(effectiveNow)`
    - `startMinute = floorToMinute(scheduledStartAt)`
    - `diffMinutes = (actualMinute - startMinute) / 60_000`
    - If `diffMinutes > CompanySettings.lateGraceMinutes` (default `0`):
      - `isLate = true`
      - `lateMinutes = diffMinutes` (e.g., `9:01 AM` on `9:00 AM` shift with 0 grace = `isLate: true, lateMinutes: 1`).
    - Else: `isLate = false, lateMinutes = 0`.
  - Clock-in is **always allowed** even when late (as long as before `scheduledEndAt`; if someone tries to clock in after `scheduledEndAt`, block with a message to contact Admin **[My call]**).
  - Snapshot `scheduledStartAt` and `scheduledEndAt` onto the `AttendanceRecord` at clock-in time.
- **Clock-Out & Undertime Modal (Exact):**
  - Let `cutoffMinute = floorToMinute(scheduledEndAt) + CompanySettings.undertimeCutoffOffsetMinutes * 60_000`.
    - **[My call — please verify]:** Default `undertimeCutoffOffsetMinutes = 0`, meaning on a `9:00 AM–6:00 PM` shift, clocking out at **5:59 PM or earlier** triggers the undertime warning modal and clocking out at **6:00 PM or later** is clean on-time. Setting this option to `1` in Company Settings makes `6:01 PM` the exact cutoff if a company prefers the strict "not 6:01 PM" rule.
  - When `actualMinute < cutoffMinute`:
    - `undertimeMinutes = (cutoffMinute - actualMinute) / 60_000` (minimum `1`).
    - **UI behavior:** Clicking **Clock Out** checks server time (and backend enforces it via HTTP `409 { requiresUndertimeConfirmation: true, undertimeMinutes, scheduledEndAt, serverTime }` if `confirmUndertime !== true`).
    - **Undertime Warning Modal** pops up with:
      - Clear warning heading (e.g., *"Clocking out now will mean undertime"*).
      - Exact details: Scheduled shift end time, current clock-out time, and calculated undertime duration (e.g., *"30 minutes short of your 6:00 PM shift end"*).
      - Optional text field: *"Reason (optional)"*.
      - Actions: **"Cancel"** (dismisses modal; employee stays clocked in) and **"Confirm Clock Out (Undertime)"** (submits with `confirmUndertime: true` and optional reason).
    - Server saves `clockOutAt`, `isUndertime = true`, `undertimeMinutes`, `undertimeReason`, `workedMinutes = max(0, floor((clockOutAt - clockInAt) / 60_000))`, `status = "COMPLETED"`.
  - When `actualMinute >= cutoffMinute`:
    - Clocks out immediately without an undertime modal (`isUndertime = false`, `undertimeMinutes = 0`, `status = "COMPLETED"`).
- **Multiple Flags:** `isLate` and `isUndertime` are independent flags; an attendance record can display both `Late · 15m` and `Undertime · 20m` badges simultaneously.
- **Manual Attendance Corrections & Missing Entries [My call]:**
  - **Permissions:** Super Admins can correct or add attendance for any user; Admins can correct or add attendance for **Employees** only (never themselves or Admin/Super Admin records). Every manual change requires a non-empty `adjustmentReason` and records an `AuditLog` entry.
  - **Supported operations:**
    1. **Edit existing record (`PATCH`):** Update `clockInAt` and/or `clockOutAt` (for fixing typos or closing a `MISSED_CLOCK_OUT` shift).
    2. **Add missing record (`POST`):** Create an `AttendanceRecord` for a past/current date where the employee has a plotted non-rest `Schedule` and no `APPROVED` leave on that date (snapshotting `scheduledStartAt` and `scheduledEndAt` from that schedule).
  - **Strict recalculation:** `isLate`, `lateMinutes`, `isUndertime`, `undertimeMinutes`, `workedMinutes`, and `status` are always strictly recalculated from the saved timestamps against the shift's `scheduledStartAt`/`scheduledEndAt` (no manual flag waivers—keeps records clean and auditable).

### 5.6 Leave Management Rules
- **Seeded Leave Types [My call]:**
  - `Vacation Leave` (`VL`, 15 days/year, Paid)
  - `Sick Leave` (`SL`, 10 days/year, Paid)
  - `Emergency Leave` (`EL`, 5 days/year, Paid)
  - `Unpaid Leave` (`UL`, 0 = unlimited/untracked cap, Unpaid)
- **Leave Balance Calculation & Adjustments [My call]:**
  - One `LeaveBalance` row per `(userId, leaveTypeId, year)` initialized on user/type creation and lazily ensured for new calendar years.
  - Available balance for filing = `allocatedDays - usedDays - pendingDaysForSameTypeAndYear` (prevents submitting two overlapping/back-to-back pending requests that exceed total balance).
  - **Per-employee adjustments:** Super Admins (all users) and Admins (Employees only) can adjust an employee's current-year `allocatedDays` from the employee detail drawer (e.g., for mid-year hires or tenure adjustments), validated so `allocatedDays >= usedDays + pendingDays`, and logged to `AuditLog`.
  - **Editing `LeaveType.annualAllowance` in Settings:** Applies only to newly created employees and future calendar years; it does **not** retroactively overwrite existing current-year `LeaveBalance` rows (preventing accidental clobbering of manual adjustments). Settings UI states this clearly.
- **Working-Day Count Rule [My call]:**
  - **Full-day requests only in v1** (single-day or multi-day date range; no half-day splits) so approved leaves cleanly cover the entire `workDate` and block clock-in without shift-splitting ambiguity.
  - **Single calendar year per request:** Requests cannot span across two calendar years (e.g., Dec 30 – Jan 2); validation prompts the user to file separate requests per year so balance accounting stays single-year and atomic.
  - For each date in `[startDate..endDate]`: if the employee has a `Schedule` row on that date, count it iff `!isRestDay`; if no `Schedule` row exists yet for that future date, count it iff the weekday is in `CompanySettings.defaultWorkDays` (default Mon–Fri). Show the live calculated `daysCount` in the filing dialog before submitting.
- **Validation & Lifecycle:**
  - Reject filing if `endDate < startDate`, `daysCount === 0`, dates overlap an existing `PENDING` or `APPROVED` leave of that user, or `daysCount > availableBalance` (for paid capped leave types).
  - **Self-approval prevention:** Admins cannot approve or reject their own leave requests (routed to Super Admin). Employees cannot approve anything.
  - **Approval (atomic DB transaction):** Verifies balance is still sufficient, sets `status = "APPROVED"`, `reviewedById`, `reviewedAt`, optional `reviewNote`, increments `LeaveBalance.usedDays`, and writes an `AuditLog` entry. If the approved leave spans a past/today date where the user has NOT clocked in, clock-in for those dates is automatically blocked as `On Approved Leave`. (If the user already clocked in on one of those dates, block approval or warn clearly — **[My call]:** block filing/approving leave on a date that already has an `AttendanceRecord` so attendance and leave never conflict.)
  - **Rejection:** Requires a non-empty `reviewNote` (reason). Leaves balance untouched and logs to `AuditLog`.
  - **Cancellation:** Requester can cancel their own `PENDING` request. Super Admin / Admin (within role scope) can revoke a future `APPROVED` request, restoring `LeaveBalance.usedDays` atomically **[My call]**.

### 5.7 Data Model Summary (Prisma)
- `CompanySettings`: `id` (singleton `"default"`), `companyName`, `brandColor`, `timezone`, `lateGraceMinutes` (default `0`), `undertimeCutoffOffsetMinutes` (default `0`), `defaultWorkDays` (JSON/CSV string e.g. `"1,2,3,4,5"`), `updatedAt`
- `Department`: `id`, `name` (unique), `description`, `isActive`, `createdAt`
- `User`: `id`, `employeeCode` (unique), `name`, `email` (unique), `passwordHash`, `role` (`"SUPER_ADMIN" | "ADMIN" | "EMPLOYEE"`), `jobTitle`, `departmentId`, `hireDate`, `isActive`, `createdAt`, `updatedAt`
- `Session`: `id`, `tokenHash` (unique), `userId`, `expiresAt`, `createdAt`
- `ShiftTemplate`: `id`, `name`, `startTime` (`"HH:mm"`), `endTime` (`"HH:mm"`), `color`, `isActive`
- `Schedule`: `id`, `userId`, `workDate` (`"YYYY-MM-DD"`), `startTime`, `endTime`, `isOvernight`, `isRestDay`, `notes`, `createdById`, `createdAt`, `updatedAt` — unique `(userId, workDate)`
- `AttendanceRecord`: `id`, `userId`, `scheduleId` (nullable if schedule deleted later), `workDate`, `scheduledStartAt`, `scheduledEndAt`, `clockInAt`, `clockOutAt`, `isLate`, `lateMinutes`, `isUndertime`, `undertimeMinutes`, `undertimeReason`, `workedMinutes`, `status` (`"CLOCKED_IN" | "COMPLETED" | "MISSED_CLOCK_OUT"`), `adjustedById`, `adjustmentReason`, `createdAt`, `updatedAt` — unique `(userId, workDate)`
- `LeaveType`: `id`, `name` (unique), `code` (unique), `annualAllowance` (Float), `isPaid`, `isActive`
- `LeaveBalance`: `id`, `userId`, `leaveTypeId`, `year`, `allocatedDays` (Float), `usedDays` (Float) — unique `(userId, leaveTypeId, year)`
- `LeaveRequest`: `id`, `userId`, `leaveTypeId`, `startDate` (`"YYYY-MM-DD"`), `endDate` (`"YYYY-MM-DD"`), `daysCount` (Float), `reason`, `status` (`"PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"`), `reviewedById`, `reviewedAt`, `reviewNote`, `createdAt`, `updatedAt`
- `AuditLog`: `id`, `actorId`, `action`, `entityType`, `entityId`, `summary`, `metadata`, `createdAt`

### 5.8 Schedule-Joined Attendance Views & DTR CSV Export [My call]
- **Schedule-Joined DTR Semantics:** Both **Live Today's Attendance** (Admin/Super Admin dashboard) and the **`Attendance` / DTR screen + CSV export** merge `Schedule` (non-rest days), `AttendanceRecord`, and `APPROVED` `LeaveRequest` rows per `(userId, workDate)` so HR gets a complete Daily Time Record rather than only clocked-in rows.
  - Derived row display statuses:
    - `CLOCKED_IN` / `COMPLETED` / `MISSED_CLOCK_OUT` (from `AttendanceRecord`, with independent `Late` and `Undertime` badges)
    - `ON_LEAVE` (covered by an `APPROVED` leave on that `workDate`)
    - `NOT_CLOCKED_IN` (scheduled for today or a future date within filter, shift not yet ended, no clock-in)
    - `ABSENT` (scheduled non-rest date whose `scheduledEndAt` has already passed with no `AttendanceRecord` and no `APPROVED` leave)
  - Date range filters on the `Attendance` screen default to the current pay period / 14 days (or current month) and enforce a **90-day maximum window** per query/export so merged DTR queries stay fast and cleanly paginated.
- **CSV Export:** Respects active date range, department, employee, and status filters (Employees export only their own rows; Admins/Super Admins export filtered team rows).
  - Columns: `Employee Code, Employee Name, Department, Work Date, Shift Start, Shift End, Clock In, Clock Out, Status, Late (mins), Undertime (mins), Undertime Reason, Worked (mins)`.
  - Properly escapes CSV formula injection characters (`=`, `+`, `-`, `@`) and quotes.

---

## 6. What's Left to the Builder

The builder is free to choose the cleanest implementation details for:
- Next.js project layout (`src/app`, `src/lib`, `src/components`), Tailwind CSS version/tokens, icon set (`lucide-react`), and Zod validation schemas.
- Prisma version & SQLite driver setup compatible with Node v24 on Windows (verified during implementation planning).
- Visual polish details: typography, subtle transitions, loading skeletons, empty states, toast notifications, and responsive drawer layout—while preserving the calm, uncluttered SaaS aesthetic and the Clock-In-First dashboard hierarchy.
- Seed script specifics (realistic names, departments, 2-week plotted schedules including a `9:00 AM–6:00 PM` shift today for demo accounts, sample historical On-Time / Late / Undertime attendance logs, and sample Pending / Approved / Rejected leaves) plus `README.md` with setup, demo credentials, and PostgreSQL switch instructions for template buyers.
- Automated test coverage strategy (unit tests for late/undertime/overnight/leave-day math + API/RBAC integration tests + browser/E2E verification of login → clock-in → undertime modal → leave approval).
