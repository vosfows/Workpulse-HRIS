# WorkPulse HRIS — Lively Airy Pastel UI, Motion & Event Images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native — previously selected by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform WorkPulse HRIS into an Airy Pastel SaaS experience with 6 bespoke offline pastel illustrations, cover images on Events & Announcements (gallery + client-resized upload + HTTPS URL), zero-dependency CSS animations & route transitions, and pastel polish across every page.

**Architecture:** Extend `Announcement` with a strictly validated nullable `imageUrl` column and generate 6 cohesive flat-modern pastel illustrations into `public/images/`. Add a zero-dependency CSS keyframe motion system (`globals.css`), a `usePathname()`-keyed `PageTransition` wrapper, reusable `PageBanner` & deterministic pastel avatar utilities, and upgrade Login, AppShell, Clock Hero, Announcements, and all 6 workspace pages while preserving `brandColor` white-labeling, `@media print` payslip isolation, and zero native `<select>` elements.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript 5, Tailwind CSS 4, Prisma 6, SQLite (PostgreSQL-ready), Zod 3, Lucide React, Vitest 3.

**Spec:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template\docs\superpowers\specs\2026-12-11-lively-pastel-ui-event-images-design.md`

---

## Global Constraints

- Target repo: `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`, branch `feat/lively-pastel-ui` (forked from `main`).
- Windows PowerShell 5.1 shell; always invoke `npm.cmd` and `npx.cmd`.
- Zero new npm runtime dependencies (no `framer-motion`, no `tailwindcss-animate`).
- Clock In / Clock Out (`ClockHeroCard`) remains the #1 top-most element on `/dashboard` immediately after login.
- Zero native `<select>` tags anywhere in `src/`.
- `Announcement.imageUrl` security bounds: `null` / empty -> `null`; local preset matching `/^\/images\/[a-zA-Z0-9/_-]+\.(png|jpe?g|webp)$/` (no `..`); `https://` URL `<= 500` chars; or raster data URI matching `/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/` `<= 500,000` chars.
- Preserve `CompanySettings.brandColor` (`--brand-color`) white-label theming, `prefers-reduced-motion` accessibility, and crisp white `@media print` Payslip PDF output.
- Use standard `<img>` tags for event cover banners (supports `/images/...`, `https://...`, and `data:image/...` without `next.config.ts` host whitelisting).

---

## Review Focus

1. **Unsafe `Announcement.imageUrl` scheme / XSS / traversal rejection:** Submitting `data:image/svg+xml;base64,...`, `javascript:alert(1)`, `http://example.com/a.png`, or `/images/../secret.png` must fail with HTTP `400` in both `validateAnnouncementImageUrl` and `/api/announcements*`. *(Pinned in Task 1.)*
2. **Oversized raster data-URI rejection:** Submitting a `data:image/png;base64,...` payload exceeding `500,000` characters must fail with HTTP `400` instead of bloating SQLite or throwing `500`. *(Pinned in Task 1.)*
3. **Seed cover backfill idempotency on existing DB:** Running `seedDatabase` when the 3 seeded announcements already exist with `imageUrl: null` must backfill their preset covers without duplicating announcement rows. *(Pinned in Task 1.)*
4. **Broken external cover image graceful fallback:** If an announcement has a valid `https://` `imageUrl` whose image fails to load (`onError`), both the card banner and the Event Detail modal must fall back to the category pastel gradient header cleanly rather than showing a broken image icon. *(Pinned in Task 4.)*
5. **Printable Payslips PDF isolation under pastel canvas & animations:** `@media print` must reset ambient pastel background washes and force `animation: none !important; opacity: 1 !important;` on `.payslip-print-area` so exported PDFs remain crisp white with zero animation/backdrop bleed. *(Pinned in Task 2.)*

---

## File Structure

```text
public/
  images/
    login-hero.png                                # Generated pastel Login hero illustration
    events/
      town-hall.png                               # Generated cover: Town Hall & Awards
      holiday-calendar.png                        # Generated cover: PH Holidays & Calendar
      payroll-memo.png                            # Generated cover: Cutoff & Payroll Memo
      team-wellness.png                           # Generated cover: Team Wellness & Outing
      office-announcement.png                     # Generated cover: General Announcement
prisma/
  schema.prisma                                   # + Announcement.imageUrl String?
  seed.ts                                         # Assign & backfill preset imageUrl on seeded posts
src/
  lib/
    constants.ts                                  # + ANNOUNCEMENT_COVER_PRESETS, MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH
    announcement-service.ts                       # + validateAnnouncementImageUrl, imageUrl CRUD, post-trim updateAnnouncement check
    avatar-utils.ts                               # Deterministic pastel avatar palette & initials helper
    image-upload.ts                               # Client-side canvas resize/compress to bounded WebP/JPEG data URI
  app/
    globals.css                                   # Airy pastel radial canvas, @keyframes motion system, reduced-motion & print safety
    login/page.tsx                                # Split-panel illustrated Login with pastel Demo cards
    api/announcements/{route,[id]/route}.ts       # Accept & validate imageUrl in Zod schemas
    (app)/
      dashboard/page.tsx                          # Pastel KPI cards, staggered motion, direct /requests?tab=leave link
      schedules/page.tsx                          # Pastel PageBanner & lively scope/view pills
      attendance/page.tsx                         # Pastel PageBanner, avatars & smooth transitions
      requests/page.tsx                           # Pastel PageBanner & lively 6-tab pills
      payslips/page.tsx                           # Pastel PageBanner & lively scope pills
      people/page.tsx                             # Pastel PageBanner & deterministic pastel employee avatars
      settings/page.tsx                           # Pastel PageBanner & lively settings tabs
  components/
    layout/
      AppShell.tsx                                # Pastel glass sidebar, per-route pastel icon tiles, PageTransition
      PageTransition.tsx                          # Route-keyed CSS entrance wrapper
    ui/
      Badge.tsx                                   # + peach, mint, lavender tones
      Button.tsx                                  # Tactile active press & soft brand glow
      Card.tsx                                    # Interactive lift option & crisp soft shadow
      EmptyState.tsx                              # Pastel halo icon badge & subtle float
      Modal.tsx                                   # Genuine CSS keyframe backdrop & panel entrance
      PageBanner.tsx                              # Reusable compact pastel workspace header strip
      Select.tsx                                  # Popover entrance animation & pastel focus styling
    dashboard/
      ClockHeroCard.tsx                           # Airy pastel gradient hero, floating orbs, live clocked-in pulse ring
      TeamPulseSection.tsx                        # Pastel stat cards + pastel employee avatar rows
      AnnouncementFormModal.tsx                   # 5-preset Cover Gallery + Upload Image + HTTPS URL + live preview
      AnnouncementsSection.tsx                    # Cover image cards, hover zoom, fallback gradient, Event Detail modal
    schedules/
      MonthlyScheduleCalendar.tsx                 # Soft pastel polish on calendar header & hover transitions
tests/
  announcements.test.ts                           # Extended with imageUrl validation/XSS/size/CRUD & post-trim checks
  expansion-schema-seed.test.ts                   # Extended with seed imageUrl backfill idempotency test
  avatar-utils.test.ts                            # Deterministic pastel avatar & initials unit test
```

---

### Task 1: Generate 6 Bespoke Pastel Illustrations + `Announcement.imageUrl` Schema, Validation, Seed Backfill & Tests

**Files:**
- Create: `public/images/login-hero.png`, `public/images/events/town-hall.png`, `public/images/events/holiday-calendar.png`, `public/images/events/payroll-memo.png`, `public/images/events/team-wellness.png`, `public/images/events/office-announcement.png`, `src/lib/avatar-utils.ts`, `tests/avatar-utils.test.ts`
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/constants.ts`, `src/lib/announcement-service.ts`, `src/app/api/announcements/route.ts`, `src/app/api/announcements/[id]/route.ts`, `tests/announcements.test.ts`, `tests/expansion-schema-seed.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/constants.ts`: `ANNOUNCEMENT_COVER_PRESETS: ReadonlyArray<{ id: string; label: string; category: AnnouncementCategory; url: string }>`, `MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH = 500_000`.
  - `src/lib/announcement-service.ts`: `validateAnnouncementImageUrl(raw: string | null | undefined): string | null`; `AnnouncementDto.imageUrl: string | null`; `CreateAnnouncementInput.imageUrl?: string | null`; `UpdateAnnouncementInput.imageUrl?: string | null`.
  - `src/lib/avatar-utils.ts`: `getPastelAvatarClass(seed: string): string`, `getInitials(name: string): string`.

- [ ] **Step 1: Generate the 6 bespoke Airy Pastel illustrations into `public/images/`**
  - Invoke `image-generator` with one unified style brief (flat-modern Airy Pastel editorial vector-style illustration, soft lavender/mint/peach/sky/blush tones on airy light background, zero embedded text) and save all 6 PNGs directly to their target paths in `public/images/`.
- [ ] **Step 2: Write failing tests (RED)**
  - In `tests/announcements.test.ts`:
    - `[Review Focus #1]` Assert `validateAnnouncementImageUrl` accepts `/images/events/town-hall.png`, `https://cdn.example.com/banner.jpg`, valid `data:image/webp;base64,...`, and `""`/`null` -> `null`; rejects `data:image/svg+xml;base64,...`, `javascript:alert(1)`, `http://example.com/a.png`, `/images/../secret.png`, and `/etc/passwd` with `AppError` status `400`.
    - `[Review Focus #2]` Assert `validateAnnouncementImageUrl` rejects a `data:image/png;base64,...` string longer than `500_000` chars with status `400`.
    - Assert `createAnnouncement` persists `imageUrl`, `updateAnnouncement` updates and clears (`null`) `imageUrl`, and `updateAnnouncement` rejects whitespace-only `title: "   "` with `400`.
  - In `tests/expansion-schema-seed.test.ts`:
    - `[Review Focus #3]` Assert seeded announcements have non-null `/images/events/...` covers; manually clear `imageUrl: null` on all seeded announcements, re-run `seedDatabase(db, ref)`, and assert covers are backfilled without duplicating announcement count.
  - Create `tests/avatar-utils.test.ts`:
    - Assert `getPastelAvatarClass("Maya Santos")` returns a deterministic non-empty Tailwind class string, varies across distinct names, and handles empty string cleanly; assert `getInitials("Maya Santos")` -> `"MS"` and `getInitials("  ")` -> `"?"`.
- [ ] **Step 3: Run targeted tests to confirm RED failure**
  - Run: `npx.cmd vitest run tests/announcements.test.ts tests/expansion-schema-seed.test.ts tests/avatar-utils.test.ts`
  - Expected: FAIL (`validateAnnouncementImageUrl` / `avatar-utils` / `imageUrl` missing).
- [ ] **Step 4: Implement Prisma schema update, `constants.ts`, `avatar-utils.ts`, `announcement-service.ts`, `/api/announcements*`, and `prisma/seed.ts`**
  - Add `imageUrl String?` to `Announcement` in `prisma/schema.prisma`, regenerate Prisma client & push to `prisma/dev.db` (handling Windows DLL lock cleanly if user's `next dev` is running), and re-seed `prisma/dev.db`.
  - In `src/app/api/announcements/route.ts` and `[id]/route.ts`, allow `imageUrl: z.string().max(MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH).nullable().optional()` and let `announcement-service.ts` enforce exact URL/data-URI validation.
- [ ] **Step 5: Run full Vitest suite + TypeScript check to confirm GREEN and commit**
  - Run: `npx.cmd tsc --noEmit` and `npx.cmd vitest run`
  - Expected: `0` TS errors, all tests PASS. Commit Task 1.

---

### Task 2: Airy Pastel Design System, CSS Keyframe Motion (`globals.css`), `PageTransition`, and Core UI Primitives

**Files:**
- Create: `src/components/layout/PageTransition.tsx`, `src/components/ui/PageBanner.tsx`
- Modify: `src/app/globals.css`, `src/components/ui/Badge.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/EmptyState.tsx`, `src/components/ui/Modal.tsx`, `src/components/ui/Select.tsx`, `src/components/layout/AppShell.tsx`

**Interfaces:**
- Consumes: `getPastelAvatarClass`, `getInitials` from `src/lib/avatar-utils.ts`.
- Produces:
  - `src/components/layout/PageTransition.tsx`: `PageTransition({ children }: { children: React.ReactNode })` keyed by `usePathname()`.
  - `src/components/ui/PageBanner.tsx`: `PageBanner({ icon, title, subtitle, tone?, badge?, action? })` with tones `"lavender" | "mint" | "peach" | "sky" | "rose" | "violet"`.
  - `src/components/ui/Badge.tsx`: extended `BadgeTone` adding `"peach" | "mint" | "lavender"`.
  - `src/components/ui/Card.tsx`: optional `interactive?: boolean` prop for hover lift/shadow.
  - CSS utility classes in `src/app/globals.css`: `.pastel-canvas`, `.animate-page-enter`, `.animate-card-rise`, `.stagger-1`..`.stagger-6`, `.animate-modal-backdrop`, `.animate-modal-panel`, `.animate-popover`, `.animate-float-slow`, `.animate-pulse-ring`.

- [ ] **Step 1: Upgrade `src/app/globals.css`**
  - Add `.pastel-canvas` ambient radial pastel gradients (lavender/peach/mint over `#FAFBFD`), CSS `@keyframes` (`pageEnter`, `cardRise`, `modalBackdropIn`, `modalPanelIn`, `popoverIn`, `floatSlow`, `pulseRing`), `.stagger-1..6`, `@media (prefers-reduced-motion: reduce)`, and `[Review Focus #5]` update `@media print` to reset `background: #ffffff !important` on `body`/`.pastel-canvas` and force `animation: none !important; opacity: 1 !important; transform: none !important;` on `.payslip-print-area` and its ancestors.
- [ ] **Step 2: Create `PageTransition.tsx` and `PageBanner.tsx` and upgrade core UI primitives**
  - Update `Badge.tsx`, `Button.tsx` (tactile `active:scale-[0.985]` + subtle hover lift), `Card.tsx` (`interactive` prop + soft glass-white border), `EmptyState.tsx` (pastel double-halo icon ring), `Modal.tsx` (real `.animate-modal-backdrop` / `.animate-modal-panel`), and `Select.tsx` (`.animate-popover` on listbox).
- [ ] **Step 3: Upgrade `src/components/layout/AppShell.tsx`**
  - Apply `.pastel-canvas` to the shell wrapper, translucent glass sidebar & sticky header (`bg-white/80 backdrop-blur-md`), per-route pastel icon pill tiles (`Dashboard` lavender, `Schedules` sky, `Attendance` mint, `Requests` peach, `Payslips` violet, `People` rose, `Settings` teal), soft active highlight bar, pastel-ringed user profile card, and wrap `{children}` in `<PageTransition>`.
- [ ] **Step 4: Verify TypeScript (`npx.cmd tsc --noEmit`) and commit Task 2.**

---

### Task 3: Illustrated Split `/login`, Lively Pastel `ClockHeroCard`, Dashboard KPIs & `TeamPulseSection`

**Files:**
- Modify: `src/app/login/page.tsx`, `src/components/dashboard/ClockHeroCard.tsx`, `src/app/(app)/dashboard/page.tsx`, `src/components/dashboard/TeamPulseSection.tsx`

**Interfaces:**
- Consumes: `/images/login-hero.png`, `getPastelAvatarClass`, `getInitials`, `Badge` tones, `Card` `interactive`, CSS motion classes from Task 2.

- [ ] **Step 1: Upgrade `src/app/login/page.tsx` to a split-panel pastel showcase**
  - Desktop 2-column layout (`lg:grid-cols-12`) over `.pastel-canvas`: left pastel hero card displaying `/images/login-hero.png` with gentle ambient orbs + 3 pastel feature chips (`Instant Clock-In`, `PH Holiday Double Pay`, `1-Click Payslips`); right elevated white Sign-In card + color-coded pastel Demo Account cards (lavender Super Admin, sky HR Admin, mint Employee) with smooth hover arrow transition.
- [ ] **Step 2: Upgrade `src/components/dashboard/ClockHeroCard.tsx`**
  - Keep #1 top-most on `/dashboard`. Add airy pastel sunrise/lavender-mint gradient wash, two subtle `.animate-float-slow` decorative orbs, expressive time-of-day icon emblem (`Sun`/`Sunset`/`Moon` in soft pastel pill), live emerald `.animate-pulse-ring` indicator when `CLOCKED_IN`, and vibrant elevated Clock In / Clock Out button styling.
- [ ] **Step 3: Upgrade `src/app/(app)/dashboard/page.tsx` and `src/components/dashboard/TeamPulseSection.tsx`**
  - Add pastel tinted KPI stat cards with `.animate-card-rise` + `.stagger-1..4`, hover icon scale, fix `Paid Leave Remaining` card link directly to `/requests?tab=leave`, and render deterministic pastel initials avatars (`getPastelAvatarClass`) on every row of `Today's Team Attendance`.
- [ ] **Step 4: Verify TypeScript (`npx.cmd tsc --noEmit`) and commit Task 3.**

---

### Task 4: Event & Announcement Cover Banners, Visual Cover Picker, Client Image Compression & Reader Modal

**Files:**
- Create: `src/lib/image-upload.ts`
- Modify: `src/components/dashboard/AnnouncementFormModal.tsx`, `src/components/dashboard/AnnouncementsSection.tsx`

**Interfaces:**
- Consumes: `ANNOUNCEMENT_COVER_PRESETS`, `MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH` from `constants.ts`; `AnnouncementDto.imageUrl` from `announcement-service.ts`.
- Produces:
  - `src/lib/image-upload.ts`: `compressImageFileToDataUri(file: File, options?: { maxWidth?: number; quality?: number }): Promise<string>` — validates raster MIME (`image/png`, `image/jpeg`, `image/webp`), resizes via `<canvas>` to `<= 1200px` wide, encodes as `image/webp` (fallback `image/jpeg`), and rejects if output exceeds `MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH`.

- [ ] **Step 1: Implement `src/lib/image-upload.ts`**
- [ ] **Step 2: Upgrade `src/components/dashboard/AnnouncementFormModal.tsx`**
  - Add **Cover Image** section: 5-card visual **Preset Gallery** (`ANNOUNCEMENT_COVER_PRESETS` thumbnails with brand selection ring), **Upload Image** button calling `compressImageFileToDataUri` (with inline uploading state & clear error toast), optional **Custom HTTPS URL** input, **Remove Cover** button, and live `h-28` cover preview with graceful fallback if preview fails to load.
- [ ] **Step 3: Upgrade `src/components/dashboard/AnnouncementsSection.tsx`**
  - Render full-bleed `h-36` cover banners (`<img>` with `group-hover:scale-105 transition-transform duration-500`), floating translucent category & Pinned pills, manager Pin/Edit/Archive icon pills (with error toast feedback on failure!), `[Review Focus #4]` track per-card failed image IDs via `onError` so any broken `https://` URL swaps smoothly to the pastel category gradient + decorative icon header, and open a clean **Event / Announcement Detail Modal** on card click showing the full cover image, date/location chips, author info, and untruncated content.
- [ ] **Step 4: Verify TypeScript (`npx.cmd tsc --noEmit`) and commit Task 4.**

---

### Task 5: Consistent Pastel Polish Across All 6 Workspace Pages + Final Verification

**Files:**
- Modify: `src/app/(app)/schedules/page.tsx`, `src/components/schedules/MonthlyScheduleCalendar.tsx`, `src/app/(app)/attendance/page.tsx`, `src/app/(app)/requests/page.tsx`, `src/app/(app)/payslips/page.tsx`, `src/app/(app)/people/page.tsx`, `src/app/(app)/settings/page.tsx`

**Interfaces:**
- Consumes: `PageBanner`, `getPastelAvatarClass`, `getInitials`, `Badge` pastel tones, CSS stagger/hover utilities from Task 2.

- [ ] **Step 1: Upgrade `/schedules` & `MonthlyScheduleCalendar.tsx`, `/attendance`, `/requests`, `/payslips`, `/people`, and `/settings`**
  - Add compact pastel `PageBanner` headers with expressive Lucide icons on each workspace page (`Schedules`: sky, `Attendance`: mint, `Requests`: peach, `Payslips`: violet, `People`: rose, `Settings`: lavender).
  - Replace stark monochrome `bg-slate-900` view/tab toggle pills with lively pastel-brand pills (retaining crisp contrast) and add deterministic pastel initials avatars in `People`, `Attendance`, and `Schedules` employee tables.
  - Keep every existing action, `<Select>`, filter, modal, and RBAC boundary untouched.
- [ ] **Step 2: Run full verification suite**
  - Verify all 6 generated PNG files exist and are non-empty under `public/images/`.
  - Verify zero native `<select` tags exist in `src/`.
  - Run `npx.cmd tsc --noEmit` (expect `0` errors).
  - Run `npx.cmd vitest run` (expect all 15 test suites passing).
  - Check `.next\trace` lock; if unlocked run `npm.cmd run build` (if locked by user's `next dev`, record transparent ledger ruling).
- [ ] **Step 3: Commit Task 5 and proceed to fresh Whole-Branch Code Review.**
