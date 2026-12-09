# Company HRIS Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a sellable, white-label, full-stack company HRIS template with Super Admin / Admin / Employee RBAC, Clock-In-First post-login experience, schedule plotting, server-enforced tardiness & undertime confirmation modal, full-day leave management with balances, schedule-joined DTR & CSV export, and an env-gated Demo Clock Simulator.

**Architecture:** Single Next.js App Router (TypeScript) full-stack application with Prisma ORM backed by local SQLite (`dev.db`) using Postgres-portable string enums, Node `crypto.scrypt` password hashing, DB-backed HTTP-only sessions, and pure domain services (`src/lib/*`) shared by API routes and Server Components. All timestamps, late/undertime rules, schedule-joined DTR merges, and leave balance transitions execute server-side in the company's configured IANA timezone.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS 4, Prisma 6 (`prisma@^6.16.0`, `@prisma/client@^6.16.0`), SQLite (PostgreSQL-ready), Zod 3, Lucide React, Vitest 3, `tsx`.

**Spec:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template\docs\superpowers\specs\2026-12-10-hris-template-design.md`

---

## Global Constraints

- Target directory: `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template` (standalone Git repo).
- Runtime: Windows, Node.js `v24.18.0`, `npm.cmd` `11.16.0` (never invoke PowerShell `npm.ps1` directly; use `npm.cmd` / `npx.cmd`), Git `2.55.0`.
- Zero external DB daemon locally; SQLite out of the box with Prisma `String` columns (validated by Zod) for identical SQLite/PostgreSQL schema compatibility.
- Zero native C++ password hashing dependencies: use Node built-in `crypto.scrypt` + `crypto.timingSafeEqual`.
- Server-authoritative RBAC, timestamps, late/undertime math, and atomic leave-balance updates on every endpoint.
- Post-login landing rule: every role redirects to `/dashboard` where the **Clock In / Clock Out** hero card is the first, top-most element shown.
- Exact attendance defaults: `timezone = "Asia/Manila"`, `lateGraceMinutes = 0` (`9:01 AM` on `9:00 AM–6:00 PM` shift = Late `1 min`; `9:00:59 AM` = On Time), `undertimeCutoffOffsetMinutes = 0` (`5:59 PM` triggers undertime modal; `6:00 PM` is on-time; setting `+1` shifts cutoff to `6:01 PM`).
- Sidebar cap: max 4 nav items (Employee), 5 (Admin), 6 (Super Admin).
- `DEMO_MODE=true` enables Demo Quick-Login cards and Demo Clock Simulator; `DEMO_MODE=false` hides both and enforces live server time.
- Full-day leave requests only, single calendar year per request; DTR/export date range capped at 90 days.

---

## Review Focus

1. **Duplicate/concurrent requests on Clock In, Clock Out, and Leave Approval:** Rapid double-submits must never create duplicate `AttendanceRecord` rows or deduct `LeaveBalance.usedDays` twice (enforced by unique `(userId, workDate)` and conditional `status: "PENDING"` atomic update inside `prisma.$transaction`). *(Pinned in Task 3 & Task 5 tests.)*
2. **Overnight shift (`22:00–06:00`) late clock-in after midnight (e.g., `00:15 AM` next calendar day):** Must resolve to yesterday's overnight `Schedule` (`isLate: true, lateMinutes: 135`) rather than reporting "No shift plotted" or binding to today's date. *(Pinned in Task 3 tests.)*
3. **Deactivated user holding a valid session cookie:** Immediately after an Admin/Super Admin deactivates a user, existing sessions are deleted and any in-flight/subsequent request with the old cookie receives `401 Unauthorized`. *(Pinned in Task 2 & Task 6 tests.)*
4. **CSV formula injection via user-supplied text (`undertimeReason`, employee names):** Values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` must be safely neutralized with a leading `'` before CSV quoting. *(Pinned in Task 3 tests.)*
5. **Demo Clock spoofing when `DEMO_MODE=false`:** Forged `hris_demo_time` cookies must be ignored (live `new Date()` always used) and `/api/demo/clock` must return `404`. *(Pinned in Task 2 tests.)*

---

## File Structure

```text
C:\Users\Kevin\.gemini\antigravity\scratch\hris-template\
├── package.json, tsconfig.json, next.config.ts, postcss.config.mjs, vitest.config.ts
├── .env.example, .env, .gitignore, README.md
├── prisma/
│   ├── schema.prisma                   # 11 models (SQLite + Postgres portable)
│   └── seed.ts                         # Idempotent realistic seed (3 roles, 9 users, 2 weeks shifts, logs, leaves)
├── src/
│   ├── lib/
│   │   ├── constants.ts                # Role/status unions, Zod enums, default values
│   │   ├── db.ts                       # Hot-reload-safe PrismaClient singleton
│   │   ├── password.ts                 # scrypt hash/verify
│   │   ├── time.ts                     # Pure IANA timezone & shift window utilities
│   │   ├── demo-clock.ts               # HMAC-signed demo clock cookie + DEMO_MODE guard
│   │   ├── auth.ts                     # DB session lifecycle + getCurrentUser/requireAuth/requireRole
│   │   ├── rbac.ts                     # Pure permission predicates for all 3 roles
│   │   ├── audit.ts                    # AuditLog writer
│   │   ├── attendance-engine.ts        # Late/undertime math, shift resolution, merged DTR, CSV export
│   │   ├── schedule-service.ts         # Single upsert, bulk plot, weekly grid query
│   │   ├── leave-service.ts            # Working-day calc, filing, atomic approve/reject/cancel/revoke, balance adj
│   │   └── http.ts                     # Shared API JSON error helper & Zod parse helper
│   ├── components/
│   │   ├── ui/                         # Button, Badge, Card, Modal, ToastProvider, EmptyState, StatusBadge
│   │   ├── layout/                     # AppShell (role sidebar + topbar + password modal), DemoClockBar
│   │   ├── dashboard/                  # ClockHeroCard, UndertimeModal, TeamPulseSection
│   │   ├── schedules/                  # WeeklyScheduleGrid, PlotShiftModal, BulkPlotModal, ShiftTemplatesDrawer
│   │   ├── attendance/                 # AttendanceTable, ManualCorrectionModal
│   │   ├── leaves/                     # LeaveBalanceStrip, FileLeaveModal, LeaveReviewModal
│   │   └── people/                     # UserFormModal, EmployeeDetailDrawer
│   └── app/
│       ├── layout.tsx, globals.css, page.tsx
│       ├── login/page.tsx
│       ├── (app)/
│       │   ├── layout.tsx              # Auth guard + AppShell wrapper
│       │   ├── dashboard/page.tsx      # Clock-In-First landing page
│       │   ├── schedules/page.tsx      # Weekly grid (Admin/SA) or My Schedule (Employee)
│       │   ├── attendance/page.tsx     # Schedule-joined DTR + CSV + corrections
│       │   ├── leaves/page.tsx         # Balances + File Leave + Approval Queue
│       │   ├── people/page.tsx         # Employee/Admin directory + detail drawer
│       │   └── settings/page.tsx       # Super Admin 4-tab Settings
│       └── api/
│           ├── auth/{login,logout,me,password}/route.ts
│           ├── demo/clock/route.ts
│           ├── attendance/{today,clock-in,clock-out,export,route,[id]/route}.ts
│           ├── shift-templates/{route,[id]/route}.ts
│           ├── schedules/{route,bulk/route,[id]/route}.ts
│           ├── leaves/{route,preview/route,[id]/review/route,[id]/cancel/route}.ts
│           ├── users/{route,[id]/route,[id]/leave-balances/route}.ts
│           ├── departments/{route,[id]/route}.ts
│           ├── leave-types/{route,[id]/route}.ts
│           ├── settings/route.ts
│           └── audit-logs/route.ts
└── tests/
    ├── helpers/test-db.ts              # Isolated SQLite test DB setup & reset helper
    ├── db-seed.test.ts
    ├── time-and-auth.test.ts
    ├── attendance-engine.test.ts
    ├── schedule-service.test.ts
    ├── leave-service.test.ts
    └── people-and-settings.test.ts
```

---

### Task 1: Project Scaffolding, Prisma Schema, DB Client & Seed Data

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.env.example`, `.env`, `.gitignore`
- Create: `prisma/schema.prisma`, `prisma/seed.ts`
- Create: `src/lib/constants.ts`, `src/lib/db.ts`, `src/lib/password.ts`, `src/lib/http.ts`
- Create: `src/app/globals.css`, `src/app/layout.tsx`
- Create: `tests/helpers/test-db.ts`, `tests/db-seed.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/constants.ts`: `ROLES = ["SUPER_ADMIN", "ADMIN", "EMPLOYEE"] as const`, `Role`, `ATTENDANCE_STATUSES = ["CLOCKED_IN", "COMPLETED", "MISSED_CLOCK_OUT"] as const`, `DTR_DISPLAY_STATUSES = ["CLOCKED_IN", "COMPLETED", "MISSED_CLOCK_OUT", "ON_LEAVE", "NOT_CLOCKED_IN", "ABSENT"] as const`, `LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const`, `DEFAULT_COMPANY_SETTINGS` (`companyName: "WorkPulse HRIS"`, `brandColor: "#4F46E5"`, `timezone: "Asia/Manila"`, `lateGraceMinutes: 0`, `undertimeCutoffOffsetMinutes: 0`, `defaultWorkDays: "1,2,3,4,5"`).
  - `src/lib/db.ts`: `export const prisma: PrismaClient`, `export function createPrismaClient(databaseUrl?: string): PrismaClient`.
  - `src/lib/password.ts`: `export async function hashPassword(plain: string): Promise<string>`, `export async function verifyPassword(plain: string, stored: string): Promise<boolean>`.
  - `src/lib/http.ts`: `export class AppError extends Error { status: number; code: string; details?: unknown }`, `export function handleApiError(err: unknown): NextResponse`.
  - `prisma/seed.ts`: `export async function seedDatabase(client: PrismaClient, referenceDate?: Date): Promise<void>`.
  - `tests/helpers/test-db.ts`: `export async function createTestDb(): Promise<{ prisma: PrismaClient; dbPath: string; cleanup: () => Promise<void> }>` (runs `prisma db push --skip-generate` once onto a cached empty template DB or copies it per test file so every test suite gets a fresh isolated SQLite file in milliseconds).

- [ ] **Step 1: Initialize Git repo, config files, and install dependencies**
  - Run `git init` in `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`.
  - Write `package.json` with scripts (`dev`, `build`, `start`, `lint`, `test`: `vitest run`, `db:push`: `prisma db push`, `db:seed`: `tsx prisma/seed.ts`, `db:reset`: `prisma db push --force-reset && tsx prisma/seed.ts`) and pinned deps (`next@^15.3.0`, `react@^19.0.0`, `react-dom@^19.0.0`, `prisma@^6.16.0`, `@prisma/client@^6.16.0`, `zod@^3.24.0`, `lucide-react@^0.500.0`, `tailwindcss@^4.0.0`, `@tailwindcss/postcss@^4.0.0`, `typescript@^5.8.0`, `@types/node@^22.0.0`, `@types/react@^19.0.0`, `@types/react-dom@^19.0.0`, `vitest@^3.1.0`, `tsx@^4.19.0`).
  - Write `tsconfig.json` (with `@/*` -> `./src/*`), `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts` (alias `@` -> `src`, Node env, single-fork or isolated test DB per file), `.env.example` and `.env` (`DATABASE_URL="file:./dev.db"`, `SESSION_SECRET="dev-hris-session-secret-change-in-production-32chars"`, `DEMO_MODE="true"`), `.gitignore`, `src/app/globals.css`, and `src/app/layout.tsx`.
  - Run `npm.cmd install`. Expected: exits 0 with `node_modules` installed.

- [ ] **Step 2: Write `prisma/schema.prisma` with all 11 models and generate client**
  - Include `CompanySettings`, `Department`, `User`, `Session`, `ShiftTemplate`, `Schedule` (`@@unique([userId, workDate])`), `AttendanceRecord` (`@@unique([userId, workDate])`), `LeaveType`, `LeaveBalance` (`@@unique([userId, leaveTypeId, year])`), `LeaveRequest`, `AuditLog` matching Spec Section 5.7 exactly (no `isHalfDay` column).
  - Run `npx.cmd prisma generate` and `npx.cmd prisma db push`. Expected: generates client and creates `prisma/dev.db` cleanly.

- [ ] **Step 3: Write failing test `tests/db-seed.test.ts` and `tests/helpers/test-db.ts`**
  ```ts
  // tests/db-seed.test.ts assertions:
  // 1. hashPassword("Secret123!") produces salted scrypt string != plaintext; verifyPassword returns true for match, false for mismatch.
  // 2. seedDatabase(db) creates singleton CompanySettings ("Asia/Manila", lateGraceMinutes: 0, undertimeCutoffOffsetMinutes: 0), 4 Departments, 4 ShiftTemplates, 4 LeaveTypes (VL 15, SL 10, EL 5, UL 0), 9 Users (1 SUPER_ADMIN, 2 ADMIN, 6 EMPLOYEE), demo logins ("superadmin@company.com", "admin@company.com", "employee@company.com") all verify against "Password123!", today's 09:00-18:00 schedule exists for demo accounts, sample historical On-Time/Late/Undertime/MISSED_CLOCK_OUT records and PENDING/APPROVED/REJECTED leaves exist.
  // 3. Running seedDatabase(db) a second time is idempotent (identical user/department/schedule/leave counts).
  ```

- [ ] **Step 4: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/db-seed.test.ts`
  - Expected: FAIL because `src/lib/password.ts` and `prisma/seed.ts` do not exist yet.

- [ ] **Step 5: Implement `src/lib/constants.ts`, `src/lib/db.ts`, `src/lib/password.ts`, `src/lib/http.ts`, and `prisma/seed.ts`**
  - `hashPassword` uses 16-byte `crypto.randomBytes(16).toString("hex")` + `crypto.scrypt` (`64` keylen) stored as `${salt}:${derivedHex}`; `verifyPassword` uses `crypto.timingSafeEqual`.
  - `seedDatabase(client, referenceDate = new Date())` uses upserts / existence checks so re-running is completely idempotent, and seeds demo accounts (`superadmin@company.com`, `admin@company.com`, `employee@company.com`, password `Password123!`) plus 6 colleagues with 2 weeks of schedules (including today `09:00–18:00` so buyers can immediately test Clock In) and realistic past attendance + leaves.
  - Run `npm.cmd run db:seed` against `prisma/dev.db`.

- [ ] **Step 6: Run test to verify it passes and commit**
  - Run: `npx.cmd vitest run tests/db-seed.test.ts`
  - Expected: PASS (all assertions green).
  - Commit: `git add -A && git commit -m "feat: scaffold Next.js app, Prisma schema, and idempotent HRIS seed"`

---

### Task 2: Timezone, Demo Clock, Session Auth & RBAC Foundation

**Files:**
- Create: `src/lib/time.ts`, `src/lib/demo-clock.ts`, `src/lib/auth.ts`, `src/lib/rbac.ts`, `src/lib/audit.ts`
- Create: `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/password/route.ts`
- Create: `src/app/api/demo/clock/route.ts`
- Test: `tests/time-and-auth.test.ts`

**Interfaces:**
- Consumes: `prisma`, `Role`, `hashPassword`, `verifyPassword`, `AppError`, `handleApiError` (Task 1).
- Produces:
  - `src/lib/time.ts`:
    - `isValidTimeZone(tz: string): boolean`
    - `getWorkDateInTz(date: Date, timeZone: string): string`
    - `getWeekdayInTz(workDate: string): number` (ISO weekday `1=Mon..7=Sun`)
    - `addDaysToWorkDate(workDate: string, deltaDays: number): string`
    - `enumerateWorkDates(startDate: string, endDate: string): string[]`
    - `zonedDateTimeToUtc(workDate: string, hhmm: string, timeZone: string): Date`
    - `floorToMinute(date: Date): Date`
    - `computeShiftWindow(workDate: string, startTime: string, endTime: string, timeZone: string): { scheduledStartAt: Date; scheduledEndAt: Date; isOvernight: boolean }`
    - `formatTimeInTz(date: Date, timeZone: string): string`
  - `src/lib/demo-clock.ts`:
    - `DEMO_CLOCK_COOKIE = "hris_demo_time"`
    - `isDemoMode(): boolean`
    - `signDemoTimestamp(iso: string): string`
    - `parseDemoClockCookie(raw: string | undefined): Date | null`
    - `getEffectiveNow(): Promise<{ now: Date; isSimulated: boolean }>`
  - `src/lib/auth.ts`:
    - `SESSION_COOKIE = "hris_session"`
    - `export type SessionUser = { id: string; employeeCode: string; name: string; email: string; role: Role; jobTitle: string; departmentId: string | null; departmentName: string | null; isActive: boolean }`
    - `createSession(userId: string, db?: PrismaClient): Promise<{ rawToken: string; expiresAt: Date }>`
    - `getSessionUserByToken(rawToken: string | undefined, db?: PrismaClient): Promise<SessionUser | null>`
    - `destroySessionByToken(rawToken: string | undefined, db?: PrismaClient): Promise<void>`
    - `destroyAllUserSessions(userId: string, db?: PrismaClient): Promise<void>`
    - `getCurrentUser(): Promise<SessionUser | null>`
    - `requireAuth(): Promise<SessionUser>`
    - `requireRole(roles: Role[]): Promise<SessionUser>`
  - `src/lib/rbac.ts`:
    - `canManageUser(actor: SessionUser, targetRole: Role, targetId?: string): boolean`
    - `canPlotScheduleFor(actor: SessionUser, targetRole: Role): boolean`
    - `canCorrectAttendanceFor(actor: SessionUser, target: { id: string; role: Role }): boolean`
    - `canReviewLeaveFor(actor: SessionUser, target: { id: string; role: Role }, activeSuperAdminCount: number): boolean`
    - `canAdjustLeaveBalanceFor(actor: SessionUser, target: { id: string; role: Role }): boolean`
  - `src/lib/audit.ts`:
    - `recordAuditLog(input: { actorId: string; action: string; entityType: string; entityId: string; summary: string; metadata?: Record<string, unknown> }, db?: PrismaClient | Prisma.TransactionClient): Promise<void>`

- [ ] **Step 1: Write failing test `tests/time-and-auth.test.ts`**
  ```ts
  // tests/time-and-auth.test.ts assertions:
  // 1. zonedDateTimeToUtc("2026-12-10", "09:00", "Asia/Manila") === 2026-12-10T01:00:00.000Z; getWorkDateInTz matches back to "2026-12-10".
  // 2. computeShiftWindow("2026-12-10", "22:00", "06:00", "Asia/Manila") sets isOvernight = true and scheduledEndAt = 2026-12-10T22:00:00.000Z (06:00 Manila on Dec 11).
  // 3. [Review Focus #5] When DEMO_MODE="false", parseDemoClockCookie returns null even for a valid signed cookie, and getEffectiveNow returns isSimulated: false with real wall-clock time; tampered cookie returns null even when DEMO_MODE="true".
  // 4. [Review Focus #3] createSession + getSessionUserByToken returns active user; once user.isActive is set false (or destroyAllUserSessions called), getSessionUserByToken immediately returns null.
  // 5. RBAC matrix tests: Admin can manage/plot/correct/review EMPLOYEE, cannot manage/plot/correct/review ADMIN or SUPER_ADMIN, cannot self-approve own leave; SUPER_ADMIN can approve ADMIN & EMPLOYEE leave, cannot self-approve own leave when activeSuperAdminCount > 1, CAN self-approve when activeSuperAdminCount === 1.
  ```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/time-and-auth.test.ts`
  - Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement `src/lib/time.ts`, `src/lib/demo-clock.ts`, `src/lib/auth.ts`, `src/lib/rbac.ts`, and `src/lib/audit.ts`**
  - In `zonedDateTimeToUtc`, iteratively resolve the IANA timezone offset using `Intl.DateTimeFormat(..., { timeZone, hourCycle: "h23", ... })` (two-pass convergence so DST transitions resolve accurately without extra libraries).
  - Sign `hris_demo_time` with HMAC-SHA256 using `SESSION_SECRET`; strictly reject when `process.env.DEMO_MODE !== "true"`.
  - Hash session tokens with SHA-256 before storing/querying `Session.tokenHash`.

- [ ] **Step 4: Implement Auth & Demo Clock API routes**
  - `POST /api/auth/login`: validates email/password (or `demoEmail` only when `DEMO_MODE=true`), rejects inactive users (`403`), sets `HttpOnly`, `SameSite=Lax`, `Path=/` cookie.
  - `POST /api/auth/logout`: destroys DB session and clears cookie.
  - `GET /api/auth/me`: returns `{ user, demoMode }` (`401` if unauthenticated).
  - `PATCH /api/auth/password`: verifies `currentPassword`, validates new password (>= 8 chars), updates `passwordHash`.
  - `/api/demo/clock`: returns `404` if `!isDemoMode()`; `GET` returns `{ now, isSimulated }`, `POST` validates ISO datetime (or preset `hh:mm` in company timezone) and sets signed `hris_demo_time` cookie (requires auth), `DELETE` clears cookie.

- [ ] **Step 5: Run tests and commit**
  - Run: `npx.cmd vitest run tests/time-and-auth.test.ts`
  - Expected: PASS.
  - Commit: `git add -A && git commit -m "feat: add timezone engine, DB session auth, RBAC, and demo clock"`

---

### Task 3: Attendance Engine & Clock-In / Clock-Out / Correction APIs

**Files:**
- Create: `src/lib/attendance-engine.ts`
- Create: `src/app/api/attendance/today/route.ts`, `src/app/api/attendance/clock-in/route.ts`, `src/app/api/attendance/clock-out/route.ts`
- Create: `src/app/api/attendance/route.ts`, `src/app/api/attendance/[id]/route.ts`, `src/app/api/attendance/export/route.ts`
- Test: `tests/attendance-engine.test.ts`

**Interfaces:**
- Consumes: `prisma`, `time.ts`, `auth.ts`, `rbac.ts`, `demo-clock.ts`, `audit.ts`, `AppError` (Tasks 1–2).
- Produces:
  - `src/lib/attendance-engine.ts`:
    - `calculateLate(clockInAt: Date, scheduledStartAt: Date, graceMinutes: number): { isLate: boolean; lateMinutes: number }`
    - `calculateUndertime(clockOutAt: Date, scheduledEndAt: Date, cutoffOffsetMinutes: number): { isUndertime: boolean; undertimeMinutes: number }`
    - `calculateWorkedMinutes(clockInAt: Date, clockOutAt: Date): number`
    - `getTodayAttendanceState(userId: string, effectiveNow: Date, db?: PrismaClient): Promise<TodayAttendanceState>`
    - `performClockIn(userId: string, effectiveNow: Date, db?: PrismaClient): Promise<AttendanceRecord>`
    - `performClockOut(userId: string, effectiveNow: Date, options: { confirmUndertime?: boolean; undertimeReason?: string }, db?: PrismaClient): Promise<{ status: "OK"; record: AttendanceRecord } | { status: "REQUIRES_UNDERTIME_CONFIRMATION"; undertimeMinutes: number; scheduledEndAt: Date; serverTime: Date }>`
    - `createManualAttendance(actor: SessionUser, input: ManualCreateInput, db?: PrismaClient): Promise<AttendanceRecord>`
    - `updateManualAttendance(actor: SessionUser, recordId: string, input: ManualEditInput, db?: PrismaClient): Promise<AttendanceRecord>`
    - `getMergedDtrRows(params: DtrQueryParams, db?: PrismaClient): Promise<{ rows: DtrRow[]; total: number }>`
    - `serializeDtrCsv(rows: DtrRow[], timeZone: string): string`

- [ ] **Step 1: Write failing test `tests/attendance-engine.test.ts`**
  ```ts
  // tests/attendance-engine.test.ts assertions:
  // 1. Late math: 09:00:59 AM on 09:00 shift (grace 0) -> { isLate: false, lateMinutes: 0 }; 09:01:00 AM -> { isLate: true, lateMinutes: 1 }; 09:15:30 AM (grace 5) -> { isLate: true, lateMinutes: 15 }; 09:05:59 AM (grace 5) -> { isLate: false, lateMinutes: 0 }.
  // 2. Undertime math: 17:59:59 on 18:00 shift (offset 0) -> { isUndertime: true, undertimeMinutes: 1 }; 18:00:00 (offset 0) -> { isUndertime: false, undertimeMinutes: 0 }; 18:00:59 (offset +1) -> { isUndertime: true, undertimeMinutes: 1 }; 18:01:00 (offset +1) -> { isUndertime: false, undertimeMinutes: 0 }.
  // 3. Clock-out gate: performClockOut at 17:30 without confirmUndertime returns status "REQUIRES_UNDERTIME_CONFIRMATION" with undertimeMinutes: 30 and leaves record CLOCKED_IN; repeating with { confirmUndertime: true, undertimeReason: "Doctor visit" } completes record with isUndertime: true, undertimeMinutes: 30, undertimeReason: "Doctor visit".
  // 4. [Review Focus #1] Concurrent Promise.all([performClockIn, performClockIn]) produces exactly 1 AttendanceRecord and rejects the duplicate with 409.
  // 5. [Review Focus #2] Overnight 22:00-06:00 shift on 2026-12-10: clock-in at 00:15 AM on 2026-12-11 resolves to workDate "2026-12-10" with isLate: true, lateMinutes: 135; clock-out at 05:30 AM requires undertime confirmation (30m).
  // 6. Stale shift auto-close: an open CLOCKED_IN record whose scheduledEndAt was >12h ago transitions to MISSED_CLOCK_OUT when getTodayAttendanceState runs, unblocking today's clock-in.
  // 7. Blocked states: APPROVED leave blocks clock-in (409); Rest Day / unscheduled blocks clock-in (409); >2h early blocks clock-in (400); after scheduledEndAt blocks clock-in (400).
  // 8. Manual corrections: Admin can create/edit Employee record with required reason (strictly recalculates isLate/isUndertime/workedMinutes + writes AuditLog); Admin cannot edit own or Super Admin record (403); cannot create manual record on APPROVED leave date (409).
  // 9. Schedule-joined DTR: getMergedDtrRows includes ON_LEAVE, NOT_CLOCKED_IN, ABSENT alongside CLOCKED_IN/COMPLETED/MISSED_CLOCK_OUT; rejects range > 90 days (400).
  // 10. [Review Focus #4] serializeDtrCsv escapes leading =, +, -, @ in employee names and undertimeReason with leading single quote inside quoted CSV cells.
  ```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/attendance-engine.test.ts`
  - Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement `src/lib/attendance-engine.ts`**
  - Follow Spec Sections 5.5 and 5.8 verbatim. Use `Prisma.PrismaClientKnownRequestError` (`P2002`) catch inside `performClockIn` to map race-condition duplicate clock-ins cleanly to `AppError(409, "ALREADY_CLOCKED_IN")`.

- [ ] **Step 4: Implement Attendance API routes**
  - `GET /api/attendance/today`: returns `{ effectiveNow, isSimulated, settings, todayState, employeeSummary, teamPulse?, todayTeamRows? }` (role-scoped).
  - `POST /api/attendance/clock-in`: calls `performClockIn(user.id, effectiveNow)`.
  - `POST /api/attendance/clock-out`: parses `{ confirmUndertime?, undertimeReason? }`; returns HTTP `409` JSON `{ requiresUndertimeConfirmation: true, undertimeMinutes, scheduledEndAt, serverTime }` when early and unconfirmed; HTTP `200` on completion.
  - `GET /api/attendance`: calls `getMergedDtrRows` with role scoping (Employee restricted to `userId = actor.id`), filters (`startDate`, `endDate`, `departmentId`, `userId`, `status`, `search`, `page`, `pageSize`), enforces 90-day max span.
  - `POST /api/attendance`: calls `createManualAttendance` (Admin for Employee, Super Admin for all).
  - `PATCH /api/attendance/[id]`: calls `updateManualAttendance`.
  - `GET /api/attendance/export`: streams `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="dtr-export.csv"`.

- [ ] **Step 5: Run tests and commit**
  - Run: `npx.cmd vitest run tests/attendance-engine.test.ts`
  - Expected: PASS.
  - Commit: `git add -A && git commit -m "feat: implement attendance engine, undertime modal API, and schedule-joined DTR"`

---

### Task 4: Schedule Plotting & Shift Template APIs

**Files:**
- Create: `src/lib/schedule-service.ts`
- Create: `src/app/api/shift-templates/route.ts`, `src/app/api/shift-templates/[id]/route.ts`
- Create: `src/app/api/schedules/route.ts`, `src/app/api/schedules/bulk/route.ts`, `src/app/api/schedules/[id]/route.ts`
- Test: `tests/schedule-service.test.ts`

**Interfaces:**
- Consumes: `prisma`, `time.ts`, `auth.ts`, `rbac.ts`, `audit.ts`, `AppError` (Tasks 1–2).
- Produces:
  - `src/lib/schedule-service.ts`:
    - `HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/`
    - `getWeeklyScheduleGrid(actor: SessionUser, params: { weekStart: string; departmentId?: string; search?: string }, db?: PrismaClient)`
    - `upsertSchedule(actor: SessionUser, input: UpsertScheduleInput, db?: PrismaClient): Promise<{ schedule: Schedule; warningExistingAttendance: boolean }>`
    - `bulkPlotSchedules(actor: SessionUser, input: BulkPlotInput, db?: PrismaClient): Promise<{ createdCount: number; updatedCount: number; skippedCount: number }>`
    - `deleteSchedule(actor: SessionUser, scheduleId: string, db?: PrismaClient): Promise<void>`

- [ ] **Step 1: Write failing test `tests/schedule-service.test.ts`**
  ```ts
  // tests/schedule-service.test.ts assertions:
  // 1. upsertSchedule creates 09:00-18:00 shift (isOvernight: false) and 22:00-06:00 shift (isOvernight: true).
  // 2. Editing a schedule on a workDate that already has an AttendanceRecord returns warningExistingAttendance: true AND does NOT modify the AttendanceRecord's scheduledStartAt/scheduledEndAt snapshots.
  // 3. bulkPlotSchedules across 14 days for weekdays [1,2,3,4,5] with skipApprovedLeaves: true skips dates covered by APPROVED leaves and respects skipExisting: true; rejects ranges > 90 days.
  // 4. RBAC: Admin can plot schedules for EMPLOYEE; Admin plotting for ADMIN or SUPER_ADMIN throws 403; Employee attempting to plot throws 403.
  ```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/schedule-service.test.ts`
  - Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement `src/lib/schedule-service.ts` and Shift Template / Schedule API routes**
  - `GET /api/shift-templates` (all auth users), `POST` & `PATCH` & `DELETE` (Admin + Super Admin; soft-archive via `isActive: false`).
  - `GET /api/schedules`: returns `{ weekStart, weekDates, employees, schedulesByUserDate, leavesByUserDate, attendanceByUserDate }` (Employees see only their own row).
  - `POST /api/schedules`: upserts single schedule cell.
  - `POST /api/schedules/bulk`: executes `bulkPlotSchedules` inside a DB transaction and logs an `AuditLog` summary.
  - `DELETE /api/schedules/[id]`: clears a plotted day (sets `AttendanceRecord.scheduleId = null` if any existed, preserving historical snapshot).

- [ ] **Step 4: Run tests and commit**
  - Run: `npx.cmd vitest run tests/schedule-service.test.ts`
  - Expected: PASS.
  - Commit: `git add -A && git commit -m "feat: add weekly schedule plotting, bulk assign, and shift templates"`

---

### Task 5: Leave Management & Balance APIs

**Files:**
- Create: `src/lib/leave-service.ts`
- Create: `src/app/api/leaves/route.ts`, `src/app/api/leaves/preview/route.ts`, `src/app/api/leaves/[id]/review/route.ts`, `src/app/api/leaves/[id]/cancel/route.ts`
- Test: `tests/leave-service.test.ts`

**Interfaces:**
- Consumes: `prisma`, `time.ts`, `auth.ts`, `rbac.ts`, `audit.ts`, `AppError` (Tasks 1–2).
- Produces:
  - `src/lib/leave-service.ts`:
    - `ensureLeaveBalancesForYear(userId: string, year: number, db?: PrismaClient | Prisma.TransactionClient): Promise<void>`
    - `getLeaveBalancesWithPending(userId: string, year: number, db?: PrismaClient): Promise<LeaveBalanceView[]>`
    - `calculateLeaveDays(userId: string, startDate: string, endDate: string, db?: PrismaClient): Promise<{ daysCount: number; countedDates: string[] }>`
    - `fileLeaveRequest(actor: SessionUser, input: { leaveTypeId: string; startDate: string; endDate: string; reason: string }, db?: PrismaClient): Promise<LeaveRequest>`
    - `reviewLeaveRequest(actor: SessionUser, requestId: string, input: { decision: "APPROVED" | "REJECTED"; reviewNote?: string }, db?: PrismaClient): Promise<LeaveRequest>`
    - `cancelOrRevokeLeaveRequest(actor: SessionUser, requestId: string, reason?: string, db?: PrismaClient): Promise<LeaveRequest>`
    - `adjustLeaveBalance(actor: SessionUser, input: { targetUserId: string; leaveTypeId: string; year: number; allocatedDays: number; reason: string }, db?: PrismaClient): Promise<LeaveBalance>`

- [ ] **Step 1: Write failing test `tests/leave-service.test.ts`**
  ```ts
  // tests/leave-service.test.ts assertions:
  // 1. calculateLeaveDays counts plotted non-rest Schedules where present, skips plotted isRestDay: true, and falls back to CompanySettings.defaultWorkDays where unplotted; rejects cross-year span (e.g. "2026-12-30" to "2027-01-02") with 400.
  // 2. fileLeaveRequest rejects overlapping PENDING/APPROVED requests (409), dates with existing AttendanceRecord (409), daysCount === 0 (400), and paid-leave requests exceeding (allocated - used - pending) (400); allows Unpaid Leave (isPaid: false, annualAllowance: 0) without cap.
  // 3. reviewLeaveRequest APPROVE atomically marks APPROVED, increments LeaveBalance.usedDays, and writes AuditLog; REJECT requires non-empty reviewNote (400 if blank) and leaves usedDays unchanged.
  // 4. [Review Focus #1] Concurrent Promise.all([approve, approve]) on same PENDING request succeeds once, rejects the second with 409, and increments usedDays exactly once.
  // 5. RBAC: Admin cannot approve/reject own leave or another Admin's leave (403); Super Admin can approve Admin leave; sole Super Admin fallback permits approval with audit note.
  // 6. Cancellation/Revocation: requester cancels own PENDING leave; Admin revokes future APPROVED Employee leave and atomically restores usedDays; Employee cannot revoke APPROVED leave (403).
  // 7. adjustLeaveBalance rejects allocatedDays < usedDays + pendingDays (400); valid adjustment updates balance and writes AuditLog.
  ```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/leave-service.test.ts`
  - Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement `src/lib/leave-service.ts` and Leave API routes**
  - Inside `reviewLeaveRequest`, perform a conditional `tx.leaveRequest.updateMany({ where: { id: requestId, status: "PENDING" }, data: ... })` check (`count === 1`) inside `prisma.$transaction` so concurrent approvals can never double-deduct `LeaveBalance.usedDays`.
  - `GET /api/leaves`: supports `scope=mine | queue | all`, `status`, `departmentId`, plus returns requester's `balances` and `leaveTypes`.
  - `GET /api/leaves/preview`: query params `startDate`, `endDate`, `leaveTypeId` → returns `{ daysCount, countedDates, availableDays, error? }`.

- [ ] **Step 4: Run tests and commit**
  - Run: `npx.cmd vitest run tests/leave-service.test.ts`
  - Expected: PASS.
  - Commit: `git add -A && git commit -m "feat: implement leave filing, atomic approval workflow, and balance ledger"`

---

### Task 6: People, Departments, Leave Types, Settings & Audit Log APIs

**Files:**
- Create: `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`, `src/app/api/users/[id]/leave-balances/route.ts`
- Create: `src/app/api/departments/route.ts`, `src/app/api/departments/[id]/route.ts`
- Create: `src/app/api/leave-types/route.ts`, `src/app/api/leave-types/[id]/route.ts`
- Create: `src/app/api/settings/route.ts`, `src/app/api/audit-logs/route.ts`
- Test: `tests/people-and-settings.test.ts`

**Interfaces:**
- Consumes: `prisma`, `auth.ts`, `rbac.ts`, `password.ts`, `time.ts`, `audit.ts`, `leave-service.ts` (Tasks 1–5).
- Produces: REST API contract for People management, per-employee leave balance adjustment, Departments, Leave Types, Company Settings, and Audit Logs.

- [ ] **Step 1: Write failing test `tests/people-and-settings.test.ts`**
  ```ts
  // tests/people-and-settings.test.ts assertions:
  // 1. Creating a user auto-initializes current-year LeaveBalance rows for all active LeaveTypes and rejects duplicate email/employeeCode (409).
  // 2. [Review Focus #3] Deactivating a user immediately deletes all rows in Session for that user; trying to deactivate or demote the sole active SUPER_ADMIN returns 400.
  // 3. Admin can create/edit/deactivate EMPLOYEE accounts, gets 403 when trying to create ADMIN or edit SUPER_ADMIN; Employee gets 403 on user management, departments, leave-types, settings PATCH, and audit-logs.
  // 4. PATCH /api/leave-types/[id] updates LeaveType.annualAllowance for future years/new hires and does NOT overwrite existing current-year LeaveBalance rows.
  // 5. PATCH /api/settings validates IANA timezone (rejects "Mars/Phobos" with 400), lateGraceMinutes (0..120), undertimeCutoffOffsetMinutes (0..60), and defaultWorkDays.
  ```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx.cmd vitest run tests/people-and-settings.test.ts`
  - Expected: FAIL because routes/helpers do not exist yet.

- [ ] **Step 3: Implement user, department, leave-type, settings, and audit-log route handlers**
  - Extract small reusable service helpers where helpful so tests can invoke handlers or service functions cleanly against `createTestDb()`.
  - `GET /api/users` returns all/filtered users for Admin & Super Admin and `403` for Employee; `GET /api/users/[id]` allows Employee only when `id === actor.id`.
  - `GET /api/settings` returns public company branding (`companyName`, `brandColor`, `demoMode`) even unauthenticated (for the Login page), and full rules (`timezone`, `lateGraceMinutes`, `undertimeCutoffOffsetMinutes`, `defaultWorkDays`) when authenticated.
  - `GET /api/audit-logs` (Super Admin only) returns paginated logs with actor name/role.

- [ ] **Step 4: Run tests and commit**
  - Run: `npx.cmd vitest run tests/people-and-settings.test.ts`
  - Expected: PASS.
  - Commit: `git add -A && git commit -m "feat: add people, departments, leave types, settings, and audit APIs"`

---

### Task 7: Design System, Login Page, App Shell & Clock-In-First Today Dashboard

**Files:**
- Create: `src/components/ui/Button.tsx`, `src/components/ui/Badge.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/Modal.tsx`, `src/components/ui/ToastProvider.tsx`, `src/components/ui/EmptyState.tsx`, `src/components/ui/StatusBadge.tsx`
- Create: `src/components/layout/DemoClockBar.tsx`, `src/components/layout/ChangePasswordModal.tsx`, `src/components/layout/AppShell.tsx`
- Create: `src/components/dashboard/UndertimeModal.tsx`, `src/components/dashboard/ClockHeroCard.tsx`, `src/components/dashboard/TeamPulseSection.tsx`
- Create: `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/dashboard/page.tsx`
- Modify: `src/app/globals.css`, `src/app/layout.tsx`

**Interfaces:**
- Consumes: Auth, Demo Clock, Settings, and Attendance Today / Clock-In / Clock-Out APIs (Tasks 2–3, 6).
- Produces: Reusable UI primitives, authenticated `AppShell`, `/login`, and `/dashboard` (Clock-In-First landing).

- [ ] **Step 1: Build clean UI primitives & global theme tokens**
  - Crisp light-mode SaaS palette (slate neutrals, subtle `1px` borders, dynamic CSS variable `--brand-color` loaded from `CompanySettings.brandColor`, tabular numerals `tabular-nums` for clocks and minutes, accessible focus rings, Escape-key closable `Modal`).
  - `StatusBadge` maps `ON_TIME`/`APPROVED`/`COMPLETED` (emerald), `LATE`/`UNDERTIME`/`PENDING`/`MISSED_CLOCK_OUT` (amber), `REJECTED`/`ABSENT` (rose), `CLOCKED_IN`/`ON_LEAVE` (indigo/sky), `NOT_CLOCKED_IN`/`CANCELLED` (slate).

- [ ] **Step 2: Build `/login` and `/` redirect**
  - `/` checks `getCurrentUser()` and redirects to `/dashboard` or `/login`.
  - `/login` renders company logo mark + `companyName`, email & password form, and when `DEMO_MODE=true`, 3 sleek one-click Demo Login cards (`Super Admin`, `Admin`, `Employee`) that sign in immediately and redirect to `/dashboard`.

- [ ] **Step 3: Build `AppShell`, `DemoClockBar`, and `src/app/(app)/layout.tsx`**
  - `(app)/layout.tsx` calls `getCurrentUser()`; redirects to `/login` if null; loads `CompanySettings` and pending leave count for Admin/Super Admin badge.
  - Sidebar strictly matches role item counts: Employee (4: `Today`, `My Schedule`, `Attendance`, `Leaves`), Admin (5: `Today`, `Schedules`, `Attendance`, `Leaves`, `Employees`), Super Admin (6: `Today`, `Schedules`, `Attendance`, `Leaves`, `People`, `Settings`). User avatar menu wires **Change Password** (`ChangePasswordModal` -> `PATCH /api/auth/password`) and **Sign Out** (`POST /api/auth/logout`).
  - `DemoClockBar` (rendered only when `demoMode === true`): compact pill showing Live vs `DEMO TIME` badge, quick presets (`08:55 AM On Time`, `09:05 AM Late`, `05:30 PM Undertime`, `06:00 PM End of Shift`), custom datetime input, and `Reset to Live`, triggering `router.refresh()` + custom event so `ClockHeroCard` updates immediately.

- [ ] **Step 4: Build Clock-In-First `/dashboard` (`ClockHeroCard`, `UndertimeModal`, `TeamPulseSection`)**
  - `ClockHeroCard` sits at the very top of `/dashboard` with zero content above it: live ticking clock synced to server `effectiveNow`, today's shift pill (e.g., `9:00 AM – 6:00 PM`), current status badges, and large **Clock In** / **Clock Out** button.
  - Clicking **Clock Out** calls `POST /api/attendance/clock-out`; on HTTP `409` (`requiresUndertimeConfirmation`), opens `UndertimeModal` with exact heading `"Clocking out now will mean undertime"`, scheduled end time, current server time, exact undertime minutes, optional reason input, **"Cancel — Keep Working"** button, and **"Confirm Clock Out (Undertime)"** button.
  - Below `ClockHeroCard`: Employee sees 4 compact monthly/leave stat cards + Upcoming Shifts + Recent Attendance; Admin/Super Admin sees Today's Team Pulse (Present, Late, Undertime, On Leave, Pending Leaves shortcut) + Live Today's Attendance table.

- [ ] **Step 5: Verify TypeScript & Next.js build and commit**
  - Run: `npx.cmd tsc --noEmit`
  - Expected: 0 errors.
  - Commit: `git add -A && git commit -m "feat: add app shell, login screen, and Clock-In-First dashboard with undertime modal"`

---

### Task 8: Schedules Grid, Attendance/DTR Screen & Leaves Screen

**Files:**
- Create: `src/components/schedules/WeeklyScheduleGrid.tsx`, `src/components/schedules/PlotShiftModal.tsx`, `src/components/schedules/BulkPlotModal.tsx`, `src/components/schedules/ShiftTemplatesDrawer.tsx`, `src/app/(app)/schedules/page.tsx`
- Create: `src/components/attendance/AttendanceTable.tsx`, `src/components/attendance/ManualCorrectionModal.tsx`, `src/app/(app)/attendance/page.tsx`
- Create: `src/components/leaves/LeaveBalanceStrip.tsx`, `src/components/leaves/FileLeaveModal.tsx`, `src/components/leaves/LeaveReviewModal.tsx`, `src/app/(app)/leaves/page.tsx`

**Interfaces:**
- Consumes: Schedule, Shift Template, Attendance/DTR, Export, and Leave APIs (Tasks 3–5) + UI primitives (Task 7).
- Produces: Complete interactive `/schedules`, `/attendance`, and `/leaves` workspaces.

- [ ] **Step 1: Build `/schedules` (Weekly Grid, Single Cell Editor, Bulk Plot & Shift Templates)**
  - Employee view: clean read-only weekly schedule strip for the selected week (with Prev/This/Next week navigation).
  - Admin / Super Admin view: interactive Mon–Sun grid × Employees (department filter, search), visual indicators for overnight shifts, rest days, and approved leaves; click cell → `PlotShiftModal` (template selector, custom start/end, Rest Day toggle, clear button, warning banner if attendance exists); top toolbar buttons for **Bulk Plot** (`BulkPlotModal`) and **Shift Templates** (`ShiftTemplatesDrawer`).

- [ ] **Step 2: Build `/attendance` (Schedule-Joined DTR, Filters, CSV Export & Manual Corrections)**
  - Filter bar: Start/End date (default last 14 days, max 90 days), Status filter (`All`, `Clocked In`, `Completed`, `Late`, `Undertime`, `Missed Clock-Out`, `On Leave`, `Not Clocked In`, `Absent`), Department & Employee filters (Admin/Super Admin only), and **Export CSV** button calling `/api/attendance/export` with active filters.
  - Row action for Admin (Employee rows) / Super Admin (all rows): **Correct** (existing record) or **Add Log** (missing/absent scheduled date) opening `ManualCorrectionModal` with required adjustment reason.

- [ ] **Step 3: Build `/leaves` (Balances, Filing Modal with Live Preview & Approval Queue)**
  - Top `LeaveBalanceStrip`: clean cards for each active leave type showing Available (prominent), Used, Pending, and Allocated days.
  - **File Leave** button → `FileLeaveModal` calling `/api/leaves/preview` live as dates change to show exact working days counted and remaining balance before submit.
  - Tabs: Admin/Super Admin get **Approval Queue** (with Pending count badge, inline **Approve** and **Reject** actions—Reject opens `LeaveReviewModal` requiring a reason; Approve shows optional note modal), **All Leaves**, and **My Leaves**; Employee gets **My Leaves** with **Cancel** button on `PENDING` requests. Admin/Super Admin can also **Revoke** future `APPROVED` leaves within role scope.

- [ ] **Step 4: Verify TypeScript compilation and commit**
  - Run: `npx.cmd tsc --noEmit`
  - Expected: 0 errors.
  - Commit: `git add -A && git commit -m "feat: build schedules grid, attendance DTR with CSV export, and leave management UI"`

---

### Task 9: People Directory, Super Admin Settings, Template README & Full E2E Verification

**Files:**
- Create: `src/components/people/UserFormModal.tsx`, `src/components/people/EmployeeDetailDrawer.tsx`, `src/app/(app)/people/page.tsx`
- Create: `src/app/(app)/settings/page.tsx`
- Create: `README.md`

**Interfaces:**
- Consumes: People, Leave Balance Adjustment, Departments, Leave Types, Settings, and Audit Logs APIs (Task 6) + UI primitives (Task 7).
- Produces: Complete `/people`, `/settings`, buyer-ready `README.md`, and verified production build + live browser E2E proof.

- [ ] **Step 1: Build `/people` (Employee/Admin Directory & Detail Drawer)**
  - Redirects `EMPLOYEE` role to `/dashboard`.
  - Search, Department filter, Role filter, Status filter (`Active` / `Inactive`), **Add Employee** (Admin) / **Add User** (Super Admin) button opening `UserFormModal` (role dropdown restricted to `EMPLOYEE` for Admins; all 3 roles for Super Admins).
  - Clicking a row opens `EmployeeDetailDrawer`: profile metadata, Edit/Deactivate action, current-year Leave Balances table with audited **Adjust** button (enforcing RBAC), and quick links to their schedule/attendance.

- [ ] **Step 2: Build `/settings` (Super Admin 4-Tab Configuration)**
  - Redirects non-`SUPER_ADMIN` users to `/dashboard`.
  - 4 crisp tabs:
    1. **Company & Rules:** Company Name, Brand Color picker + live preview chip, IANA Timezone selector (common presets + custom input), Late Grace Period (mins), Undertime Cutoff Offset (`0 = exact shift end e.g. 6:00 PM`, `1 = +1 min e.g. 6:01 PM`), Default Workdays checkboxes (Mon–Sun).
    2. **Departments:** List, Add, Rename, Archive/Reactivate.
    3. **Leave Types:** List, Add, Edit annual allowance/paid flag/active status, with clear info banner explaining edits apply to new hires and future years without overwriting existing current-year balances.
    4. **Audit Log:** Paginated table of audited actions (timestamp, actor, action badge, target entity, summary).

- [ ] **Step 3: Write buyer-ready `README.md`**
  - Cover: Overview & Features, Quick Start (3 commands: `npm install`, `npm run db:push && npm run db:seed`, `npm run dev`), Pre-seeded Demo Accounts table, Testing Late & Undertime with Demo Clock, Going to Production (`DEMO_MODE=false`, changing `SESSION_SECRET`), Switching SQLite → PostgreSQL, and Running Tests.

- [ ] **Step 4: Run complete automated test suite and production build**
  - Run: `npx.cmd vitest run`
  - Expected: All 6 test suites PASS with 0 failures.
  - Run: `npm.cmd run build`
  - Expected: Next.js production build succeeds with 0 TypeScript or bundling errors.

- [ ] **Step 5: Run live browser verification of all core user flows**
  - Start local server, verify in live browser across all 3 roles:
    1. `/login` → Demo Quick Login as Employee → confirm **Clock In** hero is the very first element shown.
    2. Set Demo Clock to `09:05 AM` → click **Clock In** → confirm `Late · 5m` badge appears immediately.
    3. Set Demo Clock to `05:30 PM` → click **Clock Out** → confirm **Undertime Warning Modal** pops up (`"Clocking out now will mean undertime"`, `30 mins`), test Cancel keeps clocked in, then Confirm records `Undertime · 30m`.
    4. File a Leave Request as Employee → switch to Admin → verify Pending Leave appears, Approve or Reject with reason, plot a shift on Weekly Schedule Grid, verify DTR & CSV export → switch to Super Admin → verify Settings (4 tabs) & Audit Log.
  - Commit final changes: `git add -A && git commit -m "feat: add people directory, super admin settings, and template README"`
