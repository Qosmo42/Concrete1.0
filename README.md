# ELECTRICIAN PRO

PWA (React + TypeScript + Tailwind + Vite) for electricians in Belgium. Interface: Romanian / French, dark / light.

## Status
All six stages are implemented: dashboard, time tracking (+calendar, history), materials / tools / tomorrow preparation, reminders, offline storage + optional Supabase sync, Ohm's-law calculator (single-phase, three-phase delta, three-phase with neutral), PDF / Excel / CSV reports.

* Data lives in IndexedDB on the device and works offline. Supabase (login + sync) is optional: apply `supabase/schema.sql`, then enter the project URL and anon key in *Settings* (or set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`). Project created before item notifications? Run once: `alter table public.prep_items add column if not exists remind_at timestamptz;`.
* Sync = pull then push per table, last-writer-wins on `updatedAt`, client UUIDs + upsert (no duplicates), server-side `synced_at` so offline devices catch up. **Not yet tested against a live Supabase project** (the build environment had no access) – test with a free project first.
* Reminders: in the Android app they are scheduled natively (work even when the app is closed). In a browser/PWA they only fire while the app is open.
* Ohm's law page: pick the network type, fill exactly two of U, I, P, R and the rest is computed (balanced load, theoretical).

## Setup
```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit + flow tests
npm run build && npm run preview   # production build with service worker (PWA)
```
Requires Node 20+. `.env.example` lists the Supabase variables (needed from Stage 4).

## Time-tracking rules
- Buttons: START GREEN, PLECARE GREEN, START CHANTIER, FINISH CHANTIER, FINISH ZI. Only valid next steps are enabled.
- Total = (end − start) − break. Depot, travel, chantier and return are consecutive slices of the same span, so nothing is counted twice; the break is subtracted once.
- Several chantiers per day = several entries. Every field is editable; past days can be added with "+ retroactive".
- An entry must start and end on the same calendar day (night shifts not supported yet).

## Android APK
The app is wrapped with Capacitor (`android/` folder, appId `be.electricianpro.app`).
**Without installing anything (recommended):** push the project to a GitHub repository -> tab *Actions* -> *Build Android APK* -> *Run workflow* -> download artifact `electrician-pro-apk` -> unzip -> copy `app-debug.apk` to the phone and open it (allow "install unknown apps").
**Locally** (needs Android Studio or SDK + JDK 21): `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug` -> `android/app/build/outputs/apk/debug/app-debug.apk`.
This is a debug-signed APK, fine for your own phone. A Play Store release would need a release keystore.

## Install as an app
Open the deployed URL (HTTPS required) → Android/Chrome: "Install app"; iOS/Safari: Share → "Add to Home Screen"; Windows/Chrome/Edge: install icon in the address bar. Deploy `dist/` on any static host (Netlify, Vercel, Cloudflare Pages, Supabase hosting).

## Structure
```
src/lib/time.ts      calculations, validation, week helpers
src/lib/db.ts        IndexedDB (Dexie), start/finish actions, recent chantiers
src/lib/i18n.tsx     RO/FR dictionary, language + theme
src/pages/           Dashboard, Time, History, Settings, Soon (placeholder)
src/components/      ActionPanel, EntryModal, EntryCard
supabase/schema.sql  database schema + Row Level Security
```
