# Slingit (FeatherFling 2D)

A vibrant 2D physics slingshot arcade game built with **HTML5 2D Canvas**, **Matter.js**, **React**, and **MediaPipe Hand Landmarker** — featuring **10 destructible outdoor levels**, 10 movie-inspired cartoon birds, parallax scenery, slow-motion collapses, procedural Web Audio sound effects, and real-time webcam hand-gesture controls with full mouse and touch backup.

## Architecture

- **`FeatherFling2DEngine` (`src/game/engine2d.ts`)**: Thin coordinator managing the loop, camera, physics world, input wiring, and delegating to focused subsystems:
  - **`GameStateManager` (`src/game/GameStateManager.ts`)**: Phases, score, stars, slow motion, intro sequence, and hints.
  - **`CollisionSystem` (`src/game/CollisionSystem.ts`)**: Buffered collision dispatch, damage stages, explosions, and gravity waking.
  - **`BirdAbilitySystem` (`src/game/BirdAbilitySystem.ts`)**: Distinct mid-air abilities for all 10 birds.
  - **`ParticleSystem` (`src/game/ParticleSystem.ts`)**: Object-pooled debris, shockwave rings, speed streaks, adaptive particle limits, trails, and score popups.
  - **`Renderer2D` (`src/game/SceneRenderer2D.ts`)**: Scene composition, trajectory prediction, and impact reticles built on the low-level primitives in `src/game/renderer2d.ts`.
  - **`InputController` (`src/game/InputController.ts`)**: Mouse, multi-touch mobile, pointer cancel, hand-gesture input, resize, and visibility lifecycle management.
  - *Planned next extraction:* `PhysicsController`.
- **`HandTracker` (`src/game/handTracker.ts`)**: Captures webcam frames locally and detects hand landmarks via **MediaPipe Hand Landmarker** (`@mediapipe/tasks-vision`) with decoupled model/session lifecycles and GPU-to-CPU fallback.
- **Progress Persistence (`src/game/levels.ts`)**: Validates and stores per-level completion, stars (`0–3`), and best scores in `localStorage`.

## Quick Start

This repository uses **Bun** as its primary package manager (matching `bun.lock`). Standard `npm` scripts work as well.

1. Make sure **Bun 1.2+** (or **Node.js 20+**) is installed.
2. Install dependencies:
   ```bash
   bun install
   ```
3. Start the local dev server:
   ```bash
   bun run dev
   ```
4. Open **Google Chrome** or **Microsoft Edge** at `http://localhost:3000`.
5. Click **Start Game** and allow webcam access (frames are processed locally in your browser via MediaPipe).

## Scripts

- `bun run dev` — Start Vite dev server on port 3000
- `bun run typecheck` / `bun run lint` — Run TypeScript checking (`tsc --noEmit`)
- `bun run test` — Run unit, component, and multi-component integration tests (Vitest)
- `bun run test:e2e` — Run Playwright browser tests (Desktop Chrome, Mobile Portrait & Mobile Landscape)
- `bun run build` — Create production bundle
- `bun run verify` — Run typecheck, tests, and production build

## Hand Gesture Controls

- **Point Index Finger**: Move the aiming cursor.
- **Pinch Thumb + Index Finger**: Grab the bird inside the slingshot.
- **Pull Hand Back / Down**: Stretch the elastic bands (watch the dotted trajectory arc, radial power arc, and power gauge).
- **Release Pinch**: Launch the bird!
- **Pinch Mid-Air**: Trigger the flying bird's special ability.
- **Open Palm (hold briefly)**: Reset your aim.

## Mouse & Keyboard Backup

- **Click & Drag**: Pull back and aim the slingshot, then release to launch.
- **Right-Click / Esc**: Cancel and reset aim.
- **Click / Space Mid-Air**: Trigger special bird ability.
- **R**: Restart the current level.
- **M**: Mute / unmute audio.

## Production Build

```bash
bun run build
bun run preview
```
