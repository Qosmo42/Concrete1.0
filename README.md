# Nightglass · Kestrel

Five four-second combat animations for Three.js. Each attack comes with two rigged characters, a weapon, a looping skeletal clip, timed hit events, procedural effects and stereo sound. The same motion drives the porcelain dummy and the Ash Warden.

[Run the viewer](#run-the-viewer) · [Use a character](#use-a-character) · [Use just the motion](#use-just-the-motion) · [Export GLB or Blender](#export-glb-or-blender) · [Integration guide](docs/Integration.md)

## Attacks

Select an attack name to open its motion curves. The silent loops show the same four seconds on both rigs. The right column contains flashes.

| Attack | Porcelain | Ash Warden |
| --- | :---: | :---: |
| **[Falling Star](source/motions/greatsword.mjs)**<br>Greatsword<br><br>Thrust, two turning cuts and a leaping cleave. | ![Porcelain swings a greatsword](docs/previews/dummy-greatsword.webp) | ![The greatsword leaves a broad arc of fire](docs/previews/warden-greatsword.webp) |
| **[Needle Rain](source/motions/spear.mjs)**<br>Spear<br><br>Two quick jabs lead into a sweeping finish. | ![Porcelain slides a spear between both hands](docs/previews/dummy-spear.webp) | ![A crescent of ice rises along the spear sweep](docs/previews/warden-spear.webp) |
| **[Crosswind](source/motions/daggers.mjs)**<br>Twin daggers<br><br>Two airborne turns end in a low cross cut. | ![Porcelain turns with a blade in each hand](docs/previews/dummy-daggers.webp) | ![Red and violet trails cross above the stones](docs/previews/warden-daggers.webp) |
| **[Anvil Break](source/motions/hammer.mjs)**<br>Warhammer<br><br>A ground drag builds into a two-handed slam. | ![Porcelain pivots with the hammer and jumps](docs/previews/dummy-hammer.webp) | ![Lightning hits the stone beneath the hammer](docs/previews/warden-hammer.webp) |
| **[Skyfall](source/motions/bow.mjs)**<br>Recurve bow<br><br>A level shot, a second draw and a shot in midair. | ![Porcelain draws and releases two arrows](docs/previews/dummy-bow.webp) | ![Green arrows streak across the court](docs/previews/warden-bow.webp) |

## Run the viewer

Use Node.js 22.12 or newer and a browser with WebGL 2 and hardware acceleration.

```sh
git clone https://github.com/kevintngo/nightglass-kestrel.git
cd nightglass-kestrel
npm ci
npm run build
```

Open **`dist/index.html`** directly in your browser. It works offline. Press **A** to play all five attacks with sound. Choose **Compare** to inspect both skins at the same instant. Select a gold mark on the timeline to pause at contact.

<details>
<summary>Viewer controls</summary>

| Action | Control |
| --- | --- |
| Start a strike or change weapon | Click the scene or press **1–5** |
| Pause, resume or restart | **Space** or **Enter** |
| Play all, loop, change speed | **A**, **L**, **S** |
| Previous or next frame | **,** or **.** |
| Previous or next hit | **[** or **]** |
| Orbit and zoom | Drag, then scroll or pinch |
| Switch camera or reset | **C** or **R** |
| Toggle the studio grid or weapon effects | **V** |
| Toggle sound, hide controls, full screen | **M**, **H**, **F** |
| Open controls | **?** |

</details>

## Use a character

Copy `dist/kestrel.mjs` into a project that uses `three@0.187.0`. This module includes textures, rig builders, effects and the sound generator. Your application supplies the scene, lights, camera and render loop.

```js
import { createPlayer, loadKestrelTextures } from './kestrel.mjs'

const textures = await loadKestrelTextures()
const fighter = createPlayer(scene, {
  skin: 'warden',
  textures,
  effects: true,
  onHit({ kind, position }) {
    console.log(kind, position.toArray())
  }
})

fighter.warm('greatsword')
fighter.cast('greatsword', [0, 0, 0], { yaw: Math.PI / 4 })

let last
renderer.setAnimationLoop((time) => {
  const deltaSeconds = last === undefined ? 0 : (time - last) / 1000
  last = time
  fighter.update(deltaSeconds)
  renderer.render(scene, camera)
})
```

If you already have a render loop, call `fighter.update(deltaSeconds)` there. Positions in the hit callback use world coordinates. Stop the loop and call `fighter.dispose()` and `textures.dispose()` when unloading. The [integration guide](docs/Integration.md) covers sound, seeking, attachments and hit events.

## Use just the motion

For a compatible skeleton, copy **`dist/motion.mjs`**. It creates ordinary `THREE.AnimationClip` objects without a renderer, meshes, textures or audio. The clip below drives only the 23 shared body joints.

```js
import * as THREE from 'three'
import { bodyJoints, createClip } from './motion.mjs'

const clip = createClip('bow', { bones: bodyJoints })
const mixer = new THREE.AnimationMixer(character)
mixer.clipAction(clip).play()
```

Call `mixer.update(deltaSeconds)` each frame. Omit `bones` for the full Kestrel rig, including the scarf and weapon. Skeletons with different rest poses or proportions need [retargeting](docs/Integration.md#working-with-another-skeleton).

For package imports, run `npm pack` here and install the resulting `.tgz` locally. Import from `nightglass-kestrel` or `nightglass-kestrel/motion`. Both entry points include TypeScript declarations.

## Export GLB or Blender

```sh
npm run export
blender --background --factory-startup --python-exit-code 1 --python tools/blender.py
```

The first command writes ten self-contained, validated GLBs to `dist/glb/`. Each file contains one rig, a character mesh, a weapon mesh and a four-second take sampled at 120 Hz. The optional second command creates two Blender files in `dist/blender/`, each with five scenes and named timeline markers. See the [model guide](docs/Models.md) for the file layout and frame numbers.

## Build outputs

| Command | Output |
| --- | --- |
| `npm run build` | Offline viewer, both ES modules, TypeScript declarations, `dist/attacks.json` and stereo WAVs |
| `npm run audio` | Ten 48 kHz PCM files in `dist/audio/{dummy,warden}/` |
| `npm run export` | Ten animated GLBs and `dist/glb/attacks.json` |
| `npm test` | Rebuild, validate GLBs, check motion, events, skin weights, sound, seeking and cleanup |

## License

[MIT](LICENSE) © 2026 Kevin Ngo. Keep the [Three.js notice](docs/Three-LICENSE.txt) with the viewer. Both notices are embedded in the HTML. [Asset notes](docs/Assets.md) describe the texture artwork, generated models and audio.
