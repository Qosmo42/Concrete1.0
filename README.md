# STRADA — Bosco Verde & Tokyo Shuto

An atmospheric WebGL / Three.js driving game featuring wet-weather reflections, procedural audio, customizable supercars, manual & automatic gearboxes, 1st-person interior look-around, and low-end PC graphics presets.

## Features

- **2 Maps**:
  - **Bosco Verde (Italian Alps)** — misty forest pass, rushing turquoise mountain river, mossy cliff wall, wooden guardrails with glowing red reflectors, alpine ferns, and timber tea cafés with wildlife (stag & fox).
  - **Tokyo Shuto (Night, Japan)** — rainy neon twilight expressway, glowing kanji billboards, distant Tokyo Tower silhouette, sakura cherry blossom trees & falling petals, bay canal reflections, and matcha tea cafés with vending machines (shiba inu, deer, crane).
- **3 Tapered Lofted Car Models + Customization**:
  - **Verona Strale 82** (`VR 362 ST`) — 1982 Italian wedge coupe with rear louvers & quad round taillights.
  - **Aurelia GT Spyder** (`AU 714 GT`) — modern grand tourer with LED light bar & carbon rear diffuser.
  - **Valtorta Corsa Evo** (`VT 009 EV`) — mid-engine hypercar with exposed V10 & swan-neck GT wing.
  - 10 paint swatches, custom hex color picker, Metallic/Pearl/Matte finishes, and racing stripes toggle.
- **1st-Person & 3rd-Person Cameras**:
  - Toggle with `C`.
  - Free interior mouse-drag look-around inside the cockpit (`V` or double-click to recenter, `Q`/`E` quick glance), animated steering wheel, animated gear shifter, sweeping windshield wipers, and live digital cluster.
- **Manual & Automatic Gears**:
  - Toggle with `T` or the HUD pill. Includes `R` (Reverse), `N` (Neutral), and `1–6`/`1–7` forward gears with `Shift`/`X` (up) and `Ctrl`/`Z` (down).
- **Co-Driver / Passenger Options**:
  - `Solo Drive`, `Elena`, `Yuki`, or `Sofia` sitting in the passenger seat with G-force sway and head animation.
- **Dynamic World Events & Modes**:
  - Ambient passing traffic, Road Race vs AI, Time Trial with saved sector splits, Photo Mode (PNG snapshot download), Fullscreen toggle (`F`).
  - Animated wildlife & roadside Tea Cafés spawn at `20m`, `50m`, and every `100m`.
- **Low-End PC Friendly**:
  - Start-screen & pause-menu graphics presets (`Ultra Low`, `Low`, `Medium`, `High`) with live FPS counter and `localStorage` persistence.

## Controls

| Key | Action |
|---|---|
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / Reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake / Drift |
| `T` | Toggle Auto / Manual Gears |
| `Shift` / `X` / `.` | Shift Up |
| `Ctrl` / `Z` / `,` | Shift Down |
| `C` | Switch 1st / 3rd Person Camera |
| `Q` / `E` | Glance Left / Right |
| `V` (or double-click) | Recenter Cockpit View |
| `R` | Repair & Recover |
| `L` | Toggle Headlights |
| `F` | Toggle Fullscreen |
| `M` | Mute / Unmute Audio |
| `Esc` | Pause Menu |

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Tech Stack

- [Three.js](https://threejs.org/) (WebGL2, custom GLSL road/river/sky shaders, planar reflections, `UnrealBloomPass`)
- [Vite](https://vitejs.dev/)
- Web Audio API (procedural engine synthesis & weather ambience)
