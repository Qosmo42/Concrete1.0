# stoop — Know the street before you sign the lease.

**A pre-lease 3D spatial-intelligence app for real apartment hunting.**
Open the app and land directly on a full-screen MapLibre 3D map — **no signup, no login, no splash wall** — with three focused modes:

**`Rent` · `Commute` · `Walk`**

Every tab answers one question: *is this the right street to sign a lease on?*

## 60-second quickstart

Requires **Node.js 20+** and npm.

```bash
git clone https://github.com/Gupta-Garv/stoop.git
cd stoop
npm ci
npm run dev      # open the http://localhost:5173 (or printed) URL in your browser
```

Optional verification commands:

```bash
npm test         # 16 files, 60/60 tests passing
npm run build    # clean TypeScript + Vite production build
```

**Zero API keys required. No account required. No `.env.local` is shipped.**

## What stoop does

### 1. Rent — pre-lease intelligence for U.S. homes

- **3-step guided rental finder.**
  1. Pick a U.S. city or neighborhood (or a quick SF/NYC starter chip).
  2. Set priorities: Quiet Sleep, Walkability, Clean Air, Cafés & Dining, plus optional budget and commute cost.
  3. Get a ranked shortlist of nearby real neighborhoods, each with live Street Truth, cited pros & cons, true all-in monthly cost, and saveable comparison.
- **All-50-U.S.-states metro hub resolution.**
  Bare-state searches like “Ohio” or “Alaska” resolve to their primary metro hub (e.g., Columbus, Anchorage) instead of a lonely geometric centroid, so live OSM streets, groceries, transit, parks and noise are inspected around real neighborhoods.
- **Official, cited U.S. data.**
  - **HUD FY2027 Fair Market Rents** for Studio/1BR/2BR/3BR statewide benchmarks.
  - **BEA 2024 Regional Price Parities** for cost-of-living vs. the U.S. average.
  - **Census ACS 2023** for median income, age, renter share, college grads and international-born share.
  - **FBI 2024 UCR / Hate Crime Statistics** for statewide safety and bias-motivation baselines.
- **Real 3D apartment price pills.** Featured listings render as Zillow/Airbnb-style floating price pills directly on the 3D map. Click one to fly the camera to that building at **pitch 55°** and inspect live noise, air, walkability, safety, and true all-in monthly cost.
- **No dead ends.** Outside featured listing coverage, stoop shows the official HUD benchmark and one-click Zillow / Apartments.com links — never a fake number.

### 2. Commute — fairest neighborhood to live

- Balance a solo routine, two offices, or 3–5 family anchors with real **OSRM minimax travel times**.
- View glowing routes, exact ETAs, an emerald Fair Zone, and matching rental price pills inside the zone.
- One click sends the winning neighborhood straight into the Rent inspector.

### 3. Walk — daily walks from your doorstep

- Choose by Minutes (15/30/45), Distance (1.5/3/5 km), or a specific A → B route.
- Compare the **fastest** versus **calmest/greenest** real OSRM route, with highway exposure, park proximity, live AQI/UV and honest notices when only one route exists.
- No calorie tracker; this stays a pre-lease street tool, not a fitness app.

## Spatial HUD & map intelligence

- **Native MapLibre WebGL heatmaps**:
  - **Walkability Heat** — live OSM cafés, groceries, parks and transit.
  - **Noise & Traffic Heat** — live OSM motorways, arterials, rail and late-night bars.
  - **Safety Incident Heat** — real NYPD / SFPD incident coordinates.
  - **Off** — clean 3D pins only.
- **`24H AIR` scrubber** on the bottom-center control pill:
  - Play or scrub 06:00 → 23:00.
  - Live-updates AQI, PM2.5, UV, and temperature curves.
  - Defaults to Light Mode and persists your manual Day/Night theme choice in `localStorage`.
- **CartoDB Dark Matter night mode** for crisp, obsidian-style 3D map inspection.
- **Right-side HUD rail** with Cost · People · Air · Safety tabs, a compact Compare button, 5-year rent trend, BEA cost-of-living gauge, salary affordability math, renter/owner donut, and live safety charts — while the center of the 3D map stays open.

## Live public APIs & honest limits

| Source | Used for | Honest limit |
|---|---|---|
| OpenFreeMap Liberty / CartoDB Dark Matter + MapLibre GL | 3D map, extruded buildings, Day/Night styles | Public tiles; no key. |
| Nominatim | Address search, area labels, U.S. gate, reverse geocoding | Public usage policy; coverage varies. |
| Overpass API | Live OSM amenities, noise, parks, transit | Three-mirror fallback; busy feeds are not scored, never zero-filled. |
| OSRM | Travel-time matrices, route alternatives, glowing polylines | Public routing service; not a safety guarantee. |
| Open-Meteo | Live AQI, PM2.5, UV, temperature, 24h curves | Grid/model estimates; unavailable feeds show “—”, not fake numbers. |
| NYPD / SFPD Open Data | Live nearby incidents and bias-motivation breakdowns | Recent reported records only; not a complete neighborhood count. |
| FBI CDE 2024 | Statewide UCR / Hate Crime baselines for all 50 states + DC | Statewide context, not a neighborhood prediction. |
| HUD FY2027 | Studio/1BR/2BR/3BR Fair Market Rents | Statewide benchmark, not a live MLS rent. |
| BEA 2024 | Regional Price Parities (cost of living) | Statewide index vs. U.S. = 100. |
| Census ACS 2023 | Income, age, renter share, education, foreign-born share | Statewide estimates. |
| Wikipedia / Wikimedia Commons | Locality context and attributable photos | Only attributable matches; otherwise a map-tile preview. |

**Why deep-links instead of listing scrapers?** Major rental portals prohibit scraping and change markup constantly. stoop never scrapes them or fabricates rents. It uses official HUD benchmarks, cited public snapshots, or one-click deep-links to live portals.

## Verification

- `npm test`: **16 files, 60/60 tests passing.**
- `npm run build`: **clean TypeScript + Vite production build, zero errors/warnings.**
- `.env.local` is absent and no API keys exist in the repo.
- Optional RentCast proxy code remains dormant unless a user explicitly configures a server-side key; the shipped app needs **zero API keys**.

## Built with Fireworks Nexus (`Nexus Auto`, Open-weight only)

Built for the **Fireworks Ultra-fast Buildathon — Indie Track, Open-weight only stream** on the **Nexus Auto** surface. stoop is a client-side Vite + React 19 + MapLibre GL app with optional dormant server-side RentCast proxy, no proprietary model dependency, and no required runtime API key.
