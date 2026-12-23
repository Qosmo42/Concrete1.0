# ShopAI Design System (`/docs/DESIGN_SYSTEM.md`)

> **Authority:** Master visual contract + page-level overrides derived from `ui-ux-pro-max` stack/accessibility guidance and ShopAI's mandatory editorial/industrial hard constraints. Every contributor (**Habibur**, **Faiyaz**, **Jabir**, **Rishi**) must read this file before styling any route or component.

---

## 1. Hard Visual Constraints (Non-Negotiable)

1. **Color Ban:**
   - **NO** blue, **NO** purple/violet/indigo, **NO** cyan/magenta neon.
   - **NO** AI-style gradient meshes, hero gradients, glassmorphic glow blobs, or neon shadows.
2. **Theme Polarity:**
   - **Primary Light Mode (Default):** Crisp white (`#FFFFFF`) elevated cards on warm off-white canvas (`#F7F6F3`), sharp hairline borders (`#E5E2DC`), near-black ink (`#141413`), warm muted secondary ink (`#57544E`).
   - **Dark Mode (Supported via `prefers-color-scheme` / `.dark`):** True charcoal/obsidian canvas (`#0E0F10`), elevated surface (`#17191B`), crisp dark hairlines (`#26292C`), warm stone ink (`#F2F0EC`), muted stone (`#A39F97`).
3. **Editorial / Industrial Accent Palette:**
   - **Primary CTA / Active Accent:** Muted Terracotta / Rust `#B4532A` (hover `#9A4320`, dark mode `#C8643A`).
   - **Verified / In-Stock / Success:** Deep Forest Slate `#1F4E46` (tinted surface `#EBF2F0` in light, `#162C28` in dark).
   - **Warning / Low-Stock / Pending:** Muted Amber `#A16207` (tinted surface `#FEF7E6` in light, `#2D2211` in dark).
   - **Destructive / Error:** Brick Crimson `#B91C1C` (tinted surface `#FDF2F2` in light, `#2F1717` in dark).
4. **Icon Anti-Slop Rule:**
   - **NO** sparkle stars (`Sparkles`), glowing magic wands (`Wand2`), pulsing orbs, chat-bot brains (`Brain`), or generic "AI-powered" pill badges.
   - Use crisp geometric/editorial Lucide icons (`ArrowUpRight`, `SlidersHorizontal`, `PackageCheck`, `Scale`, `ShoppingBag`, `Layers`, `MessageSquare`, `LayoutGrid`) with `aria-hidden="true"` when decorative beside visible text.
   - Use plain, direct labels: `Advisor`, `Compare`, `Catalog`, `Cart`, `Orders`, `Messages`, `Dashboard`.
5. **Performance Budget (`< 2s` Perceived Load):**
   - Next.js **Server Components by default** — add `"use client"` only for interactive islands.
   - Self-hosted typography via **`next/font`** (zero external `<link>` font requests, zero layout shift).
   - Optimized images via **`next/image`** with explicit aspect ratios / dimensions.
   - Route-level skeleton loaders reserving exact layout bounds (zero CLS).
   - Paginated lists and **zero heavy animation libraries** (CSS transitions 150–200ms only; respect `prefers-reduced-motion`).

---

## 2. Master Design Tokens (CSS Custom Properties)

Defined in `frontend/src/app/globals.css`:

| Token | Light Mode | Dark Mode | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `#F7F6F3` | `#0E0F10` | Page background |
| `--bg-surface` | `#FFFFFF` | `#17191B` | Cards, inputs, sticky navbar |
| `--bg-subtle` | `#EFECE6` | `#1F2225` | Secondary buttons, muted chips, skeleton base |
| `--border-hairline` | `#E5E2DC` | `#26292C` | 1px sharp borders & dividers |
| `--ink-primary` | `#141413` | `#F2F0EC` | Headings, body copy (>= 14:1 contrast) |
| `--ink-secondary` | `#57544E` | `#A39F97` | Captions, metadata, placeholders (>= 5.5:1 contrast) |
| `--accent-primary` | `#B4532A` | `#C8643A` | Primary CTA buttons, active focus rings |
| `--accent-primary-hover` | `#9A4320` | `#D9774F` | Primary CTA hover state |
| `--accent-forest` | `#1F4E46` | `#2E7468` | Verified / in-stock / delivered badges |
| `--accent-amber` | `#A16207` | `#D9911A` | Warnings, pending status, low stock |
| `--accent-danger` | `#B91C1C` | `#DC2626` | Validation errors, destructive actions |

---

## 3. Typography & Layout Rhythm

- **Primary Sans (`--font-sans`):** `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`) via `next/font/google`.
- **Technical Mono (`--font-mono`):** `IBM Plex Mono` (weights `400`, `500`, `600`) via `next/font/google` — used for prices (`tabular-nums`), SKUs, order IDs, payment refs, and endpoint badges.
- **Scale & Rhythm:** 4px/8px spacing grid; max content width `max-w-7xl` (`1280px`) with `px-4 sm:px-6 lg:px-8`; sharp `rounded-md` / `rounded-lg` corners (no overly bubbly pill cards); 1px hairline borders instead of heavy drop shadows.

---

## 4. Accessibility & Interaction Checklist (`ui-ux-pro-max` + shadcn/ui)

- All normal text maintains **>= 4.5:1** contrast in both light and dark modes.
- All interactive elements include `cursor-pointer` and a visible `focus-visible:ring-2` ring (`--accent-primary`).
- Every form field uses an explicit `<Label htmlFor>` + Zod schema validation (`zodResolver`) + inline error text linked to the field.
- Decorative icons beside visible text include `aria-hidden="true"`.
- Hover/press transitions are `150ms` color/border shifts only (no layout-shifting transforms) and respect `prefers-reduced-motion`.

---

## 5. Page-Level Overrides

### `/` — Home / Landing (Habibur)
- Clean editorial masthead on `#FFFFFF` surface with `1px solid #E5E2DC` border (zero hero gradient).
- Direct typographic hierarchy + 6-card module directory grid with plain geometric icons (`ArrowUpRight`, `ShoppingBag`, `PackageCheck`, `SlidersHorizontal`, `MessageSquare`, `Scale`).

### `/login`, `/register`, `/profile` — Auth & Account (Habibur)
- Centered single-column `max-w-md` (`max-w-2xl` for `/profile`) cards on `#F7F6F3` canvas.
- Crisp hairline card border, clear inline Zod field errors, demo credential quick-fill buttons on `/login`.

### `/products` & `/products/[id]` — Catalog & PDP (Faiyaz — Phase 2)
- **Layout:** Left filter rail (`SlidersHorizontal`) on desktop (`260px`) + 3-column product grid; collapsible filter bar on mobile.
- **Cards:** `aspect-[4/3]` `next/image`, monospace tabular price, deep forest slate `#1F4E46` stock badge, terracotta `#B4532A` primary "Add to Cart" CTA.
- **Skeletons:** Reserve exact card image + title + price heights to eliminate CLS.

### `/cart`, `/checkout`, `/orders` — Commerce & Tracking (Jabir — Phase 2)
- **Cart & Checkout:** 2-column split (`lg:grid-cols-12`: 8 cols line items/form, 4 cols sticky summary card).
- **Orders:** Horizontal 4-step editorial status stepper (`PENDING` amber -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED` forest slate) with monospace `paymentRef`.

### `/dashboard` & `/messages` — Operations & Real-Time Chat (Rishi — Phase 3)
- **Dashboard:** Dense tabular layout (`8px–16px` cell padding), crisp hairline row dividers, clear stock warning badges (`#A16207` when `stock < 10`).
- **Messages:** 2-pane split (room list sidebar + active message thread) with crisp message bubbles (`#FFFFFF` received, `#141413` / `#B4532A` sent — zero neon colors).

### Phase 4 — Advisor & Comparator Drawer (Habibur + Team)
- Plain editorial trigger label (`Advisor` / `Compare`) with `Scale` or `ArrowUpRight` icon — strictly zero sparkle icons or AI-slop badges.
