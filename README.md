# 🚀 Init Next.js App — Amir App

Selamat datang di **Amir App**, template Next.js 16 modern berbasis **React 19**, **Tailwind CSS v4.3**, dan **TypeScript 6 (Strict Mode)** dengan dukungan Progressive Web App (PWA), fallback error boundaries, healthcheck API, validasi environment, serta i18n native berbasis cookie tanpa URL prefix.

Repositori ini dioptimalkan menggunakan **Bun** sebagai runtime & package manager, **ESLint v10**, **Prettier**, **Vitest + Bun Test**, **Playwright**, **Docker**, serta dilengkapi **ID Security Suite** & **Proxy Security Guards**.

---

## 📊 Arsitektur Pengamanan ID (ID Security Suite)

Berikut adalah visualisasi alur pemrosesan data pada dua fitur keamanan utama (Sqids & AES-256-GCM) yang terintegrasi di dalam template ini:

```mermaid
graph TD
    Input[("Input ID / Teks")] --> Decision{"Pilih Metode Keamanan"}

    %% Obfuscation Path (Sqids)
    Decision -- "Penyamaran ID (Sqids)" --> SqidsBlock["lib/obfuscator.ts (Sqids)"]
    SqidsBlock --> |"Encode (Positive Integer)"| ObfHash["Obfuscated Hash (misal: o7vL39)"]
    ObfHash --> |"Deobfuscate"| SqidsBlock

    %% Encryption Path (AES)
    Decision -- "Enkripsi Kriptografis (AES-256-GCM)" --> ServerAction["app/demo-encryption/actions.ts (use server)"]
    ServerAction --> |"Membaca ENCRYPTION_KEY"| AESGCM["lib/crypto.ts (AES-256-GCM)"]
    AESGCM --> |"Encrypt & Sign"| EncToken["Base64 URL-Safe Encrypted Token"]
    EncToken --> |"Decrypt & Verify"| AESGCM

    %% UI Presentation
    ObfHash --> UI["Demo Interface / URL SearchParams"]
    EncToken --> UI

    style Decision fill:#1a1a1a,stroke:#333,stroke-width:2px,color:#fff
    style SqidsBlock fill:#312e81,stroke:#4338ca,color:#fff
    style AESGCM fill:#064e3b,stroke:#047857,color:#fff
    style ServerAction fill:#0f172a,stroke:#1e293b,color:#fff
```

---

## ✨ Fitur Utama

1. **Next.js 16.5 (App Router) & React 19.3**: _Server Components by default_, dilengkapi fallback route lengkap (`not-found.tsx`, `error.tsx`, `global-error.tsx`, `loading.tsx`).
2. **Tailwind CSS v4.3 & Theming**: Styling berbasis CSS variables (`@theme inline`) dengan `ThemeSwitcher` (`next-themes`) untuk Light, Dark, dan System mode.
3. **Serwist PWA v9.6**: Service worker _offline-first_ (`sw.ts`), Web App Manifest (`manifest.ts`), serta ikon PNG (`192x192`, `512x512`) dan SVG.
4. **Cookie-Based Native i18n**: Lokalisasi berbasis cookie `NEXT_LOCALE` tanpa prefix URL `[lang]`, mendukung Bahasa Indonesia (`id`, default) dan Inggris (`en`).
5. **Security & Observability**:
   - **Security Headers & CSP**: Terkonfigurasi di `next.config.ts`.
   - **Proxy Middleware Guards**: Proteksi probe path sensitif, scanner bot filter, dan in-memory tiered rate limiter di `src/proxy.ts`.
   - **ID Security Suite**: Obfuscation integer (`Sqids`) dan enkripsi server-only terautentikasi (`AES-256-GCM`).
   - **Startup Env Validation & Healthcheck**: Validasi `.env` otomatis saat startup (`src/instrumentation.ts` + `src/lib/env.ts`) serta endpoint `GET /api/health`.
6. **Testing, Formatting & CI**:
   - Unit & integration tests via **Bun Test + Vitest**, workflow test (`e2e/`), dan real-browser E2E via **Playwright** (`playwright/`).
   - **Prettier**, **ESLint**, `tsc --noEmit`, dan pipeline GitHub Actions (`.github/workflows/ci.yml`).
   - Multi-stage **Dockerfile** siap deploy dengan built-in `HEALTHCHECK`.

---

## 📁 Struktur Folder Utama

```
Init-nextjs/
├── .github/workflows/             # Pipeline CI GitHub Actions (Typecheck, Format, Lint, Test, Build)
├── cli/                           # CLI helper lokal (bun run cli)
├── e2e/                           # Integration workflow test suite (bun test:e2e)
├── playwright/                    # Real-browser E2E suite (bun run test:browser)
├── public/                        # Aset statis & ikon PWA (PNG & SVG)
├── prompt_ai/                     # Prompt AI & panduan instruksi
├── src/                           # 📂 Semua Source Code Utama
│   ├── app/                       # Next.js App Router
│   │   ├── _components/           # Komponen UI app-wide (LanguageSwitcher, ThemeSwitcher, ErrorFallback)
│   │   ├── api/health/route.ts    # Endpoint healthcheck (GET /api/health)
│   │   ├── demo-encryption/       # Halaman demo Sqids & AES-256-GCM (hapus saat produksi)
│   │   ├── error.tsx              # Route-segment error boundary
│   │   ├── favicon.ico
│   │   ├── global-error.tsx       # Root document error boundary
│   │   ├── globals.css            # Pengaturan CSS & Tema Tailwind v4
│   │   ├── layout.tsx             # Root Layout (ThemeProvider, Metadata SEO, JSON-LD)
│   │   ├── loading.tsx            # Streaming Suspense fallback skeleton
│   │   ├── manifest.ts            # Web App Manifest PWA
│   │   ├── not-found.tsx          # Custom 404 page (i18n)
│   │   ├── page.tsx               # Halaman Utama (Homepage i18n)
│   │   ├── providers.tsx          # Provider Wrapper (next-themes ThemeProvider)
│   │   ├── robots.ts              # Generator robots.txt
│   │   ├── sitemap.ts             # Generator sitemap.xml
│   │   └── sw.ts                  # Service Worker (Serwist)
│   ├── dictionaries/              # Berkas Terjemahan Bahasa (id.json, en.json)
│   ├── i18n/                      # Konfigurasi locale & tipe Locale
│   ├── lib/                       # Utilitas & unit tests (__tests__/)
│   │   ├── crypto.ts              # Enkripsi & Dekripsi AES-256-GCM (Server-Only)
│   │   ├── dictionaries.ts        # Dictionary loader (Server-Only)
│   │   ├── env.ts                 # Validasi runtime environment variables (Server-Only)
│   │   ├── i18n-actions.ts        # Server Action pengubah cookie NEXT_LOCALE
│   │   ├── i18n-server.ts         # Helper locale & dictionary (Server-Only)
│   │   ├── obfuscator.ts          # Penyamaran & Pemulihan ID (Sqids)
│   │   ├── rate-limiter.ts        # Sliding-window IP rate limiter
│   │   ├── security-guards.ts     # Probe & scanner bot detector
│   │   └── seo.ts                 # Utilitas JSON-LD & SEO Metadata
│   ├── instrumentation.ts         # Hook validasi environment saat startup Node.js
│   └── proxy.ts                   # Proxy middleware keamanan & rate limiting
├── .dockerignore                  # Pengecualian build Docker
├── .env                           # File environment tunggal (dev placeholder)
├── .prettierrc                    # Konfigurasi Prettier
├── AGENTS.md                      # Aturan AI Agent (Next.js & Skills)
├── Dockerfile                     # Multi-stage production container
├── GUIDELINE.md                   # 📌 Panduan arsitektur & standar coding proyek
├── bunfig.toml                    # Konfigurasi Bun test runner
├── eslint.config.mjs              # Konfigurasi ESLint v10
├── next.config.ts                 # Konfigurasi Next.js & security headers
├── package.json                   # Dependensi & skrip proyek
├── playwright.config.ts           # Konfigurasi Playwright E2E
├── test-setup.ts                  # Mock setup untuk test runner
└── tsconfig.json                  # Konfigurasi TypeScript Strict
```

---

## 🛠️ Panduan Pengembangan

### Prasyarat

Pastikan **Bun** (≥ 1.3) terpasang di sistem lokal Anda.

### 1. Pemasangan Dependensi

```bash
bun install
```

Untuk menjalankan real-browser E2E pertama kali, pasang browser Chromium Playwright:

```bash
bunx playwright install chromium
```

### 2. Mode Pengembangan

```bash
bun run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser Anda.

### 3. Verifikasi Kode & Testing

```bash
bun run typecheck      # TypeScript type checking
bun run format:check   # Cek konsistensi format Prettier
bun run format         # Auto-format dengan Prettier
bun run lint           # Jalankan ESLint
bun test               # Jalankan seluruh unit & integration tests
bun run test:e2e       # Jalankan E2E workflow tests
bun run build          # Build production bundle & Serwist SW
bun run test:browser   # Jalankan Playwright browser E2E (butuh build)
```

### 4. Menjalankan dengan Docker

```bash
docker build -t amir-app .
docker run -p 3000:3000 -e ENCRYPTION_KEY="<32-byte-secret>" amir-app
```

---

## 🌐 Panduan Penggunaan i18n (Internationalization)

Pengaturan bahasa menggunakan cookie `NEXT_LOCALE` tanpa mengubah URL path.

### Di Server Component:

```typescript
import { getCurrentDictionary } from "@/lib/i18n-server";

export default async function Page() {
  const { locale, dict } = await getCurrentDictionary();

  return <h1>{dict.home.title}</h1>;
}
```

### Di Client Component:

Gunakan komponen `LanguageSwitcher` dari `@/app/_components/language-switcher`:

```tsx
import { LanguageSwitcher } from "@/app/_components/language-switcher";
import type { Locale } from "@/i18n/config";

export function Header({ locale }: { locale: Locale }) {
  return <LanguageSwitcher currentLocale={locale} />;
}
```

---

## 🔒 Panduan Penggunaan ID Security Suite

### 1. Penyamaran ID (Sqids)

Mengubah integer ID database (seperti `10543`) menjadi hash pendek ramah URL:

```typescript
import { obfuscateId, deobfuscateId } from "@/lib/obfuscator";

const hash = obfuscateId(10543);
const originalId = deobfuscateId(hash);
```

### 2. Enkripsi Kriptografis (AES-256-GCM)

Enkripsi terautentikasi berbasis server (`"server-only"`):

```typescript
import { encrypt, decrypt } from "@/lib/crypto";

const token = encrypt("user-1234-uuid-secret");
const plainText = decrypt(token); // null jika token dimanipulasi
```

---

## 🚀 Konfigurasi Environment Variables

Proyek ini menggunakan **1 berkas `.env` tunggal** tanpa berkas `.env` tambahan (`.env.local`, `.env.development`, `.env.production`, maupun `.env.example`). Rahasia server ditulis **tanpa** prefix `NEXT_PUBLIC_`.

> **Peringatan Produksi:** Nilai `ENCRYPTION_KEY` bawaan di `.env` hanya placeholder development. Saat mengisi key produksi secara lokal, hindari commit secret dengan menjalankan `git update-index --skip-worktree .env` atau inject environment variables langsung melalui platform deployment / CI secret manager.

### Variabel Utama:

- `NEXT_PUBLIC_APP_URL`: URL utama aplikasi (digunakan untuk metadata SEO, sitemap, dan robots).
- `ENCRYPTION_KEY`: Kunci rahasia berukuran **tepat 32 byte UTF-8** (256-bit) untuk AES-256-GCM.
- `SQIDS_ALPHABET`: Alfabet kustom minimal 3 karakter unik untuk mengacak hash Sqids.
