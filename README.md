<div align="center">

# Cinnabar Studio

**Free, Open-Source, Offline-First Novel Writing & Worldbuilding Desktop Studio**

Write long-form fiction, Xianxia, epic fantasy, LitRPG, and web serials in plain Markdown files you own forever.  
**Zero cloud · Zero accounts · Zero telemetry · Zero subscriptions · Zero AI.**

[![Latest Release](https://img.shields.io/github/v/release/Istiak-ahamed/Cinnabar?color=dc4c2e&label=release)](https://github.com/Istiak-ahamed/Cinnabar/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-3b8c6e)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-2a2a2f)](https://github.com/Istiak-ahamed/Cinnabar/releases/latest)

[Download Latest Release](https://github.com/Istiak-ahamed/Cinnabar/releases/latest) · [Getting Started](docs/GETTING_STARTED.md) · [Vault Format](docs/VAULT_FORMAT.md) · [Exports](docs/EXPORTS_AND_PUBLISHING.md) · [Security & Privacy](docs/SECURITY_AND_PRIVACY.md) · [Changelog](CHANGELOG.md)

</div>

---

## Why Cinnabar Studio?

Most writing apps trap your novel inside proprietary databases, recurring monthly paywalls, or cloud servers. **Cinnabar Studio** combines the strongest craft workflows of **Campfire**, **Bibisco**, **World Anvil**, and **Obsidian** into a single fast, local-first desktop app built with **Tauri v2, Rust, React 19, and CodeMirror 6**.

| Feature | Cinnabar Studio | Cloud / Paid Suites |
|---|---|---|
| Price | **Free & Open Source (MIT)** | Subscription / Per-module fees |
| Offline & Local-First | **100% plain `.md` + `.json` folders** | Cloud-locked |
| Accounts / Telemetry / AI | **None** | Often required |
| Cross-platform Desktop | **Windows · macOS · Linux** | Varies |
| Built-in Auto-Updater | **Signed GitHub Releases** | Varies |

---

## Highlights

- **CodeMirror 6 Writing Studio** — `Live`, `Source`, and `Reader` modes, dual `[[WikiLink]]` and `{@mention}` autocomplete, `:::secret` author-only redaction, `%% marginalia %%` notes, Focus Mode (`F11`), Typewriter Scrolling, Spotlight Dimming, 25-min Sprint Timer, Smart Typography, and offline Web Audio ambient soundscapes (Rain, Wind, Hearth, Brush).
- **10-Module World Bible** — Characters, Locations, Factions, Magic/Cultivation Systems, Items, Species, Religions, Cultures, Languages/Glossary, and Historical Events with Studio Edit ↔ Encyclopedia Reader views, custom reorderable panels, completion scores, and quick-copy summaries.
- **Visual Planning Suite** — Drag-and-drop **Plot Board** (Kanban, Story Grid, Beat Templates), **Infinite Spatial Canvas**, **Force-Directed Lore Graph**, **Node-Based Relationship Web** + **Bloodline Tree**, **2D Map Studio** (Hex/Square tactical grids, layers, multi-leg route ruler, SVG export), and **Multi-Track Timelines** with custom calendars and automatic character age math.
- **Bibisco-Class Craft Analytics** — Word count progress, 14-day writing velocity, POV & narrative strand coverage, Character Appearance & Co-Appearance matrices, Pacing curve, Flesch-Kincaid readability, Adverb/Passive/Filter/Echo radars, Timeline conflict detector, Foreshadowing tracker, and launch deadline pace planner.
- **8 Editorial Themes & Custom Workspaces** — Obsidian Dark, Cinnabar Light, Editorial Sepia, High Contrast, Bamboo Night, Warm Slate, Rice Paper, and Crimson Archive, plus 5 built-in workspaces (`Drafting`, `Worldbuilding`, `Plotting`, `Editing`, `Overview`), custom saved layouts, resizable split panes, and a bottom diagnostics dock.
- **Publish Anywhere** — Compile `.md` (with glossary appendix), `.docx`, `.epub` 3.0, KDP Print HTML (`5×8"`, `5.5×8.5"`, `6×9"`), Royal Road web serial HTML, Audiobook narrator script, Donghua/Fountain screenplay beats, searchable offline Lore Wiki HTML, and `.cinnabar-backup.zip` archives.
- **Zero Native Browser Popups** — Fully themed in-app dialogs, modals, toasts, and a Home-first cold launch experience.

---

## Download & Install

Download the latest installer from **[GitHub Releases](https://github.com/Istiak-ahamed/Cinnabar/releases/latest)**:

| Platform | Recommended File | Notes |
|---|---|---|
| **Windows (x64)** | `Cinnabar.Studio_*_x64-setup.exe` | NSIS installer with clean uninstaller & WebView2 bootstrapper |
| **Windows (x64 MSI)** | `Cinnabar.Studio_*_x64_en-US.msi` | Enterprise / standard MSI package |
| **Windows (Portable)** | `Cinnabar-Studio-*-portable-win-x64.zip` | All-in-one archive with `cinnabar.exe`, WebView2 + VC++ redistributables, and starter vault |
| **macOS (Apple Silicon)** | `Cinnabar.Studio_*_aarch64.dmg` | M1 / M2 / M3 / M4 Macs |
| **macOS (Intel)** | `Cinnabar.Studio_*_x64.dmg` | Intel-based Macs |
| **Linux (x64)** | `Cinnabar.Studio_*_amd64.AppImage` or `.deb` / `.rpm` | Universal Linux packages |

### First-Launch Security Warning? How to Open

Cinnabar Studio is free, open-source, and currently **unsigned** while keeping releases free for writers.

- **Windows (SmartScreen):** Click **More info** → **Run anyway**.
- **macOS (Gatekeeper / "app is damaged" or unidentified developer):** Run:
  ```bash
  xattr -cr /Applications/Cinnabar.app
  ```
- **Linux (`.AppImage`):** Run:
  ```bash
  chmod +x Cinnabar_*.AppImage && ./Cinnabar_*.AppImage
  ```

### Uninstall Instructions

Your writing vaults are **never** stored inside the installation directory, so updating or uninstalling Cinnabar never deletes your novels.

- **Windows:** **Settings → Apps → Installed apps** → **Cinnabar Studio** → **Uninstall**.
- **macOS:** Drag **Cinnabar Studio.app** from `/Applications` to the **Trash**.
- **Linux:** Delete the `.AppImage` file, or run `sudo apt remove cinnabar`.

---

## Documentation

- [Getting Started Guide](docs/GETTING_STARTED.md) — First launch, creating a vault, linking, and keyboard shortcuts
- [Vault Folder Format](docs/VAULT_FORMAT.md) — Open plain-text `.md` + YAML + `.json` schema
- [Exports & Publishing](docs/EXPORTS_AND_PUBLISHING.md) — Compiling books, web serials, scripts, and backups
- [Security & Privacy](docs/SECURITY_AND_PRIVACY.md) — Local-first architecture, atomic writes, and signed auto-updates
- [Mobile Roadmap](docs/MOBILE_RELEASE.md) — Optional future Android `.apk` packaging notes
- [Changelog](CHANGELOG.md) — Release history

---

## Developer Setup (Building from Source)

### Prerequisites
- Node.js **22** (`fnm use 22`)
- Rust stable (`x86_64-pc-windows-msvc` on Windows + VS Build Tools / Windows SDK)
- On Linux: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`

### Commands
```bash
npm ci
npm run tauri dev      # Launch desktop dev window
npm run build          # TypeScript check + Vite frontend build
npx vitest run         # Frontend unit tests
npm run lint           # Oxlint check
cd src-tauri && cargo test
npm run tauri build    # Build local release installers
```

---

## Credits & License

Created by **Istiak Ahamed** — [istiakahamed.com](https://istiakahamed.com)  
Licensed under the [MIT License](LICENSE).
