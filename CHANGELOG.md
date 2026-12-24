# Changelog

All notable changes to **Eunioa** will be documented in this file.

## [Unreleased]

### Added — S6: Bosses & Run Loop (#11, PR #12)
- Added Rust boss pantheon and seeded RNG module (`crates/eunioa-core/src/bosses.rs`) with `GetBossEncounter` exposed via `crates/eunioa-wasm` for all 4 sovereigns (`Theodore the Dark Mage`, `Reverie the Illusive Dark Elf`, `Heathestium the Corrupt Dwarven King`, `Glukezy the Ancient Goblin Shaman`).
- Implemented sealed boss arenas, Phase 1/Phase 2 transitions, sovereign abilities (void AoE/summons/curses, shadow-step/decoys, shockwaves/armor-break/molten eruptions, destroyable totems/hex zones/frenzy chants), and a HUD Sanctum compass in `src/world/engine.ts` and `src/ui/worldExplorer.ts`.
- Built the **Run Summary Screen** (`src/ui/runSummary.ts`) handling victory and Death's Door defeat, archiving runs into read-only **Run History**, permanently unlocking the Custom Class milestone on completion, and freeing the active campaign slot.
- Cleaned up unreachable S3 staging code in `src/ui/campaignHub.ts` and expanded unit tests (`npm test`: 19 Rust + 15 TypeScript tests passing).

### Added — S5: Real-Time Combat & Dice Triggers (#9, PR #10)
- Added Rust combat and dice trigger engine (`crates/eunioa-core/src/combat.rs`) with deterministic damage/armor/guard math, difficulty + player-level enemy scaling, and seeded D&D dice resolvers for `True Crit (d12)`, `Companion Contract (d20)`, `Fate Breach (d20+d6)`, `Relic Awakening / Cursed Bargain (d8)`, and `Last Stand (d20)` exposed via `crates/eunioa-wasm`.
- Integrated cooldown- and stamina-governed real-time combat (`Basic Strike`, `Primary Skill`, `Tactical Skill`, `Dash/Guard`, `Fate Override`), enemy aggro/telegraphs, EXP leveling, and persistent companion combat AI into `src/world/engine.ts`.
- Upgraded `src/ui/worldExplorer.ts` with enemy aggro/telegraph/exposed rendering, wandering/bound companion tokens, click-to-strike + mobile combat controls, and the live **D&D Dice Roll Banner** wired to manifest die assets.
- Expanded unit tests (`npm test`: 17 Rust + 12 TypeScript tests passing).

### Added — S4: Open World, Controls & Placeholders (#7, PR #8)
- Added seeded Rust procedural biome chunk generator (`crates/eunioa-core/src/world.rs`) and WASM `generateChunk` command spanning all 4 interconnected biomes (Ashen Citadel, Whispering Glade, Sunken Forge, Fetid Mire) with passable corridors, hazards, shrines, campfires, relic caches, and Boss Sanctum Gates.
- Implemented real-time open-world simulation (`src/world/engine.ts`) with deliberate movement speed, wall-sliding collision, deterministic stamina Dash/Guard, hazard resistance mitigation, perception-scaled Fog-of-War, POI interactions, and isolated per-campaign auto-save (`CampaignManager.saveCampaignProgress`).
- Built the responsive open-world viewport (`src/ui/worldExplorer.ts`) with manifest-driven placeholder tokens (auto-swapping to dropped-in `.png` sprites), minimap, desktop `WASD`/`Space`/`E`/`1-2` controls, mobile virtual joystick + thumb-friendly action bar, and collapsible exploration/combat log drawer.
- Expanded unit tests (`npm test`: 14 Rust + 9 TypeScript tests passing).

### Added — S3: Campaign Slots, Roster & Milestones (#5, PR #6)
- Added Rust roster and campaign domain modules (`crates/eunioa-core/src/roster.rs`, `campaign.rs`) with deterministic race/class stat calculation, 10-point Custom Class validation, milestone unlock evaluation, and strict 5-active-campaign enforcement exposed via `crates/eunioa-wasm`.
- Implemented `CampaignManager` and roster definitions (`src/campaign/`) managing up to 5 active campaign slots per account with Resume, Create New (disabled at 5/5), Abandon-to-Run-History, Delete, and per-account Dev Unlock toggle persistence.
- Built the responsive **Campaign Select Hub**, **New Campaign Forge** (seed, biome, difficulty, 4 races, 4 starter classes, live deterministic stat preview, and Custom Class Builder), read-only **Run History**, and **Milestones & Settings** UI (`src/ui/campaignHub.ts`, `src/ui/campaignCreator.ts`).
- Added linked tech stack badges to `README.md` and expanded unit test coverage (`npm test`: 11 Rust + 7 TypeScript tests passing).

### Added — S2: Landing Page & No-Email Auth (#3, PR #4)
- Added salted SHA-256 credential hashing (4096 iterated rounds, constant-time verification) and account domain models in `crates/eunioa-core/src/auth.rs`, exposed via `dispatch_command` in `crates/eunioa-wasm`.
- Implemented `AccountStore` interface (`LocalStorageAccountStore`) and `AuthService` (`src/auth/`) enforcing Username + Password only with no email/phone/recovery flow and mandatory unrecoverable-credentials acknowledgment.
- Built the mobile-responsive **Eunioa** landing page (`src/ui/landing.ts`, `src/ui/races.ts`) introducing the 4 playable races, 4 Calamity Bosses, D&D dice triggers, and Sign In / Create Account portal, plus the authenticated session shell (`src/ui/signedInShell.ts`).
- Added Rust and Node unit tests (`npm test`: 6 Rust + 4 TypeScript tests passing).

### Added — S1: Repo, Gitignore & Local Guide (#1, PR #2)
- Initialized Cargo workspace with `crates/eunioa-core` (pure Rust core + unit tests) and `crates/eunioa-wasm` (`wasm32-unknown-unknown` `cdylib` bridge).
- Configured Vite, TypeScript, and Tailwind CSS v4 frontend shell with `scripts/build-wasm.mjs` and `/assets` static serving/bundling.
- Created centralized `assets/manifest.json` defining 54 decoupled assets across all 4 races, 4 starter classes + Custom Class, 4 bosses, 8 enemies, 4 companions, 4 biomes + Fog of War, 5 hazards, 6 shrines/POIs, 12 UI icons, and 4 D&D dice (`d20`, `d12`, `d8`, `d6`) with SVG placeholder rendering.
- Configured `.gitignore` to exclude local-only `pixel_art_guide.md`, build artifacts, and dependencies.
