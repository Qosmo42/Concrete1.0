<p align="center">
  <img src="plugin/assets/logo.svg" width="96" height="96" alt="Antigravity Theme Studio Logo" />
</p>

<h1 align="center">Antigravity Theme Studio</h1>

<p align="center">
  <strong>Visual Theme &amp; Wallpaper Studio Plugin for Antigravity</strong><br />
  Zero-token MCP App UI &middot; WCAG AA Eye-Care Palettes &middot; 6 Pure SVG/CSS Light Animations &middot; Zero Runtime Dependencies
</p>

<p align="center">
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
</p>

---

## Overview

**Antigravity Theme Studio** is an open-source Antigravity plugin that lets you visually design, preview, and manage custom themes and wallpapers right inside Antigravity — without spending LLM tokens or hand-editing JSON and SVG files.

Powered by the **MCP Apps** architecture (`@modelcontextprotocol/ext-apps`), Theme Studio opens natively from Antigravity's left **Sidebar** or side-pane **`+`** menu, renders a live high-fidelity Home & Chat preview, and persists validated theme presets directly into your plugin directory.

## Screenshots

| Dark Mode · Firefly Night (Home & Wallpaper Filters) | Dark Mode · Chat Preview & WCAG AA Contrast Audit |
| :---: | :---: |
| ![Firefly Night Home & Wallpaper Filters](docs/images/studio-firefly-home.png) | ![Firefly Night Chat & WCAG AA Audit](docs/images/studio-firefly-chat-palette.png) |
| **Light Mode · Clear Stream (Home & 6 SVG/CSS Light Effects)** | **Light Mode · Chat Preview & 18 Prism Syntax Tokens** |
| ![Clear Stream Home & 6 Light Effects](docs/images/studio-clear-stream-home-effects.png) | ![Clear Stream Chat & Syntax Highlighting](docs/images/studio-clear-stream-chat-syntax.png) |

## Key Features

- **Zero-Token MCP App UI**: All theme listing, editing, saving, duplicating, resetting, and JSON import/export operations run through app-only MCP tools (`visibility: ["app"]`) directly between the UI and the local Node.js server — zero model calls, zero token cost.
- **Built-in Eye-Care Presets**:
  - **夏夜微光 · Firefly Night** (`dark`): Low-glare deep slate canvas (`#0B1215`) paired with warm amber (`#F6D365`) and mint (`#9EF0B8`) firefly accents.
  - **晴空溪畔 · Clear Stream** (`light`): Gentle cool daylight palette (`#F3F8FB`) with sky-blue and teal syntax tones and a drifting summer breeze overlay.
- **6 Pure SVG/CSS Ambient Light Animations**:
  - `None`, `Fireflies`, `Summer Breeze`, `Snowfall`, `Starlight`, and `Sakura`
  - Configurable **Intensity** (`low` / `medium` / `high`), **Speed** (`slow` / `normal` / `fast`), and optional custom **Accent Color**
  - Built exclusively with pure `<linearGradient>` / `<radialGradient>` + CSS `@keyframes` (zero `<feGaussianBlur>`) and full `@media (prefers-reduced-motion: reduce)` support
- **Custom Wallpapers & Smart Surface Composition**:
  - Independent customization for **`home`**, **`chat`**, and **`chatColumn`** surfaces
  - Adjust **Opacity**, **Brightness**, **Contrast**, **Saturation**, and **Rendering** (`auto` / `pixelated`) in real time
  - Automatic client-side Canvas compression keeps hybrid animated SVG wallpapers safely under `512 KiB` and standalone raster wallpapers under `4 MiB`
- **WCAG AA Auto-Contrast & Palette Extraction**:
  - One-click **Extract Eye-Care Palette from Wallpaper** using Median-Cut color quantization
  - Live **WCAG 2.1 AA Contrast Audit** (`>= 4.5:1` for primary text and buttons, `>= 3.0:1` for accents, links, status colors, and code comments) with alpha-blended surface calculations
  - One-click **Auto-Fix Contrast** gently tunes lightness in HSL space while preserving hue and visual comfort
- **Up to 32 Presets & Portable JSON Bundles**:
  - Create, duplicate, rename, delete, or reset built-in presets at any time
  - Export and import self-contained `.json` theme bundles (with embedded wallpaper assets) to share themes with teammates
- **Zero Runtime Dependencies**:
  - Ships as a single bundled MCP server (`plugin/dist/server.mjs`) and a single-file HTML MCP App (`plugin/dist/app.html`). No `node_modules` required in the installed plugin folder.

---

## Quick Install

### Prerequisites

- **Node.js >= 18**
- **pnpm >= 9** (recommended for building from source; `npm` also works)
- **Antigravity** installed on Windows, macOS, or Linux

### Option 1: Prebuilt Release Package (Recommended — Zero Build)

Download `antigravity-theme-studio-v1.0.0.zip` from the [GitHub Releases](https://github.com/lenkel/antigravity-theme-studio/releases) page, extract it, and run the one-line installer (requires only **Node.js >= 18**, no `pnpm` or build step needed):

- **Windows (PowerShell)**:
  ```powershell
  .\scripts\install.ps1
  ```
- **macOS / Linux (Bash)**:
  ```bash
  chmod +x scripts/install.sh
  ./scripts/install.sh
  ```

### Option 2: Build from Source

#### Windows (PowerShell)

```powershell
git clone https://github.com/lenkel/antigravity-theme-studio.git
cd antigravity-theme-studio
pnpm install
.\scripts\install.ps1 --build
```

#### macOS / Linux (Bash)

```bash
git clone https://github.com/lenkel/antigravity-theme-studio.git
cd antigravity-theme-studio
pnpm install
chmod +x scripts/install.sh
./scripts/install.sh --build
```

### Cross-Platform Installer Options

Both `install.ps1` and `install.sh` are thin wrappers around `scripts/install.mjs`:

```bash
# Install already-built plugin into ~/.gemini/config/plugins/theme-studio
pnpm install:plugin

# Build and install in one command
node scripts/install.mjs --build

# Safe upgrade (default): updates manifests, dist/, builtins/, and built-in assets
# while preserving existing built-in edits and ALL user-created custom themes & wallpapers
node scripts/install.mjs

# Overwrite built-in theme JSONs too (user custom themes & wallpapers are still preserved)
node scripts/install.mjs --force

# Install into a custom plugin directory
node scripts/install.mjs --target=/path/to/plugins/theme-studio

# Uninstall the plugin
node scripts/install.mjs --uninstall
```

### Manual Installation

1. Run `pnpm install && pnpm build`.
2. Copy the contents of `plugin/` into `~/.gemini/config/plugins/theme-studio/` (on Windows: `%USERPROFILE%\.gemini\config\plugins\theme-studio\`).
3. Ensure the target directory contains:
   ```text
   ~/.gemini/config/plugins/theme-studio/
   ├── plugin.json
   ├── mcp_config.json
   ├── dist/
   │   ├── server.mjs
   │   └── app.html
   ├── assets/
   ├── builtins/
   └── themes/
   ```

Antigravity automatically discovers plugins placed under `~/.gemini/config/plugins/` with no extra registration step. If you upgraded an already running installation, click **Refresh** in **Settings > MCP Servers** so Antigravity picks up the new `server.mjs`.

---

## Usage Guide

### 1. Open Theme Studio

You can open Theme Studio from three places in Antigravity:

- **Full-Page Studio (Recommended)**: Click **Theme Studio** in Antigravity's left **Sidebar** for the wide 2-column workspace (live preview on the left, 4 inspector tabs on the right).
- **Side Pane**: Click the **`+`** menu in the side pane and choose **Theme Studio** for a responsive stacked view alongside your conversation.
- **Conversation Prompt**: Use one of the plugin's suggested prompts (e.g., *"Open Theme Studio to customize my Antigravity wallpapers, light animations, and eye-care color palette."*).

### 2. Design & Customize

1. Select an existing preset from the top **Preset Bar** or click **`+ New`** / **`Duplicate`**.
2. **Wallpaper & Filters**: Choose `Home`, `Chat`, or `Chat Column`, drop in a `PNG` / `JPG` / `WebP` image, and fine-tune Opacity, Brightness, Contrast, and Saturation.
3. **Light Effects**: Pick one of the 6 pure SVG/CSS effects and tune intensity, speed, and accent color.
4. **Eye-Care Palette**: Click **Extract Eye-Care Palette from Wallpaper**, fine-tune glass/glow alpha seeds, and verify the live **WCAG AA Contrast Audit** (or click **Auto-Fix Contrast**).
5. **Syntax Highlighting**: Customize all 18 Prism code tokens with a live fenced-code preview.
6. Click **Save** — the server validates all files, writes them atomically, and cleans up orphaned custom assets.

### 3. Apply & Live Hot-Reload

1. Open Antigravity **Settings > Appearance > Preset**.
2. Select your preset from the list and click **Apply** once.
3. After applying, any subsequent edits you save to that active preset in Theme Studio **hot-reload automatically** without re-applying!

---

## Platform Limits & Architecture

### Antigravity Platform Limits Enforced by Theme Studio

| Resource | Hard Limit | Studio Behavior |
| :--- | :--- | :--- |
| Presets per plugin | **32** themes | Enforced on create, duplicate, and import with live `N/32` indicator |
| Theme JSON file | **64 KiB** | Validated in UTF-8 bytes prior to atomic write |
| SVG wallpaper / hybrid SVG | **512 KiB** | Canvas pipeline targets `<= 460 KiB` headroom; server rejects `> 512 KiB` |
| Raster wallpaper (`webp`/`png`/`jpg`) | **4 MiB** | Canvas pipeline targets `<= 3.8 MiB` headroom; server rejects `> 4 MiB` |
| MCP App HTML resource | **10 MiB** | Bundled single-file `app.html` stays well under limit |

### Security & Integrity Architecture

- **Strict Path Jail (`resolveSafePath`)**: Every filesystem read and write resolves against `pluginRoot` or `dataDir` and rejects `..` traversal, absolute paths, Windows drive letters, null bytes, and symlinks pointing outside the jail.
- **SVG Security Validator**: Enforces a valid `<svg xmlns="http://www.w3.org/2000/svg">` root and blocks `<!DOCTYPE`, `<!ENTITY`, `<script>`, inline event handlers (`on*`), and GPU-heavy `<feGaussianBlur>` filters.
- **Atomic Writes & Orphan Asset GC**: Files are written to a temporary file in the target directory and atomically renamed; unreferenced `assets/custom-*` files are automatically garbage-collected while built-in assets are strictly protected.
- **Reserved Label Protection**: Prevents naming conflicts with Antigravity's built-in theme labels (e.g., `Default`, `Dracula`, `Tokyo Night`, `Solarized Dark`).
- **Server-Side State Persistence**: Sandboxed MCP App iframes have ephemeral browser storage, so studio metadata is stored server-side in `${PLUGIN_DATA}/studio-state.json`.

### Repository Structure

```text
antigravity-theme-studio/
├── plugin/                     # Deployable Antigravity plugin payload
│   ├── plugin.json             # Plugin manifest
│   ├── mcp_config.json         # MCP server launch config (${PLUGIN_ROOT}, ${PLUGIN_DATA})
│   ├── assets/                 # Logo and built-in SVG wallpapers
│   ├── builtins/               # Pristine built-in snapshots for Reset Built-in
│   ├── themes/                 # Default built-in theme JSONs
│   └── dist/                   # Built artifacts (server.mjs + app.html, gitignored)
├── scripts/
│   ├── build-server.mjs        # esbuild bundler for the zero-dep MCP server
│   ├── install.mjs             # Cross-platform safe-upgrade installer
│   ├── install.ps1             # Windows PowerShell wrapper
│   └── install.sh              # macOS / Linux Bash wrapper
├── src/
│   ├── shared/                 # Shared types, constants, WCAG color engine, SVG effects, validators
│   ├── server/                 # Node.js MCP server, path-jailed storage, built-in recovery
│   └── ui/                     # React 19 MCP App studio UI, Canvas image processor, i18n
└── tests/                      # Vitest unit & integration test suites
```

---

## Development & Contributing

### Commands

```bash
# Install dependencies
pnpm install

# Type-check TypeScript
pnpm typecheck

# Run full test suite (color engine, effects, validators, MCP server storage)
pnpm test

# Build production MCP App HTML + bundled MCP server
pnpm build

# Install locally into ~/.gemini/config/plugins/theme-studio
pnpm install:plugin
```

### Live UI Iteration (`THEME_STUDIO_APP_HTML`)

You can iterate on the UI rapidly without restarting the MCP server:

1. Point the MCP server environment variable `THEME_STUDIO_APP_HTML` to your rebuilt `plugin/dist/app.html` (for example in your local `mcp_config.json` `env` block during development).
2. Run `pnpm build:ui` after making UI changes (or run `pnpm dev:ui` for standalone browser preview with built-in demo state).
3. Close and reopen the **Theme Studio** view in Antigravity — the server re-reads the HTML file on each open.

### Contributing

Contributions, bug reports, and new SVG ambient effects or eye-care palettes are welcome!

1. Fork the repository and create a feature branch.
2. Make sure `pnpm typecheck`, `pnpm test`, and `pnpm build` all pass cleanly.
3. Open a pull request describing your changes.

---

## License

This project is licensed under the **[GNU General Public License v3.0 (GPL-3.0)](LICENSE)** &copy; 2026 [lenkel](https://github.com/lenkel).

You are free to use, study, share, and modify this software under the terms of the GPL-3.0, provided that any distributed modifications or derivative works are also licensed under GPL-3.0 with source code made available.
