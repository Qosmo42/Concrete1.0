<div align="center">

<img src="assets/banner.svg" alt="Isleforge: your GitHub year, built into a 3D island city" width="100%">

### Your last 52 weeks on GitHub, built into a living 3D island city you can fly around.

[![Tests](https://github.com/PatelPrem21/PatelPrem21/actions/workflows/test.yml/badge.svg)](https://github.com/PatelPrem21/PatelPrem21/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f7a52.svg)](LICENSE)
[![Node 18+](https://img.shields.io/badge/node-%E2%89%A518-3383c4.svg)](package.json)
[![npm dependencies: 0](https://img.shields.io/badge/npm%20dependencies-0-d08a16.svg)](package.json)
[![README SVG: CSS only](https://img.shields.io/badge/README%20SVG-CSS%20only-9a7fe0.svg)](#-what-it-is)

[**Live 3D city**](https://patelprem21.github.io/PatelPrem21/) · [How it's mapped](#-how-the-city-is-mapped) · [Quick start](#-quick-start) · [Add it to your profile](#-embed-it-in-your-profile-readme) · [Honest limits](#-honest-limits)

</div>

---

<p align="center">
  <a href="https://patelprem21.github.io/PatelPrem21/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://patelprem21.github.io/PatelPrem21/renders/isleforge-night.jpg">
      <img src="https://patelprem21.github.io/PatelPrem21/renders/isleforge-day.jpg" alt="A real-time 3D render of my Isleforge city at golden hour: one city block per week, towers on my busiest days, parks on quiet days, surrounded by ocean" width="100%">
    </picture>
  </a>
  <br>
  <sub>Rendered every day from my real public activity by a GitHub Action (headless Chromium + three.js). Click it to fly around the live 3D city.</sub>
</p>

<details>
<summary><b>Animated, README-safe SVG version</b></summary>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/isleforge-nightfall.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/isleforge-dawn.svg">
    <img src="assets/isleforge.svg" alt="Isleforge city as an animated SVG illustration" width="100%">
  </picture>
</p>
</details>

## ✨ What it is

Isleforge turns a GitHub contribution year into a city on an island, in two forms:

| | Interactive 3D city | README SVG |
|---|---|---|
| Where | GitHub Pages (`web/`) | Your profile README (`assets/*.svg`) |
| Tech | Three.js 0.187.0 + official add-ons, **vendored and pinned** in `web/vendor/`; physical sky, ambient occlusion, bloom, interior-mapped windows | Plain SVG + CSS animation, **no JavaScript** |
| You can | fly Skyline / Aerial / Street views, hover any building, scrub the time of day and a week-by-week time-lapse | look at it and read its `aria-label` |
| Rebuilt | whenever the data changes | daily, by a GitHub Action |

## 🗺 How the city is mapped

Each **week is a city block** with seven lots: the back row is Sunday to Wednesday, the front row is
Thursday to Saturday, and the corner lot is a public plaza. Blocks run row by row in a zig-zag, so
consecutive weeks are always neighbours: the oldest week is at the back left.

| Your activity | In the city | Rule |
|---|---|---|
| Contributions on a day | **Storeys** of that day's building | Log scale against *your own* 95th-percentile day: about 40 storeys for your p95 day, at most 60, so one huge day can't flatten the rest. |
| Building type | **Low-rise → mid-rise → office with setback → tower with crown** | Up to 4, 12, 28 and 60 storeys. Mid-rises get water tanks and lift cores; towers get aviation lights. |
| A quiet day (0) | **A park with trees** | Rest is part of the city, not a hole or a ruin. |
| Your biggest days | **Skyscraper spire** with blinking red aviation lights | Top 3 days, plus any day ≥ 2.5× your 95th-percentile day (max 7). |
| Current streak | **Street lamps** in front of each day of the streak | An empty *today* doesn't break it: the day isn't over yet. |
| Longest streak | An **elevated light-rail line** running past those days | Ties go to the most recent run. |
| Activity mix | **Building material** | Commits → glass, pull requests → brick, issues → terracotta, reviews → stone, in proportion to your year (see [Honest limits](#-honest-limits)). |

**Material legend** (the `dawn` theme):

| Swatch | Material | Activity |
|---|---|---|
| ![](https://img.shields.io/badge/-%20%20%20-5f8fa8?style=flat-square) | Glass curtain wall | Commits |
| ![](https://img.shields.io/badge/-%20%20%20-a35d44?style=flat-square) | Brick | Pull requests |
| ![](https://img.shields.io/badge/-%20%20%20-cf9466?style=flat-square) | Terracotta | Issues |
| ![](https://img.shields.io/badge/-%20%20%20-dcd4c4?style=flat-square) | Stone | Reviews |
| ![](https://img.shields.io/badge/-%20%20%20-8dbf6a?style=flat-square) | Park | Quiet day |
| ![](https://img.shields.io/badge/-%20%20%20-f2b33d?style=flat-square) | Street lamp | Current streak |
| ![](https://img.shields.io/badge/-%20%20%20-2fa39a?style=flat-square) | Light rail | Longest streak |

### Themes

| Theme | Use it for |
|---|---|
| `tidewater` (default) | READMEs. Transparent background, outlined shapes, and text on solid chips, so it reads on **both GitHub light and dark**. |
| `dawn` | Light pages. Daytime city, reflective glass. |
| `nightfall` | Dark pages. Lit office windows, headlights and street lamps. |

All text in every theme is on a chip with **≥ 4.5:1 contrast** (checked in the tests).

### Scenery (not data)

The ocean, beach, pier, boats, distant hills and far skyline exist only to make the island feel like a
real place. They sit **outside the island** and never encode anything. Everything *on* the island's
city grid comes from your data.

## 🚀 Quick start

Requires **Node 18+**. There's nothing to install.

```bash
git clone https://github.com/PatelPrem21/PatelPrem21.git
```

```bash
cd PatelPrem21
```

Make a world from **sample data** (no network, no token, the same result every run):

```bash
npm run sample
```

Make one from **your real public activity** (needs a token in the environment; see below):

```bash
GITHUB_TOKEN=your_token_here node bin/isleforge.js --user PatelPrem21 --theme all --out assets/isleforge.svg --json data/world.json
```

Look at it locally (a tiny dependency-free static server on <http://localhost:4173>):

```bash
npm run serve
```

Then open `/web/` for the 3D city, `/web/?sample` to force sample data, or
`/web/svg-preview.html` to see every theme on light and dark backgrounds.

Run the tests:

```bash
npm test
```

### CLI

```text
isleforge (--user <login> | --sample | --data <file>) [options]
  --user <login>     GitHub username (needs GITHUB_TOKEN in the environment)
  --sample           Use deterministic SAMPLE data, no network
  --data <file>      Re-render from a saved data JSON, no network
  --seed <text>      Seed for --sample (default "isleforge")
  --today <date>     Treat YYYY-MM-DD as today
  --theme <name>     dawn | nightfall | tidewater | all  (default tidewater)
  --out <file.svg>   SVG output path
  --json <file>      Also write the normalised data used by the web page
```

## 🪪 Embed it in your profile README

This repository **is** my profile README (`PatelPrem21/PatelPrem21`), so the city above is what
shows on my GitHub profile. To get your own:

1. Fork or copy this repository and rename it to **your exact username** (`<you>/<you>`), which
   makes GitHub show its README on your profile.
2. Follow the daily rebuild steps below. The workflow draws the repository owner by default.

To show the city from a different repository instead, embed the raw SVG:

```html
<p align="center">
  <a href="https://patelprem21.github.io/PatelPrem21/">
    <img src="https://raw.githubusercontent.com/PatelPrem21/PatelPrem21/main/assets/isleforge.svg"
         alt="My GitHub year as an Isleforge city" width="100%">
  </a>
</p>
```

## 🔁 Daily rebuild setup

1. **Use this repo**: fork it, or copy it into a repository named after your username.
2. **Who to draw**: by default the repository owner. To draw someone else, add a repository
   *variable* `ISLEFORGE_USER` (Settings → Secrets and variables → Actions → Variables).
3. **Enable Actions** and run **Rebuild Isleforge** once from the Actions tab (`workflow_dispatch`).
   After that it runs every day at 03:17 UTC, regenerates `assets/*.svg` and `data/world.json`, and
   **commits only if something changed**.
4. **Enable Pages**: Settings → Pages → Source: **GitHub Actions**. The **Deploy interactive page**
   workflow publishes `web/` after every push and after every rebuild.
5. **If the rebuild can't read your calendar** with the built-in `GITHUB_TOKEN` (see Honest limits),
   create a fine-grained personal access token with **no extra permissions** (public data only)
   and save it as the repository secret `ISLEFORGE_TOKEN`. The workflow uses it automatically.

> [!WARNING]
> **Tokens and private contributions.** The token is read only from the `GITHUB_TOKEN`
> environment variable. It is never logged, printed or written to disk, and error messages are
> redacted. Isleforge **never requests** `restrictedContributionsCount`. However, if you use a
> **personal** token and your profile is set to show private contributions, the calendar
> GitHub returns may include those counts, and **the generated SVG and `data/world.json`
> publish them**. If that's not OK, don't use a personal token, or turn that profile setting off.

## 🧭 Honest limits

What the data **can** show:

- The **same daily numbers** as your public contribution graph: one count per day, for 52
  Sunday-aligned weeks ending today. The current week is usually partial.
- **Year totals** of commits, pull requests, issues and reviews.

What it **cannot** show, and how Isleforge handles that:

- **No per-day type breakdown.** GitHub's calendar gives one number per day. The activity mix comes
  from year totals only, so a building's material is a proportional sample of your year, **not** a
  claim that that particular day was a PR. A real per-day mix is on the roadmap and unverified.
- **Storeys are relative.** Heights are scaled to *your own* busiest days, so two people's skylines
  can't be compared building for building.
- **Not effort, quality or impact.** A typo fix and a week-long refactor can both count as 1.
  Contributions that GitHub doesn't count (for example commits outside a default branch, or to forks)
  don't appear.
- **Day boundaries.** Isleforge uses the `date` strings GitHub returns and treats "today" as
  the current UTC date. **I haven't verified** which timezone GitHub uses to bucket days in this API, so a
  late-night commit may land on a neighbouring day.
- **Built-in Actions token: works for public data.** Verified on 2026-12-20: the repository's
  built-in `GITHUB_TOKEN` read my contribution calendar and totals. If yours fails with an API
  error, use the `ISLEFORGE_TOKEN` fallback above.
- **Private contributions.** See the warning above. I haven't tested exactly when GitHub folds
  private counts into the calendar for different token types.
- **Image caching.** GitHub serves README images through its image proxy, so a fresh image can take
  a while to appear.
- **The README render can fall back.** GitHub's runners have no GPU, so the render uses software WebGL.
  If that fails or times out, the published image is a screenshot of the SVG instead (the workflow
  log says so). The render shows the default Skyline view at 17:30 and 21:00.
- **Sample data is fiction.** It's generated from a seeded random number generator and is labelled
  **SAMPLE DATA** in the SVG, the page title, the page header and the `aria-label`.

## ♿ Accessibility & performance

- Every control is a real button, slider, select or link, with a visible focus ring. The 3D city is
  keyboard-operable: arrow keys move between days (announced in a live region, for example
  "Dec 14, 2026 · 24 contributions · glass tower, 41 storeys"), <kbd>Q</kbd>/<kbd>E</kbd> rotate,
  <kbd>+</kbd>/<kbd>−</kbd> zoom. The time-of-day slider announces the time.
- `prefers-reduced-motion` turns off the SVG animation, the fly-in intro, the idle orbit, the grow-in,
  traffic, waves, boats and tree sway, and the page then renders only when something changes.
- **Rendering**: physical sky and sun driven by the time of day, ambient occlusion (GTAO), bloom on
  lights at night, SMAA, AgX tone mapping, soft sun shadows, sky reflections on glass and water.
- **One draw call for every building.** Windows, interior rooms, blinds, storefronts and weathering are
  drawn procedurally in a shader on a single instanced mesh, so there are no textures. Trees, cars,
  street lights, crosswalks, water towers and boats are instanced too.
- **Quality tiers** (Auto / High / Medium / Low): Auto picks from the device and steps down if
  frames are consistently slow. Low turns off AO, bloom, SMAA and interiors and uses a 1024 shadow map.
- The frame loop writes straight into preallocated matrix buffers (no allocation per frame) and **stops
  when the tab is hidden**.
- Measured on a laptop in Chrome: about 1 ms of CPU per frame at High (submitting work, not GPU time).
  **I haven't measured real FPS on a phone or a low-end GPU.**
- If WebGL is missing, the page shows the SVG instead.

## 🧱 Project layout

```text
bin/isleforge.js       CLI
bin/serve.js           local static preview server
src/data/github.js     GraphQL fetch (token from env only, redacted errors)
src/data/sample.js     deterministic SAMPLE data
src/stats.js           totals, streaks, best day
src/mapping.js         activity → city layout and storeys (shared by the SVG and 3D page)
src/city.js            procedural architecture: typologies, setbacks, roofs, spires
src/themes.js          dawn · nightfall · tidewater
src/svg/render.js      the README SVG
web/city-scene.js      the 3D city (buildings, streets, trees, traffic, streak features)
web/engine/            render pipeline, sky and sun, facade shader, ocean and scenery
web/vendor/            three.js 0.187.0 + add-ons (MIT), unmodified
src/sun.js             time of day → sun position and lighting factors
src/views.js           camera presets (Skyline, Aerial, Street)
src/quality.js         quality tiers and adaptive selection
scripts/capture.mjs    CI-only: renders the README images with headless Chromium
test/                  node --test suites
```

## 🛣 Roadmap

- [x] GraphQL data layer + deterministic sample mode
- [x] Original mapping: week blocks, storeys, parks, spires, street lamps, light rail, materials
- [x] Animated, README-safe SVG with three themes (one safe for light *and* dark)
- [x] Interactive 3D city: procedural facades, shadows, traffic, day/night, time-lapse, keyboard cursor
- [x] Daily rebuild + Pages deploy workflows
- [x] Verify built-in `GITHUB_TOKEN` access (works for public data)
- [x] Physical sky, time of day, ambient occlusion, bloom, interior-mapped windows
- [x] Ocean, harbour and mainland scenery; Skyline / Aerial / Street views
- [x] Daily real 3D render for the README (CI, headless Chromium)
- [ ] Reflections of city lights in the water (planar reflections)
- [ ] Street names and a minimap
- [ ] Per-day activity mix (if the paged contributions API proves reliable)
- [ ] Multi-year mode: one island city per year
- [ ] PNG export for social cards
- [ ] A table view of the data in the 3D page, for screen-reader users

## 🤝 Contributing

Issues and pull requests are welcome.

1. Keep it dependency-free (Node built-ins only; three.js stays vendored and pinned).
2. Add or update tests in `test/`, and make sure `npm test` passes.
3. Escape every string that isn't a literal in this codebase (`src/escape.js`), and never use
   `innerHTML` in `web/`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …).

## 📄 License

[MIT](LICENSE) © 2026 Prem Patel. three.js is © the three.js authors, MIT
(see [`web/vendor/`](web/vendor/)).

---

<p align="center">Built by <a href="https://github.com/PatelPrem21"><b>Prem Patel</b></a> 🏝️</p>
