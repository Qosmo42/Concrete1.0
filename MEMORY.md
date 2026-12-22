# Project Memory — Tech Tears Ltd. Website Revamp

> Last updated: 2026-12-22
> Purpose: Persistent single-source context for all decisions, design rules, architecture, deployments, and next steps completed so far.

---

## 1. Project Identity & Live Links

| Key | Value |
| :--- | :--- |
| **Brand** | Tech Tears Ltd. (Authorized IT Hardware & Enterprise Solutions — Accra, Ghana) |
| **Live Production URL** | https://tech-tears-revamp.vercel.app (verified HTTP `200`, publicly accessible) |
| **GitHub Repository** | https://github.com/raza-ahmed-khan360/tech-tears-revamp (Public, branch `main`) |
| **GitHub Owner** | `raza-ahmed-khan360` (Personal account — **do NOT use Go Execution org**) |
| **Vercel Team / Scope** | `Raza Ahmed's projects` (`team_PFDeUBMebck4zqebOgXpXOtB`) |
| **Vercel Project** | `tech-tears-revamp` (`prj_u6quL3gHIVG6x9xutrc8kF80SypH`) |
| **Local Workspace** | `d:\Lenovo\Business Model\tech-tears-reavamp` |

---

## 2. Reference Sites Studied

All three references provided by the user are Ghanaian IT hardware, electronics, and office solutions retailers:

1. **Canwest Limited** (`https://canwestltd.com/`)
   - Adopted: Top utility strip, hero slider, alternating 50/50 department split showcases, 4-card *"Why Shop With Us"* trust bar, dark 3×2 **"Technology Solutions"** grid, 4-column dark footer + WhatsApp CTA.
   - Removed: Loud red promo clutter and heavy marketing paragraphs.
2. **Get4Less Ghana** (`https://get4lessghana.com/`)
   - Adopted: Partner brand strip, category tile selector, structured department showcase cards with brand chips, trust pillars.
   - Removed: Repetitive carousel sprawl and festive ribbon noise.
3. **CompuGhana** (`https://compughana.com/`)
   - Adopted: Airy whitespace rhythm, crisp 4-column product cards, continuous partner marquee, focused bottom lead-capture band.

---

## 3. Non-Negotiable Design & UX Decisions

* **Aesthetic Direction:** *Nordic Editorial Commerce* — bold, clean, professional, generous whitespace, anti-AI-slop, zero fluffy copy.
* **Typography (100% Serif):**
  * Display / Headings / Product Titles: **`Playfair Display`** (`--font-playfair`, with refined italic cobalt accents)
  * Body / Technical Specs / UI / Tabular Pricing: **`Source Serif 4`** (`--font-source-serif`, `tabular-nums`)
* **Strictly Cool Color Palette** (`src/app/globals.css`):
  * Canvas & Surfaces: Glacial White (`#FFFFFF`), Ice Mist (`#F4F7FA`), Frost (`#E7EEF6`)
  * Dark Sections & Footer: Deep Midnight Navy (`#061224`), Card Navy (`#0C1D36`), Abyssal Navy (`#040B16`)
  * Typography & Hairlines: Ink Navy (`#081529`), Cool Slate (`#2C435E`), Muted Fjord (`#5B7491`), Border Hairline (`#D8E3EF`)
  * Accents: Royal Cobalt (`#1B4FD8`), Glacier Sky (`#38BDF8`)
* **Logo Rule ("No Grey"):**
  * User explicitly requested not to use the grey logo version/background.
  * Implemented as a crisp inline vector SVG (`src/components/BrandLogo.tsx`) faithful to the Tech Tears circuit-`E` logo:
    * Light variant (header): **Deep Midnight Navy (`#081529`)** + **Signal Red (`#E11D2E`)** circuit `E` & bar.
    * Dark variant (footer & preloader): **Pure White (`#FFFFFF`)** + **Signal Red (`#F42537`)** circuit `E` & bar, with zero grey background box.
* **Conversion Model (Pure WhatsApp Inquiry — NO Cart):**
  * Owner requested an inquiry-based storefront without a traditional e-commerce cart/checkout.
  * Every product card, solution card, contact form, and product detail page routes directly to Tech Tears' WhatsApp (`src/lib/whatsapp.ts`) with pre-filled product name, SKU, listed price, selected quantity, and optional customer note.
* **First-Visit-Only Homepage Preloader (`src/components/HomePreloader.tsx`):**
  * Deep abyssal navy curtain (`#040B16`) revealing the white/red Tech Tears logo and a slender cobalt-glacier hairline progress bar before lifting smoothly.
  * Persisted via `sessionStorage` (`techtears_home_intro_v1`) so it runs **only once per session on first homepage load** and never replays when navigating back to `/` from `/shop` or `/products/[slug]`.

---

## 4. Tech Stack & Codebase Architecture

* **Framework:** Next.js `16.5.3` (App Router, Turbopack, Cache Components)
* **UI / Motion / Icons:** React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, Framer Motion `15.0.3`, Lucide React `1.94.0`

### Key Files

| Path | Responsibility |
| :--- | :--- |
| `src/app/layout.tsx` | Loads `Playfair_Display` & `Source_Serif_4` via `next/font/google`, global SEO metadata |
| `src/app/globals.css` | Cool color palette CSS custom properties, typography helpers, marquee & nav underline animations |
| `src/app/page.tsx` | Homepage combining preloader + all 7 editorial sections + navbar/footer/floating WhatsApp |
| `src/app/shop/page.tsx` | Full interactive Hardware Catalog (`/shop`) wrapped in `<Suspense>` |
| `src/app/products/[slug]/page.tsx` | Statically generated Product Detail Pages (12 routes) with dynamic metadata |
| `src/data/site.ts` | Single source of truth for `SITE_CONFIG`, `HERO_SLIDES`, `PARTNER_BRANDS`, `CATEGORIES`, `PRODUCTS` (12 mockup items), `SOLUTIONS` (6), `TRUST_STANDARDS` (4) |
| `src/lib/whatsapp.ts` | `buildProductWhatsAppUrl()` & `buildGeneralWhatsAppUrl()` pre-filled WhatsApp link builders |
| `src/components/BrandLogo.tsx` | Crisp vector Tech Tears Ltd. logo (`light` navy/red & `dark` white/red variants) |
| `src/components/HomePreloader.tsx` | First-visit-only sessionStorage homepage curtain preloader |
| `src/components/MotionPrimitives.tsx` | Restrained `Reveal`, `StaggerGrid`, `StaggerItem` using `EDITORIAL_EASE` (`[0.22, 1, 0.36, 1]`) |
| `src/components/Navbar.tsx` | Top utility strip, sticky header, mobile drawer, and `⌘K` / `Ctrl+K` Quick Search modal |
| `src/components/HeroSection.tsx` | 3-slide asymmetrical editorial split hero with progress indicators |
| `src/components/PartnerStrip.tsx` | Seamless cool-slate authorized partner brand marquee |
| `src/components/CategoryStrip.tsx` | 7-column department selector linking to `/shop?category=...` |
| `src/components/FeaturedSection.tsx` | Tabbed 4-column featured hardware grid with Framer Motion underline |
| `src/components/DepartmentShowcases.tsx` | Alternating 50/50 department spotlights (Computing & Office Printing) |
| `src/components/SolutionsSection.tsx` | Deep Midnight Navy 3×2 Technology Solutions hairline grid (`01`–`06`) |
| `src/components/TrustAndInquirySection.tsx` | 4-column standards strip + 3-field direct WhatsApp inquiry composer |
| `src/components/ProductCard.tsx` | Reusable hardware card with studio stage, spec line, price, details link & WhatsApp CTA |
| `src/components/ShopCatalogClient.tsx` | Live category pills, brand filter, search, sort (`featured`, `price-asc`, `price-desc`), sourcing bar |
| `src/components/ProductDetailClient.tsx` | Studio image gallery, highlights, quantity selector with live total, note input, WhatsApp CTA, Call/Copy actions, specs table, related products |
| `src/components/Footer.tsx` | 4-column deep navy footer |
| `src/components/FloatingWhatsApp.tsx` | Discreet bottom-right WhatsApp pill (used on `/` and `/shop`, omitted on `/products/[slug]`) |
| `public/images/*` | 8 bespoke cool-lit studio hardware images (`hero-laptop.jpg`, `hero-office-print.jpg`, `hero-security-network.jpg`, `showcase-computing.jpg`, `showcase-printing.jpg`, `prod-monitor.jpg`, `prod-ups.jpg`, `prod-accessories.jpg`) |

---

## 5. Verification & Fixes Log

* **React 19 Lint Fix (`HomePreloader.tsx`):** Avoided synchronous `setState` in `useEffect` (`react-hooks/set-state-in-effect`) by scheduling visibility inside `requestAnimationFrame`.
* **Next.js 16 Cache Components Fix (`Footer.tsx`):** Replaced `new Date().getFullYear()` with static `2026` so `/` prerenders cleanly without blocking on current time.
* **Build & Lint:** `npx tsc --noEmit`, `npm run lint`, and `npm run build` all passed with **0 errors / 0 warnings** across all 18 prerendered routes.
* **Live Browser Verification (`1440×900` Desktop & `390×844` Mobile):**
  * Verified first-visit preloader plays once and does not replay on return navigation.
  * Verified 0 console errors, 0 failed network requests, 0 horizontal overflow.
  * Verified `/shop` category/brand/search filtering and `/products/hp-elitebook-840-g11` quantity `+` updates estimated total & WhatsApp `wa.me` payload dynamically.
* **Post-Inspection Polish:**
  * Removed `<FloatingWhatsApp />` from `/products/[slug]` so it cannot overlap the `Call Sales` and `Copy Specs` buttons.
  * Lowered scroll-reveal `viewport.amount` (`0.05`) and tightened durations (`0.48s–0.52s`) so fast scrolling never catches sections mid-fade.
* **Deployment Note:**
  * Initial `create_git_project` / `gitSource` deploy returned `git_info_fail` because Vercel's GitHub Login Connection was not linked to the newly created repo yet.
  * Deployed cleanly to production (`dpl_CGdEksiAjLTuZicnhc9M4MVa2DHe`) via Vercel MCP pulling directly from public `https://github.com/raza-ahmed-khan360/tech-tears-revamp` during install.

---

## 6. Pending / Next Steps (Before Owner Handover)

1. **Swap in Live Owner Info (`src/data/site.ts`):**
   - Update `SITE_CONFIG.whatsappNumber` (international format without `+`, e.g., `23324XXXXXXX`), `phoneDisplay`, `phoneHref`, `address`, `email`, and `hours`.
2. **Swap Mockup Catalog for Real Inventory (`src/data/site.ts`):**
   - Replace/expand the 12 mockup entries in `PRODUCTS` with Tech Tears' live SKUs, real `GH₵` pricing, and real product images if provided.
3. **Optional — Enable Automatic Git Deploys on Vercel:**
   - In Vercel Dashboard → `tech-tears-revamp` → **Settings → Git**, connect `raza-ahmed-khan360/tech-tears-revamp`, and reset **Build & Development Settings → Install Command** back to default (`npm install` / auto) so every future `git push` deploys automatically.
