# Atomic Phase Plan — LingkarKarya Club (Membership & Komunitas / Forum)

Target Repository: `membership-komunitas-forum`  
Stack: Next.js 16 (App Router) · React 19 · TypeScript Strict · Tailwind CSS v4 · Serwist PWA · Bun Test

---

## Phase 1: Foundation Cleanup, Branding & Design Tokens
- [ ] Delete `src/app/demo-encryption/` per `GUIDELINE.md`.
- [ ] Update `e2e/app.test.ts` (remove `demo-encryption/actions` import & suites, update manifest assertion to `"LingkarKarya Club"`).
- [ ] Update `playwright/app.browser.ts` to assert LingkarKarya Club homepage & routes instead of `demo-encryption`.
- [ ] Update `.env`, `src/app/manifest.ts`, `src/app/sitemap.ts`, `src/lib/seo.ts`, and `src/app/layout.tsx` metadata/viewport theme colors.
- [ ] Configure safe SVG handling in `next.config.ts` (`dangerouslyAllowSVG`, `contentDispositionType`, `contentSecurityPolicy`).
- [ ] Update `src/app/globals.css` with Warm Community Plum & Amber palette tokens (`:root`, `.dark`, `@theme inline`).
- [ ] Keep `src/app/_components/theme-switcher.tsx` & `language-switcher.tsx` intact and unrendered.
- [ ] Update `src/dictionaries/id.json` & `src/dictionaries/en.json` with identical keys (preserving existing top-level keys for `i18n.test.ts`).

## Phase 2: Visual Assets, Data Fixtures & Domain Utilities
- [ ] Create custom inline SVG icon set at `src/app/_components/icons.tsx` (zero external icon packages).
- [ ] Create bespoke SVG assets in `public/images/` (hero visual, 6 premium content covers, 7 member avatars) rendered via `next/image`.
- [ ] Define TypeScript types in `src/lib/membership-types.ts`.
- [ ] Create dummy JSON data in `src/data/`:
  - `plans.json` (Gratis, Pro Bulanan, Pro Tahunan + perbandingan fitur + FAQ)
  - `members.json` (Demo accounts & direktori member aktif)
  - `contents.json` (Artikel mendalam, video rekaman, template downloadable)
  - `forum.json` (Channel topik, thread diskusi awal, komentar/balasan bersarang)
  - `community.json` (Manfaat keanggotaan, testimoni member, agenda komunitas)
- [ ] Implement pure domain helpers in `src/lib/membership-utils.ts` (access gating, pricing discount calculation, IDR formatting, forum filtering/sorting/nested reply & upvote helpers).
- [ ] Implement SSR-safe `localStorage` persistence & reactive hooks (`src/lib/storage.ts`, `src/app/_hooks/use-membership.ts`, `src/app/_hooks/use-forum.ts`).
- [ ] Write unit tests in `src/lib/__tests__/membership.test.ts` covering access gating, pricing discount math, and forum state helpers.

## Phase 3: Shared UI Components
- [ ] `src/app/_components/site-header.tsx` (Responsive sticky navbar, mobile drawer, live member badge + quick account popover)
- [ ] `src/app/_components/site-footer.tsx` (Brand info, navigation columns, copyright)
- [ ] `src/app/_components/member-badge.tsx` (Tier badges: Tamu, Gratis, Pro Bulanan, Pro Tahunan, Mentor)
- [ ] `src/app/_components/demo-account-switcher.tsx` (1-klik switch Tamu / Gratis / Pro Bulanan / Pro Tahunan)
- [ ] `src/app/_components/paywall-gate.tsx` (Clean lock overlay & upgrade/login actions for non-Pro members)
- [ ] `src/app/_components/pricing-toggle.tsx` (Bulanan vs Tahunan toggle with 20% savings badge)
- [ ] `src/app/_components/content-card.tsx` (Library card with cover, type badge, lock state, bookmark button)
- [ ] `src/app/_components/thread-card.tsx` (Forum thread card with upvote button, topic tag, reply count, author tier badge)

## Phase 4: Pages & Interactive Flows
- [ ] `/` (`src/app/page.tsx`) — Community homepage (hero, value prop, preview konten eksklusif, diskusi aktif, manfaat, testimoni, agenda, CTA)
- [ ] `/langganan` (`src/app/langganan/page.tsx` + `pricing-client.tsx`) — Pricing toggle, feature matrix, FAQ, simulated instant tier activation
- [ ] `/login` (`src/app/login/page.tsx` + `login-client.tsx`) — Login/Register tabs + 1-click demo login cards
- [ ] `/member` (`src/app/member/page.tsx` + `member-client.tsx`) — Dashboard member, tier status & expiry, profile edit, saved contents, forum stats, quick switcher, member directory
- [ ] `/konten` (`src/app/konten/page.tsx` + `content-library-client.tsx`) — Filterable premium library
- [ ] `/konten/[slug]` (`src/app/konten/[slug]/page.tsx` + `content-detail-client.tsx`) — Full article/video/template reader with paywall gate
- [ ] `/forum` (`src/app/forum/page.tsx` + `forum-client.tsx`) — Channel filter, search, sort, create thread modal/form, persistent upvote
- [ ] `/forum/[id]` (`src/app/forum/[id]/page.tsx` + `thread-detail-client.tsx`) — Thread detail, nested replies, upvote, reply composer

## Phase 5: Quality Gates & Deployment
- [ ] `bun run format`
- [ ] `bun run typecheck`
- [ ] `bun run lint`
- [ ] `bun test`
- [ ] `bun run build`
- [ ] Commit & push to `origin master`
