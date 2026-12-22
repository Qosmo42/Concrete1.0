# DAWproject Studio

100% client-side browser visualizer studio powered by `@monquixote/music-viz` and its zero-dependency Universal Signal Extractor (`@monquixote/music-viz/signals`).

Live app: https://monquixote.github.io/dawproject-studio/

Drop a `.dawproject` archive plus your master `.wav`/`.mp3`/`.flac` (and any optional extra stems like `vocals.wav`) — zero uploads, zero backend. Or click **Load Built-In Demo** to explore the patchbay immediately.

## Quick Start

```bash
npm install
npm run dev      # http://localhost:5174/
npm test         # unit tests for demo generator, extractor, auto-patch & SignalEngine
npm run build    # production build in dist/
```

## Features

- **Web Worker Signal Extraction:** Parses `.dawproject` markers, track hierarchy, MIDI notes, drum splits, CC/parameter automation curves, embedded WAV stems, and 16-band master FFT off the main thread.
- **Interactive Patchbay (`patch.json`):** Route any discovered signal to preset targets with live meters and per-wire **Gate, Softness, Curve, Gain, and Invert** controls.
- **3 Starter Deterministic Presets:**
  1. **Neon Synthwave Stage** — scrolling horizon grid, sun, 25-key MIDI laser keyboard, oscilloscope screen, stereo energy towers.
  2. **Studio Telemetry** — 3D circular spectrum ring, multi-octave MIDI piano-roll waterfall, oscilloscope ribbon, drum shockwaves.
  3. **Celestial Warp Tunnel** — rotating octagonal neon portals, orbiting crystal prisms, sub-bass shockwave halo, stereo spark streams.
- **DAW Marker Transport:** Clickable section jump chips generated from `<Markers>` plus optional **Loop Section** mode.
- **In-Browser MP4 Video Export:** Deterministic client-side H.264 + AAC export (`1080p60`, `1080p30`, `720p60`, `720p30`, full track or active section) via WebCodecs + `mp4-muxer` — zero uploads, zero server cost.
- **Export Bridge:** Download/load `patch.json` and export `signals.json` + `signals.bin` to drop straight into custom `@monquixote/music-viz` story-driven videos (like *Synthesanta*).

## Keyboard Shortcuts

- `Space` — Play / Pause
- `←` / `→` — Jump back / forward 1 bar
- `H` — Hide / Show UI for clean screen capture
- `F` — Toggle fullscreen
