# WorkPulse HRIS — White-Label Company HRIS Starter Template

A clean, production-ready, full-stack **Human Resource Information System (HRIS)** starter template built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Prisma**, and **SQLite (PostgreSQL-ready)**.

Designed to feel complete out of the box without enterprise clutter: every logged-in user lands directly on **Clock In / Clock Out**, while Admins and Super Admins get intuitive schedule plotting, tardiness & undertime tracking, leave approvals, employee management, DTR CSV exports, and white-label settings.

---

## Key Features

- **3-Tier Role-Based Access Control (RBAC)** — `SUPER_ADMIN`, `ADMIN`, and `EMPLOYEE` strictly enforced on the server with DB-backed HTTP-only sessions (`crypto.scrypt` password hashing).
- **Clock-In-First Dashboard + Events & Announcements** — Every role lands on the live Clock In / Clock Out hero card immediately upon login, paired with a pinned company Events & Announcements feed (Admin/Super Admin posting & pinning).
- **Schedule Plotting, Monthly Calendar & PH Holidays** — Full monthly **My Schedule** calendar with official Philippine Regular (`Double Pay (2x)`) and Special Non-Working (`+30% Pay`) holidays (employees can still work holiday shifts!), plus an Admin/Super Admin weekly schedule grid, shift templates, and Bulk Plot (toggleable in Settings or via `SHOW_PH_HOLIDAYS`).
- **Server-Enforced Late & Undertime Rules:**
  - Clocking in past shift start (+ configurable grace period, default `0` mins) is permitted and automatically flagged as **Late / Tardiness** with exact minutes (e.g., `9:01 AM` on a `9:00 AM–6:00 PM` shift = `Late · 1m`).
  - Attempting to clock out before shift end triggers a server-enforced **Undertime Warning Modal** (*"Clocking out now will mean undertime"*) showing exact minutes short, an optional reason, and Cancel / Confirm actions.
- **Unified My Attendance Requests (6 Workflows)** — Change Attendance (auto-recalculates attendance log on approval), Change Shift (updates plotted shift), Leave Request (balances + working-day calculator), Overtime Request (1.25x payroll credit), Restday Work Request (+30% shift activation), and Dispute Request—all reviewed in one Admin/Super Admin Approval Queue.
- **Attendance-Linked Payslips & Printable PDF** — Auto-calculates editable semi-monthly payslips pulling completed attendance, tardiness/undertime deductions, approved OT, PH holiday premiums (`2x` / `+30%` / `+50%`), restday work, unpaid leave deductions, and optional PH statutory estimates (`PHP` currency; auto-zeroed for `USD`/other currencies), with Draft → Published workflow and clean Print / Save PDF view.
- **Schedule-Joined DTR & CSV Export** — Combines shifts, attendance logs, and approved leaves (`Clocked In`, `Completed`, `Late`, `Undertime`, `Missed Clock-Out`, `On Leave`, `Not Clocked In`, `Absent`) with CSV formula-injection protection and audited manual corrections.
- **Built-in Demo Mode** — Pre-seeded demo logins + an optional **Demo Clock Simulator** (`DEMO_MODE=true`) so buyers can test On-Time, 9:01 AM Late, and Early Clock-Out Undertime modal at any hour of the day.

---

## Quick Start (Local Development)

Requires **Node.js 20+** (verified on Node v24). No external database server needed locally.

```bash
# 1. Install dependencies
npm install

# 2. Initialize SQLite database & seed realistic demo data
npm run db:push
npm run db:seed

# 3. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Pre-Seeded Demo Accounts

All seeded accounts share the password **`Password123!`** (and one-click demo buttons appear on `/login` while `DEMO_MODE="true"`):

| Role | Name | Email | Capabilities |
|---|---|---|---|
| **Super Admin** | Elena Vance | `superadmin@company.com` | Full system control: Company branding/currency/PH holiday settings, Events & Announcements, Departments, Leave Types, Admin & Employee management (including monthly salaries), Schedules, DTR, All 6 Attendance Request Approvals, Payslip Generator (all roles), Audit Log |
| **HR Admin** | Marcus Rivera | `admin@company.com` | Events & Announcements, Employee directory & salaries, Employee schedule plotting, Attendance DTR & corrections, Employee Approval Queue (all 6 request types), Employee Payslip Generator (cannot self-approve or edit Admins) |
| **Employee** | Maya Santos | `employee@company.com` | Clock In / Clock Out, Events & Announcements, My Schedule calendar (with PH Holidays), Personal Attendance & CSV export, My Attendance Requests (6 workflows), Published Payslips & Print/Save PDF |

### Testing Late & Undertime Anytime
While `DEMO_MODE="true"`, use the **Simulate Time** pill in the top header bar:
1. Pick **`9:05 AM — Late / Tardiness (+5m)`** → click **Clock In Now** → marked `Late · 5m`.
2. Pick **`5:30 PM — Early Out (Undertime modal)`** → click **Clock Out** → the **Undertime Warning Modal** pops up showing 30 minutes of undertime.
3. Click **Reset to Live** to return to the real server clock.

---

## Deploying to Production

1. Copy `.env.example` to `.env` and configure:
   - Set `DEMO_MODE="false"` (disables quick-login buttons and locks `/api/demo/clock` to HTTP `404`).
   - Replace `SESSION_SECRET` with a strong random 32+ character string.
2. **Switching SQLite → PostgreSQL:**
   - Open `prisma/schema.prisma` and change `provider = "sqlite"` to `provider = "postgresql"`.
   - Update `DATABASE_URL` in `.env` to your PostgreSQL connection string.
   - Run `npx prisma generate && npx prisma db push` (or `npx prisma migrate deploy`).
3. Build and start:
   ```bash
   npm run build
   npm run start
   ```

---

## Running Automated Tests

```bash
npm test
npm run typecheck
npm run build
```
