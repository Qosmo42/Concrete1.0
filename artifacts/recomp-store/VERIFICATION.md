# RecompStore v4.0.0 — PS5 14.00 port verification

Date: 2026-12-23 (fresh-boot recovery retest completed same day). Retail PS5
`CFI-7119 B01X`, firmware 14.00, Kraken probe757 + P3 kstuff `86ef057d…` +
AniketosHEN 2.1 + ShadowMountPlus 1.7beta13 + payload loader TCP 9021.

## Artifacts

- Patched folder ZIP `PPSA92000-04.000.000-14.00-libcfix-payloads.zip`
  `25,740,203` B, SHA-256
  `a0259a8bf32c3a8d05b5c2cc7afcca584f89dc0b160fb00ccc4c45c4a73f18b7`.
- Full installer `RecompStore-Installer-14.00.elf` `26,796,232` B, SHA-256
  `b5c9dc21ea4c4d3c520d765f71fe35e68fe06cc663389270c9895b04b6d27e41`
  (built with patched ZIP embedded; not separately executed on console).
- Rebuilt payloads:
  - launcher `0c6682ce…` (129,168 B)
  - copier `38eff3e9…` (1,083,480 B)
  - receiver `1258d2cf…` (145,736 B)
  - installer no-ZIP `e55702b1…` (1,040,096 B)
  Built with upstream `ps5-payload-sdk` (`prospero-clang` 23.1.7) from
  upstream v4.0.0 sources.

## Changes / root causes

1. `sce_module/libc.prx` canonical-NID hash repair (`e6ff45d1…` ->
   `f8ef6543…`).
2. Rebuilt all four payloads with upstream ps5-payload-sdk: upstream release
   payloads (built with Mihawk's SDK fork) exited before main on 14.00 under
   TCP 9021 (immediate EOF, no `launcher:`/`copier:` log, no status file);
   store logs showed
   `the payload loader took the copier but it didn't start within 15 s` and
   `the launcher didn't start`.
3. AniketosHEN allowlist updated to append `PPSA99000,PPSA92000` to
   `[app_jailbreak] exact_title_ids` in `/data/AniketosHEN_2.0/config.ini`
   (persisted across power cycle).
4. Add `/data/homebrew/PPSA92000` with all files/dirs `0777` (FTP upload).

## Verified on console

- Folder app registered by ShadowMountPlus as `PPSA92000` (`RecompStore`,
  location `dump`); Home tile launches it successfully.
- First-run **Getting This PS5 Ready** screen all green (ShadowMountPlus
  `1.7beta13-dirty`, Payload Loader Running, Permission to Save Apps Ready,
  Internet Connected, Console Clock Correct).
- UI/catalog/browse fully working: 213 games, 81 apps, 98 tools; online art,
  catalog, patch notes, update check (`v4.0.0` current).
- **Download/install — in-store fallback (upstream payloads initially):**
  downloaded Prospero Themes `PPSA90210` (9,328,474 B ZIP), installed 34 files
  to `/data/homebrew/PPSA90210` with `0777`, ShadowMountPlus registered it.
- **Download/install — rebuilt copier fast path (verified):**
  downloaded PKG Folderizer `PPSA99180` (60,407,147 B ZIP, 209 files):
  ```
  11:29:42 download ... PPSA99180.zip: HTTP 200, 60407147 bytes
  11:29:42 install: sent the copier (1058 KB) to the payload loader on port 9021
  11:29:43 copier: install started (pid 110): .../PPSA99180.zip -> /data/homebrew/PPSA99180
  11:29:43 install: the copier started after 0.5 s
  11:29:47 copier: install done: 209 files in 4.3 s
  11:29:48 install: the store checked all 209 files against the download
  11:29:48 installed PPSA99180 01.101.000: 209 files in /data/homebrew/PPSA99180
  ```
  ShadowMountPlus registered `PKG Folderizer`; files/dirs `0777`
  (`eboot.bin` 27,540,546 B).
- **Normal in-store Open with rebuilt launcher (verified):** Library →
  Prospero Themes → Open closed RecompStore, rebuilt launcher started, saw
  store gone, opened `PPSA90210`:
  ```
  11:22:26 open PPSA90210: sent the launcher (126 KB) to the payload loader
  11:22:26 open PPSA90210: the launcher is running; the store closes so it can open the game
  11:22:29 launcher: opening the app; the store has closed
  11:22:29 launcher: PPSA90210: on the home screen
  11:22:30 launcher: opened PPSA90210 (0x00006018)
  ```
  HEN `/api/v1/console` game became `PPSA90210 / Prospero Themes
  01.000.043`; console/HEN stayed healthy; HEN close returned 200 and game
  cleared. Remote Play shows a protected-content notice for this app, but it
  is running (same notice occurred earlier with manual launch).

## Remaining limitations

- Rebuilt receiver (`recompstore-receiver.elf`) and full standalone installer
  `RecompStore-Installer-14.00.elf` not separately runtime-tested on console.
- 14.10 untested; image (`ffpfsc`) delivery not tested; game-file setup flows
  not tested.
- Earlier console hang was after a **manual** launcher test opened
  `PPSA90210` while RecompStore was still open; normal in-store Open via
  rebuilt launcher ran cleanly after a fresh power cycle.

## Evidence

- `Research/evidence/2026-12-23-stores-14.00/recompstore-store.log` — full
  store log with download, copier fast path and normal Open entries.
- `Research/evidence/2026-12-23-stores-14.00/prosperostore-debug-trace-after-allowlist.txt`
  — ProsperoStore elevation/install trace (companion evidence).
- Artifacts and hashes: `artifacts/recomp-store/README.md`,
  `PPSA92000-04.000.000-14.00-libcfix-payloads.zip.sha256`,
  `RecompStore-Installer-14.00.elf.sha256`, and `payloads/checksums.sha256`.
