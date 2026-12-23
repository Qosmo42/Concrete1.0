# Changelog

## [3.2.2] — 2026-12-21
- Universal 4-platform GitHub Actions release pipeline (Windows x64, macOS Apple Silicon & Intel, Linux AppImage/deb/rpm).
- Added signed auto-updater (`tauri-plugin-updater` + `tauri-plugin-process`) with offline-safe `Help → Check for Updates…`.
- Configured clean NSIS uninstaller (`currentUser`, `lzma`) and WebView2 bootstrapper.
- Automated Windows all-in-one Portable `.zip` packaging (includes redistributables & starter vault).
- Refreshed public homepage documentation (`README.md`, `docs/GETTING_STARTED.md`, `docs/VAULT_FORMAT.md`, `docs/EXPORTS_AND_PUBLISHING.md`, `docs/SECURITY_AND_PRIVACY.md`, `LICENSE`).

## [3.2.1] — 2026-12-21
- Enforced Home-first cold launch (`startupBehavior = 'home'` default).
- Removed all 14 native browser dialogs (`prompt`/`confirm`/`alert`) and replaced with themed `StudioModal` / `studioDialog` + toast stack.
- Fixed `Hex Tactical` SVG grid tessellation, `color-scheme` sync across dark/light themes, WCAG AA contrast on light/sepia themes, and `project.title` template overwrite guard.
- Added draggable split dividers, Bottom Diagnostics Dock (`Ctrl+J`), Bloodline Tree + SVG export, 16-stamp map library, Map Layer CRUD/SVG export, offline Web Audio ambient mixer, `%% marginalia %%` extractor, Lore panel reorder, Pacing Curve SVG, Obsidian importer dry-run preview, and **Istiak Ahamed (`istiakahamed.com`)** credits.

## [3.0.0] — 2026-12-21
- Expanded to 8 editorial themes (added Bamboo Night, Warm Slate, Rice Paper, Crimson Archive).
- Added frameless Adobe-style `TopMenuBar`, `HomeDashboard`, 5 workspaces + custom saved layouts, dual project formats, node-based Relationship Web, tactical map grids, and audiobook timing.

## [2.0.0] — 2026-12-21
- Added `IndexedDB` browser adapter, Vault-Wide Regex Find & Replace, Scratchpad (`Alt+N`), 1-click "Link All", Lore Completion %, templates, Power-Scaling Calculator, Foreshadowing Tracker, Timeline Conflict Detector, Flesch-Kincaid readability, Filter/Echo radar, Deadline planner, KDP/Royal Road exports, and `.cinnabar-backup.zip`.

## [1.1.0] — 2026-12-21
- Added 4-step Welcome Wizard, 8-step interactive Spotlight Tour, Help & Shortcuts modal, and dismissible Coachmark banners.

## [1.0.0] — 2026-12-21
- Initial desktop release: modular Rust engine, CodeMirror 6 live editor, 11 Studio views, *Sunken Ink* showcase vault, `.md`/`.docx`/`.epub`/HTML/Wiki exports.
