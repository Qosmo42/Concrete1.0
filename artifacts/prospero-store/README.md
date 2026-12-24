# ProsperoStore v1.000.123 (PS5 14.00 port)

**Native PS5 homebrew app store** (`PPSA99000`), installer/browser for the
community catalog at [prosperostore.net](https://prosperostore.net)
(300+ PS5 homebrew apps/games/tools/emulators). GPL-3.0. This is the
closest "Orbit Store, but for all PS5 homebrew" app.

## Artifact

- **Release asset:** [`PPSA99000-01.000.123-14.00-libcfix.zip`](https://github.com/MotoSquid/PS5-Kraken-Jailbreak/releases/download/v1.1.0/PPSA99000-01.000.123-14.00-libcfix.zip)
- **Size:** `32,449,258` bytes
- **SHA-256:** `08693350f30c9ef3bc8f52e70029e5ffb62685ddbbec84349ce8348d9500016f`
  (also in `PPSA99000-01.000.123-14.00-libcfix.zip.sha256`)
- **Upstream:** [`darkxex/ProsperoStore`](https://github.com/darkxex/ProsperoStore)
  tag `v1.000.123`, commit `10eeb0d6be37518d2f1e9386ffb3cdd4e7adae9f`
  (release 2026-12-20)
- Upstream release ZIP: `PPSA99000.zip` — `32,017,619` bytes, SHA-256
  `a7e5818ef1ef85cc540d8550c8091bb1a89038cccaa24c85b02ba739f9f1500c`
- **Only file changed:** `PPSA99000/sce_module/libc.prx` replaced with Kraken's
  canonical-NID-hash-fixed clean-room libc
  (`e6ff45d1…` → `f8ef6543bed7bad256e10577e027d35ea2e059bb4a4d1bd90c9395115e298536`,
  same bytes as `artifacts/retroarch/libc.prx`). Every other file is upstream.
  ZIP entries are stored with `0777` modes for folder deployment.

## Required Kraken / AniketosHEN configuration

1. **ShadowMountPlus 1.7beta13** (or newer) running, with `install_all=1` so
   `/data/homebrew/PPSA99000` is registered and mounted on launch.
2. **Payload loader on TCP `9021`** (Kraken `elfldr`/`socksrv`; HEN/Onion loader
   is fine).
3. **AniketosHEN 2.1 app-jailbreak allowlist:** add `PPSA99000` (and
   `PPSA92000` for RecompStore) to `[app_jailbreak] exact_title_ids` in
   `/data/AniketosHEN_2.0/config.ini`:
   ```ini
   exact_title_ids=ITEM00001,NPXS39041,PKGI13337,PKGI12345,TOOL00001,PPSA99000,PPSA92000
   ```
   Then wait a few seconds for HEN's daemon to reload config (`config.ini`
   mtime watch), or restart HEN.
   **Why:** ShadowMountPlus mounts `/data` into the app sandbox with files
   writable/readable but directory listing `opendir`/`lstat` returns `EPERM`.
   ProsperoStore tries to leave the sandbox by writing a PID request to
   `/download0/etahen_jailbreak` and `/download0/onionhen_jailbreak`.
   AniketosHEN only watches request files for whitelisted title IDs; without
   `PPSA99000` it ignores the request, and the store falls back to its bundled
   Lapy helper (which has not been validated on 14.00 and was observed hanging
   before the first frame). With the allowlist entry HEN grants the request and
   the store gets normal `/data` access.
4. **Console clock:** set correct date/time; the store uses HTTPS to fetch its
   signed catalog and downloads.

## Install on Kraken 14.00

1. Load kstuff P3 + AniketosHEN 2.1 + ShadowMountPlus (as usual).
2. Unzip `PPSA99000-01.000.123-14.00-libcfix.zip` so
   `/data/homebrew/PPSA99000/eboot.bin` exists.
3. Ensure `0777` permissions on the folder (FTP upload with ftpsrv creates
   `0777`; HEN upload/unzip may leave `0644`, so `chmod -R 777` if needed).
4. Wait for ShadowMountPlus to register `ProsperoStore`; launch from Home or
   `POST /api/v1/apps/PPSA99000/launch` via HEN (`X-AK: 1` header).
5. If you want debug diagnostics, create
   `/data/prosperostore/settings.txt` containing `debug=1`; the store writes
   `/data/prosperostore/debug-trace.txt`.

## Verification status on retail PS5 14.00 — VERIFIED

See [`VERIFICATION.md`](VERIFICATION.md) for details and evidence.

- Upstream package with fixed libc registered via ShadowMountPlus as
  `PPSA99000` and launched from Home via the real app tile.
- After adding `PPSA99000` to the HEN `[app_jailbreak] exact_title_ids`
  allowlist, elevation succeeds via HEN: debug trace shows
  `elevation (Lapy): status 0 via hen after 1258 ms`, process `uid 0 gid 0`,
  `/data listed, 64 entries`, and successful HTTPS catalog fetch.
- **Catalog verified:** 315 apps, signed catalog verified online, icons
  loaded; Discover/Apps/Games/Tools/Installed/Updates UI rendered.
- **Download + install verified:** installed **ChihiroStation**
  (`PPSA98662`, 27 MB ZIP) to `/data/homebrew/PPSA98662` (eboot 43,941,223 B,
  7 top-level entries/assets, all `0777`); ShadowMountPlus registered it
  (`dump`) and the Home tile appeared.
- **Launch verified:** launched ChihiroStation from the Home tile; first-run
  Language setup screen rendered at ~119–125 fps; closed cleanly via HEN API.
- **Not yet verified:** ProsperoStore's bundled `store-worker.elf` fast path
  for very large apps, updates/uninstall journeys, image (`ffpfsc`) apps,
  14.10.
- Debug setting from the test remains in `/data/prosperostore/settings.txt`
  (`debug=1`) on this console only; clean installs do not need it.

## Caveats

- The bundled `lapy.elf` helper has not been proven on 14.00; use HEN app
  jailbreak (allowlist above) as the primary elevation path.
- ProsperoStore uses its own clean-room `libc.prx`; the canonical hash repair
  is required (same bug as RetroArch).
- 14.10 untested.
- No Sony SDK/game files bundled; licenses/notices are inside the ZIP.
- Alpha warning: back up user data first.

## Credits

- **BlackBearReloaded / darkxex** and contributors — ProsperoStore
  (GPL-3.0), `ps5-native-app-boilerplate`/runtime shim and Lapy helper.
- **mpereiraesaa** — PS5-Lapy-JB-Daemon (bundled helper lineage).
- **drakmor** — ShadowMountPlus.
- **ps5-payload-dev / John Törnblom** — PS5 Payload SDK and elfldr.
- **Kraken** — canonical-NID `libc.prx` repair, 14.00 folder deployment and
  AniketosHEN app-jailbreak allowlist notes.
