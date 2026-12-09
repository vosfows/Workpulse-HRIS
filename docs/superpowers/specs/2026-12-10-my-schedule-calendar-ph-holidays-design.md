# My Schedule Calendar & Philippine Holidays — Short Design

**Date:** 2026-12-10  
**Status:** Approved (short design)  
**Target Directory:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`

## Intent & Why
Make the **My Schedule** view feel like a real, intuitive monthly calendar instead of a single-row table, and surface official **Philippine Holidays** directly across scheduling, clock-in, and DTR—while respecting real PH workplace rules where employees still work on holidays (earning Double Pay on Regular Holidays or +30% on Special Non-Working Days).

## Approach
Use a pure, offline-safe TypeScript holiday calculator (`src/lib/ph-holidays.ts`) covering all official Philippine **Regular Holidays** (`2x Pay`) and **Special Non-Working Days** (`+30% Pay`) for any year via fixed dates, Gregorian Easter (Holy Week), Last Monday of August (National Heroes Day), and 2025–2028 Lunar/Islamic proclamation dates.
- *Why others don't fit:* Third-party holiday APIs break offline/2-minute local template demos and add API key/rate-limit friction; hand-seeding a single year in SQLite goes stale every January.

## Design Summary
- **Data / Settings:** Add `showPhHolidays Boolean @default(true)` to `CompanySettings` (toggleable by Super Admin in Settings so non-PH template buyers can disable PH holidays cleanly).
- **Employee `My Schedule` → Full Monthly Calendar:** Full 7-column Mon–Sun month calendar grid (`Prev Month`, `Next Month`, `Today`, month summary stats). Each cell displays date, PH Holiday badge (`Regular · 2x Pay` in rose, `Special · +30%` in violet), plotted shift (`09:00–18:00`, overnight badge, or `Rest Day`), approved leave badge, and attendance status (`Logged`, `Late`, `UT`), plus a detail click/summary panel for any day.
- **Admin / Super Admin View:** Adds a **`Team Weekly Grid` | `My Calendar`** toggle on `/schedules`, and renders PH Holiday badges directly on the Team Weekly Grid column headers so HR sees holidays while plotting.
- **Holiday Work Rules (Double Pay Support):**
  - Holidays **never block clock-in** when a shift is plotted; employees can clock in/out normally on holidays.
  - `ClockHeroCard` on `/dashboard` displays a crisp holiday pill (`<Holiday Name> · Regular Holiday (2x Pay)` or `Special Non-Working (+30%)`) when today is a PH holiday.
  - Schedule-joined DTR (`Attendance` screen + CSV export) includes a `Holiday` column/badge so HR immediately sees worked Regular Holidays (`2x Pay`) and Special Holidays (`+30%`) for downstream payroll.
  - Leave working-day calculation continues following plotted shifts / default workdays unchanged (no payroll computation added in v1).
