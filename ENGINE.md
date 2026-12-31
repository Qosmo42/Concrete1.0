# Press Lab engine

[Play](https://pressitall.pages.dev/) · [Local setup](orbit/PLAYER.md) · [Rebuild the coin simulation](docs/authoring.md)

A setup records a primary path through a stroke. The player can stop the press at a crease, change viewpoint and resume from the same position. The camera is independent of the deformation data. Repeating the same setup follows the same main failure pattern.

## From simulation to the browser

1. **Compute a stroke.** The [C++ solvers](solver/) and [offline material jobs](orbit/tools/) generate positions, forces and contact events. Some fracture jobs pass debris to [Rapier](orbit/tools/rigid.mjs). The [archive writer](orbit/tools/archive.py) stores typed arrays and a clock with time, gap, force and work.
2. **Synthesize the sound.** [Material models](orbit/acoustics/) use the contact history to excite resonances and generate friction and fracture sounds. The [hydraulic model](orbit/acoustics/supply.py) adds the pump and valve sounds. Slow-motion tracks have their own event timing.
3. **Load a setup.** The [catalog](orbit/src/catalog.js) lists the objects and their variations. The [archive loader](orbit/src/source.js) reads chunks from the [manifest](assets/manifest.json), decompresses them and reconstructs the arrays.
4. **Advance the scene.** [Stroke](orbit/src/press.js) samples the clock. [Free flight](orbit/src/flight.js) lets detached pieces keep moving after the press stops. [Recovery](orbit/src/recovery.js) and [material time](orbit/src/material-time.js) handle unloading and holds for supported materials.
5. **Render and mix.** [Object renderers](orbit/src/subjects/) build and update meshes in the [workshop](orbit/src/studio/workshop.js). The [Web Audio mixer](orbit/src/sound/desk.js) responds to camera position, press motion and playback speed.

## WebAssembly

The JavaScript bundle imports eight custom modules. Both forge setups carry the same ninth module for heat transfer. Each row links the C++ source to its browser integration.

| Module | Role | Browser integration |
| --- | --- | --- |
| [blocks](orbit/geometry/blocks.cpp) | Deforming toy brick walls | [bricks.js](orbit/src/subjects/bricks.js) |
| [cast](orbit/geometry/cast.cpp) | Gummy bear geometry | [stock.js](orbit/src/subjects/stock.js) |
| [crisps](orbit/geometry/crisps.cpp) | Potato chip surfaces and tears | [chips.js](orbit/src/subjects/chips.js) |
| [nectar](orbit/geometry/nectar.cpp) | Light absorption inside translucent candy | [nectar.js](orbit/src/subjects/nectar.js) |
| [pleat](orbit/geometry/pleat.cpp) | Paper layers and folds | [napkin-grid.js](orbit/src/subjects/napkin-grid.js) |
| [shuttle](orbit/geometry/shuttle.cpp) | Time stretching for the slow-motion audio fallback | [dilate.js](orbit/src/sound/dilate.js) |
| [skin](orbit/geometry/skin.cpp) | Reconstructing the surface of a filling | [paste.js](orbit/src/subjects/paste.js) |
| [tint](orbit/geometry/tint.cpp) | Crayon sleeves and wax geometry | [tint.js](orbit/src/subjects/tint.js) |
| [steel-hot](orbit/geometry/steel-hot.cpp) | Live cooling during forging | [cooling.js](orbit/src/physics/cooling.js) |

See [native build instructions](docs/authoring.md#native-code-and-other-materials) for compiler requirements and offline authoring limitations. The web game runs with the prebuilt modules.

## Check a change

With the [Node dependencies installed](orbit/PLAYER.md#develop-and-self-host), run

```sh
npm test
npx playwright-core install chromium
npm run smoke
npm run build
npm run smoke -- --all
```

The unit tests cover the catalog, archive transforms, can trajectory, WASM imports, localization and chunk requests. The first browser test checks the included can on desktop and mobile layouts. The last command loads all 41 setups from `dist/` and checks the WebGL context.
