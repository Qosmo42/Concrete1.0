# RetroArch PS5 v4.7.0-beta-4 — optional Kraken 14.00 folder build

**Optional package.** RetroArch is not required for Kraken, ShadowMountPlus or
Orbit Store. Install it only if you want the bundled RetroArch/libretro setup.

**Release asset:** [`PS5_RetroArch-v4.7.0-beta-4-14.00-libcfix.zip`](https://github.com/MotoSquid/PS5-Kraken-Jailbreak/releases/download/v1.1.0/PS5_RetroArch-v4.7.0-beta-4-14.00-libcfix.zip)

- Size: `1,549,823,020` bytes
- SHA-256: `224559828611288fdbadd677cf0a751e753aceebe72dc18436a3c993f3c96359`
  (also in `PS5_RetroArch-v4.7.0-beta-4-14.00-libcfix.zip.sha256`)

> **Terminology:** this is **not** rebuilt from RetroArch source. It is the
> upstream PS5 RetroArch v4.7.0-beta-4 folder release with our `libc.prx`
> canonical-NID-hash repair and deployment config added. `eboot.bin` is
> unchanged from upstream.

## Provenance

| Component | Details |
|---|---|
| Upstream release | [`mihawk-99/PS5_RetroArch`](https://github.com/mihawk-99/PS5_RetroArch) `v4.7.0-beta-4` (build `9ae18f683664b1678b9cc0d567121061bc26eb18741c01e7c891b8432c247000`) |
| Upstream zip | `PS5_RetroArch-v4.7.0-beta-4.zip`, `1,558,895,879` bytes, SHA-256 `31510fb32b1e0b2b3c41d1232f5730ec9d8e4c248c7d6b5a63adddd5f880a455` |
| `PPSA99169/eboot.bin` | unchanged, SHA-256 `22e1814e6f876f2c1e2312ef623b7811f8062a1ed910128188757cda5ed9cc41` (`41,182,835` bytes) |
| Upstream `sce_module/libc.prx` | `1,284,674` bytes, SHA-256 `e6ff45d16adf687855cc3b33b0c8a4132b6504360b221e0a34c7e99fb3ba0036` |
| Repaired `sce_module/libc.prx` | `1,284,674` bytes, SHA-256 `f8ef6543bed7bad256e10577e027d35ea2e059bb4a4d1bd90c9395115e298536` |
| Upstream libc bug | SysV `DT_HASH` was built from raw `NID#D#A` names; PS5 libkernel resolves canonical names like `bzQExy189ZI#libc#libc` (`NID#<library_name>#<module_name>`). |
| Local repair | Rebuilt the libc SysV hash chains with canonical names at FSELF offset `0x10efb0 + 0x253a0`; verified all `2,566` exports and `102` imports resolve. Standalone copy: `artifacts/retroarch/libc.prx`. |
| Added config | `PPSA99169/config/frontend.cfg` (`frontend_start = "retroarch"`, 29 bytes) and root-level `dev.conf` (Lapy: `DEV_SERVER=127.0.0.1` / `DEV_PORT=8080`, 35 bytes). |
| Folder helper | `artifacts/retroarch/mount-retro.elf` (SHA-256 `b0b923e37ab124f8a5cbb9f6c4bf3136cb957cf929eb35b257bbbd969c2cc37c`), source in `mount-retro.c`. |

`libc.prx` is the only modified executable in the archive. All other files
(RetroArch, cores, WebUI, Lapy, assets, licences) are upstream v4.7.0-beta-4.

## Install on Kraken 14.00

Tested with Kraken/Inkjet, **kstuff-ng no-TF P3** and **AniketosHEN 2.1** on
retail PS5 14.00 (after a factory reset/reinstall).

1. Jailbreak, then press **Load HEN**. The current `host.py` automatically
   sends the P3 kstuff artifact
   (`artifacts/kstuff/kstuff-ng-14.00-notf-fpkgp2-p3.elf`) to TCP `9021` first
   (pass `--no-kstuff` and send it manually if using a custom flow).
2. Extract the release ZIP so these exist:
   - `/data/homebrew/PPSA99169/...`
   - `/data/homebrew/dev.conf`

   The ZIP root contains `PPSA99169/` and `dev.conf`. If using the HEN Files
   API, upload the ZIP and unzip it into `/data/homebrew`.
3. Ensure executables/read access are writable by ShellUI/process spawn:

   ```sh
   chmod -R 777 /data/homebrew/PPSA99169
   ```

   (Modes in the ZIP are already `0777`, but some PS5 unzip paths lose them.)
4. Install **ShadowMountPlus 1.7beta13 for 14.00**
   [`artifacts/shadowmountplus/shadowmountplus.elf`](../shadowmountplus/README.md)
   and set it to autostart in HEN Payload Manager (delay `3 s`). Keep
   `/data/shadowmount/config.ini` with `app_install_all=1` for the initial dump
   registration, then let ShadowMountPlus register and launch `PPSA99169`.
   Turn the old `mount-retro.elf` autostart **off**; ShadowMountPlus now mounts
   `/data/homebrew/PPSA99169` onto `/system_ex/app/PPSA99169` on demand through
   the ShellCore launch hooks and releases it after exit. The updated
   AniketosHEN 2.1 bootstrapper is required so `/system_tmp` has free blocks
   for ShadowMountPlus's socket.
5. Launch **RetroArch** from Home or via HEN
   `POST /api/v1/apps/PPSA99169/launch`.

`artifacts/retroarch/mount-retro.elf` is still included as a manual fallback
(logs `/data/mount-retro.log`); if used, install it as a HEN payload with
autostart delay `3 s` instead of ShadowMountPlus.

## Verification

- Fresh retail PS5 **14.00**, P3 kstuff + AniketosHEN (originally 0.04w;
  launch/close/relaunch re-verified with the AniketosHEN 2.1 14.00 port).
- Deployed `sce_module/libc.prx` verified as `f8ef6543…`; `eboot.bin` matches
  upstream `22e1814e…`.
- RetroArch 1.22.2 ran the Vulkan/RADV XMB on `PlayStation 5 GPU (RADV NAVI21)`
  at 3840x2160, ~**119–125 fps** reported by HEN; WebUI answered on port
  `6769` and bundled Lapy elevation worked (`root_layout_retry` → `stage=complete error=0`).
- **Core loading verified with the updated P3 artifact:** no-TF kstuff now
  widens `max_protection` for `SYS_mprotect`, fixing RetroArch's RW→RX core
  protection (`errno 13`). On retail 14.00, NES `fceumm`, SNES `snes9x`, GB/GBA
  `mgba`, Genesis `genesis_plus_gx`, NDS `melondsds` + `desmume` (with NDS BIOS
  in `/app0/system/melonDS DS/`) and N64 `mupen64plus_next` all loaded and
  rendered real game frames. Tests were game-mode launches with `--max-frames`
  and screenshots; manual pad play and other cores are untested.
- No games, BIOS, console firmware or keys are bundled.

## Caveats

- **14.10 untested.**
- Requires P3 kstuff for fake-SELF launch. Use the updated Kraken
  AniketosHEN 2.1 bootstrapper (its `/system_tmp` space fix lets
  ShadowMountPlus 1.7beta13 bind its socket) plus
  `artifacts/shadowmountplus/shadowmountplus.elf`. ShadowMountPlus 1.7beta11
  lacks 14.00 ShellCore launch hooks and releases its runtime mount after
  scans; `mount-retro.elf` remains available only as a fallback helper.
- **fPKG repacks are not the working path yet:** `RetroArch-alembic.pkg`
  reached eboot execution but exited because `/app0` is read-only; the pkgkit
  fPKG failed NAPS `validate_layout`/`APR_BUILD_G6METADATA`. Use the folder ZIP
  above.
- Non-commercial licences apply to some bundled cores/themes; see
  `PPSA99169/LEGAL.txt` and `PPSA99169/licenses/README.txt` inside the archive.

## Credits / licences

- **Mihawk** — [PS5_RetroArch](https://github.com/mihawk-99/PS5_RetroArch)
  port, `libc.prx` shim, Lapy and bundled build scripts
  (GPL-3.0-or-later, © 2026 Mihawk).
- **RetroArch / libretro and core authors** — upstream RetroArch and bundled
  cores/assets; full notices and source revisions are in
  `PPSA99169/licenses/README.txt`.
- **Kraken** — RetroArch deployment, libc canonical-hash repair, folder mount
  helper and 14.00 validation.
