# DAYZERO (iPhone food, macros & training PWA)

Fast, local-first daily calorie/macro tracker, AI meal coach, and gym progression log built for iPhone Home Screen use.

## Features
- **Food & Daily Log:** Daily kcal/protein/carbs/fat targets, remaining budget instrument card, day switcher, saved/recent foods, and manual entry.
- **Barcode & Grocery Search:** Rear camera barcode scanner (`html5-qrcode`) + manual EAN/text lookup via Open Food Facts, cached locally.
- **AI Nutrition Label Scan:** Take a photo of any nutrition label (resized on-device) and extract editable per-100g values with Gemini Flash (`gemini-2.5-flash`).
- **AI "What should I eat?" Coach:** Sends remaining kcal/macros, local time of day, and an optional note to Gemini Flash for 2–3 concrete meal/snack ideas with 1-tap logging.
- **Saved Meals & Copy Yesterday:** Save reusable multi-item meals (from today's log, Meal Photo, or builder) for 1-tap logging, and copy yesterday's entries in 1 tap.
- **Weekly Calendar & Rest Timer:** Mon–Sun workout planner with custom Saved Workouts, Off Days, 2-tap Swap, 1-tap Start Workout, and built-in rest timer.
- **Fight & Conditioning + Split Targets:** Log Sparring, Bag Work, Grappling, Conditioning, and Cardio; optional Training Day vs. Off Day macro targets.
- **Monthly Overview:** Full-month calendar grid, tappable day breakdown, monthly training/fight/PR totals, and nutrition averages + on-target %.
- **Gym Progress:** Log sets (kg × reps), see your previous session numbers while lifting, and track PRs (heaviest weight, Epley est. 1RM, best set volume) with a progression chart.
- **On-Device Storage & Backup:** Zero login friction; each phone stores its own data locally behind a clean `StorageAdapter` interface, with 1-tap JSON export/import.

## Run Locally
```bash
npm install
npm run dev
```

## Verify (Tests, Typecheck, Build)
```bash
npm test
npm run typecheck
npm run build
```

## Deploy to GitHub Pages
This repo includes `.github/workflows/deploy.yml` and `base: './'` in `vite.config.ts`.
1. Push `main` to a GitHub repository (e.g. under `Bebriukas20`).
2. In the repo **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Open the live `https://<user>.github.io/<repo>/` URL in Safari on iPhone, tap **Share → Add to Home Screen**.

> Note: Live camera barcode scanning on iOS Safari requires HTTPS, which GitHub Pages provides automatically.

## Gemini API Key
1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Paste the key into the app's **Settings → Gemini API Key** field. It is saved only in `localStorage` on that device.
