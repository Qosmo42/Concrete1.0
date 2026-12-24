# RecompStore v4.0.0 (PS5 14.00 port)

**Native PS5 homebrew app store for recompiled game ports, emulators, apps and
tools** (`PPSA92000`), from [recompstore.com](https://recompstore.com).
GPL-3.0-or-later.

## Artifacts

- **Folder-app ZIP:** [`PPSA92000-04.000.000-14.00-libcfix-payloads.zip`](https://github.com/MotoSquid/PS5-Kraken-Jailbreak/releases/download/v1.1.0/PPSA92000-04.000.000-14.00-libcfix-payloads.zip)
  - Size: `25,740,203` bytes
  - SHA-256: `a0259a8bf32c3a8d05b5c2cc7afcca584f89dc0b160fb00ccc4c45c4a73f18b7`
  - (`PPSA92000-04.000.000-14.00-libcfix-payloads.zip.sha256` in this folder)
- **Standalone installer (full, embedded patched ZIP):**
  [`RecompStore-Installer-14.00.elf`](https://github.com/MotoSquid/PS5-Kraken-Jailbreak/releases/download/v1.1.0/RecompStore-Installer-14.00.elf)
  - Size: `26,796,232` bytes
  - SHA-256: `b5c9dc21ea4c4d3c520d765f71fe35e68fe06cc663389270c9895b04b6d27e41`
  - (`RecompStore-Installer-14.00.elf.sha256` in this folder)
- **Individual rebuilt payloads:** `payloads/` (committed in repo)
  - `recompstore-launcher.elf` — `129,168` B, SHA-256
    `0c6682cebc21539286f6163737b6f543c5d756433f16aa3d342eeeb1993e6ff9`
  - `recompstore-copier.elf` — `1,083,480` B, SHA-256
    `38eff3e995755c20dce8cf33376373705fddd20be1484ba2f3122c91159f28ff`
  - `recompstore-receiver.elf` — `145,736` B, SHA-256
    `1258d2cf8d776ed38c3cc6834b700dff908f68538fbedda6f1b77048aa0f6726`
  - `RecompStore-Installer.elf` — `1,040,096` B, SHA-256
    `e55702b1f3cdbdf0a82888a9e37df916015ea8dde822c4e07e838f9c00e7e065`
  - `checksums.sha256`
- **Upstream:** [`elripalda/RecompStore`](https://github.com/elripalda/RecompStore)
  tag `v4.0.0`, commit `7d2d9bac4c09c05f2299aefa2010b9d6e9e566fc`
  (release 2026-12-23). Upstream `PPSA92000.zip` `25,290,189` B SHA-256
  `e972a974de62c133ff2e9818d067e0bfec34b52b8bc5d4c79b77a61bc2a39ced`;
  upstream `RecompStore-Installer.elf` `26,303,360` B SHA-256
  `303147da8ba5483538c870b206cfe0bf4cb0c82974a5afc88e630f614cd42745`.

## Kraken 14.00 changes

1. **`sce_module/libc.prx` canonical-NID hash repair** in the app ZIP
   (`e6ff45d1…` → `f8ef6543…`, same fix as RetroArch/ProsperoStore).
2. **Rebuilt all four RecompStore payloads** with the upstream
   ps5-payload-sdk toolchain (local checkout `/tmp/opencode/ps5-payload-sdk`,
   `prospero-clang` clang 23.1.7) from the same v4.0.0 source:
   - Upstream release payloads built with Mihawk's SDK fork fail to start on
     retail 14.00 when sent to `elfldr` TCP `9021`: manual launcher/copier
     sends produced immediate EOF with no `launcher:`/`copier:` log line, no
     status file, and the store timed out waiting 15 s
     (`the payload loader took the copier but it didn't start within 15 s`,
     `the launcher didn't start`).
   - Rebuilt `recompstore-launcher.elf` starts, reads the job, unlinks
     `job.txt`, writes `status.txt` (`phase=waiting`), logs to
     `/data/recompstore/logs/store.log`, and successfully invoked the system
     launcher for `PPSA90210` (`game` switched to `Prospero Themes`).
   - Copier, receiver and installer rebuilt from the same source with the same
     SDK; launcher end-to-end verified; copier/installer/receiver still need
     separate normal-flow verification after restore.
3. **AniketosHEN app-jailbreak allowlist:** add both `PPSA92000` and
   `PPSA99000` to `[app_jailbreak] exact_title_ids` in
   `/data/AniketosHEN_2.0/config.ini` so HEN services the store's
   `/download0/etahen_jailbreak` / `/download0/onionhen_jailbreak` requests and
   gives real `/data` access. Without the entry, ShadowMountPlus's sandbox
   exposes `/data` for file I/O but denies directory listing (`EPERM`).
4. **Folder permissions:** deploy `/data/homebrew/PPSA92000` with `0777` files
   and directories (FTP/ftpsrv uploads get `0777`; HEN upload/unzip may leave
   `0644` and cause `CE-107750-0`).

## Install on Kraken 14.00

- **Fresh install:** load kstuff P3 + AniketosHEN 2.1 + ShadowMountPlus, then
  send `RecompStore-Installer-14.00.elf` to TCP `9021` (or install folder ZIP
  by FTP under `/data/homebrew/PPSA92000`, all `0777`, and let SMP register
  it).
- **Update an existing deployment:** replace
  `/data/homebrew/PPSA92000/sce_module/libc.prx` with the fixed libc and
  replace the four files under
  `/data/homebrew/PPSA92000/assets/payloads/` with `payloads/*.elf` (all
  `0777`), or re-deploy the patched ZIP.

## Verification status on retail PS5 14.00 — VERIFIED

- Patched folder app + rebuilt payloads deployed to
  `/data/homebrew/PPSA92000` (`0777`), registered by ShadowMountPlus as
  `PPSA92000` (`RecompStore`, location `dump`).
- Launched via Home tile and shown on screen via Remote Play: first-run
  **"Getting This PS5 Ready"** screen with all checks green (ShadowMountPlus
  running `1.7beta13-dirty`, Payload Loader Running, Permission to Save Apps
  Ready, Internet Connected, Console Clock Correct).
- Catalog/browse UI rendered (213 games, 81 apps, 98 tools); online
  art/catalog and store update check succeeded.
- **Download + install verified:** Prospero Themes (`PPSA90210`, 9.3 MB)
  downloaded/installed and SMP-registered; later **PKG Folderizer**
  (`PPSA99180`, 60,407,147 B ZIP, 209 files) downloaded and installed through
  the **rebuilt copier fast path**:
  ```
  install: sent the copier (1058 KB) to the payload loader on port 9021
  copier: install started (pid 110): .../PPSA99180.zip -> /data/homebrew/PPSA99180
  install: the copier started after 0.5 s
  copier: install done: 209 files in 4.3 s
  install: the copier finished: 209 files in 4.3 s
  install: the store checked all 209 files against the download
  installed PPSA99180 01.101.000: 209 files in /data/homebrew/PPSA99180
  ```
  All files `0777`; ShadowMountPlus registered `PKG Folderizer`.
- **Launch verified (normal in-store Open):** from Library, selecting
  Prospero Themes and pressing Open closed RecompStore and the rebuilt
  launcher opened `PPSA90210`:
  ```
  open PPSA90210: sent the launcher (126 KB) to the payload loader
  open PPSA90210: the launcher is running; the store closes so it can open the game
  launcher: opening the app; the store has closed
  launcher: PPSA90210: on the home screen
  launcher: opened PPSA90210 (0x00006018)
  ```
  HEN `/api/v1/console` reported `game PPSA90210 / Prospero Themes
  01.000.043`; console stayed healthy. Remote Play showed its protected
  content notice for this specific app; HEN close returned 200 and HEN stayed
  healthy.
- **Still pending:** rebuilt receiver and full standalone
  `RecompStore-Installer-14.00.elf` were not separately executed on console;
  14.10 untested; image/ffpfsc delivery untested.

## Caveats / pending tests

- Rebuilt launcher and copier are verified in normal flows; receiver,
  installer, and image/ffpfsc delivery remain unexercised.
- The earlier console unresponsiveness occurred only after a manual launcher
  test launched an app while RecompStore was still open (bypassing the store
  close handshake); normal in-store Open worked cleanly after a fresh power
  cycle.
- 14.10 untested; no game files included; 440+ catalog entries rely on
  GitHub releases and console internet/clock.
- Alpha warning: back up data.

## Credits

- **elripalda / RecompStore** and contributors (GPL-3.0-or-later) — store,
  payloads, Porpoise/PS5_Vulkan lineage.
- **Mihawk / PS5_RetroArch / ps5-native-app-boilerplate** — runtime/libc shim,
  Lapy/elevation lineage.
- **ps5-payload-dev / John Törnblom** — PS5 Payload SDK, elfldr, shsrv launch
  pattern.
- **drakmor** — ShadowMountPlus.
- **Kraken** — canonical-NID `libc.prx` repair, 14.00 payload rebuild with
  upstream SDK, HEN allowlist and deployment.
