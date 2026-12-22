# BLACKOUT

**[Play it in your browser](https://coderconqueror.github.io/project-blackout/)** (desktop, mouse and keyboard)

A first-person anti-drone defence game for the desktop browser, built with Three.js, TypeScript and Vite. You hold a twin-barrelled roof gun at Station B-07 for ninety seconds. The station powers the city: as its integrity falls, districts go dark.

Every mesh, texture and sound is generated in code. After `npm install` the game needs no internet connection.

## Launch

Requires Node.js 22 or newer and a browser with WebGL 2.

```sh
npm install
npm run dev        # http://127.0.0.1:5483
```

For the optimised build:

```sh
npm run build
npm run preview    # http://127.0.0.1:5484
```

Both ports are strict: if one is taken, the command stops instead of moving to another port. Change them in `vite.config.ts`.

## Controls

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Aim | Move | Arrows or WASD |
| Fire | Hold left button | Hold Space |
| Zoom | Hold right button | Hold Shift |
| Pause / resume | | Esc or P |
| Restart | | R |
| Mute | | M |

Sensitivity, volume, resolution, inverted aim and camera shake are under Settings.

## How to play

- Short bursts beat long ones. The arc beside the reticle is barrel heat; when it fills, the gun locks until it cools.
- The small amber ring shows where to shoot to hit a moving drone.
- The tape under the clock shows threat bearings, including those out of view. Red means an attack is under way.
- Kills in quick succession raise the score multiplier.

| Drone | Behaviour | Counter |
| --- | --- | --- |
| Wasp | Weaves in flocks, then dives and rams | Shoot divers first |
| Lancer | Strafes, charges visibly, fires plasma bursts | Interrupt it while it glows |
| Goliath | Slow armoured platform that launches homing missiles | Hit the glowing reactor for 2.2x damage; shoot missiles down |

## Architecture

```
src/
  sim/     Rules: weapon, drones, projectiles, scoring, assault timeline. No rendering, audio or DOM.
  world/   City plan (plain data), city meshes, sky, installation
  view/    Weapon and drone models, instanced drone rendering, Stage (scenes, cameras, frame)
  fx/      Particles, beams, debris, muzzle flash, and the event-to-effect mapping
  gfx/     Geometry builder, procedural textures, patched materials, shared atmosphere
  render/  HDR pipeline and adaptive quality
  audio/   Sample synthesis and the live mixer
  ui/      HUD and screens
  core/    Input, settings, events, maths, random numbers
  Game.ts  Application state machine
```

**The simulation is separate from presentation.** `GameSim` publishes typed events (`shot`, `droneKilled`, `baseHit` and so on) and everything else subscribes. It is deterministic for a given seed, so bots can play whole missions in Node to check difficulty. All tuning values are in `sim/balance.ts`.

**One city plan serves both sides.** `cityLayout.ts` returns plain data. Rendering builds meshes from it; the simulation uses its height field for bullet impacts and drone clearance.

**One atmosphere.** Three's fog shader chunks are replaced with an analytic height fog whose colour function also paints the sky's horizon, so distant buildings fade into exactly the sky behind them.

**Materials live in vertices.** `HullBuilder` bakes colour, roughness, metalness and glow per vertex and chamfers every edge, tinting the chamfers as worn metal. One material covers the gun, drones, wreckage and rooftop.

**Sound is computed, not recorded.** `synth.ts` contains pure functions that render each gunshot, explosion and engine loop to samples during loading. The mixer adds distance filtering, panning, Doppler, reverb and a tension score.

### Performance techniques

- The city is merged into about ten frustum-culled meshes with facade texture arrays and purpose-built lighting. Its long sunset shadows are baked once.
- The sky is computed once into an HDR map.
- Particles are stateless: motion is evaluated in the vertex shader, so live particles cost no CPU.
- The world and weapon passes share one multisampled target and one resolve, which matters on Apple's tile-based GPUs.
- HDR buffers use a packed 32-bit format.
- Automatic resolution starts at one pixel per CSS pixel. On sustained slow frames it lowers antialiasing first, then resolution.

## Tests

```sh
npm test             # rules, balance (bot matches), audio synthesis, adaptive quality
npm run build
npm run test:e2e     # full game in Chrome: input, pause, restart, victory, defeat, leaks, errors
npm run test:perf    # one real-time mission with frame pacing; close other apps first
```

The browser tests use your installed Chrome. Set `CHROME_PATH` if it is somewhere unusual. Add `?debug` to the URL to expose `window.blackout`.
