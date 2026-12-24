# TomaPlan

[简体中文](README.md) | **English**

> A desktop pomodoro timer that pairs focus sessions with a garden you grow. Pure Electron + vanilla JavaScript, no frontend framework, bilingual UI, light and dark themes.

Time you focus turns into plants: finish a session, harvest a plant, place it in a garden, water it, and watch it grow stage by stage. Around that sit a task list, a calendar timeline, a focus heatmap, tarot draws and a seasonal challenge system — all running offline, with data stored on your own machine.

![Focus page](docs/screenshots/readme-pomodoro.png)

## Download

Unsigned, portable Windows builds live in [Releases](https://github.com/divingmiao/TomaPlan/releases) — unzip and run `TomaPlan.exe`. Latest: [v2.5.54-163](https://github.com/divingmiao/TomaPlan/releases/tag/v2.5.54-163).

## Features

| Module | Function |
|---|---|
| Pomodoro | Count-up and countdown focus modes, a fullscreen immersive focus view (four backgrounds), loop sets, pause, end-of-session chime |
| Tasks | Today's task list; unfinished tasks roll into an "Unfinished" archive, completed ones are archived by month; start focusing straight from a row |
| Calendar | Day / week views with a zoomable timeline, sessions and todos on one screen, countdown days and notes |
| Garden | Four gardens (two flower gardens, two tree gardens; gardens of the same kind share one plant inventory), planting, watering, growth stages, a plant encyclopedia |
| Stats | Focus heatmap (linear ramp, 0h → 0%, 8h → 99%), trends, hour-of-day distribution, weekly report and stage review |
| Challenges | Seasonal ranks, daily gifts, 14 challenge types and fairy flowers, all progress and rewards settled locally |
| Widgets | Tarot draws (all 78 cards with readings), counters, wait alarms, sticky notes |
| Whiteboard | Free canvas with groups and connections, interaction modelled on Obsidian habits |
| Noise | White noise and ambient loops, independent of system volume |
| Weather | Today's weather and temperature, display only, never written into records |

The entire interface is bilingual (switch instantly in Settings, no restart), and the sidebar toggles light and dark themes.

The screenshots in this document were taken in Simplified Chinese; the UI itself is fully translated.

![Tasks page](docs/screenshots/readme-tasks.png)

![Garden page](docs/screenshots/readme-forest.png)

## Tech stack

| Item | Notes |
|---|---|
| Runtime | Electron 41 (`main.js` main process + `app/` renderer) |
| Frontend | Native ES modules, no framework, no bundler; a module registry (`app/core/registry.js`) wires up 13 pages |
| Styling | Hand-written CSS; light and dark themes are driven by CSS variables |
| Data | A single JSON store at `%APPDATA%\YanTuTomato\data\store.json`, written atomically with automatic backups |
| Dependencies | Zero third-party runtime libraries; `katex` is vendored and used only for formula rendering |
| i18n | A hand-written phrase table plus a source-language ledger (`app/core/i18n.js`) so switching back to Chinese restores every string |

## Project layout

```
main.js               Electron main process: windows, tray, shortcuts, IPC, store I/O
app/
  core/               registry, store, i18n, time, onboarding, theme
  modules/            13 page modules (pomodoro / tasks / calendar / forest / stats ...)
  data/               pure data: plants, tarot, challenges, corpus, changelog
  i18n/               Chinese and English phrase tables (UI / modules / pages / long-form copy)
  assets/             icons, garden and focus backgrounds
build-app.ps1         packaging script (copies the Electron runtime, stamps the exe, builds the zip)
qa/                   automated acceptance scripts and manifest (run-smoke / run-eval / screenshot tool)
docs/                 README screenshots, project status (status.md), the audit log (audits.md), Android notes (android/)
```

## Run and package locally

```powershell
npm install          # installs a single devDependency: electron
npm start            # start in development mode
npm run dev          # start with --dev (devtools open)
npm run dist         # package into dist\TomaPlan-win32-x64-<timestamp>, zip plus desktop shortcut
```

The packaging script prunes `dist` automatically, keeping the two most recent build folders and four zips.

## Automated acceptance

```powershell
.\qa\run-smoke.ps1                                             # full smoke run (18 checks, ~3.5 min)
.\qa\run-eval.ps1 -Script r90-focus-check.js -TimeoutSec 120    # a single check
.\qa\shot.ps1 -Out qa\out\x.png -Shots stats -Delay 900         # screenshot a specific page
```

The smoke run covers data-directory isolation, page lifecycle, the focus flow, plant growth, heatmap gradients, the calendar timeline, the stats layout, Chinese/English round-trip restoration and data-layer phrase completeness. Test runs point the store at `qa/test-data` and verify that your real store's fingerprint is untouched before and after.

Every development round also went through its own self-audit; findings and verdicts are collected in [docs/audits.md](docs/audits.md).

![Stats page](docs/screenshots/readme-stats.png)

## Data and privacy

- Everything lives in `%APPDATA%\YanTuTomato\` on your machine. No account, no sync, no telemetry.
- Only the weather page makes a network request, once per day. The result is never written into your records.
- Backups: Settings can export or import the store, and the app keeps the most recent automatic backups.

## Known limitations

- Only Windows builds are produced (`build-app.ps1` relies on PowerShell and Windows paths); the code itself has no hard platform coupling.
- With the UI in English, the lunar calendar, solar terms and traditional festivals are not rendered; the changelog is Chinese only, by design.

## License

[MIT](LICENSE) © 2026 divingmiao

## Third party

- [Electron](https://www.electronjs.org/) (MIT)
- [KaTeX](https://katex.org/) (MIT, vendored)
- [rcedit](https://github.com/electron/rcedit) (MIT, used only at packaging time to stamp the exe icon and version, never shipped)

Release history lives in [CHANGELOG.md](CHANGELOG.md) (Chinese), the current project status in [docs/status.md](docs/status.md), the audit log in [docs/audits.md](docs/audits.md), and design trade-offs plus gotchas in [开发日志.md](开发日志.md) (Chinese).
