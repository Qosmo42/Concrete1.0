# PS5 14.00 kstuff-ng no-TF verification evidence

Console: retail PS5 `CFI-7119 B01X`, firmware `14.00`, kernel build
`r229834/releases/14.00 Sep  9 2026 02:16:38`.

## Current payload — P3 mprotect build (2026-12-22)

- File: `artifacts/kstuff/kstuff-ng-14.00-notf-fpkgp2-p3.elf` — 2,073,600
  bytes; SHA-256
  `86ef057dfb1bbd787b0c8e8e9d388bb48a9a5ed6f142172c64031a5ba8cdd0d5`.
- Built from `mja00/kstuff-ng` branch `feat/14.00-no-tf` at
  `8823d2308273b7bfbac85cbf9fc6e7c2935ded5a` (includes `bcf43ccd1191b6a1841dfafe354d769df3363785`
  and `1b4e0d927f`), with `KSTUFF_KELF_NO_TF=1 FPKG_FW_14_PLUS=1
  KSTUFF_FPKG_P2=1 KSTUFF_FSELF_P3=1 KSTUFF_FSELF_P3_NOXO=1 KSTUFF_KLOGK=1`,
  plus the local changes in
  `artifacts/kstuff/kstuff-ng-p3-local-changes-8823-mprotect.patch`:
  `-fuse-ld=lld --image-base=0` + `secflags_compat.c` SDK shim, and the no-TF
  `SYS_mprotect` `vm_map` `max_protection` widening hook.
- Deployed raw over TCP `9021` and via host auto-send before AniketosHEN. It
  printed `Welcome To Kstuff NG 1.05`, `PlayStation 5 FW: 14.00 (Retail)`,
  patched `SceShellUI`, and reported `FPKG patch installed successfully (1/0).`
- **No-TF mprotect/core-loading fix (new in this build):**
  - Typical failure before this fix: RetroArch logged
    `[ERROR] [Core] Failed to open libretro core` and
    `core segment protection flags=5 failed errno=13`; `ps5_exec_protect()` in
    PS5 Payload SDK calls `sceKernelMprotect(RW→RX)` on direct memory.
  - Direct-memory diagnostic `diag_dmprot.elf` previously returned
    `mprotect_rx=0x8002000d` (EACCES, errno 13); on this build it returns
    `mprotect_rx=0`, `mprotect_rw=0`, `mprotect_rwx=0`.
  - RetroArch v4.7.0-beta-4 (bundle `9ae18f68…`) then loaded libretro cores
    through `/app0/cores/` and rendered real game frames with `rarch_main
    returned = 0` and clean exit for:
    - NES `fceumm_libretro.so` + `content/nes/2048.nes` (240 frames)
    - SNES `snes9x_libretro.so` + `content/snes/spaceinvaders.sfc` (240 frames)
    - GB `mgba_libretro.so` + `content/gb/alleyway.gb` (240 frames)
    - GBA `mgba_libretro.so` + `content/gba/qwak.gba` (240 frames)
    - Genesis `genesis_plus_gx_libretro.so` + `content/genesis/frogger.md`
      (900 frames; 240 frames still black)
    - NDS `melondsds_libretro.so` + `content/nds/mariokartds.nds` (600 frames;
      copied `bios7.bin`/`bios9.bin`/`firmware.bin` to
      `/data/homebrew/PPSA99169/system/melonDS DS/`, removing BIOS errors)
    - NDS `desmume_libretro.so` + `content/nds/mariokartds.nds` (600 frames)
    - N64 `mupen64plus_next_libretro.so` + `content/n64/drmario64.n64`
      (600 frames)
  - Screenshots/logs/traces were captured for each run under
    `Research/evidence/2026-12-22-retroarch-cores/` in the engine workspace.
    Tests used RetroArch `--max-frames` game-mode auto-launch and screenshots,
    not manual pad play or interactive XMB core selection.
- **Fake-SELF P3 evidence retained:** the previous P3 build `705e6cfe…`
  launched custom fake-SELF package `HomebrewTest2vo3.pkg` (603,811 B,
  SHA-256 `46342e3d2977c713c30e11bf1900515c485bdf70bc59aa0901b586b7d2b70d1b`)
  through P2 mount/verify and P3 fake-SELF eboot/libc emulation to
  `Big App started pid=151 appid=57368 tid=PPSA99098`. The current artifact
  keeps the same P3 hooks and adds the mprotect hook. Earlier P2 `ceb9959`
  evidence includes 35/35 SceShellCore patch-entry verification below.
- Scope: **retail 14.00 only**; 14.10 remains untested. Itemzflow/legacy PS4
  fPKG mounting uses a separate experimental build, not this clean artifact.
  HEN's ShellUI/Toolbox bridge may be offline on some boots (`shellui:false,
  toolbox:false`), which is separate from the kstuff core-loading fix.

## Historical P2 evidence — TLG `ceb9959` build (2026-12-21)

The sections below document the earlier P2 artifact
`artifacts/kstuff/kstuff-ng-14.10-notf-fpkgp2.elf` (SHA-256
`08a2591cfd2608186508646c9c4d0b3a38d36d8554cb71a3e0887d2cced42e04`). Its
fake-SELF launch limitation is superseded by the P3 result above.

## Tested payload (historical)

- File: `artifacts/kstuff/kstuff-ng-14.10-notf-fpkgp2.elf`, an unmodified copy
  of the artifact from `thelogicalgate/PS5-TLG-Jailbreak`, built from
  `mja00/kstuff-ng` branch `feat/14.00-no-tf` commit `ceb9959` with
  `KSTUFF_KELF_NO_TF=1 FPKG_FW_14_PLUS=1 KSTUFF_FPKG_P2=1`.
- SHA-256: `08a2591cfd2608186508646c9c4d0b3a38d36d8554cb71a3e0887d2cced42e04`.

## Evidence 1 — kstuff deployment stdout (2026-12-21)

Deployed raw over TCP `9021` to a clean probe-only boot (HEN not running yet):

```
Welcome To Kstuff NG 1.05
PlayStation 5 FW: 14.00 (Retail)
By EchoStretch, Drakmor, Pharaoh2k, ArkSama and Fuuko
Patching shellui instance (pid 60)...
Successfully patched SceShellUI (pid 60)
Installing FPKG patch. Please wait...
FPKG patch installed successfully (1/0).
```

The payload stayed resident (TCP 9021 remained open); console stayed alive
(ping OK). `(1/0)` is kstuff-ng's bootstrap cycle/lane `(cycle=1, lane=0)`,
not a P2 counter.

## Evidence 2 — HEN loaded on top and stable

The current safe-mode AniketosHEN bootstrapper (`cebaa622...`, 46,504,920
bytes) was sent over TCP 9021 immediately after kstuff-ng; boot completed in
~8.7 s:

- TCP `9021`, `5055`, `9048` all open.
- `/api/v1/health`: `AniketosHEN 0.04w`, `shellui: true`.
- `/api/v1/console`: `firmware 14.00`, `services: {daemon:true, kstuff:true,
  toolbox:true}`, uptime 781 s, CPU 37 C / SoC 35 C, shell FPS 59.88.

HEN boot log note (expected with our safe-mode bootstrapper):
`kstuff not loaded: firmware 14.00 is newer than the built-in kstuff supports
(up to 13.60)` — the bootstrapper deliberately skips its embedded kstuff;
kstuff-ng no-TF was loaded separately as above.

## Evidence 3 — live ShellCore patch bytes verified (35/35)

A small diagnostic payload resolved SceShellCore with `find_proc` +
`kernel_dynlib_mapbase_addr(pid, 0)` and read every patch entry from the
14.00 retail table via `kernel_proc_copyout()`:

```
ShellCore pid=59 base=0x4d890000
OK +0xd54053 len=3 rc=0 got=52ebdc want=52ebdc
OK +0xd54032 len=7 rc=0 got=e819f8ffff58c3 want=e819f8ffff58c3
OK +0xd53836 len=5 rc=0 got=e906000000 want=e906000000
OK +0xd53841 len=10 rc=0 got=31c050e80700000058c3 want=31c050e80700000058c3
OK +0x7d502a len=2 rc=0 got=eb04 want=eb04
OK +0x36eca1 len=2 rc=0 got=eb04 want=eb04
OK +0x36f071 len=2 rc=0 got=eb04 want=eb04
OK +0x7f9063 len=1 rc=0 got=eb want=eb
OK +0x7de895 len=2 rc=0 got=90e9 want=90e9
OK +0x7f980f len=1 rc=0 got=eb want=eb
OK +0x7fbab2 len=4 rc=0 got=9e010000 want=9e010000
OK +0x251f31 len=14 rc=0 got=e87aeb680031c9ffc1e9c4feffff want=e87aeb680031c9ffc1e9c4feffff
OK +0x251e03 len=11 rc=0 got=83f8020f43c1e90f090000 want=83f8020f43c1e90f090000
OK +0x252300 len=5 rc=0 got=e92cfcffff want=e92cfcffff
OK +0x81f660 len=1 rc=0 got=c3 want=c3
OK +0x18403b0 len=3 rc=0 got=31c0c3 want=31c0c3
OK +0x18448e0 len=3 rc=0 got=31c0c3 want=31c0c3
OK +0x6995ba len=2 rc=0 got=6690 want=6690
OK +0x820abd len=2 rc=0 got=eb42 want=eb42
OK +0xbf26ba len=1 rc=0 got=eb want=eb
OK +0xbcede3 len=2 rc=0 got=eb03 want=eb03
OK +0x6cb7dd len=1 rc=0 got=eb want=eb
OK +0x6cba72 len=1 rc=0 got=eb want=eb
OK +0x6cbd39 len=1 rc=0 got=eb want=eb
OK +0x366e60 len=2 rc=0 got=90e9 want=90e9
OK +0x366eda len=2 rc=0 got=90e9 want=90e9
OK +0x366fdc len=1 rc=0 got=eb want=eb
OK +0x3670b0 len=1 rc=0 got=eb want=eb
OK +0x3672d1 len=2 rc=0 got=90e9 want=90e9
OK +0x3673e2 len=2 rc=0 got=90e9 want=90e9
OK +0x36789a len=2 rc=0 got=90e9 want=90e9
OK +0x36792d len=2 rc=0 got=90e9 want=90e9
OK +0x7d3388 len=1 rc=0 got=eb want=eb
OK +0x7d70f2 len=1 rc=0 got=eb want=eb
OK +0x7db700 len=4 rc=0 got=4831c0c3 want=4831c0c3
RESULT 35/35 live ShellCore patch entries match (pid=59 base=0x4d890000)
```

The matching offsets include the PS4/PS5 PKG installer patches
(`+0x366fdc`, `+0x3670b0`, `+0x3672d1`, `+0x3673e2`, `+0x36789a`,
`+0x36792d`, `+0x7d3388`, `+0x7d70f2`, `+0x7db700`) and launch/debug patches;
all 35 entries from `shellcore_patches/14_00.h` are live.

## Follow-up findings — later 2026-12-21

### Newer branch build (`feat/14.00-no-tf` HEAD `a63e702`) on retail 14.00

A local build was made from the same upstream branch at its current HEAD
`a63e7024621127333d69ddd2f0e7bcb8fc41ea44` (the eight later fixes beyond the
shipped `ceb9959` artifact) with the same flags
(`KSTUFF_KELF_NO_TF=1 FPKG_FW_14_PLUS=1 KSTUFF_FPKG_P2=1`):

- Local test build: 2,036,800 bytes, SHA-256
  `57bc2b32fc2de1fd61c9ba835de426f321c16ea199e02c11b1bb10cdc66e1083`
  (not shipped as the default artifact yet).
- **Alone (no HEN):** printed the same kstuff banner/patch messages, stayed
  resident, console stayed alive (`PING_OK`), TCP `9021` open, `5055` closed.
- **With AniketosHEN:** HEN booted on top in 6.8 s with ports
  `9021/5055/9048` open (`boot level normal (previous safe)`), **but SceShellUI
  crashed ~6 s after Toolbox injection** (`CE-108262-9`, `shellui:false`).
  The shipped older `ceb9959` artifact booted with HEN and stayed healthy in a
  separate run.
- **fPKG launch:** the newer build gets past the mount stage for a pkgkit-built
  package, but launch still fails `CE-100008-9` (executable load/ENOEXEC);
  HEN API launch returned `0x80020002`.

### fPKG install/launch tests on retail 14.00 (no launch success yet)

Test packages:

- `HomebrewTest.pkg` from `drakmor/LibProsperoPKG` (1,062,161 bytes,
  `PPSA99099`); upload/install through AniketosHEN/ShellUI succeeded
  (`install -> 0x0`) and the app/Home tile appeared.
- `HomebrewTest2.pkg` rebuilt with `ps5-pkgkit` v0.3.0 from the same source
  (`PPSA99098`, `UP9000-PPSA99098_00-PROSPERO00000001`, 603,006 bytes,
  SHA-256 `d80bfd5d9ac7a0a77f86180d2464a7c0a004b5603ac69ed8ed3030dd578fdc5b`);
  uploaded/written to `/data/pkg/HomebrewTest2.pkg` and installed through
  HEN/ShellUI with a Home tile.

Launch results:

- First API launch of `PPSA99099` hit `other_running` because another game
  (`PPSA01325`) was running — not a kstuff failure.
- Bundled `ceb9959` (P2 off): old package launch failed `CE-100096-6`
  (`0x80020060`, EICV); pkgkit package API launch returned `0x80020002`.
- Latest `a63e702` alone (no HEN): old package still `CE-100096-6` (EICV);
  pkgkit package reached mount but launch failed `CE-100008-9`
  (executable load/ENOEXEC).
- Latest `a63e702` + HEN: ShellUI crashed ~6 s after Toolbox injection as above.

Likely cause of launch failure: the no-TF build only hooks `SYS_getppid` (plus
P2 `SYS_nmount`/`SYS_unmount` for ShellCore). Normal kstuff-ng also hooks
`SYS_execve` / `SYS_dynlib_load_prx` / `SYS_get_self_auth_info` and arms the
`fself` debug-register breakpoint hooks to validate fake-signed SELF eboots.
No-TF omits those hooks, so a fake-SELF homebrew eboot fails to execute. This
matches the upstream branch caveat that no-TF intentionally omits the normal
debug-register/crypto hooks.

**Conclusion at this update:** no-TF kstuff is proven for core startup, 35/35
ShellCore patches, and the FPKG install / P2 mount path on 14.00, but
**fake-SELF fPKG launch is not working yet**. “Fully working kstuff” needs this
caveat, a no-TF FSELF implementation, or a retail-signed-eboot package test.

### Independent 14.10 confirmation — EchoStretch/kstuff-ng issue #89

Third-party tester **LNKtwo** independently built `a63e702` (Ubuntu 22.04,
ps5-payload-sdk v0.50, SQLite 3.46.1; 2,030,272 bytes, SHA-256
`c48d6d4201021f191d458f473f7da2de0a035021fa50e1ebfcf22ef17741f7cf`) and
sent it raw over TCP `9021` on a **retail 14.10** console via Kraken
`probe1410` + AniketosHEN 0.04w (issue:
<https://github.com/EchoStretch/kstuff-ng/issues/89>). It printed:

```
Welcome To Kstuff NG 1.05
PlayStation 5 FW: 14.10 (Retail)
Patching shellui instance (pid 58)...
Successfully patched SceShellUI (pid 58)
Installing FPKG patch. Please wait...
FPKG patch installed successfully (1/0).
```

The console stayed healthy (TCP 9021/9048 responsive, no panic/wedge). This is
an independent confirmation that the `a63e702` no-TF FPKG patch installs on
retail 14.10; **14.10 launch/mount was not tested**. The same report notes
separate 14.10 gaps: AniketosHEN daemon/Payload Manager spawning fails silently
for some payloads, folder-based homebrew has no Home tile (ShadowMountPlus /
forwarder layer), and during the session two forced power-cycles were needed
(TCP stack wedged after repeated payload spawns; one exploit-stage freeze before
kstuff was loaded, no Safe Mode), after which immediate Jailbreak attempts hit
not-enough-memory errors. These are not kstuff-confirmed faults, but are useful
14.10 context.

## Caveats / what is not yet proven (updated)

- The shipped artifact remains the older TLG-bundled commit `ceb9959`; branch
  HEAD `a63e702` was built/tested locally (14.00) and independently on 14.10
  (FPKG patch install only). Neither run has yet proven fake-SELF fPKG launch.
- The shipped `ceb9959` artifact was verified on retail **14.00** only; 14.10
  has an independent `a63e702` patch-install report (issue #89) but not a
  verified launch or a test of the shipped `ceb9959` binary.
- No-TF mode omits normal debug-register/crypto hooks; full upstream kstuff
  feature parity is not claimed. Its fPKG launch failure is consistent with
  missing FSELF hooking rather than a proven install/mount fault.
- `services.kstuff=true` alone is a HEN marker, not proof; the live ShellCore
  byte check above is the proof for patch installation.
- Historically this P2 artifact was not auto-loaded; the current `host.py` auto-sends the P3 artifact on Load HEN while Tester/server.py still uses a manual raw TCP `9021` send.
- Safe Mode/user-data-loss alpha warning remains in force.
