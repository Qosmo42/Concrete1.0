# ProsperoStore v1.000.123 — PS5 14.00 port verification

Date: 2026-12-23 (fresh boot / recovery retest completed same day). Retail PS5
`CFI-7119 B01X`, firmware 14.00, Kraken probe757 + P3 kstuff `86ef057d…` +
AniketosHEN 2.1 + ShadowMountPlus 1.7beta13 + payload loader TCP 9021.

## Artifact changes

- Upstream ZIP `PPSA99000.zip`:
  `32,017,619` B, SHA-256 `a7e5818ef1ef85cc540d8550c8091bb1a89038cccaa24c85b02ba739f9f1500c`.
- Patched ZIP `PPSA99000-01.000.123-14.00-libcfix.zip`:
  `32,449,258` B, SHA-256 `08693350f30c9ef3bc8f52e70029e5ffb62685ddbbec84349ce8348d9500016f`.
- `PPSA99000/sce_module/libc.prx` upstream SHA-256
  `e6ff45d16adf687855cc3b33b0c8a4132b6504360b221e0a34c7e99fb3ba0036`
  → patched SHA-256
  `f8ef6543bed7bad256e10577e027d35ea2e059bb4a4d1bd90c9395115e298536`
  (Kraken canonical-NID hash repair; `artifacts/retroarch/libc.prx`).
- All other files unchanged; ZIP entries stored `0777`.

## Deployment

- Extracted into `/data/homebrew/PPSA99000` over FTP (ftpsrv) with all files
  and folders `0777`; libc download-back hash on console verified
  `f8ef6543…`.
- ShadowMountPlus 1.7beta13 registered it:
  `/data/homebrew/PPSA99000 -> /system_ex/app/PPSA99000` (nullfs),
  `mount.lnk`, app DB install complete; HEN `/api/v1/apps/PPSA99000` shows
  `ProsperoStore` `01.000.123`, location `dump`.

## Launch / elevation fixed

- Initial launch had no window; debug trace
  (`prosperostore-debug-trace-before-allowlist.txt`) showed ShadowMountPlus
  sandbox `/data` visible/writable but `opendir`/`lstat` returned `EPERM`
  (`/data: opendir errno 1`), and the trace stopped inside
  `unlock_filesystem()` before the first frame because AniketosHEN did not
  service `/download0/etahen_jailbreak` for `PPSA99000`.
- Fixed by adding `PPSA99000,PPSA92000` to `[app_jailbreak]
  exact_title_ids` in `/data/AniketosHEN_2.0/config.ini`; HEN daemon reloaded
  the config on mtime change.
- After allowlist (confirmed persisted across a console power cycle), launch
  from the Home tile succeeded. Trace
  (`prosperostore-debug-trace-after-allowlist.txt`):
  ```
  elevation (Lapy): status 0 via hen after 1258 ms
  [after elevation] /data visible: yes, writable: yes
  [after elevation] process uid 0 gid 0
  [after elevation] /data: mode 40777, uid 0, gid 0
  [after elevation] /data: listed, 64 entries
  [after elevation] /data/homebrew: listed, 12 entries
  ```
  and libcurl fetched `https://prosperostore.net/api/v1/manifest.json` (HTTP
  200), `manifest.sig`, `index.json`, `versions.json` with certificate verify
  OK.

## Verified on screen and via HEN APIs

- Discover UI rendered with banner, catalog tabs (Discover, Apps, Games,
  Tools, Coming soon, Installed, Updates), and live icons.
- Catalog status: **315 apps, online, Catalog verified • Up to date**.
- **Download + install test:** selected **ChihiroStation** (`PPSA98662`,
  27 MB ZIP, Sega Chihiro emulator). Install completed and showed toast
  `ChihiroStation Installed` / installed version `01.000.000` at
  `/data/homebrew/PPSA98662`.
  - 7 top-level entries (`assets/`, `licenses/`, `sce_module/`, `sce_sys/`,
    `eboot.bin` 43,941,223 B, `lapy.elf`, `lapy-manifest.json`), all `0777`.
  - ShadowMountPlus registered `ChihiroStation` (`PPSA98662`, `dump`) and its
    Home tile appeared after closing/going Home.
- **Launch test:** launched ChihiroStation from Home tile; it displayed its
  first-run **Language** welcome screen ("Welcome to ChihiroStation. Step 1 of
  7") at ~119–125 fps; HEN `/console` showed `game = PPSA98662 / version
  01.000.000`; closed cleanly via HEN (`close` HTTP 200, game None, HEN
  healthy).
- Console stayed healthy through catalog, install, launch and close; no
  CE error or hang in this normal flow.

## Limitations

- Large-app worker path (`store-worker.elf` fast file worker) not separately
  confirmed; ChihiroStation installed in ~1 s and trace noted
  `store folder: 2 entries of another user; worker could not be started; 2
  left` before elevation (leftover debug/settings probe files owned by another
  uid from the earlier sandboxed run). A clean install without debug probe
  files should be retested for the worker path.
- Update/uninstall journeys and image (`ffpfsc`) apps not exercised.
- 14.10 untested.
- Debug `settings.txt` (`debug=1`) was created for diagnostics on the test
  console only.
