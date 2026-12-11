# WorkPulse HRIS — Lively Airy Pastel UI, Motion & Event Images Design Specification

**Date:** 2026-12-11  
**Status:** Approved by user (2026-12-11)  
**Target Directory:** `C:\Users\Kevin\.gemini\antigravity\scratch\hris-template`

---

## 1. Intent & Why

Elevate **WorkPulse HRIS** from a clean monochrome starter into a warm, lively, showcase-ready **Airy Pastel SaaS** template that immediately stands out to buyers while keeping every HR workflow calm, clear, and uncluttered:
1. Introduce a soft, modern **Airy Pastel** color language (whisper-soft pastel ambient backgrounds, crisp white elevated cards, harmonious lavender/mint/peach/sky/rose accents, and deterministic pastel employee avatars).
2. Add bespoke generated **pastel editorial artwork** stored locally in `public/images/` (works 100% offline with zero broken external links) and crisp inline pastel SVG spot accents.
3. Add real **cover images to Events & Announcements** (`Announcement.imageUrl`) with pre-assigned artwork on seeded posts, a one-click built-in Cover Gallery picker, custom image upload (client-resized raster data URI), and safe HTTPS URL support.
4. Add smooth, zero-dependency **CSS transitions and micro-animations** across route navigation, staggered card entrances, modals/dropdowns, live clocked-in indicator, and hover/press states — with full `prefers-reduced-motion` and `@media print` safety.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Clock-In-First Preserved:** `ClockHeroCard` remains the #1 top-most element on `/dashboard` immediately after login, upgraded with soft pastel mesh atmosphere, live pulsing clocked-in beacon, and expressive visual feedback.
- **Event & Announcement Cover Imagery:**
  - Add nullable `imageUrl String?` column on `Announcement` in `prisma/schema.prisma`.
  - Pre-generate 5 cohesive pastel event/announcement cover banners in `public/images/events/` plus 1 login hero illustration in `public/images/login-hero.png`.
  - Pre-assign matching covers to all seeded Events & Announcements in `prisma/seed.ts`.
  - Upgrade `AnnouncementFormModal` with a visual **Cover Image** selector (curated built-in gallery, local file upload compressed client-side to ≤1200px JPEG/WebP, optional HTTPS URL input, live preview, and Clear button).
  - Upgrade `AnnouncementsSection` cards with full-bleed cover banners, gentle hover zoom, glass category/pin badges, graceful fallback gradient when no image is set or load fails, and click-to-view Event Detail modal.
- **Zero-Dependency Motion & Transitions:**
  - Custom CSS `@keyframes` in `src/app/globals.css`: route `page-enter`, staggered `card-rise`, genuine `modal-backdrop-in` / `modal-panel-in`, `popover-in` (for `<Select>`), `float-slow`, `pulse-ring`, and pastel skeleton `shimmer`.
  - Route transition wrapper (`src/components/layout/PageTransition.tsx`) inside `AppShell` keyed by `usePathname()`.
  - `@media (prefers-reduced-motion: reduce)` honors user accessibility settings cleanly.
- **Cohesive Pastel Visual Upgrade Across All Pages:**
  - Responsive illustrated split `/login` screen featuring `public/images/login-hero.png`, floating pastel feature chips, and color-coded Demo Account cards.
  - Pastel-accented `AppShell` sidebar (distinct pastel icon tiles per section, animated active indicator, pastel ambient page wash).
  - Pastel KPI cards, deterministic pastel avatar badges on `TeamPulseSection` / `People` / `Attendance` / `Schedules`, pastel-polished `EmptyState`, and consistent pastel header strips + smooth tab/card transitions across `/dashboard`, `/schedules`, `/attendance`, `/requests`, `/payslips`, `/people`, and `/settings`.
- **White-Label Compatibility:** Keep `CompanySettings.brandColor` (`--brand-color`) driving primary CTAs, brand mark, and active highlights so template buyers can still re-brand in `/settings` effortlessly.

### Non-Goals
- Adding external animation or UI packages (`framer-motion`, `lottie`, `tailwindcss-animate`, etc.) — everything stays zero-dependency CSS + React + Lucide.
- External cloud object storage (S3/Cloudinary) for uploaded announcement images — local preset assets + bounded raster data URIs keep the template 100% self-contained on SQLite or PostgreSQL.
- Dark mode toggle or user-customizable theme builder beyond existing `brandColor`.
- Redesigning any business logic, RBAC rules, payroll formulas, or form field workflows.

### Anti-Goals
- **Visual clutter or low contrast:** Pastel surfaces must remain airy and readable (WCAG AA ink contrast on all text, badges, and tables).
- **Heavy or distracting motion:** Transitions stay quick (180ms–320ms) and tasteful; never block clicks or cause layout shift.
- **Breaking `@media print`:** Printable Payslips PDF must stay crisp white with zero ambient pastel background ink or animation artifacts.
- **Reintroducing native `<select>` elements:** Zero `<select>` tags allowed anywhere in `src/`.

---

## 3. Constraints

- **Stack:** Next.js 15 App Router, React 19, TypeScript 5, Tailwind CSS 4, Prisma 6, SQLite (PostgreSQL-ready), Zod 3, Lucide React, Vitest 3.
- **Security on `Announcement.imageUrl`:**
  - Server-side validation in `src/lib/announcement-service.ts` + Zod schemas in `/api/announcements` and `/api/announcements/[id]`:
    - Allow `null` / empty string (stored as `null`).
    - Allow safe local static paths matching `/^\/images\/[a-zA-Z0-9/_-]+\.(png|jpe?g|webp)$/` (rejecting `..` path traversal).
    - Allow `https://` URLs up to 500 characters (parsed via `new URL()`, strictly `protocol === "https:"`).
    - Allow bounded raster data URIs matching `/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/` up to **500,000 characters** (`~375 KB` binary; explicitly rejects `image/svg+xml`, `javascript:`, `http:`, and arbitrary schemes to eliminate stored XSS and DB bloat).
- **Database Migration & Dev Server Lock:** Adding `imageUrl String?` to `Announcement` requires `npx prisma generate && npx prisma db push` (if `next dev` locks `query_engine-windows.dll.node`, user stops `next dev` or runs `prisma generate` after restart).
- **Image Rendering:** Use standard `<img>` tags (not `next/image`) for event banners so local `/images/...`, `https://...`, and `data:image/...` URLs all render seamlessly without `next.config.ts` remote host whitelisting friction for buyers.

---

## 4. Approaches Considered & Selected

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Zero-Dependency CSS Motion + Generated Local Pastel Artwork + Preset Gallery & Upload** | Native CSS `@keyframes` & Tailwind transitions, 6 bespoke generated pastel PNGs in `public/images/`, inline pastel SVG accents, and `Announcement.imageUrl` supporting gallery presets + client-resized uploads + HTTPS URLs. | Clean CSS easing instead of spring-physics `layoutId` shared-element animations; zero added npm dependencies, zero React 19 hydration friction, fast offline-ready sellable template. | **Selected (approved by user)** |
| **2. Framer Motion (`framer-motion`) + Generated Artwork + Upload** | Uses `framer-motion` `AnimatePresence` and spring `layoutId` tab pills alongside the same pastel artwork and event images. | Adds `~40KB` gzipped dependency and extra client wrapper boilerplate across App Router pages. | Rejected |

---

## 5. Detailed Design

> Items marked **[My call]** are sensible defaults proposed for confirmation.

### 5.1 Pastel Palette & Ambient Visual System (`src/app/globals.css`)
- **Canvas Background:** Soft warm off-white (`#FAFBFD`) layered with subtle fixed radial pastel gradients (top-left soft lavender `rgba(199,210,254,0.35)`, top-right soft peach `rgba(254,215,170,0.28)`, bottom-left soft mint `rgba(167,243,208,0.25)`). Disabled inside `@media print`.
- **Pastel Token Utility Classes & `Badge` Tones:**
  - Extend `BadgeTone` in `src/components/ui/Badge.tsx` with `"peach" | "mint" | "lavender"` alongside existing tones, softly warming existing pill tones.
  - Add a tiny helper `src/lib/avatar-utils.ts` (`getPastelAvatarClass(seed: string)`) returning one of 6 harmonious pastel circle styles (lavender, mint, peach, sky, rose, violet) so employee avatars across `TeamPulseSection`, `People`, `Attendance`, and `Schedules` look warm and distinct.
- **CSS Animation Primitives (`src/app/globals.css`):**
  - `@keyframes pageEnter` (`opacity: 0; translateY(8px)` → `opacity: 1; translateY(0)`, `260ms cubic-bezier(0.22, 1, 0.36, 1)`)
  - `@keyframes cardRise` (staggered delays `.stagger-1` through `.stagger-6` at `45ms` increments)
  - `@keyframes modalBackdropIn` (`180ms`) and `@keyframes modalPanelIn` (`220ms`, `scale(0.96) translateY(6px)` → `scale(1) translateY(0)`) — wired directly into `Modal.tsx`!
  - `@keyframes popoverIn` (`150ms`, `scale(0.97) translateY(-4px)` → `scale(1) translateY(0)`) — wired directly into `Select.tsx`!
  - `@keyframes floatSlow` (`7s ease-in-out infinite`) for decorative pastel orbs & login artwork halo.
  - `@keyframes pulseRing` (`2.2s cubic-bezier(0.24, 0, 0.38, 1) infinite`) for the live emerald "Clocked In" beacon on `ClockHeroCard`.
  - `@media (prefers-reduced-motion: reduce)` sets animation durations to `0.01ms` and disables continuous floats/pulses.

### 5.2 Bespoke Local Artwork (`public/images/`)
Generate 6 style-consistent, high-craft **Airy Pastel flat-modern editorial illustrations** (soft pastel palette: lavender, mint, peach, sky, blush rose; clean modern geometry; zero garbled embedded text) via `image-generator`:
1. `public/images/login-hero.png` — Friendly diverse modern workplace / timekeeping & team collaboration scene on a clean pastel backdrop.
2. `public/images/events/town-hall.png` — Warm festive company town hall stage, celebration confetti, and award trophy in soft lavender, peach & gold pastels.
3. `public/images/events/holiday-calendar.png` — Cheerful pastel desk calendar with holiday stars, ribbons, and sunny Philippine tropical/festive accent.
4. `public/images/events/payroll-memo.png` — Clean pastel compensation envelope, sparkling checklist, and soft mint/lavender document graphic.
5. `public/images/events/team-wellness.png` — Outdoor team wellness & coffee break / outing scene in soft mint, sky & peach tones.
6. `public/images/events/office-announcement.png` — Expressive pastel megaphone with floating sparkles, speech bubbles, and workspace accents.

### 5.3 Events & Announcements Images (`Announcement.imageUrl`)
- **Prisma (`prisma/schema.prisma`):** Add `imageUrl String?` to `Announcement`.
- **Constants (`src/lib/constants.ts`):** Export `ANNOUNCEMENT_COVER_PRESETS` listing the 5 curated event covers (`id`, `label`, `category`, `url`).
- **Service (`src/lib/announcement-service.ts`):**
  - Export `validateAnnouncementImageUrl(raw: string | null | undefined): string | null` enforcing the security rules in Section 3.
  - Accept & return `imageUrl` in `AnnouncementDto`, `listAnnouncements`, `createAnnouncement`, `updateAnnouncement`.
  - Also enforce post-trim `>= 3` characters on `title`/`content` in `updateAnnouncement` **[My call: fixes deferred minor cleanly while editing this service]**.
- **Seed (`prisma/seed.ts`):** Pre-assign `/images/events/town-hall.png`, `/images/events/holiday-calendar.png`, and `/images/events/payroll-memo.png` to the 3 seeded posts (and backfill `imageUrl` idempotently if an existing seeded title has `imageUrl: null` **[My call]**).
- **UI (`AnnouncementFormModal.tsx` & `AnnouncementsSection.tsx`):**
  - `AnnouncementFormModal`: adds a **Cover Image** section with:
    1. 5-card visual **Preset Gallery** thumbnails (one-click select, active brand ring).
    2. **Upload Image** button accepting `.png/.jpg/.webp` (client `<canvas>` helper `src/lib/image-upload.ts` resizes to max width `1200px`, encodes WebP/JPEG quality `0.82`, validates `<= 500,000` chars before setting `imageUrl`).
    3. Optional **Image URL (`https://...`)** input + **Remove Cover** action + live cover preview banner.
  - `AnnouncementsSection`:
    - Cards feature a `h-36` cover banner (`<img>` with `object-cover` and smooth hover zoom) or a pastel category gradient + decorative Lucide icon header if `imageUrl` is null or errors out.
    - Floating translucent category & Pinned pills in top-left of banner; manager Pin/Edit/Archive controls in top-right (with error toast feedback on failure).
    - Clicking a card opens a clean **Event / Announcement Detail Modal** displaying the full-width cover image, date/location pastel chips, author metadata, and untruncated message **[My call]**.

### 5.4 Lively Pastel Upgrade Across App Shell, Login, Dashboard & Workspaces
- **Login (`/login`):** Split 2-column showcase (`lg:grid-cols-12`) on desktop (gracefully stacked on mobile):
  - Left editorial showcase panel: pastel gradient card hosting `public/images/login-hero.png`, concise tagline, and 3 pastel feature chips (Clock-In & Undertime Protection, PH Holiday Double Pay, Attendance-Linked Payslips).
  - Right sign-in card + pastel-tinted Demo Account buttons (lavender badge for Super Admin, sky badge for HR Admin, mint badge for Employee) with smooth hover lift & arrow glide.
- **AppShell (`AppShell.tsx` + `PageTransition.tsx`):**
  - Pastel-tinted sidebar (`bg-white/85 backdrop-blur-md`) with color-coded pastel icon pills per nav item, soft gradient active row highlight, warm user profile card with subtle gradient ring, and `<PageTransition>` wrapping `<main>` children.
- **Dashboard (`ClockHeroCard.tsx`, `dashboard/page.tsx`, `TeamPulseSection.tsx`):**
  - `ClockHeroCard` (#1 at top): airy pastel gradient surface (`from-indigo-50/70 via-white to-emerald-50/50`), two gentle `float-slow` pastel ambient orbs, inline pastel clock/sun-moon decorative badge, animated `pulse-ring` green indicator when clocked in, and elevated tactile Clock In / Clock Out CTA.
  - Employee & Admin KPI cards: soft pastel icon tiles + subtle pastel top border tint + gentle hover lift (`hover:-translate-y-0.5 hover:shadow-md`) + staggered `card-rise`. Fix Employee `Paid Leave Remaining` link directly to `/requests?tab=leave`.
  - `TeamPulseSection` table: pastel initials avatar circles (`getPastelAvatarClass`) next to each employee name.
- **Consistent Pastel Polish on All Workspace Pages:**
  - Add a compact **Page Hero Strip** (`src/components/ui/PageBanner.tsx`) with a soft pastel tint, pastel icon badge, title, subtitle, and right-side primary action slot on `/schedules`, `/attendance`, `/requests`, `/payslips`, `/people`, and `/settings`.
  - Upgrade stark `bg-slate-900` filter/scope pills on `/requests`, `/payslips`, `/schedules`, and `/attendance` to lively pastel-active / brand-tinted pills with smooth transitions.
  - Upgrade `EmptyState.tsx`, `Modal.tsx`, `Select.tsx`, `Button.tsx`, and `Card.tsx` with pastel touches and real CSS keyframe animations.

---

## 6. What's Left to the Builder

- Exact Tailwind utility classes, responsive breakpoints, and subtle opacity fine-tuning across components.
- Exact image generation prompts to ensure all 6 illustrations share one harmonious flat-modern Airy Pastel editorial style with zero text artifacts.
- Unit & integration tests covering `validateAnnouncementImageUrl` (local presets, valid HTTPS, valid raster data URI, rejection of `svg+xml` / `javascript:` / path traversal / oversized >500KB), `Announcement` `imageUrl` CRUD & seed backfill, and `getPastelAvatarClass`.
- Full verification (`tsc --noEmit`, zero native `<select>`, full Vitest suite, and production `next build` if `.next` is unlocked).
