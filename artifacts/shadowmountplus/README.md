# ShadowMountPlus 1.7beta13 — PS5 14.00 support

Kraken ships a locally built **ShadowMountPlus 1.7beta13** ELF with the
upstream 14.00 SceShellCore hook profile plus a retail-kit fallback.

| File | Bytes | SHA-256 |
|---|---:|---|
| `shadowmountplus.elf` | 3,610,368 | `c86272e42c3a8f1e4f2017bd17fea3b6dc7c446e856afb3a4e4a76d31924f9cd` |

Base: upstream [`drakmor/ShadowMountPlus`](https://github.com/drakmor/ShadowMountPlus)
tag **1.7beta13** (commit `0de93f6727653a5e4f5946d3dd4777348e8b229e`,
released 2026-12-22), which includes commit `575794f` (“Add ShellCore support
for retail firmware 14.00-14.42”). Upstream release ELF SHA-256:
`726728b27aa1954e6bc1bf5a7559da0c5c7981abc890cb517c219700ceab37cb` (3,643,120 B).

## Local change

`shadowmountplus-14.00-retail-fallback.patch` adds a fallback in
`sm_shellcore_offsets_for_firmware()`: when the console reports a kit with no
profile for the current firmware, use the matching **retail** profile.

On our retail PS5 14.00 (`0x14000039`), `sceKernelIsGenuineCEX()` returns `0`
and `sceKernelIsGenuineTestKit()` returns `1`, with no
`/system/priv/lib/libSceDeci5Ttyp.sprx` present, so upstream 1.7beta13 reports
`no offsets for kit=TestKit firmware=0x14000039` and installs no hooks. Live
SceShellCore memory was verified to match the upstream retail 14.00 offsets
exactly (`launchApp` `0x68ad10`, spawn call `0x6d8477 -> 0x197e1b0`,
`AppInstallTitleDirMain` `0x31cf30`, `AppInstallAll` `0x31a1a0`, bridge cave
`0x19844b0`).

## Requirement: free `/system_tmp` blocks

ShadowMountPlus 1.7beta13 creates `/system_tmp/shadowmount.sock`. The PS5
`/system_tmp` tmpfs is only `16 × 16 KiB` blocks and HEN previously filled it
completely, causing `bind()` to fail with `ENOSPC`. The updated Kraken
AniketosHEN 2.1 bootstrapper moves HEN's regular scratch files (`fps_sample`,
`sandbox_mounts.txt`, `shellui_gchandles.txt`) to
`/user/data/AniketosHEN_2.0`, leaving free `/system_tmp` blocks. Use both
updated artifacts together.

## Install on Kraken 14.00

1. Update to the current Kraken AniketosHEN 2.1 bootstrapper
   (`artifacts/aniketoshen-1400/bootstrapper.elf` or `.lzma`).
2. Upload `shadowmountplus.elf` in HEN Payload Manager (or
   `POST /api/v1/payloads` with `X-Filename: shadowmountplus.elf`).
3. In Payload Manager set `shadowmountplus.elf` to **autostart** (delay `3 s`
   is fine). Turn **mount-retro.elf autostart off** — ShadowMountPlus now
   mounts the folder title on demand through the SceShellCore hooks.
4. Keep `/data/shadowmount/config.ini` with `app_install_all=1` for folder
   registrations (1.7 migrates the config to v2 automatically and backs up
   the old file). Global fakelib (`global_fakelib=1`,
   `/data/shadowmount/fakelib`) and emulator overrides
   (`update_emulators=1`, `/data/shadowmount/emus`) are enabled by default in
   this build; see `artifacts/orbit-store/global-fakelib/README.md`.
5. On cold boot: Jailbreak → Load HEN → back out to Home. HEN starts,
   ShadowMountPlus autostarts, and RetroArch (`PPSA99169`) or Orbit Store
   (`PPSA99177.ffpkg`) launches from Home or `POST /api/v1/apps/<TITLE>/launch`
   with no manual nullfs helper. Keep `mount-retro.elf` autostart off.

`mount-retro.elf` remains included in `artifacts/retroarch/` as a fallback.

## Verified on retail PS5 14.00 (2026-12-22/23)

- Cold boot → Kraken/Inkjet **Jailbreak** → **Load HEN** (new bootstrapper,
  P3 kstuff auto-sent).
- `/system_tmp/shadowmount.sock` created; `debug.log` shows
  `resolved kit=Retail fw=14.00` and
  `hooks installed: fw=14.00 ... launch=1 sandbox=1 install=1`.
- `PPSA99169` launch via HEN returned `202`; log shows `launch mount ready`,
  `sandbox ready handled`, `GAME started`; HEN console reported ~119–125 fps;
  RetroArch WebUI `:6769` `/api/status` and `/api/cores` answered `200`.
- Close released runtime layers and unmounted `/system_ex/app/PPSA99169`;
  relaunch and second close worked cleanly with HEN services healthy.
- Image-backed launch verified with Orbit Store `PPSA99177.ffpkg`: mounted via
  LVD/UFS, nullfs-mounted to `/system_ex/app/PPSA99177`, rendered the Orbit UI,
  and unmounted cleanly on close. Folder-game downloads were registered and
  launched (`PPSA14735` Alisa, `PPSA12408` Ascendshaft, `PPSA20274` Everlune)
  using the global fakelib. Fresh clean-app-DB registration should be retested
  once the automated first-run package installer is added.
- Tested only on 14.00 retail. No test of 14.10.
