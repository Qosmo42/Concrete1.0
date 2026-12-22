<p align="center">
  <img src="./public/og-image.png" alt="APEX DROP 3D — Stylized Arcade Drift Racer" width="100%" />
</p>

# APEX DROP 3D

**APEX DROP 3D** is a sunlit, low-poly 3D arcade drift racing game built with **React**, **TypeScript**, **Tailwind CSS**, and **pure Three.js** (no React Three Fiber). Every mesh, texture, track spline, sky shader, particle pool, and Web Audio sound effect is generated procedurally in code with zero external image, audio, or 3D model assets.

Styled in the **Die-Cast Studio Grand Prix** visual system—glossy clearcoat enamel cars, matte rubber tires, brushed alloy rims, warm ivory ceramic UI instruments, and sweeping coastal, canyon, and alpine circuits.

---

## Features

- **Pure Three.js 3D Engine (Decoupled from React):** Fixed-timestep planar drift physics (`FIXED_DT = 1 / 60`) runs strictly outside React's render loop with instanced smoke/spark/confetti pools, persistent 3D skid ribbons, custom GLSL gradient sky dome with morning sun halo, and drifting low-poly clouds.
- **Two Game Modes:**
  - **Quick Race:** 4-car pack racing against skill-tuned AI rivals across 3 laps with dynamic standings, gaps, and podium timing slips.
  - **Time Trial:** Solo hot-lapping with 4-sector split deltas, personal-best persistence in `localStorage`, and an interpolated **Ghost car** replay.
- **3-Tier Drift Boost System:** Hold drift around corners to charge from **Tier 1 (Gold)** to **Tier 2 (Tangerine)** to **Tier 3 (Ultra White-Gold)**, then release to ignite boost flames and exhaust sparks.
- **3 Procedural Closed Circuits:**
  - **Sunburst Circuit** (`COASTAL PARK` · `FAST` · 3 laps) — Sweeping coastal bends, offshore sailboats, grandstands with striped awnings, bollards, and fluttering pennants.
  - **Tangerine Hairpins** (`DESERT CANYON` · `TECHNICAL` · 3 laps) — Tight canyon switchbacks framed by mesas, desert agave clusters, and timber route markers.
  - **Alpine Switchback** (`MOUNTAIN PASS` · `BALANCED` · 3 laps) — High-altitude switchbacks flanked by granite cliffs, pine forests, and cobalt/ivory barriers.
- **5 Glossy Enamel Liveries:** `Scuderia Vermilion` (`01`), `Riviera Cobalt` (`07`), `British Racing Mint` (`14`), `Solar Ochre` (`22`), and `Ceramic Ivory` (`88`), each rendered with `MeshPhysicalMaterial` clearcoat, twin racing stripes, painted number roundels, and full-width LED tail bars.
- **3 Dynamic Camera Modes:** Switch live between `CHASE`, `RALLY`, and `TOP` with shortest-angle yaw smoothing and speed-reactive FOV.
- **Live Graphics Quality Toggle (`HIGH` / `LOW`):** Switch resolution scaling, directional shadows, drifting clouds, and particle counts live from the Title Screen, Pause Menu, or Records & Settings modal. Persists across reloads and defaults safely on mobile/software WebGL.
- **Records & Save Manager:** Export all lap records, sector splits, and Time Trial ghost replays as a `.json` backup; import backups via file picker or paste box with strict validation; or reset all records with a two-step in-UI confirmation (no browser `alert`/`confirm` popups).
- **Resilient Runtime Hardening:** Ceramic shader warm-up splash, friendly WebGL unavailable fallback with **Try Again**, automatic WebGL context-loss pause/recovery without losing race progress, automatic pause + input clear on tab blur/switch (never auto-resumes), and graceful in-memory storage fallback when `localStorage` is blocked.
- **Procedural Web Audio Synth:** Synthesized engine tone, gear shifts, tire screech, surface feedback (off-road / kerb), countdown tones, boost ignition, checkpoint chimes, bumps, and finish fanfare.
- **Responsive Pointer-Event Touch Controls:** Dedicated multi-touch steering, drift, brake, and gas pads with `setPointerCapture`, safe-area inset support, `100dvh` viewport sizing, and a dismissible rotate-to-landscape suggestion on narrow portrait phones.

---

## Controls

| Action | Keyboard | Touch / Mobile |
| :--- | :--- | :--- |
| Drive / Accelerate | `W` or `ArrowUp` | **GAS** button |
| Brake / Reverse | `S` or `ArrowDown` | **BRK** button |
| Steer Left / Right | `A` / `D` or `ArrowLeft` / `ArrowRight` | **◀** / **▶** buttons |
| Drift & Charge Boost | Hold `Space` (release to boost) | **DRIFT** button |
| Turbo / Boost Trigger | `Shift` | Auto on drift release |
| Cycle Camera (`CHASE` → `RALLY` → `TOP`) | `C` | Top-right camera pill |
| Restart Race | `R` | Top-right restart button |
| Pause / Resume | `P` or `Esc` | Top-right pause button |
| Mute / Unmute Audio | `M` | Top-right audio button |
| Toggle Fullscreen (when supported) | `F` | Compact fullscreen icon pill (`sm+`) |

### URL Query Parameters

- `?track=sunburst|tangerine|alpine` — Launch directly into a specific circuit.
- `?cam=chase|rally|top` — Override default camera mode.
- `?autostart=1` — Skip the title screen and begin the race countdown immediately.
- `?brand=1` — Open the Brand Assets preview & one-click PNG/SVG export sheet.

---

## Getting Started

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000`.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server on port 3000 (`vite --port=3000 --host=0.0.0.0`) |
| `npm run typecheck` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run lint` | Alias for `tsc --noEmit` |
| `npm run build` | Build standard production bundle into `dist/` |
| `npm run build:itch` | Build portable relative-path (`./`) bundle into `dist/` (cross-platform Node script) |
| `npm run verify:publish` | Verify PNG signatures/IHDR dimensions, OG image `<= 300 KB`, `site.webmanifest`, `dist/index.html` tags, and bundle size |
| `npm run preview` | Preview the built production bundle locally |
| `npm run clean` | Remove `dist/` and `server.js` |

### Unit Tests

Pure physics, track geometry, barrier clearance, anti-cheat sector logic, camera smoothing, and storage parser tests run with Node's built-in test runner via `tsx`:

```bash
npx tsx --test src/game/physics.test.ts
```

---

## Deployment Guide

Set `VITE_SITE_URL` (public build-time value, see `.env.example`) so `dist/index.html` emits absolute `og:url`, `og:image`, `twitter:image`, and `<link rel="canonical">` URLs.

- **Cloudflare Pages:**
  - Build command: `npm run build && npm run verify:publish`
  - Output directory: `dist`
  - Env var: `VITE_SITE_URL=https://your-project.pages.dev` (or your custom domain)
- **Vercel / Netlify:**
  - Build command: `npm run build && npm run verify:publish`
  - Output directory: `dist`
  - Env var: `VITE_SITE_URL=https://your-domain.com`
- **GitHub Pages (subpath):**
  - Build command: `VITE_BASE_PATH=/apex-drop-3d/ VITE_SITE_URL=https://username.github.io/apex-drop-3d npm run build`
  - Deploy `dist/` via GitHub Actions `actions/upload-pages-artifact` + `actions/deploy-pages`.
- **itch.io (HTML5 ZIP upload):**
  - Run `npm run build:itch` (uses `scripts/build-itch.mjs` — works on Windows, macOS, and Linux).
  - Zip the **contents** of `dist/` so `index.html` sits at the ZIP root.
  - Upload as an **HTML** project, enable **"This file will be played in the browser"**, recommended viewport `1280×720` with **Fullscreen button** enabled.
- **Web Game Portals (CrazyGames / Poki / etc.):**
  - Start from `npm run build:itch` so all asset paths resolve cleanly inside sandboxed iframes.
  - No external ad/analytics SDKs are bundled by default; wire the portal's required lifecycle/mute hooks inside a thin adapter around `ApexDropEngine` if submitting to a managed SDK track.

### Post-Deploy Social Preview Checklist
- Verify `https://your-domain.com/og-image.png` returns HTTP `200`, `image/png`, `1200×630`, and `<= 300 KB`.
- Inspect the deployed URL in **Meta Sharing Debugger** (Facebook/Instagram/Threads) to confirm title, description, and card crop.
- Inspect the deployed URL in **LinkedIn Post Inspector** and clear cached preview data if updating the card.
- Paste the deployed URL into Discord / Slack / X to confirm `summary_large_image` renders crisply without stale root-relative URLs.

### Pre-Launch Real-Device QA Checklist
- **iOS Safari (portrait & landscape):** Check safe-area insets around the notch/Home bar, `100dvh` framing, portrait rotate prompt dismissal, audio unlock on first tap, multi-touch steering + gas + drift, and zero rubber-band scrolling while racing.
- **Android Chrome:** Verify fullscreen toggle (`F` / HUD icon), backgrounding/tab-switching auto-pauses and clears held touch controls, `LOW` graphics mode runs smoothly on mid-range GPUs, and `Records & Settings` exports/imports `.json` cleanly.
- **Desktop (Chrome / Firefox / Edge / Safari):** Confirm keyboard focus never sticks on HUD buttons, `P`/`Esc` pause, `C` camera cycle, `M` mute, `R` restart, `F` fullscreen, and `?brand=1` scrolls freely.

---

## Brand Assets & Regeneration

All brand icons, favicons, app icons, and the `1200×630` Open Graph card share a single vector source of truth:

- `src/brand/logo.ts` — Pure `64×64` integer-grid car-racing emblem geometry (`badge`, `inline`, and `monochrome` variants).
- `src/components/BrandMark.tsx` — Reusable React emblem component used across the title screen, HUD badge, pause modal, finish timing slip, and `?brand=1` preview page.
- `src/brand/assets.ts` — Shared SVG builders and Canvas 2D PNG rasterization helpers for favicons and `og-image`.
- `scripts/generate-brand-assets.mjs` — Regenerates `public/favicon.svg` and `public/og-image.svg` from source:

```bash
npx tsx scripts/generate-brand-assets.mjs
```

Binary PNG assets (`public/favicon-16x16.png`, `public/favicon-32x32.png`, `public/apple-touch-icon.png`, `public/icon-192.png`, `public/icon-512.png`, and `public/og-image.png`) can be previewed and exported directly from `/?brand=1`.

---

## Palette Tokens

Defined in `src/theme/tokens.ts` and mirrored as CSS custom properties in `src/index.css`:

| Token | Hex | Role |
| :--- | :--- | :--- |
| Warm Ivory | `#FAF6EE` | Primary chassis, ceramic cards, car emblem body |
| Recessed Sand | `#ECE5D6` | Secondary UI wells, dial beds |
| Deep Graphite Ink | `#171A21` | Typography, rims, wheels, cockpit visor |
| Vermilion Lacquer | `#E6392E` | Brand badge, apex curbs, primary CTA |
| Enamel Cobalt | `#1E4ED8` | Camera toggle highlight, telemetry & livery accents |
| Buttercup Racing Gold | `#F2B705` | Speed stripe, boost Tier 1, record seal |
| Botanical Mint | `#1C9B68` | GO lights, positive sector split deltas |

---

## Third-Party Attribution & Legal

- **[Three.js](https://threejs.org/)** — MIT License (3D WebGL renderer and `RoomEnvironment`)
- **[React](https://react.dev/) & React DOM** — MIT License
- **[Tailwind CSS](https://tailwindcss.com/)** — MIT License
- **[Lucide Icons](https://lucide.dev/)** — ISC License
- **[Google Fonts](https://fonts.google.com/)** — `Space Grotesk`, `Plus Jakarta Sans`, and `JetBrains Mono` (SIL Open Font License 1.1)
- **[Vite](https://vite.dev/)** — MIT License

See [LICENSE](./LICENSE) (MIT) and [PRIVACY.md](./PRIVACY.md) for licensing and privacy details.

---

## Project Structure

```text
├── index.html                        # Favicon suite, manifest, OG/Twitter/canonical tags, fonts, JSON-LD
├── package.json                      # Scripts: dev, build, build:itch, verify:publish, typecheck
├── vite.config.ts                    # Vite config, VITE_BASE_PATH & VITE_SITE_URL HTML rewriter
├── .env.example                      # Public build-time VITE_SITE_URL & VITE_BASE_PATH template
├── LICENSE                           # MIT License
├── PRIVACY.md                        # Plain-English local-only privacy policy
├── scripts/
│   ├── generate-brand-assets.mjs     # Regenerates public/favicon.svg & public/og-image.svg
│   ├── build-itch.mjs                # Cross-platform relative-path (./) build for itch.io
│   └── verify-publish-assets.mjs     # Zero-dep PNG/IHDR/OG/manifest/dist validator
├── public/
│   ├── favicon.svg                   # Master 64x64 rounded car-racing emblem
│   ├── favicon-16x16.png
│   ├── favicon-32x32.png
│   ├── apple-touch-icon.png          # 180x180 full-bleed square enamel icon
│   ├── icon-192.png                  # 192x192 PWA icon
│   ├── icon-512.png                  # 512x512 PWA icon
│   ├── og-image.svg                  # Master 1200x630 Open Graph vector card
│   ├── og-image.png                  # 1200x630 lossless compressed OG card (<= 300 KB)
│   └── site.webmanifest              # PWA manifest (#E6392E theme, #FAF6EE background)
└── src/
    ├── App.tsx                       # Game shell, splash, WebGL fallback, context-lost banner, rotate prompt, ?brand=1
    ├── index.css                     # Tailwind CSS v4 + .game-viewport & tactile ceramic classes
    ├── main.tsx
    ├── theme/
    │   └── tokens.ts                 # Centralized Die-Cast Studio Grand Prix color tokens
    ├── brand/
    │   ├── logo.ts                   # Single source of truth 64x64 car-racing logo geometry
    │   └── assets.ts                 # Shared OG card + favicon SVG/PNG export utilities
    ├── components/
    │   ├── BrandMark.tsx             # Reusable React emblem component
    │   ├── BrandAssetsPage.tsx       # ?brand=1 preview, safe-zone overlay, PNG/SVG downloads
    │   ├── TitleScreen.tsx           # Live demo overlay with mode/camera/livery/track/quality picker
    │   ├── HudOverlay.tsx            # Ceramic corner pills, minimap dial, analog speedo, Pointer Events touch controls
    │   ├── PauseModal.tsx            # Frosted ceramic pause sheet with graphics toggle, records, fullscreen
    │   ├── SaveManagerModal.tsx      # Records backup export/import, graphics quality, two-step reset
    │   └── FinishModal.tsx           # Official printed rally timing slip
    └── game/
        ├── types.ts                  # Shared simulation & HUD TypeScript interfaces
        ├── tracks.ts                 # 3 Catmull-Rom spline circuits & safe prop placement
        ├── trackBuilder.ts           # Three.js road, curbs, barriers, grandstands & props
        ├── textures.ts               # Procedural CanvasTexture grain, curbs, awnings, roundels
        ├── liveries.ts               # 5 enamel paint liveries & legacy ID migration
        ├── carMesh.ts                # MeshPhysicalMaterial clearcoat car rig & LED tail bar
        ├── physics.ts                # Fixed-timestep planar arcade drift physics
        ├── physics.test.ts           # Node test suite (7 checks)
        ├── ai.ts                     # AI steering, braking, drifting, and overtaking logic
        ├── camera.ts                 # CHASE / RALLY / TOP rig params & yaw smoothing
        ├── audio.ts                  # Procedural Web Audio synthesizer (suspend/resume guarded)
        ├── storage.ts                # localStorage + in-memory fallback, backup validator, graphics prefs
        └── engine.ts                 # Three.js scene, compileAsync warm-up, context recovery, blur auto-pause, loop
```
