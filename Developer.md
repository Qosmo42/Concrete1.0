# Crescent & Co. — Developer & Maintenance Guide

Welcome to the **Crescent & Co.** codebase. This document is written as an end-to-end handbook for maintaining, customizing, and extending the website—even if you are newer to Next.js, React, or Prisma.

It explains:
1. How the project is organized (every folder and file and what connects to what)
2. How data travels from the database to the browser and back
3. How the Prisma database schema works in plain English
4. How to connect **Cloudinary** (and switch databases if needed)
5. The exact order of folders and files to edit when making changes—including a **complete step-by-step walkthrough for adding multiple authors (e.g., 2+ authors) to an article**

---

## 1. Big-Picture Overview & Tech Stack

This is a **pure JavaScript (`.js` / `.jsx`) Next.js 16 App Router** website with a built-in **Administrator CMS Portal** (`/admin`). There is no TypeScript in this project.

| Layer | Technology | What It Does |
| --- | --- | --- |
| **Framework** | Next.js `16.5.1` (App Router) | Renders public pages on the server, serves API endpoints (`/api/*`), and powers the admin dashboard (`/admin/*`). |
| **UI Library** | React `19.3.1` | Builds pages and interactive components. |
| **Styling** | Tailwind CSS `4.3.3` + `src/app/globals.css` | Utility classes plus brand colors (`#001C48` navy, `#00337A` cobalt, `#00C2D1` cyan, `#9AF4EE` mint) and `.crescent-prose` article typography. |
| **Database & ORM** | Prisma `6.19.3` (`@prisma/client`) | Talks to SQLite (`prisma/dev.db`) locally, or MySQL / PostgreSQL in production. |
| **Validation** | Zod `4.6.7` (`src/lib/validators.js`) | Checks incoming form/API payloads before saving to the database. |
| **Rich Text Editor** | TipTap (`@tiptap/react`) + `sanitize-html` | Lets admins format articles cleanly and strips unsafe HTML before saving/rendering. |
| **Media Storage** | Local `public/uploads/` or **Cloudinary** (`cloudinary`) | Stores uploaded images and MP4/WebM videos. |
| **Icons** | `lucide-react` + `src/components/ui/SocialIcons.jsx` | All UI icons and social brand SVGs. |

### Two Golden Rules in This Codebase
1. **Path Alias `@/`**: In `jsconfig.json`, `@/*` maps directly to `./src/*`. So `import { prisma } from "@/lib/prisma"` always means `src/lib/prisma.js`.
2. **Server Components vs. Client Components**:
   - Files **without** `"use client"` at the top (like `src/app/page.jsx`, `src/app/insights/[slug]/page.jsx`, `src/components/layout/PublicShell.jsx`) run **only on the server**. They can query `prisma` directly and read secrets from `.env`.
   - Files **with** `"use client"` at the top (like `src/components/contact/ContactForm.jsx`, `src/components/admin/ArticlesManager.jsx`) run **in the visitor's browser**. They **cannot** import `prisma` directly; instead they call `/api/...` routes using `fetch()`.

---

## 2. Folder & File Map (How Everything Connects)

```text
crescentandco-js/
├── .env                     # Active secrets & config (DATABASE_URL, SESSION_SECRET, Cloudinary, admin seed)
├── .env.example             # Template showing all supported environment variables
├── jsconfig.json            # Enables `@/*` -> `./src/*` imports for JavaScript
├── next.config.mjs          # Next.js config (reactCompiler, Cloudinary image domain, Tailwind Turbopack rule)
├── eslint.config.mjs        # ESLint config using eslint-config-next/core-web-vitals
├── package.json             # NPM scripts (`dev`, `build`, `start`, `lint`, `db:push`, `db:seed`, `admin:create`)
├── prisma/
│   ├── schema.prisma        # Database tables, columns, and relationships (source of truth)
│   ├── seed.mjs             # Populates starter settings, practice areas, categories, and starter articles
│   └── dev.db               # Local SQLite database file
├── scripts/
│   └── create-admin.mjs     # CLI script to create/update the single AdminUser account
├── public/
│   └── uploads/             # Local fallback folder for uploaded images and `/uploads/videos/`
└── src/
    ├── lib/                 # Shared backend helpers (DB, auth, queries, validation, storage, sanitization)
    ├── components/          # Reusable UI blocks (public site + admin portal)
    └── app/                 # Routes: public pages, `/admin` pages, and `/api` endpoints
```

### A. Root Configuration & Scripts

- **`package.json`**:
  - `npm run dev` → starts the Next.js development server (`next dev`).
  - `npm run lint` → runs ESLint (`eslint`) across all `.js`, `.jsx`, and `.mjs` files.
  - `npm run db:push` → pushes `prisma/schema.prisma` changes to the database.
  - `npm run db:seed` → runs `node prisma/seed.mjs` to insert default content.
  - `npm run admin:create` → runs `node scripts/create-admin.mjs` to create or update the single admin login.
- **`next.config.mjs`**:
  - Enables `reactCompiler: true`.
  - Allows Next.js images from `https://res.cloudinary.com`.
  - Configures Turbopack CSS loading via `@tailwindcss/turbopack`.
- **`jsconfig.json`**: Configures JavaScript module resolution and `@/*` → `./src/*`.
- **`scripts/create-admin.mjs`**: Reads `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME` from `.env` (or CLI arguments), hashes the password with Node's `crypto.scryptSync`, and enforces a **single** `AdminUser` row in the database.

---

### B. `src/lib/` — The Brain & Utility Layer

Every backend route and server page relies on these 7 files:

1. **`src/lib/prisma.js`**:
   - Creates and exports a single shared `prisma` (`PrismaClient`) instance stored on `globalThis` during development so hot-reloading does not open too many database connections.
2. **`src/lib/queries.js`**:
   - Exports cached read helpers for public pages (wrapped with React `cache()` so multiple components on the same page don't run duplicate queries):
     - `getWebsiteSettings()` — fetches `WebsiteSettings` (`id: "default"`), auto-creates a fallback row if missing, and parses `offices`, `values`, `whyChoose`, and `socialLinks` from JSON strings.
     - `getPublishedPracticeAreas()` — returns published `PracticeArea` rows ordered by `displayOrder`, parsing `servicesList` and `clientNeedsList`.
     - `getPublishedLawyers()` — returns published `Lawyer` rows with their `photo` (`Media`) and published `practiceAreaList`.
     - `getMediaSlots()` — loads all `Media` rows that have a non-null `slot` (like `"hero"`, `"about"`, `"sectors"`) into a lookup object `{ hero: {...}, about: {...} }`.
     - `getArticleCategories()` — returns `ArticleCategory` rows ordered by `displayOrder`.
     - `getPublishedArticles(options)` — supports filtering by `categorySlug`, `articleType`, `practiceAreaId`, search `query`, `take`, and `skip`. Returns `{ items, total }`.
3. **`src/lib/auth.js`**:
   - Manages password hashing (`hashPassword`, `verifyPassword` using `scrypt` + `timingSafeEqual`).
   - Signs and verifies HMAC-SHA256 session tokens stored in an HTTP-only cookie named `crescent_admin_session` (8-hour expiration).
   - `getCurrentAdmin()` and `requireAdmin()` verify the cookie against the `AdminUser` table (`requireAdmin()` throws `Error("UNAUTHORIZED")` if not signed in).
   - Rate-limits failed logins via `AdminLoginAttempt` (`MAX_LOGIN_ATTEMPTS = 5`, `LOCKOUT_MINUTES = 15`).
   - `verifySameOriginRequest()` checks `Origin` vs `Host` headers on mutating requests to prevent CSRF.
4. **`src/lib/validators.js`**:
   - Holds all Zod schemas: `loginSchema`, `articleSchema`, `lawyerSchema`, `practiceAreaSchema`, `contactInquirySchema`, `newsletterSchema`, and `websiteSettingsSchema`.
   - Every `POST`, `PUT`, or `PATCH` API route validates incoming JSON through these schemas before touching Prisma.
5. **`src/lib/sanitize.js`**:
   - `sanitizeRichText(dirtyHtml)` uses `sanitize-html` to keep only safe formatting tags (`h1`–`h4`, `p`, `strong`, `em`, `blockquote`, `ul`, `ol`, `li`, `a`, `img`, etc.) and adds `target="_blank" rel="noopener noreferrer"` to external links.
   - `stripHtmlToText(html)` removes all HTML tags (used to calculate reading time).
6. **`src/lib/storage.js`**:
   - `uploadImageAsset(file)` — verifies file size (1 byte to 5 MB) and inspects **magic bytes** (`JPEG`, `PNG`, `WebP`, `AVIF`). Uploads to **Cloudinary** if configured, otherwise writes to `public/uploads/`.
   - `deleteImageAsset(asset)` — deletes from Cloudinary or unlinks from `public/uploads/`.
   - `uploadVideoAsset(file)` — verifies file size (1 byte to 50 MB) and **magic bytes** (`MP4`, `WebM`). Uploads to **Cloudinary** (`crescent-and-co/videos`) or writes to `public/uploads/videos/`.
7. **`src/lib/utils.js`**:
   - `slugify(input)` — converts titles/names into URL-safe slugs.
   - `estimateReadingTime(html)` — estimates reading minutes at ~220 words/min.
   - `parseJsonArray(raw, fallback)` / `parseJsonObject(raw, fallback)` — safely parses JSON strings stored in SQLite/SQL text columns.
   - `formatEditorialDate(date)` — formats dates like `1 DECEMBER 2026`.

---

### C. `src/app/` — Pages & API Routes

#### 1. Root & SEO Files
- `src/app/layout.jsx` — Loads Google Fonts (`Playfair_Display` and `Plus_Jakarta_Sans`), sets default SEO `metadata`, and applies `globals.css`.
- `src/app/globals.css` — Color variables, typography fonts, `.crescent-prose` rich-text styles, and animations.
- `src/app/not-found.jsx` — Custom 404 page wrapped in `PublicShell`.
- `src/app/sitemap.js` — Dynamically generates `/sitemap.xml` from all published practice areas, lawyers, and articles.
- `src/app/robots.js` — Serves `/robots.txt` allowing public pages and disallowing `/admin` and `/api/`.

#### 2. Public Website Pages
Every public page wraps itself in `<PublicShell>` (`src/components/layout/PublicShell.jsx`), which loads `WebsiteSettings` and published `PracticeArea` links for the header and footer.

| URL | File | Reads Data From | Interactive Client Components Used |
| --- | --- | --- | --- |
| `/` | `src/app/page.jsx` | `queries.js` (`getWebsiteSettings`, `getPublishedPracticeAreas`, `getPublishedLawyers`, `getMediaSlots`, `getPublishedArticles`) | `LawyerSearchBand.jsx`, `InsightsCarousel.jsx` |
| `/about` | `src/app/about/page.jsx` | `getWebsiteSettings()`, `getMediaSlots()` | — |
| `/practice-areas` | `src/app/practice-areas/page.jsx` | `getPublishedPracticeAreas()` | — |
| `/practice-areas/[slug]` | `src/app/practice-areas/[slug]/page.jsx` | `prisma.practiceArea.findFirst(...)` (with lawyers & articles) | — |
| `/people` | `src/app/people/page.jsx` | `getPublishedLawyers()`, `getPublishedPracticeAreas()` | `PeopleDirectoryClient.jsx` |
| `/people/[slug]` | `src/app/people/[slug]/page.jsx` | `prisma.lawyer.findFirst(...)` (with photo, practiceAreas, articles) | — |
| `/insights` | `src/app/insights/page.jsx` | `getArticleCategories()`, `getPublishedArticles(...)` | — |
| `/insights/[slug]` | `src/app/insights/[slug]/page.jsx` | `prisma.article.findFirst(...)` + related articles + `sanitizeRichText()` | — |
| `/contact` | `src/app/contact/page.jsx` | `getWebsiteSettings()`, `getPublishedPracticeAreas()` | `ContactForm.jsx` |
| `/search` | `src/app/search/page.jsx` | `prisma.article`, `prisma.lawyer`, `prisma.practiceArea` | — |
| `/privacy-policy` | `src/app/privacy-policy/page.jsx` | `getWebsiteSettings()` | — |
| `/terms-of-use` | `src/app/terms-of-use/page.jsx` | `getWebsiteSettings()` | — |

#### 3. Admin Portal Pages (`/admin/*`)
Every admin page (except `/admin/login`) calls `getCurrentAdmin()` on the server and redirects to `/admin/login` if unauthenticated, then wraps its manager component in `<AdminShell>`.

| URL | Server Page File | Client Manager Component | Talks to API Route(s) |
| --- | --- | --- | --- |
| `/admin/login` | `src/app/admin/login/page.jsx` | (Self-contained client page) | `POST /api/admin/login` |
| `/admin` | `src/app/admin/page.jsx` | Dashboard overview (server rendered) | — |
| `/admin/articles` | `src/app/admin/articles/page.jsx` | `ArticlesManager.jsx` + `RichTextEditor.jsx` + `MediaPickerModal.jsx` | `/api/admin/articles`, `/api/admin/articles/[id]`, `/api/admin/videos`, `/api/admin/media` |
| `/admin/videos` | `src/app/admin/videos/page.jsx` | `VideosManager.jsx` + `MediaPickerModal.jsx` | `/api/admin/videos`, `/api/admin/articles`, `/api/admin/articles/[id]`, `/api/admin/media` |
| `/admin/lawyers` | `src/app/admin/lawyers/page.jsx` | `LawyersManager.jsx` + `MediaPickerModal.jsx` | `/api/admin/lawyers`, `/api/admin/lawyers/[id]`, `/api/admin/media` |
| `/admin/practice-areas` | `src/app/admin/practice-areas/page.jsx` | `PracticeAreasManager.jsx` | `/api/admin/practice-areas`, `/api/admin/practice-areas/[id]` |
| `/admin/media` | `src/app/admin/media/page.jsx` | `MediaManager.jsx` | `/api/admin/media`, `/api/admin/media/[id]` |
| `/admin/inquiries` | `src/app/admin/inquiries/page.jsx` | `InquiriesManager.jsx` | `PATCH /api/admin/inquiries` |
| `/admin/settings` | `src/app/admin/settings/page.jsx` | `SettingsManager.jsx` | `PUT /api/admin/settings` |

#### 4. API Routes (`src/app/api/**`)

- **Public APIs** (no login required):
  - `POST /api/contact` (`src/app/api/contact/route.js`) — validates via `contactInquirySchema`, checks honeypot (`website`) and submit-speed (`formLoadedAt`), saves to `ContactInquiry`.
  - `POST /api/newsletter` (`src/app/api/newsletter/route.js`) — validates via `newsletterSchema`, upserts `NewsletterSubscriber`.
- **Admin Auth APIs**:
  - `POST /api/admin/login` (`src/app/api/admin/login/route.js`) — verifies origin, rate-limit, credentials, and sets `crescent_admin_session`.
  - `POST /api/admin/logout` (`src/app/api/admin/logout/route.js`) — clears `crescent_admin_session`.
- **Protected Admin CRUD APIs** (all require `requireAdmin()` + `verifySameOriginRequest()` and call `revalidatePath(...)` so public pages immediately reflect updates):
  - `GET`, `POST` `/api/admin/articles` (`src/app/api/admin/articles/route.js`)
  - `PATCH`, `DELETE` `/api/admin/articles/[id]` (`src/app/api/admin/articles/[id]/route.js`)
  - `GET`, `POST` `/api/admin/lawyers` (`src/app/api/admin/lawyers/route.js`)
  - `PATCH`, `DELETE` `/api/admin/lawyers/[id]` (`src/app/api/admin/lawyers/[id]/route.js`)
  - `GET`, `POST` `/api/admin/practice-areas` (`src/app/api/admin/practice-areas/route.js`)
  - `PATCH`, `DELETE` `/api/admin/practice-areas/[id]` (`src/app/api/admin/practice-areas/[id]/route.js`)
  - `GET`, `POST` `/api/admin/media` (`src/app/api/admin/media/route.js`)
  - `PATCH`, `DELETE` `/api/admin/media/[id]` (`src/app/api/admin/media/[id]/route.js`)
  - `POST` `/api/admin/videos` (`src/app/api/admin/videos/route.js`)
  - `GET`, `PATCH` `/api/admin/inquiries` (`src/app/api/admin/inquiries/route.js`)
  - `GET`, `PUT` `/api/admin/settings` (`src/app/api/admin/settings/route.js`)

---

## 3. How Data Moves End-to-End

### Flow 1: Visitor Opens a Public Page (e.g., `/insights/my-article`)
```text
Browser requests GET /insights/my-article
  │
  ▼
src/app/insights/[slug]/page.jsx  (Server Component, dynamic = "force-dynamic")
  ├─► PublicShell.jsx ──► queries.js (getWebsiteSettings, getPublishedPracticeAreas)
  │                         └──► prisma ──► SQLite/DB ──► renders SiteHeader & SiteFooter
  │
  ├─► prisma.article.findFirst({ where: { slug, isPublished: true }, include: ... })
  ├─► sanitizeRichText(article.content)  (src/lib/sanitize.js)
  └─► Renders HTML directly to browser (zero client API fetch needed for page content)
```

### Flow 2: Admin Edits & Publishes an Article
```text
Admin types in ArticlesManager.jsx + RichTextEditor.jsx (Browser)
  │  Clicks "Publish Article"
  ▼
fetch("POST /api/admin/articles", { body: JSON.stringify(payload) })
  │
  ▼
src/app/api/admin/articles/route.js (Server)
  1. requireAdmin() + verifySameOriginRequest()        [src/lib/auth.js]
  2. articleSchema.safeParse(body)                     [src/lib/validators.js]
  3. sanitizeRichText(data.content)                    [src/lib/sanitize.js]
  4. uniqueArticleSlug(...) + estimateReadingTime(...) [src/lib/utils.js]
  5. prisma.article.create(...)                        [src/lib/prisma.js]
  6. revalidatePath("/"), revalidatePath("/insights"), revalidatePath(`/insights/${slug}`)
  │
  ▼
Returns 201 { article } ──► ArticlesManager.jsx updates React state immediately
```

### Flow 3: Visitor Submits Contact Enquiry
```text
Visitor fills ContactForm.jsx (Browser) ──► POST /api/contact
  │
  ▼
src/app/api/contact/route.js
  1. contactInquirySchema.safeParse(body)
  2. Honeypot (`website`) + minimum read time (`formLoadedAt`) check
  3. prisma.contactInquiry.create({ status: "NEW" })
  │
  ▼
Admin opens /admin/inquiries ──► src/app/admin/inquiries/page.jsx reads ContactInquiry
  └─► InquiriesManager.jsx changes status via PATCH /api/admin/inquiries
```

### Flow 4: Uploading an Image & Assigning a Homepage Slot
```text
Admin uploads file in MediaManager.jsx (or MediaPickerModal.jsx)
  │  FormData (file, altText, caption, slot)
  ▼
POST /api/admin/media (src/app/api/admin/media/route.js)
  1. requireAdmin() + verifySameOriginRequest()
  2. uploadImageAsset(file) [src/lib/storage.js]
       ├── Validates <= 5 MB + checks magic bytes (JPEG/PNG/WebP/AVIF)
       ├── If CLOUDINARY_* env vars set ──► uploads to Cloudinary (`crescent-and-co`)
       └── Else ──► saves to `public/uploads/<timestamp>-<uuid>.<ext>`
  3. If `slot` is one of the 7 allowed slots:
       clears `slot` from any previous Media row so only 1 asset owns each slot
  4. prisma.media.create(...)
  5. revalidatePath("/"), revalidatePath("/about")
  │
  ▼
Homepage (`src/app/page.jsx`) calls getMediaSlots() and renders the new image in that section!
```

The 7 allowed homepage/about slots (defined in `src/app/api/admin/media/route.js`, `src/app/api/admin/media/[id]/route.js`, and `src/components/admin/MediaManager.jsx`) are:
- `"hero"` — Homepage Hero Background
- `"about"` — About Us Split Photograph (used on `/` and `/about`)
- `"capabilities_bg"` — Capabilities Section Background
- `"sectors"` — Sectors Split Photograph
- `"people_banner"` — Our People Diamond Portrait
- `"careers"` — Careers / Culture Split Photograph
- `"offices_banner"` — Offices / Consultation Diamond Portrait

---

## 4. Understanding the Prisma Schema (`prisma/schema.prisma`)

`prisma/schema.prisma` defines every database table ("model") and how tables link together.

### Models Overview

| Model | Purpose | Key Relations & Special Notes |
| --- | --- | --- |
| **`AdminUser`** | Single administrator login | Unique `email`, salted `scrypt` `passwordHash`, `lastLoginAt`. |
| **`AdminLoginAttempt`** | Brute-force lockout tracker | Tracks `attempts` and `lockedUntil` per `ipAddress`. |
| **`Media`** | Uploaded image assets | Stores `url`, `publicId`, `storageProvider` (`"local"` or `"cloudinary"`), `slot` (unique optional), linked to `Lawyer[]` and `Article[]`. |
| **`PracticeArea`** | Legal practice groups | `slug` (unique), `services` & `clientNeeds` stored as JSON string arrays, `displayOrder`, `isPublished`. |
| **`Lawyer`** | Team directory profiles | `slug` (unique), `qualifications` & `memberships` stored as JSON string arrays, optional `photoId` → `Media`, many-to-many with `PracticeArea` via `LawyerPracticeArea`, one-to-many to `Article[]`. |
| **`LawyerPracticeArea`** | **Join table** linking `Lawyer` ↔ `PracticeArea` | Composite primary key `@@id([lawyerId, practiceAreaId])` with `onDelete: Cascade`. Allows one lawyer to belong to multiple practice areas and vice versa. |
| **`ArticleCategory`** | Categories for Insights | Seeded with `articles`, `legal-updates`, `firm-news`, `case-commentary`, `insight-videos`. |
| **`Article`** | Articles, updates, news, and video briefings | `slug` (unique), `content` (sanitized HTML), `articleType`, optional `featuredImageId` → `Media`, optional `videoUrl`, required `categoryId` → `ArticleCategory`, optional `authorId` → `Lawyer`, optional `practiceAreaId` → `PracticeArea`. |
| **`WebsiteSettings`** | Single row (`id = "default"`) for firm-wide copy & config | `firmName`, `locationsLabel`, `officesJson`, `aboutValues`, `whyChooseJson`, `socialLinksJson`, hero/about/careers/footer copy. |
| **`ContactInquiry`** | Client consultation submissions | `status`: `"NEW"`, `"REVIEWED"`, or `"ARCHIVED"`. |
| **`NewsletterSubscriber`** | Mailing list sign-ups | Unique `email`, `firstName`, `lastName`, optional `focusArea`. |

> **Why are lists stored as `String` JSON (like `services`, `qualifications`, `officesJson`)?**
> SQLite does not support native string-array columns (`String[]`), so this schema stores lists as JSON strings (e.g., `'["Item 1","Item 2"]'`) and converts them back to JavaScript arrays using `parseJsonArray()` in `src/lib/utils.js`. This also makes the schema portable across SQLite, MySQL, and PostgreSQL.

### Essential Prisma Commands
Whenever you edit `prisma/schema.prisma`:
```bash
# 1. Update the database tables to match schema.prisma
npx prisma db push

# 2. Regenerate the JavaScript Prisma Client in node_modules/@prisma/client
npx prisma generate
```
*(Windows tip: If `npx prisma` ever stalls on a network check, prefix or set `$env:CHECKPOINT_DISABLE="1"` in PowerShell and run `.\node_modules\.bin\prisma.cmd generate` / `db push`.)*

Useful extras:
- `npx prisma studio` — opens a visual spreadsheet-like UI in your browser to inspect/edit database rows.
- `npm run db:seed` — runs `prisma/seed.mjs` (safe to re-run; uses `upsert`).
- `npm run admin:create` — runs `scripts/create-admin.mjs` to create/reset the admin login.

---

## 5. Connecting Cloudinary (and Production Databases)

### How Cloudinary Works in This App
You do **not** need to change any JavaScript code to enable Cloudinary. `src/lib/storage.js` checks three environment variables in `.env` (or your hosting provider's environment variables):

```env
CLOUDINARY_CLOUD_NAME="your-cloud-name"
CLOUDINARY_API_KEY="your-api-key"
CLOUDINARY_API_SECRET="your-api-secret"
```

1. **When all 3 are empty (`""`)** (local default):
   - Images save to `public/uploads/<timestamp>-<uuid>.<ext>` and receive URL `/uploads/...`.
   - Videos save to `public/uploads/videos/<timestamp>-<uuid>.<ext>` and receive URL `/uploads/videos/...`.
2. **When all 3 are filled in**:
   - `isCloudinaryConfigured()` in `src/lib/storage.js` returns `true`.
   - `uploadImageAsset()` streams images directly to Cloudinary folder `crescent-and-co` (`resource_type: "image"`) and stores `secure_url`, `public_id`, and `storageProvider: "cloudinary"` in the `Media` table.
   - `uploadVideoAsset()` streams MP4/WebM videos to Cloudinary folder `crescent-and-co/videos` (`resource_type: "video"`) and returns `secure_url`.
   - `deleteImageAsset()` automatically calls `cloudinary.uploader.destroy(asset.publicId)` when you delete a media item in `/admin/media`.
   - `next.config.mjs` already permits `https://res.cloudinary.com` under `images.remotePatterns`.

### Steps to Switch to Cloudinary
1. Create a free/paid account at [cloudinary.com](https://cloudinary.com) and copy your **Cloud Name**, **API Key**, and **API Secret** from the Cloudinary Dashboard.
2. Paste them into `.env` (locally) or your deployment host's Environment Variables panel.
3. Restart the dev server (`npm run dev`) or redeploy.
4. **Note on existing local files**: Any `Media` records uploaded *before* enabling Cloudinary still have `storageProvider: "local"` and `url: "/uploads/..."`. If you deploy to a serverless host like Vercel (which does not persist `public/uploads/`), re-upload those images in `/admin/media` after enabling Cloudinary.

### Switching Database Provider (SQLite → PostgreSQL or MySQL)
1. Open `prisma/schema.prisma` and change `provider = "sqlite"` inside `datasource db` to `"postgresql"` or `"mysql"`.
2. Update `DATABASE_URL` in `.env` (see `DEPLOYMENT.md` for exact connection string formats).
3. Run:
   ```bash
   npx prisma generate
   npx prisma db push
   npm run db:seed
   npm run admin:create
   ```

---

## 6. How to Make Changes Safely (Order of Folders)

Whenever you change a data feature (adding a field, changing relationships, adding a form input), always work **from the database outward to the UI**. That way every layer matches the layer below it:

1. **`prisma/schema.prisma`** → Change the data model, then run `npx prisma db push` & `npx prisma generate`.
2. **`src/lib/validators.js`** → Update the Zod schema so the API accepts and validates the new shape.
3. **`src/lib/queries.js`** → Update shared public read queries (`include`, `select`, mapping).
4. **`src/app/api/...`** → Update API route handlers (`POST` / `PATCH` / `PUT` / `GET`) that write/read the data.
5. **`src/app/admin/...` & `src/components/admin/...`** → Update the admin server page props and client form/manager UI.
6. **`src/app/...` & `src/components/...`** → Update the public pages and components where visitors see the data.

---

### Worked Example: Adding Multiple Authors (e.g., 2+ Authors) to an Article

Right now, an `Article` has **one optional author**: `authorId String?` pointing to `Lawyer`.
Suppose you want an article to have **two or more authors** (a many-to-many relationship, just like a `Lawyer` can already belong to multiple `PracticeArea`s!).

Follow this exact folder order:

#### Step 1: `prisma/schema.prisma` (Database Schema)
Add a join table `ArticleAuthor` (modeled identically to `LawyerPracticeArea`), and replace the single `authorId` / `author` field on `Article` with `authors ArticleAuthor[]` (and `articles ArticleAuthor[]` on `Lawyer`):

```prisma
model Lawyer {
  // ...existing fields...
  practiceAreas LawyerPracticeArea[]
  articles      ArticleAuthor[]
}

model Article {
  // ...existing fields...
  // REMOVE: authorId String?
  // REMOVE: author   Lawyer? @relation(fields: [authorId], references: [id], onDelete: SetNull)
  authors       ArticleAuthor[]
  // ...rest of fields...
}

model ArticleAuthor {
  articleId String
  lawyerId  String
  order     Int     @default(0) // optional: keeps first/primary author first
  article   Article @relation(fields: [articleId], references: [id], onDelete: Cascade)
  lawyer    Lawyer  @relation(fields: [lawyerId], references: [id], onDelete: Cascade)

  @@id([articleId, lawyerId])
  @@index([lawyerId])
}
```

Then apply it to your database:
```bash
npx prisma db push
npx prisma generate
```
*(Note: If you already have live articles with `authorId` set and want to keep those assignments, copy them into `ArticleAuthor` before dropping `authorId`, or migrate in two steps.)*

#### Step 2: `src/lib/validators.js` (Input Validation)
In `articleSchema`, replace `authorId` with `authorIds`:
```js
// Before:
// authorId: z.string().nullable().optional(),

// After:
authorIds: z.array(z.string()).default([]),
```

#### Step 3: `src/app/api/admin/articles/route.js` & `src/app/api/admin/articles/[id]/route.js` (API Routes)
Look at how `src/app/api/admin/lawyers/route.js` and `src/app/api/admin/lawyers/[id]/route.js` handle `practiceAreaIds`—you will use the exact same pattern for `authorIds`:

- In **`src/app/api/admin/articles/route.js`**:
  - In `GET`: change `include: { ..., author: ... }` to:
    ```js
    authors: {
      orderBy: { order: "asc" },
      include: { lawyer: { select: { id: true, fullName: true } } },
    },
    ```
  - In `POST`: inside `prisma.article.create({ data: { ... } })`, replace `authorId: data.authorId || null` with:
    ```js
    authors: {
      create: data.authorIds.map((lawyerId, index) => ({
        lawyerId,
        order: index,
      })),
    },
    ```
    And include `authors: { orderBy: { order: "asc" }, include: { lawyer: true } }` in the returned `include`.

- In **`src/app/api/admin/articles/[id]/route.js`**:
  - In `PATCH`: inside `prisma.article.update({ data: { ... } })`, replace `authorId: data.authorId || null` with:
    ```js
    authors: {
      deleteMany: {},
      create: data.authorIds.map((lawyerId, index) => ({
        lawyerId,
        order: index,
      })),
    },
    ```
    Also include `authors` in the `include` block of both `PATCH` queries (quick toggle and full update), and optionally `revalidatePath("/people")` if author profiles list their articles.

#### Step 4: `src/app/admin/articles/page.jsx` & `src/components/admin/ArticlesManager.jsx` (Admin UI)
1. In **`src/app/admin/articles/page.jsx`**:
   - Update `prisma.article.findMany` `include` to fetch `authors: { orderBy: { order: "asc" } }`.
   - In `mapped`, replace `authorId: a.authorId` with:
     ```js
     authorIds: a.authors.map((au) => au.lawyerId),
     ```
2. In **`src/components/admin/ArticlesManager.jsx`**:
   - Replace `const [authorId, setAuthorId] = useState("");` with:
     ```js
     const [selectedAuthorIds, setSelectedAuthorIds] = useState([]);
     ```
   - Add a toggle helper (just like `togglePracticeId` in `src/components/admin/LawyersManager.jsx`):
     ```js
     function toggleAuthorId(id) {
       setSelectedAuthorIds((prev) =>
         prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
       );
     }
     ```
   - Update `openNew()` (`setSelectedAuthorIds([])`), `openEdit(item)` (`setSelectedAuthorIds(item.authorIds || [])`), `handleSave()` payload (`authorIds: selectedAuthorIds`), and `mapped` (`authorIds: (saved.authors || []).map((au) => au.lawyerId)`).
   - Replace the single `<select value={authorId}>` dropdown with multi-select toggle buttons (copying the exact button styling from `LawyersManager.jsx` for Practice Areas).

#### Step 5: `src/lib/queries.js` & Public Pages (`src/app/insights/[slug]/page.jsx` & `src/app/people/[slug]/page.jsx`)
1. In **`src/lib/queries.js`** (`getPublishedArticles`):
   - Replace `author: { select: ... }` in `include` with:
     ```js
     authors: {
       orderBy: { order: "asc" },
       include: {
         lawyer: {
           select: {
             id: true,
             fullName: true,
             slug: true,
             designation: true,
             isPublished: true,
             photo: true,
           },
         },
       },
     },
     ```
2. In **`src/app/insights/[slug]/page.jsx`**:
   - Update the `include` in `prisma.article.findFirst` to fetch `authors` (same as above).
   - Replace the single `article.author` link in the article header with a `.map()` over published authors:
     ```jsx
     {article.authors
       .map((au) => au.lawyer)
       .filter((l) => l && l.isPublished)
       .map((author) => (
         <Link
           key={author.id}
           href={`/people/${author.slug}`}
           className="inline-flex items-center gap-2 text-[#9AF4EE] hover:underline"
         >
           <User className="w-4 h-4" />
           <span>
             {author.fullName}, {author.designation}
           </span>
         </Link>
       ))}
     ```
3. In **`src/app/people/[slug]/page.jsx`**:
   - Because `Lawyer.articles` now points to `ArticleAuthor[]` instead of `Article[]`, update the `articles` query in `prisma.lawyer.findFirst` to:
     ```js
     articles: {
       where: { article: { isPublished: true } },
       orderBy: { article: { publishedAt: "desc" } },
       take: 4,
       include: {
         article: {
           include: { category: true },
         },
       },
     },
     ```
   - And in the JSX where `lawyer.articles.map(...)` renders, map `lawyer.articles.map((item) => item.article)` so each card renders `art.slug`, `art.category.name`, `art.title`, etc.

#### Step 6: Verify
Run ESLint to confirm there are no syntax or import mistakes:
```bash
npm run lint
```
Then open `/admin/articles` and `/insights/[slug]` in `npm run dev` to test selecting multiple authors!

---

## 7. Quick Recipes for Other Common Changes

### Recipe A: Add a New Homepage Image Slot
1. Add the slot key to `ALLOWED_SLOTS` in **both** `src/app/api/admin/media/route.js` and `src/app/api/admin/media/[id]/route.js`.
2. Add the same `{ value: "my_slot", label: "My Section Image" }` option to `SLOT_OPTIONS` in `src/components/admin/MediaManager.jsx`.
3. Read `mediaSlots["my_slot"]` in `src/app/page.jsx` (or any server page calling `getMediaSlots()`).

### Recipe B: Add a New Editable Text Field to Website Settings
1. Add the column to `model WebsiteSettings` in `prisma/schema.prisma` (with a `@default(...)` value), then run `npx prisma db push` & `npx prisma generate`.
2. Add its fallback default inside `getWebsiteSettings()` in `src/lib/queries.js`.
3. Add validation for it in `websiteSettingsSchema` inside `src/lib/validators.js`.
4. Pass the field in `src/app/admin/settings/page.jsx` and add a `<Field />` or `<TextAreaField />` in `src/components/admin/SettingsManager.jsx`.
5. Render `settings.yourNewField` on the public page where you want it to appear.

### Recipe C: Change Colors, Fonts, or Article Styling
- **Colors & `.crescent-prose` typography**: Edit CSS variables and `.crescent-prose` rules in `src/app/globals.css`.
- **Google Fonts**: Edit `Playfair_Display` / `Plus_Jakarta_Sans` in `src/app/layout.jsx`.
- **Header/Footer Links**: Edit `src/components/layout/SiteHeader.jsx` and `src/components/layout/SiteFooter.jsx`.

### Recipe D: Reset or Change the Admin Password
Run:
```bash
node scripts/create-admin.mjs your@email.com "YourStrongPassword123!" "Administrator Name"
```
This safely updates the single `AdminUser` row without creating duplicates.
