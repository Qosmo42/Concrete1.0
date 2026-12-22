# Tools audit — the 17 repos (Dec 2026)

Verdict for Apex Genesis (three.js web game, phone/tablet first).

| Repo | What it is | Verdict | What we did |
|---|---|---|---|
| **Rapier** (dimforge) | Physics engine (WASM) | ✅ **Adopted** | Debris tumbles and piles up, blasts flip cars, cars respawn. `src/game/physics.ts`, loads in background. |
| **ZzFX** (KilledByAPixel) | Tiny procedural sound effects | ✅ **Adopted** | Element sounds per tome (fire, frost, water, mind, magic), car crash, coin. `src/audio/soundEngine.ts` |
| **Three.js** | 3D engine | ✅ Already our engine | — |
| **Polyfork** (lucas-martinic) | 4,300 low-poly GLB models, free licence (CC BY 4.0 mesh files) | ✅ **For Astra** | Astra may start city props/vehicles from Polyfork kits, then restyle. Credits go in `models/CREDITS.md`. |
| **Blender MCP** (ahujasid) | Lets an AI drive Blender | ✅ **For Astra** | Recommended in the brief for building/rigging/exporting. |
| **TRELLIS.2** (microsoft) | Photo → 3D model | ⚠️ For Astra, blockouts only | Output is too heavy and messy for phones; only as a starting shape, then retopo to budget. |
| **Teardown skill** (elvarofficial) | Claude Code skill: take a machine apart in 3D | ⚠️ Idea only | Same idea as our pre-broken props: Astra ships `_broken` models in chunks, Rapier throws them. |
| **PixelFX** (patch-gg) | 244 pixel-art effects (2D) | ⚠️ Later | 2D pixel style doesn't match a 3D game. Could inspire HUD/menu effects. |
| **SuperSplat** (playcanvas) | Cleans 3D scans (gaussian splats) | ❌ | Splats are too heavy for phones and don't match the low-poly style. |
| **Godot** | Full game engine | ❌ | Would mean rewriting the game; web export is heavier than three.js. |
| **Babylon.js** | Other web 3D engine | ❌ | Same job as three.js; switching gains nothing. Its ocean demo is a reference for the harbour water. |
| **PlayCanvas** | Other web 3D engine | ❌ | Same as above. |
| **Phaser** | 2D game engine | ❌ | Our game is 3D. |
| **Sprite Stacking** (danielwh2) | Fake-3D from stacked 2D sprites | ❌ | We have real 3D. |
| **Abyssal Garden** (Noniv) | Underwater demo | ❌ | Demo, not a tool. |
| **Golden Line** (StarKnightt) | Train ride demo | ❌ | Demo, not a tool. Nice reference for the Rail Yard mood. |
