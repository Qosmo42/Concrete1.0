# AutoVista Motors

A modern, dark-themed luxury car showroom built with **React 19**, **Vite 8**, **Express**, **TypeScript**, **Tailwind CSS v4**, **Framer Motion**, **Lenis**, **Firebase Firestore & Auth**, **Cloudinary CDN**, **Gemini AI**, and **n8n MCP** workflow integration.

## Features

- **Home (`/`)**: Full-bleed hero with live make/model/max-price search, ambient spotlight motion, featured vehicles carousel, browse by brand & body type (SUV, Sedan, Hatchback, Coupe, Electric, Pickup), live EMI estimator, testimonials slider, FAQ accordion, and showroom CTAs.
- **Inventory (`/cars`)**: URL-synced filters (keyword, brand, body type, fuel, transmission, year range, max price, availability status), sorting, grid/list toggle, pagination, and mobile slide-in filter drawer.
- **Car Details (`/cars/:id`)**: Up to **6 ordered gallery photos** with eager early preloading, prev/next overlay arrows, photo counter, keyboard-accessible fullscreen lightbox, complete specification table, included features list, pre-filled EMI calculator, **Book Test Drive** & **WhatsApp Us** actions, and similar vehicles.
- **Compare (`/compare`)**: Side-by-side specification comparison across selected vehicles.
- **Finance (`/finance`)**: Interactive EMI calculator (12–84 months), checkable documents checklist, and financing FAQs.
- **Services & MCP (`/services`)**: Dedicated overview of showroom guarantees and live n8n MCP server automation tools.
- **AI Showroom Chat (`/chat`)**: Dedicated full-page live chat interface powered by the catalog & showroom knowledge base (plus floating **AutoVista Assistant** widget on other pages).
- **Book Test Drive (`/test-drive`)**: 3-step validated booking wizard (`react-hook-form` + `zod`) writing atomically to Firestore (`bookings` + `booked_slots` double-booking lock) and forwarding to n8n when configured.
- **About & Contact (`/contact`)**: Live showroom info synced from Firestore (`showroom_info/main`), hours, map, and validated lead inquiry form saving to Firestore (`leads`) and forwarding to n8n.
- **Admin Dashboard (`/admin`)**: Protected by verified Google sign-in (`OWNER_EMAIL` + `firestore.rules`). Includes:
  - Live KPI overview (Total Vehicles, Available Now, Open Leads, Confirmed Bookings).
  - **Leads & Bookings** management with real-time status updates, deletion (auto-releases booked time slots), and CSV export.
  - **Full Vehicle CRUD** (Add, Edit rich details & specs, Duplicate, Status update, Delete any default or custom listing, plus **Restore Hidden** for removed default cars).
  - **Multi-Photo Gallery Manager** (max 6 photos per car): drag-and-drop file upload directly to **Cloudinary CDN** (auto-optimized `f_auto,q_auto,w_1280,c_limit`), direct `https://` URL add, drag-and-drop position reordering (1st = Cover), and accessible Move / Make Cover / Remove buttons.
  - **Server-Side AI Assist**: **AI Auto-Fill All**, **AI Fill Specs**, **AI Write** (description), and **AI Suggest** (key features) powered by Gemini (`gemini-helium`).
  - **Showroom Info Editor** & live **n8n Webhook Ping** test button.

## Brand Icons & Vercel Browser Tab

The AutoVista Motors `AV` monogram icon set lives in `/public/` and is wired into `index.html`:

- `public/favicon.ico` (multi-size 16/32/48px)
- `public/favicon.svg` (crisp vector icon)
- `public/favicon-16x16.png` & `public/favicon-32x32.png`
- `public/apple-touch-icon.png` (180×180px for iOS/Safari)
- `public/icon-192.png` & `public/icon-512.png` (Android / PWA / social previews)
- `public/site.webmanifest`

All files in `/public/` are automatically copied to `dist/` during `npm run build` so browser tabs show the icon immediately on Vercel and custom domains.

## Environment Variables

Copy `.env.example` to `.env` for local development, or configure them in **Settings > Secrets** / your **Vercel Project Environment Variables**:

| Variable | Scope | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server | Enables AI auto-fill suggestions (`POST /api/ai/suggest-car`). |
| `CLOUDINARY_CLOUD_NAME` | Server | Cloudinary cloud name for direct multi-photo uploads. |
| `CLOUDINARY_API_KEY` | Server | Cloudinary API key (server-side signed uploads). |
| `CLOUDINARY_API_SECRET` | Server | Cloudinary API secret (never exposed to browser). |
| `N8N_WEBHOOK_URL` | Server | Optional n8n webhook URL for bookings, leads, inventory sync, and showroom info mirroring. |
| `TAVILY_API_KEY` | Server | Optional web search key for vehicle research endpoint. |
| `VITE_CHAT_ENDPOINT` | Client | Optional webhook/agent URL for the showroom chat assistant. |
| `VITE_WHATSAPP_NUMBER` | Client | Digits-only international WhatsApp number (e.g., `13105550194`). |
| `DATA_SOURCE` | Server | Server fallback inventory adapter (`seed` \| `mongodb` \| `google-sheets`). |

> Never expose server secrets (`GEMINI_API_KEY`, `CLOUDINARY_API_SECRET`, etc.) with a `VITE_` prefix.

## Key API Endpoints

- `GET /api/cars` — Filtered & paginated catalog query.
- `GET /api/cars/:id` — Single vehicle lookup by ID or slug plus similar vehicles.
- `POST /api/upload-image` — Validates image data URL (JPEG/PNG/WebP/AVIF, max 6 MB) and performs a signed server-side upload to Cloudinary CDN (`autovista/<CAR_ID>`), returning an optimized delivery URL.
- `POST /api/ai/suggest-car` — Generates structured vehicle specs, pricing, description, and key features via Gemini (`mode: full | specs | description | features`).
- `POST /api/test-drive` — Validates booking and forwards to `N8N_WEBHOOK_URL` when configured.
- `POST /api/lead` — Validates contact/finance inquiry and forwards to `N8N_WEBHOOK_URL` when configured.
- `POST /api/inventory-sync` — Mirrors Admin inventory changes to n8n / Google Sheets.
- `POST /api/showroom-info-sync` — Mirrors Showroom Info edits to n8n / Google Sheets.
- `GET /api/integrations/status` — Returns boolean readiness flags for n8n, Tavily, Cloudinary, and Gemini (no secret values exposed).
- `POST /api/integrations/test-webhook` — Sends a safe `webhook_ping` event to verify `N8N_WEBHOOK_URL`.

## Firestore Collections

- `inventory` — Live vehicle catalog (including ordered `images` up to 6, rich specs, `featured`, and `hidden` flags). Public read, admin write.
- `car_images` — Legacy cover image overrides kept in sync for quick cover updates. Public read, admin write.
- `showroom_info` — Single `main` doc storing showroom contact details, hours, and policies. Public read, admin write.
- `leads` — Customer inquiries (public validated create, admin read/update/delete).
- `bookings` & `booked_slots` — Test drive bookings with atomic slot locking to prevent double-booking.

Security rules are defined in `firestore.rules` and validated against `firebase-blueprint.json`.

## Local Development

```bash
npm install
npm run dev
```

The Express API and Vite dev middleware run together at `http://localhost:3000`.

## Build & Production

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```
