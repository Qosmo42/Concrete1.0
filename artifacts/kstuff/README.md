# Experimental kstuff-ng no-TF payload (14.00 / 14.10)

The primary 14.x payload is the **kstuff-ng no-TF P3** build:

- **File:** `kstuff-ng-14.00-notf-fpkgp2-p3.elf`
- **SHA-256:** `86ef057dfb1bbd787b0c8e8e9d388bb48a9a5ed6f142172c64031a5ba8cdd0d5`
- **Size:** 2,073,600 bytes
- **License:** GPL-3.0 (see [`LICENSE`](LICENSE) in this directory)

The previous P2 build is still present as
`kstuff-ng-14.10-notf-fpkgp2.elf` (SHA-256
`08a2591cfd2608186508646c9c4d0b3a38d36d8554cb71a3e0887d2cced42e04`)
for reference; it can install and mount FPKGs but could not launch fake-SELF
eboots without the P3 hooks.

## Provenance and credits

The P3 artifact was built locally from the
[`mja00/kstuff-ng`](https://github.com/mja00/kstuff-ng) branch
`feat/14.00-no-tf` at commit
`8823d2308273b7bfbac85cbf9fc6e7c2935ded5a` (which includes the earlier
`bcf43ccd1191b6a1841dfafe354d769df3363785` and `1b4e0d927f` commits), with
these build flags:

```sh
KSTUFF_KELF_NO_TF=1 \
FPKG_FW_14_PLUS=1 \
KSTUFF_FPKG_P2=1 \
KSTUFF_FSELF_P3=1 \
KSTUFF_FSELF_P3_NOXO=1 \
KSTUFF_KLOGK=1
```

Local changes are recorded in
[`kstuff-ng-p3-local-changes-8823-mprotect.patch`](kstuff-ng-p3-local-changes-8823-mprotect.patch):

- The AArch64 helper link uses `-fuse-ld=lld --image-base=0`.
- A `secflags_compat.c` shim plus prototypes supply `kernel_get_secflags` /
  `kernel_set_secflags` for this SDK build.
- `SYS_mprotect` is added to the no-TF syscall hooks, and
  `handle_no_tf_mprotect_syscall()` widens the current process's `vm_map`
  entry `max_protection` (OR-ing the requested protection) before letting the
  real `mprotect` syscall run. This replaces the unavailable TF hardware-DR
  `mprotect_fix_start` breakpoint for libretro cores.

The source is otherwise from the upstream branch above (GPL-3.0). The older
`kstuff-ng-p3-local-changes.patch` is retained as history for the previous
`705e6cfe…` build.

Credit belongs to:

- **EchoStretch, Drakmor, Pharaoh2k, ArkSama and Fuuko** — kstuff-ng
  (next-generation kstuff, built on sleirsgoevy's original kstuff); upstream:
  <https://github.com/EchoStretch/kstuff-ng>
- **mja00** — the `feat/14.00-no-tf` branch, no-TF startup path, P2 FPKG
  `verifyImage` hook and P3 FSELF hooks:
  <https://github.com/mja00/kstuff-ng/tree/feat/14.00-no-tf>
- **thelogicalgate / PS5-TLG-Jailbreak** — bundling and distributing the
  earlier prebuilt P2 artifact.
- **drakmor / LibProsperoPKG** — `HomebrewTest` test package source.
- **LNKtwo** — independent `a63e702` build and retail 14.10 FPKG patch-install
  report in [EchoStretch/kstuff-ng issue #89](https://github.com/EchoStretch/kstuff-ng/issues/89).

## What is verified (2026-12-22, retail PS5 14.00)

On a retail PS5 `CFI-7119 B01X` on firmware `14.00`:

- The P3 payload prints `Welcome To Kstuff NG 1.05`,
  `PlayStation 5 FW: 14.00 (Retail)`, patches `SceShellUI`, and prints
  `FPKG patch installed successfully (1/0).`
- P3 FSELF hooks stay resident (`P3 segment emulated` / `P3 block emulated` /
  `P3 finalize return` during fake-SELF loading).
- The console stays alive and AniketosHEN boots on top, skipping its
  built-in kstuff via the live-process check (`kstuff already running (mprotect
  or process) -- skip launch`). Originally verified with 0.04w and re-verified
  with the AniketosHEN 2.1 14.00 port (P3 patched `SceShellUI`, HEN reached
  `shellui:true`, RetroArch launch/close/relaunch succeeded).
- **RetroArch/libretro core loading works with this build.** A direct-memory
  probe confirmed `sceKernelMprotect(addr, len, PROT_READ|PROT_EXEC)` now returns
  `0` (previously `0x8002000d` / EACCES / errno 13). RetroArch v4.7.0-beta-4
  then loaded and ran the following cores with real rendered frames and clean
  exits:

  | System | Core | Test content |
  |---|---|---|
  | NES | `fceumm_libretro.so` | `2048.nes` |
  | SNES | `snes9x_libretro.so` | `spaceinvaders.sfc` |
  | Game Boy | `mgba_libretro.so` | `alleyway.gb` |
  | GBA | `mgba_libretro.so` | `qwak.gba` |
  | Genesis | `genesis_plus_gx_libretro.so` | `frogger.md` (900 frames; 240 frames was still black) |
  | Nintendo DS | `melondsds_libretro.so` | `mariokartds.nds` (BIOS in `/app0/system/melonDS DS/`) |
  | Nintendo DS | `desmume_libretro.so` | `mariokartds.nds` |
  | N64 | `mupen64plus_next_libretro.so` | `drmario64.n64` |

  Tests used RetroArch game-mode launch via `/app0/args.txt` with
  `--max-frames` and `--max-frames-ss` screenshots; interactive controller play
  and manual XMB core loading were not exercised.
- **Fake-SELF fPKG evidence retained from the previous P3 build (`705e6cfe…`):**
  the custom `HomebrewTest2vo3.pkg` (603,811 bytes, SHA-256
  `46342e3d2977c713c30e11bf1900515c485bdf70bc59aa0901b586b7d2b70d1b`) reached
  `Big App started pid=151 appid=57368 tid=PPSA99098` through P2 mount/verify
  and P3 fake-SELF eboot/libc loading. The current artifact retains those P3
  hooks and adds the mprotect/core fix. A separate experimental legacy-PS4
  build is needed for Itemzflow `sceFsMountGamePkg` mounts.
- Earlier P2 `ceb9959` evidence includes live verification of **35/35
  SceShellCore patch entries**; see [`VERIFICATION.md`](VERIFICATION.md).

## Loading

**Automatic (current `host.py`):** press **Load HEN**; the host sends this P3
ELF raw to TCP `9021`, waits briefly, then sends the AniketosHEN bootstrapper.
Pass `--no-kstuff` to skip the auto-send.

**Manual / Tester server:** after **Jailbreak** succeeds (TCP `9021` open),
send `kstuff-ng-14.00-notf-fpkgp2-p3.elf` raw to TCP `9021`, for example:

```sh
python3 - <<'PY'
import pathlib, socket
s = socket.create_connection(("<PS5-IP>", 9021))
s.sendall(pathlib.Path("artifacts/kstuff/kstuff-ng-14.00-notf-fpkgp2-p3.elf").read_bytes())
s.close()
PY
```

Then press **Load HEN** (or send the AniketosHEN bootstrapper over TCP `9021`).
Inkjet asks User's Guide to close itself and `host.py` waits for the Guide to
close/hide before sending the bootstrapper; if the Guide stays open, back out to
Home (Circle/PS) so Toolbox can inject cleanly. The bundled bootstrapper still
skips its embedded kstuff-lite on 14.x.

## Important caveats

- **14.00 only so far:** the P3 binary is built for 14.x, but validation above
  was done on retail **14.00 only**. 14.10 launch testing is still pending;
  LNKtwo's issue #89 report only confirmed FPKG patch installation with an
  earlier `a63e702` build on 14.10.
- **No-TF trade-off:** this is still the no-TF build (no full hardware-DR/crypto
  hooks of upstream kstuff-ng), so full upstream parity is not claimed. The
  clean P3 build leaves crypt poisoning skipped as in upstream `8823d230`.
  `KSTUFF_FSELF_P3_NOXO=1` is enabled, although the observed FSELF `v=0x101`
  path did not need the XO condition.
- **RetroArch scope:** core loading and rendering are verified for the cores
  listed above on 14.00; other cores, manual controller play, N64/PSX/PSP
  performance tuning and 14.10 remain untested. NDS BIOS files are not bundled.
- **HEN bridge state:** HEN's ShellUI/Toolbox bridge can be offline on some
  boots (`shellui:false, toolbox:false`); this is a separate HEN-state issue.
- **Alpha risk unchanged:** back up user data first and prefer normal PS-menu
  power-off; this does not remove the known Safe Mode/user-data-loss risk.
