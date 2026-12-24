# Eunioa

[![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white)](https://webassembly.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

> *Where strategy is iron and chance is reserved for prophecy.*

**Eunioa** is a D&D-inspired, slower-paced **real-time open-exploration** roguelike web application built with **Rust (WebAssembly)** and **Tailwind CSS**.

## Core Pillars
- **Real-Time Open Exploration:** Deliberate movement, positioning, stamina management, cooldowns, and aggro control across interconnected biomes (not turn-based, not bullet-hell).
- **Deterministic Core + Targeted Randomness:** Standard movement, strikes, defense, and resource checks are deterministic. Randomness is reserved for procedural biome layouts, enemy generation/scaling, world events, and high-impact D&D dice triggers (`d20`, `d12`, `d8`, `d6`).
- **No-Email Local Accounts & 5 Campaign Slots:** Username + Password only (salted SHA-256 WASM hash, zero recovery flow), up to **5 simultaneous active campaigns** per account, read-only **Run History**, and per-account milestone tracking.
- **Playable Races (4) & Classes:** Human, Elf, Dwarf, Goblin; 4 starter classes (Warden, Ranger, Arcanist, Shadowblade) plus a milestone-locked **Custom Class Builder** (with per-account Dev Toggle in Settings).
- **Boss Pantheon (4):** Theodore the Dark Mage (*Human*), Reverie the Illusive Dark Elf (*Elf*), Heathestium the Corrupt Dwarven King (*Dwarf*), Glukezy the Ancient Goblin Shaman (*Goblin*).
- **Decoupled Asset Manifest:** All visuals route through `assets/manifest.json` with crisp SVG placeholders that automatically swap to `.png` sprite sheets when added.

## Repository Structure
- `crates/eunioa-core` — Pure Rust game engine: asset manifest schema, salted SHA-256 auth, race/class deterministic stats, custom class validation, 5-slot campaign core, seeded procedural world chunks, deterministic combat, enemy scaling, D&D dice triggers, 4 sovereign bosses, seeded RNG, and unit tests.
- `crates/eunioa-wasm` — `wasm32-unknown-unknown` WebAssembly `cdylib` and JSON command bridge.
- `assets/manifest.json` — Centralized sprite, tileset, UI icon, and D&D dice manifest.
- `src/auth/` — No-email `AccountStore` interface (`LocalStorageAccountStore`), `AuthService`, and Node unit tests.
- `src/campaign/` — Multi-campaign slot manager, roster rules, custom class builder logic, per-campaign auto-save, and unit tests.
- `src/world/` — Real-time open-world & combat simulation, enemy aggro/telegraphs, EXP scaling, companion AI, targeted D&D dice triggers, 4 boss arenas with Phase 1/2 mechanics, and unit tests.
- `src/ui/` — Responsive landing page, Campaign Select Hub, New Campaign Forge, Open-World Canvas (mobile virtual joystick, combat bar, boss HUD, visual D&D dice banner, collapsible log drawer), and Run Summary screen.
- `scripts/build-wasm.mjs` — Compiles `eunioa-wasm` to `public/wasm/eunioa_wasm.wasm`.

## Development

### Prerequisites
- Rust toolchain with `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`)
- Node.js 20+ and npm

### Commands
```bash
npm install
npm test
npm run dev
npm run build
```

## Build Roadmap
- [x] **S1 — Repo, Gitignore & Local Guide:** Cargo/WASM workspace, Vite + Tailwind CSS v4 shell, `.gitignore`, `assets/manifest.json`, local-only `pixel_art_guide.md`.
- [x] **S2 — Landing Page & No-Email Auth:** Responsive landing page, Username + Password only auth with permanent-unrecoverability warning, salted Rust WASM hashing, `localStorage` account store, and unit tests.
- [x] **S3 — Campaign Slots, Roster & Milestones:** 5-slot Campaign Select Hub (Resume/Create/Abandon/Delete + read-only Run History), 4 races, 4 starter classes, milestone-locked Custom Class Builder, and per-account Dev Toggle in Settings.
- [x] **S4 — Open World, Controls & Placeholders:** Real-time open-exploration canvas/camera, Rust WASM seeded procedural biome chunks & POIs, perception-scaled fog-of-war + minimap, desktop `WASD`/`Space`/`E` + mobile virtual joystick & collapsible log drawer, manifest placeholder sprites, and per-campaign auto-save.
- [x] **S5 — Real-Time Combat & Dice Triggers:** Deterministic stamina/cooldown combat loop, biome-scaled enemy aggro/telegraph AI, EXP leveling, bound companion AI, and all 5 targeted D&D dice triggers (`True Crit d12`, `Companion Contract d20`, `Fate Breach d20+d6`, `Relic Awakening / Cursed Bargain d8`, `Last Stand d20`) with visual die feedback.
- [x] **S6 — Bosses & Run Loop:** Multi-phase boss arenas & AI for all 4 sovereigns (Theodore, Reverie, Heathestium, Glukezy), Sanctum compass, Run Summary screen (archives completed/fallen runs to read-only Run History, updates milestones, and frees active campaign slots), and seeded RNG + boss unit tests.
