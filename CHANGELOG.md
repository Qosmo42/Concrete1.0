# Changelog

## 0.1.0-alpha.2

- Added pickup measures, selectable connection endpoints, local part visibility controls and per-note fret display.
- Fixed tuplet pitch entry, temporary meter changes, dense numbered notation, lyric alignment and repeat endings.
- Improved staff and TAB placement, percussion input and PDF pagination.
- Added browser coverage for stacked notes, multi-part layout, keyboard entry and MusicXML round trips.

## 0.1.0-alpha.1 · GitHub pre-release

- Added Studio's optional /render entry, browser mounting and SVG snapshots.
- Scoped keyboard and form actions to the active editor. Ctrl/Cmd+S now uses the host save callback when available.
- Added the searchable declarations and symbol directory, a template explorer and browser engine tests.
- The MusicXML model and local draft storage keys remain unchanged.

- Replaced the bundled music font with an OFL subset, VoxScoreSymbols. The original font license and a modification log are included.
- Hardened MXL reads and made external watermark loading an explicit action.

## 0.1.0-alpha.0 · local

- Adopted VoxSplit Score package names. Legacy browser storage keys remain readable. Studio now supports async saves, offline certificate checks and an opt-in host usage callback.
- Extracted browser Core and 15 blank document templates.
- Added the React numbered-notation playground and independent toolbar design.
- Added package content, gzip, browser and XML round-trip tests.
- Migrated Studio and the multi-notation browser suite. The default playground opens a local library. Lite remains available via ?lite.
