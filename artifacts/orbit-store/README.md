# Orbit Store 1.9.7 — PS5 14.00 service patch + app image

Kraken ships the Orbit Store **1.9.7** service and native TV app image, with a
small local patch so the service runs on retail PS5 14.00 and extracted
folder games/images are created with `0777` permissions.

| File | Bytes | SHA-256 |
|---|---:|---|
| `orbit-store.elf` (patched service) | 60,174,944 | `37fd4bb57816d7e92665aa9bf0c67a6639012332be44b05c4810e4ae4b54ee07` |
| `PPSA99177.ffpkg` (native TV app image) | 218,824,704 | `71424fb71b112912292aad7b5d230d9197258e421fa1bb2aa17b1051a020b4c1` |

Upstream service `orbit_store.elf` (unpatched) SHA-256:
`4e62fd3f7ab9f81686b22d0f641048ea8a044206fa6a00dc1c87ad7a2ad97f99`.
`PPSA99177.ffpkg` is unmodified upstream Orbit Store 1.9.7 (native app 1.13.7).
Both `orbit-store.elf` and `PPSA99177.ffpkg` are published as release assets
with `.sha256` files; this repo includes the patch scripts, stubs, checksums,
README and global fakelib copies.

## What we changed to make it work on 14.00

1. **14.00 service runtime support**
   ([`patch_orbit_store_1400.py`](patch_orbit_store_1400.py) /
   [`patch_orbit_store_1400_perms.py`](patch_orbit_store_1400_perms.py)):
   the service embeds an older PS5 Payload SDK runtime whose `__kernel_init`
   firmware switch stops at `0x13600000`. On PS5 14.00 (`0x14000000`) it
   returned unsupported firmware and died with `SIGILL` before `main()`.
   The 13.60 error branch at VA `0x6eb8b5` is redirected to a small stub at
   VA `0x6f2a00` (`stub1400.bin`) that accepts `0x14000000` and installs the
   published 14.00 kernel offsets:

   | Global | Value |
   | --- | --- |
   | `TEXT_BASE` | `DATA_BASE - 0xce0000` |
   | `ALLPROC` | `DATA_BASE + 0x28d9ea0` |
   | `SECURITY_FLAGS` | `DATA_BASE + 0xda4064` |
   | `ROOTVNODE` | `DATA_BASE + 0x315b510` |
   | `BUS_DATA_DEVICES` | `DATA_BASE + 0x20a8878` |
   | `VMSPACE_P_ROOT` / `VM_PMAP` | `0x1d0` / `0x2e8` (common path) |

   The first `PT_LOAD` size is extended from `0x6f29e5` to `0x6f2a80` so the
   HEN ELF loader maps the stub gap. Other firmware values keep the original
   error path.

2. **Automatic `0777` extraction/copy permissions:**
   upstream Orbit hardcodes extractor `mkdirat(..., 0755)` and
   `openat(..., 0644)` in `backend/extract.c` and `files.c` (`copy_tree`).
   Extracted games were therefore `0755`/`0644` and PS5 launch failed with
   `CE-107750-0`. The same patch changes the 10 creation-mode immediates to
   `0777` (five directory sites, three file sites and two `copy_tree` sites).

   **Do not add an early `umask(0)` call to the stub.** HEN payloads already
   run with umask `0000` (verified with `diag_umask.elf`); the variant
   `stub1400_perms.*` with an early `umask(0)` produced a service that hung
   before `main()` (no port `34177`).

3. **Global ShadowMountPlus fakelib dependencies:** the patched Orbit
   extractor/installer is paired with a shared fakelib so extracted folder
   games and images have consistent emulator/dependency libraries:
   - `/data/shadowmount/fakelib/`:
     `libSceAmpr.sprx` (ampr_emu 0.4.2.1, `423,350` B,
     `69e6c4d5e4f5fb83c9e01815db5861c4c75734acbf4595cafa50d4c218116d1a`),
     `libScePlayGo.sprx` (pgo_stub 0.6, `18,150` B,
     `f5fdb0ed6cc7413e6dcac79a62e0efd8cfbae04cca0bf932e7a741aed850d213`),
     `libSceAppContent.sprx` (`32,982` B,
     `53e485e22970c693ab70c05bd78b8f627442ed41ca9a49692b38615046494a6b`),
     `libSceGameUpdate.sprx` (`9,126` B,
     `1e31ddbe4809b7c5ec117e9b7e1227befe757c31d1f5f73e6c7d5a3d2d238973`) and
     `libSceNpEntitlementAccess.sprx` (`43,286` B,
     `3f1826f20e174ff0f7aaa8d7f3f7e386dfcca1136c9e4c0e72a49e041c0b1488`)
     from ampr_emu 0.4.2.1, pgo_stub 0.6 and dlc_emu 0.3 nolog.
   - `/data/shadowmount/emus/`: the same latest `libSceAmpr.sprx` and
     `libScePlayGo.sprx` so SMP (`update_emulators=1`) overrides older copies
     bundled inside games.
   - Copies and hashes: [`global-fakelib/`](global-fakelib/README.md).
     This fixed Ascendshaft (`PPSA12408`, Unity) crashing with
     `CE-108264-1` / `0xa0020318`; Everlune (`PPSA20274`) then launched and
     ran cleanly with the global fakelib.

4. **Recommended download settings:** `downloadConnections=1`,
   `concurrentDownloads=1`, `downloadRetries=10` to avoid Vikingfile S3
   `SlowDown` 503 bursts. These are Orbit app settings, not baked into the ELF.

## Install on Kraken 14.00

1. Load the patched service as a HEN payload named `orbit-store.elf` and
   **enable autostart** (delay `0`, priority `989` in the tested setup):
   ```text
   HEN Web UI → Payloads → Upload orbit-store.elf → Autostart on
   ```
   or POST it to `/api/v1/payloads` with `X-Filename: orbit-store.elf` and
   patch `{"autostart":true,"priority":989,"delay":0}`.
2. Copy the native app image to the internal homebrew folder:
   `/data/homebrew/PPSA99177.ffpkg` (`0644`, `chmod 777` is also fine).
   ShadowMountPlus scans `/data/homebrew` with `app_install_all=1`, registers
   `Orbit Store`, and mounts the image on demand when launched.
3. Copy the global fakelib files to `/data/shadowmount/fakelib/` and
   `/data/shadowmount/emus/` (`0777`), and keep
   `/data/shadowmount/config.ini` with `app_install_all=1` (global fakelib and
   emulator updates default to enabled in SMP 1.7beta13).
4. Restart Orbit after replacing the service, or reboot and press
   **Load HEN**: SMP and Orbit autostart, and Orbit Store/RetroArch appear on
   the Home screen. Orbit Store is launched on demand; the service does not
   need to be opened manually.
5. Optional first-run setup inside Orbit: choose your sources in
   **App settings → Sources & accounts**; if you use Vikingfile, sign in or
   save a `PHPSESSID` pass for direct links.

## Verified on retail PS5 14.00 (2026-12-22/23)

- Service creates `/data/orbit-store`, listens on TCP `34177`; `/api/v1/system`
  returns `200`, `version: 1.9.7`, `firmware: 14.00`.
- Image-backed Orbit Store (`PPSA99177`) mounted via ShadowMountPlus LVD/UFS
  (`/mnt/shadowmnt/PPSA99177_…` → nullfs `/system_ex/app/PPSA99177`), rendered
  the Orbit UI, and unmounted cleanly on close.
- Extraction test (`unpack`) produced `0777` (`511`) for all files and
  directories; Alisa (`PPSA14735`), Ascendshaft (`PPSA12408`) and Everlune
  (`PPSA20274`) downloaded, extracted, were registered by SMP and launched.
- Unmodified app image hash matches upstream Orbit Store 1.9.7.

## Notes and caveats

- **PS5 14.00 only for this service patch.** 14.10 has not been tested for
  this patched Orbit service or the companion libs.
- **Vikingfile browser toast:** when the Orbit native TV app opens the
  Vikingfile download page in the PS5 system browser dialog, the PS5 may show
  its own automatic **“Can’t use this feature”** toast even without input.
  It is a PS5 system WebBrowserDialog toast, not an Orbit failure; leave the
  page open and wait — Orbit still captures the link and adds the download.
  AkiraBox queued cleanly without this toast in testing. Signing in to
  Vikingfile can let Orbit resolve direct links and skip the browser page.
- **Credits / licence:** Orbit Store by
  [`saawant12/orbit-store-ps5`](https://github.com/saawant12/orbit-store-ps5),
  GPL-3.0-or-later. Global libraries: **drakmor** (`ampr_emu`, `pgo_stub`,
  `dlc_emu`). Full evidence:
  `Research/evidence/2026-12-22-orbit-store-1400/README.md` in the FORGE
  workspace.
