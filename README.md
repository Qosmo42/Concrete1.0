# promo-kit

Motion promos for any project, from one command. You write the scenes (TSX) for *your* product;
the kit brings a rich primitive library, synthesised music and SFX that land on your animation
cues, a loudness-correct mix and a square 1080×1080 render. Nothing is installed in your project.

```sh
cd my-project
echo 'demo-video/' >> .gitignore          # the promo never enters the project's git history
npx -y github:thopatevijay/promo-kit init
# write demo-video/promo/scenes/*.tsx and list them in demo-video/promo/promo.config.ts
npx -y github:thopatevijay/promo-kit render
open demo-video/promo/out/promo.mp4
```

The first run downloads the kit (Remotion, React, esbuild, zod) into the npx cache and Remotion's
headless Chrome (~140 MB) into the kit's own `node_modules`. Later runs reuse both. No package.json,
no `node_modules`, no `.remotion` folder ever appears in your project.

## Commands

Run from the project root. Everything happens in `demo-video/promo/` (override with `--dir <path>`).

| command | does |
|---|---|
| `init` | creates `promo.config.ts`, `scenes/README.md` (the scene API), `FACTS.md`, `STORYBOARD.md`, `assets/`, `out/` — only the missing ones. Refuses unless `demo-video/` is gitignored. Never writes outside `demo-video/promo/`. |
| `studio` | Remotion Studio on the promo, live-reloading your scenes (`--port`). |
| `audio` | music + SFX → `out/audio/{music,sfx,mix}.wav`, `cues.json`, `out/waveform.png`. |
| `render` | audio → bundle → `out/promo.mp4` (1080×1080, H.264 + AAC 192k) → `out/stills/scene-N.png` → `out/contact.png` → `out/waveform.png` → `check`. `--vertical` adds `out/promo-vertical.mp4` (1080×1920). `--no-audio` reuses the last mix. |
| `stills` | stills + contact sheet only (`--frames 2,5` for some scenes). |
| `check` | ffprobe (resolution, fps, exact frame count, duration, audio) + EBU R128 (integrated LUFS, true peak). Exit 1 on mismatch; writes `out/check.json`. |

```
demo-video/promo/
  promo.config.ts      brand + audio + scene list (cues live here)
  scenes/*.tsx         your scenes (default-export a component)
  assets/              images, logo, fonts, licensed music
  FACTS.md             every number with its source
  STORYBOARD.md        the approved plan
  out/                 promo.mp4, contact.png, waveform.png, stills/, audio/, check.json, .cache/
```

## Config

`promo.config.ts` is plain data, loaded by the CLI with esbuild (so the audio engine in Node and
the video in the browser read the **same** scene lengths and cue times).

```ts
import { defineConfig } from "promo-kit";

export default defineConfig({
  brand: {
    name: "Acme", mode: "dark",
    colors: { bg: "#0b0d12", text: "#e8edf3", primary: "#39d98a", accent: "#7aa2ff" },
    fonts: { display: "Inter, system-ui", body: "Inter, system-ui", mono: "Menlo, monospace" },
    background: { style: "grid", grain: true },        // solid gradient mesh grid dots noise spotlight
    url: "acme.dev", tagline: "Ship it.", attribution: "Data by Example API",
  },
  audio: {
    style: "minimal-tech",          // lofi upbeat-electronic cinematic playful minimal-tech warm-acoustic
    sfxPalette: "glassy",           // soft-ui glassy punchy retro-8bit organic
    key: "E", mode: "minor", bpm: "auto",
    energy: { hook: "low", demo: "build", result: "drop", end: "resolve" },
    // musicFile: "assets/licensed.wav", gains: { music: 0, sfx: 0 }, progression: ["i", "bVI", ...]
  },
  scenes: [
    { id: "hook", file: "./scenes/hook.tsx", durationSec: 4.4, transitionOut: "glitch",
      cues: [{ at: 0.5, sfx: "riser", id: "decode" }, { at: 1.6, sfx: "error", id: "number" }] },
    // ...
  ],
});
```

- **Scenes** — `durationSec`, `transitionOut` (`none cut fade blur slide wipe scale-pop iris glitch whip-pan`),
  `energy` (`silent low mid high build drop resolve` or 0–1), `stillAt` (review still time), `cues`.
- **Cues** — `{ at, sfx, id?, gainDb?, pan?, pitch? }`, `at` in seconds from the scene start. In the
  scene, `cue("id")` returns the cue's local frame, so the animation and the sound share one number.
  Scene transitions get an automatic whoosh/pop (`audio.transitionSfx: false` to disable).
- Validation is strict (zod) and errors name the field: unknown sfx, cue after the scene end, bad
  hex, duplicate ids, missing scene files.

## Scene API

```tsx
import { SafeArea, Headline, Terminal, Chip, type SceneProps } from "promo-kit";

export default function Install({ theme, durationInFrames, cue }: SceneProps) {
  return (
    <SafeArea gap={40}>
      <Headline text={"One command.\n**No setup.**"} delay={4} />
      <Terminal delay={cue("typing")} lines={[{ cmd: "npx acme init" }, { out: "✓ ready", tone: "success", at: cue("ready") }]} />
      <Chip tone="success" icon="check" delay={cue("ready")}>Ready</Chip>
    </SafeArea>
  );
}
```

Props: `theme` (resolved colours/fonts/radius/shadows/brand strings), `durationInFrames` (the
scene's own length), `cues` (with local frames), `cue(idOrIndex)`, `sceneIndex`. Frames are local to
the scene. The brand background is drawn behind every scene and transitions are applied by the kit.

### Primitives

All exported from `"promo-kit"`, theme-aware, good in light and dark.

| group | components |
|---|---|
| Backgrounds | `Background` (from config), `SolidBg`, `GradientBg`, `MeshBg`, `GridBg`, `DotsBg`, `NoiseGrain`, `Spotlight`, `Vignette` |
| Typography | `Headline`, `WordRise` (word-by-word rise, `**emphasis**`, `\n` breaks), `Eyebrow`, `Body`, `Typewriter` (+`typingFrames`), `Scramble` (decode), `HighlightSweep`, `BigNumber`, `KineticLines`, `Marquee` |
| UI | `Card`, `BrowserWindow`, `PhoneFrame`, `Terminal` (+`terminalSchedule`), `CodeBlock` (typing, line highlight), `List`, `Table`, `Chip`, `Badge`, `Button` (press + ripple), `Toast`, `InputField` (focus, typing, blur), `Cursor` (path + click ripples), `Icon` (30 stroke icons, draw-on) |
| Data viz | `Counter`, `BarChart` (vertical/horizontal), `LineChart` (draw-on), `Sparkline`, `Donut`, `ProgressRing`, `ProgressBar`, `StatGrid` |
| Media | `asset()`, `KenBurns`, `Screenshot`, `DeviceMockup`, `Camera` (zoom/pan keyframes), `MaskReveal`, `SpotlightMask` |
| Motion | `Enter` (rise fade scale pop blur slide-* flip drop), `Stagger`, `Shake`, `ramp`, `springAt`/`useSpringAt`, `SPRINGS`, `ease`, `rand` |
| Layout | `SafeArea`, `Center`, `Stack`, `Row`, `Grid`, `Place`, `Spacer` |
| Brand | `Logo`, `Wordmark`, `UrlPill`, `Attribution`, `EndCard` |

Images and fonts go in `assets/`: `asset("shot.png")`, `<Screenshot src="shot.png" />`,
`brand.logo: "assets/logo.svg"`, `brand.fontFiles: [{ family: "Brand", src: "assets/brand.woff2" }]`.

## Audio

Synthesised in pure Node (no packages, nothing downloaded): oscillators, filters, Karplus-Strong,
modal mallets, FM, reverb and delay.

| style | character |
|---|---|
| `lofi` | FM electric piano with tape wobble, 7th/9th chords, dusty swung drums, round bass, vinyl crackle, low-passed |
| `upbeat-electronic` | four-on-the-floor, offbeat hats + claps, saw-pluck 16th arps, supersaw pad with sidechain pump, offbeat saw bass, risers + crash into drops |
| `cinematic` | wide pads + sub drone, bell motif in quiet scenes, spiccato strings when it lifts, swells/risers into energy jumps, taiko + booms only at the climax |
| `playful` | bouncing marimba arps, pizzicato stabs, claps/snaps/shaker, staccato bass with octave jumps, glockenspiel sparkle |
| `minimal-tech` | gated 16th pulse bass, euclidean clicks and rims, sparse kicks, delayed square-wave motif, dark drone |
| `warm-acoustic` | plucked-string guitar (fingerpicking + a strum per scene), shaker, soft kick, upright bass, quiet organ |

Each SFX palette defines `click pop whoosh tick chime success swell error type-key riser hit`:
`soft-ui` (rounded sines), `glassy` (FM glass, shimmer), `punchy` (saturated transients, saw stabs),
`retro-8bit` (square waves, LFSR noise, coin arps), `organic` (wood knocks, mallets, breathy air).
Pitched sounds use the music's key.

- `bpm: "auto"` picks a tempo in the style's range where most scene lengths are whole (or half) bars;
  the log says how many fit. Harmony changes on scene starts (and every 2 bars inside long scenes),
  the penultimate chord is a dominant, the last scene resolves on the tonic.
- `energy` drives layers: drums, bass, arps, filter brightness; `build` ramps through the scene,
  `drop` adds an impact/riser, `resolve` thins out and rings.
- Mix: bed → −20 LUFS (`bedLufs` + `gains.music`); the SFX stem is levelled to 1 LU above the bed
  (gated, so every palette sits the same) + `gains.sfx`; limiter; two-pass loudnorm to −14 LUFS /
  −1 dBTP (`targetLufs`, `truePeak`); AAC 192k in the MP4.
- `musicFile` swaps in a licensed track (trimmed/padded, faded, levelled to the same bed loudness).
- `out/waveform.png`: the final mix with scene bands, boundaries and every cue tick, to eyeball sync.

## How it runs without an install in your project

`bin/promo-kit.mjs` resolves everything from the kit's own location (the npx cache):

1. `promo.config.ts` is bundled with esbuild for Node (`promo-kit` → the pure `defineConfig`), then
   validated.
2. `out/.cache/entry.tsx` is generated: it imports the config and each scene by absolute path and
   calls the kit's `makeRoot()`.
3. `@remotion/bundler` bundles it with a `webpackOverride` that aliases `promo-kit` →
   `<kit>/src/lib` and `@promo` → `demo-video/promo`, and appends the kit's `node_modules` to
   `resolve.modules`, so your TSX resolves React, Remotion and the primitives from the kit.
4. The process works from the kit folder, so Remotion's caches and headless Chrome stay in the
   kit's `node_modules`.

Editor types: your project has no `node_modules`, so VS Code can't resolve `"promo-kit"` there.
That's cosmetic: bundling doesn't type-check. Errors show up in `studio`/`render`.

## Develop

```sh
git clone https://github.com/thopatevijay/promo-kit && cd promo-kit && npm install
npm run typecheck
cd /some/project && npx -y /path/to/promo-kit render     # run a local checkout
```

MIT. Remotion has its own license (free for individuals and small teams): https://www.remotion.dev/license
