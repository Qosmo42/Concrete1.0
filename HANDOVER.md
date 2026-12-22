# Tech Tears Ltd. — Project Handover Guide

> **Live Production Site:** https://tech-tears-revamp.vercel.app
> **GitHub Repository:** https://github.com/raza-ahmed-khan360/tech-tears-revamp (`main`)
> **Vercel Team / Project:** `Raza Ahmed's projects` → `tech-tears-revamp`
> **Stack:** Next.js `16.5.3` (App Router, Turbopack) · React `19.3.1` · TypeScript `5` · Tailwind CSS `4.3.3` · Framer Motion `15.0.3` · Lucide React `1.94.0`

---

## 1. Local Development Setup

### Prerequisites
- **Node.js** `20+` (verified on `v22.19.0`)
- **npm** `10+`

### Run Locally
```bash
git clone https://github.com/raza-ahmed-khan360/tech-tears-revamp.git
cd tech-tears-revamp
npm install
npm run dev
```
Open http://localhost:3000 in your browser.

### Quality & Build Commands
```bash
npm run lint          # ESLint (Next.js + React 19 hooks + TypeScript)
npx tsc --noEmit      # Strict TypeScript typecheck
npm run build         # Production build (prerenders /, /shop, and all /products/[slug])
npm run start         # Run production server locally on port 3000
```

---

## 2. Owner Go-Live Checklist (Updating Live Content)

Almost all business details, products, hero slides, brands, and solutions live in **one file**: `src/data/site.ts`.

### A. Update Company Contact & WhatsApp Number
Open `src/data/site.ts` and edit `SITE_CONFIG`:

```ts
export const SITE_CONFIG = {
  name: "Tech Tears Ltd.",
  tagline: "Authorized IT Hardware & Enterprise Solutions",
  currency: "GH₵",
  location: "Accra, Ghana",
  address: "Oxford Street, Osu · Accra, Ghana",
  phoneDisplay: "+233 50 000 0000",
  phoneHref: "tel:+233500000000",
  whatsappNumber: "233500000000", // International format WITHOUT "+" or spaces
  email: "sales@techtearsltd.com",
  hours: {
    weekdays: "Mon – Fri · 08:30 – 18:00",
    saturday: "Saturday · 09:30 – 16:00",
  },
} as const;
```

> **Important:** `whatsappNumber` must be digits only in international format (e.g., `233241234567`). Every product card, detail page CTA, solution card, floating WhatsApp button, and inquiry composer reads from this single value.

### B. Add, Edit, or Remove Products
In `src/data/site.ts`, edit the `PRODUCTS` array. Each product automatically appears on `/shop`, powers quick search (`⌘K` / `Ctrl+K`), and generates its own static route at `/products/<slug>`:

```ts
{
  id: "unique-id",
  slug: "url-friendly-slug",           // Route becomes /products/url-friendly-slug
  sku: "TT-HP-840G11",
  name: "HP EliteBook 840 G11",
  brand: "HP",                         // Matches brand filter on /shop
  category: "laptops",                 // laptops | printers | monitors | networking | security | power | accessories
  categoryLabel: "Laptops",
  price: 18400,                        // Numeric value; formatted automatically with SITE_CONFIG.currency
  comparePrice: 19800,                 // Optional strikethrough reference price
  specLine: 'Core Ultra 7 · 16GB DDR5 · 512GB NVMe · 14" WUXGA',
  summary: "One crisp factual sentence describing the unit.",
  image: "/images/hero-laptop.jpg",
  gallery: ["/images/hero-laptop.jpg", "/images/showcase-computing.jpg"],
  badge: "Featured",                   // Optional: "Featured" | "New" | "Corporate" | "Popular"
  inStock: true,
  warranty: "1-Year Authorized HP Warranty",
  specs: [
    { label: "Processor", value: "Intel Core Ultra 7 155U (12-Core)" },
  ],
  highlights: [
    "Concise factual highlight bullet",
  ],
}
```

### C. Replace or Add Images
Place optimized `.jpg` / `.webp` / `.png` files inside `public/images/` and reference them as `"/images/<filename>"`:
- **Hero slides (`HERO_SLIDES`):** Recommended `16:10` or `16:9` landscape (`~1600×1000`), cool/light clean studio backgrounds.
- **Products & Department Showcases:** Recommended `4:3` landscape (`~1200×900`) on light neutral/cool studio backdrops to preserve the editorial aesthetic.

---

## 3. Feature Maintenance Reference

### Direct WhatsApp Inquiry Flow (`src/lib/whatsapp.ts`)
- **No cart / checkout** by design — pure inquiry-based sales flow.
- `buildProductWhatsAppUrl(product, quantity)` formats:
  - Product name, SKU, listed price, and selected quantity (`ProductDetailClient` also appends any optional delivery/corporate note).
- `buildGeneralWhatsAppUrl(topic, customMessage)` handles the Hero CTAs, Technology Solutions cards, Header button, Floating button, and the Homepage Inquiry Composer.

### First-Visit-Only Homepage Preloader (`src/components/HomePreloader.tsx`)
- Runs **only on the first visit to `/`** within a browser session using `window.sessionStorage.getItem("techtears_home_intro_v1")`.
- Navigating to `/shop` or `/products/[slug]` and returning to `/` does **not** replay the loader.
- **To test/replay locally:** Open an Incognito window or run `sessionStorage.removeItem("techtears_home_intro_v1")` in browser DevTools and refresh `/`.
- **To adjust duration:** Change the `1600` ms timeout in `HomePreloader.tsx`.

### Brand Logo (`src/components/BrandLogo.tsx`)
- Rendered as a crisp inline SVG with two variants (no grey text, no grey box):
  - `<BrandLogo variant="light" />` — Midnight Navy (`#081529`) + Signal Red (`#E11D2E`) for white headers.
  - `<BrandLogo variant="dark" />` — Pure White (`#FFFFFF`) + Signal Red (`#F42537`) for deep navy footer & preloader.

### Design Tokens (`src/app/globals.css`)
- All cool-palette CSS custom properties (`--bg-canvas`, `--bg-ice`, `--bg-midnight`, `--ink-navy`, `--accent-cobalt`, `--accent-glacier`, `--border-hairline`) are centralized at the top of `src/app/globals.css`.
- Fonts (`Playfair Display` + `Source Serif 4`) are configured in `src/app/layout.tsx` via `next/font/google`.

### Shop Filtering & Quick Search
- `/shop` reads `?category=` and `?brand=` query params on load (e.g., `/shop?category=printers`, `/shop?brand=HP`).
- Pressing **`⌘K`** (macOS) or **`Ctrl+K`** (Windows/Linux) anywhere on the site opens the instant hardware search modal inside `Navbar.tsx`.

---

## 4. Vercel Hosting, Auto-Deploys & Custom Domain

### Current Production Setup
- Hosted under personal team **`Raza Ahmed's projects`** on project **`tech-tears-revamp`**.
- Default production domain: https://tech-tears-revamp.vercel.app

### Enable Automatic Deploys on `git push`
Because the initial deployment was triggered directly before GitHub Login Connection was linked on Vercel:
1. Open **Vercel Dashboard → `tech-tears-revamp` → Settings → Git**.
2. Click **Connect Git Repository** and select **`raza-ahmed-khan360/tech-tears-revamp`** (`main`).
3. Go to **Settings → Build and Development Settings → Install Command**, toggle **Override** OFF (so Vercel uses standard `npm install` directly from the linked repo).
4. Future pushes to `main` will automatically build and deploy to production.

### Attach a Custom Domain (e.g., `techtearsltd.com`)
1. Go to **Vercel Dashboard → `tech-tears-revamp` → Settings → Domains**.
2. Add your apex domain (`techtearsltd.com`) and `www.techtearsltd.com`.
3. Configure DNS records at your domain registrar as instructed by Vercel (`A` record `76.76.21.21` for apex, `CNAME` `cname.vercel-dns.com` for `www`). SSL certificates provision automatically.

---

## 5. Technical Guardrails for Future Edits

1. **Next.js 16 Cache Components (`next.config.ts`):** `cacheComponents: true` is enabled. Do not call `new Date()` or `Math.random()` directly inside statically prerendered Server Components (move dynamic values to Client Components or keep copyright/static labels literal).
2. **`useSearchParams()` in App Router:** Keep `ShopCatalogClient` wrapped inside `<Suspense>` in `src/app/shop/page.tsx` so static prerendering succeeds cleanly.
3. **React 19 ESLint Rules:** Avoid calling `setState` synchronously inside `useEffect` bodies (`react-hooks/set-state-in-effect`); schedule external browser-API state sync asynchronously or via event callbacks.
4. **No Cart / Zero-Fluff Tone:** Keep copy factual (model, specs, warranty, price) and preserve generous whitespace across all sections to stay aligned with the brand direction.
