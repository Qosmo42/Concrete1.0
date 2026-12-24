# AniketosHEN 2.1 port for PS5 14.00

Source-rebuilt from **AniketosHEN 2.1** commit
`e33328e7b67ea15b481fcc26673cc724ef4a7c54`
([`Andrew-dll/AniketosHEN_2.0`](https://github.com/Andrew-dll/AniketosHEN_2.0)).
The HEN name, UI and upstream credits are unchanged.

## Files

| File | Bytes | Hash |
|---|---:|---|
| `bootstrapper.elf` | 43,385,608 | SHA-1 `69f77b5a34a3fcfa4a99031ac3c578a04b923762` / SHA-256 `9649e776996b52f683e9529be6c2aadd2813a4659d31de5ad98b6b33867604ea` |
| `bootstrapper.elf.lzma` | 7,706,731 | SHA-256 `8ab044db0a5e0070859c6f6ffeac5622d914f8d57ecff4a283a0d0718f6535a9` |
| `AniketosHEN.elf` (source-built wrapper) | 8,232,176 | SHA-256 `e81cfee08bae1e774b688915aaa8da0ddbca26fa6412ae0439909ad5b11e0c6a` |

`bootstrapper.elf.sha1` contains the unpacked bootstrapper SHA-1. Historical
backups: `bootstrapper-0.04w-8c9efcc.elf` (previous Kraken bootstrapper) and
`bootstrapper.elf.pre-watchdog-74aed24b.elf` (first 2.1 port build).

## Local port changes

Full diff against upstream 2.1:
[`aniketoshen-2.1-1400-port.patch`](aniketoshen-2.1-1400-port.patch).

- **Kraken/14.00 kstuff compatibility (bootstrapper):** accept a live external
  kstuff process when the no-TF `mprotect` probe is false; honour a user
  `kstuff.elf` override on firmware newer than 13.60; bounded no-TF wait.
- **Filesystem safety (bootstrapper/platform):** sync before detaching
  `/update`, restore `/system` and `/system_ex` read-only after writing HEN
  assets, and fsync the parent directory after atomic writes.
- **ShellUI recovery (daemon):** add a watchdog thread that re-injects the
  Toolbox into a restarted `SceShellUI` after a ShellUI crash/UI restart.
- **Payload Manager status (util):** treat a running kstuff process as kstuff
  running when the legacy mprotect probe fails on 14.xx no-TF.
- **`/system_tmp` pressure fix (shared/platform, daemon, ShellUI):** the PS5
  `/system_tmp` tmpfs has only 16 blocks, and HEN's scratch files filled it.
  Move the regular scratch files (`fps_sample`, `sandbox_mounts.txt`,
  `shellui_gchandles.txt`) to persistent `/user/data/AniketosHEN_2.0`, keeping
  sockets, readiness markers and boot-session markers in `/system_tmp`. This
  leaves free blocks for ShadowMountPlus `1.7beta13`'s
  `/system_tmp/shadowmount.sock` on cold boot.

## Verified on retail PS5 14.00 (2026-12-22/23)

- Fresh cold boot -> User's Guide -> **Jailbreak** -> **Load HEN** in Inkjet:
  P3 kstuff patched `SceShellUI`, the bootstrapper loaded, and the console
  reached `5055` + `9048` with `/api/v1/health` returning `shellui:true`.
- `.boot_state` reached `level=0 phase=running`; `x5guard_diag.json` reported
  all 45 components healthy with **0 misses**.
- **Cold-boot ShadowMountPlus test (2026-12-22/23):** with the updated
  bootstrapper and `mount-retro.elf` autostart disabled, `shadowmountplus.elf`
  (1.7beta13 + retail-kit fallback) autostarted on boot, created
  `/system_tmp/shadowmount.sock`, logged `resolved kit=Retail fw=14.00` and
  `hooks installed: fw=14.00 ... launch=1 sandbox=1 install=1`, and launched
  RetroArch (`PPSA99169`) via HEN `202` without any manual nullfs helper.
  HEN reported the game at ~119–125 fps (new FPS sample path working);
  close released runtime layers, relaunch and second close succeeded with
  all HEN services healthy. See `artifacts/shadowmountplus/README.md`.
- Earlier verified flow: migrated payloads (`mount-retro.elf` + `.json` +
  `.auto_start`, `shadowmountplus.elf`) and enabled payload autostart;
  `mount-retro.elf` ran automatically on boot (`nmount=0 errno=0 eboot=1`).
  Final payload state now uses `shadowmountplus.elf` (running, autostart,
  delay 3) and `orbit-store.elf` (running, autostart, delay 0), with
  `mount-retro.elf` autostart off; see
  [`../orbit-store/README.md`](../orbit-store/README.md).
- RetroArch (`PPSA99169`) launch via HEN returned `202`; WebUI answered on
  `:6769`; close/relaunch/close succeeded with console alive and HEN services
  healthy.
- **Watchdog test:** killing `SceShellUI` caused it to restart automatically;
  the HEN daemon re-injected the Toolbox and `/api/v1/health` returned
  `shellui:true` again ~15 s later. Killing `onion_util.elf` caused the daemon
  supervisor to restart it in ~6 s with the same HEN state intact.
- `host.py` still sends this `bootstrapper.elf` directly to TCP `9021` after
  the P3 kstuff ELF.

## Usage note

After tapping **Load HEN** in Inkjet, the page asks User's Guide to close itself
and `host.py` waits for the Guide to close/hide before sending the bootstrapper.
If the Guide stays open, back out to Home (Circle/PS -> Home); the host has a
20 s fallback before sending anyway. If ShellUI is restarted while User's Guide
is still active, the watchdog re-injects HEN after ShellUI restarts; the system
may briefly show the system-software error dialog. (The public Tester server's
`HEN_AUTOLOAD_URL` flow keeps User's Guide open while socksrv pulls the
bootstrapper.)

## Limitations

- Validated on retail **14.00 only**; 14.10 remains untested for this 2.1 port.
- The upstream release `AniketosHEN-2.1.elf` wrapper crashed with a `SIGILL`
  in its CRT startup under Kraken's `socksrv` in a direct test; the
  source-built `AniketosHEN.elf` wrapper works, and `host.py` sends the
  unpacked `bootstrapper.elf` directly so the wrapper is not required.
- RetroArch launch/relaunch and ShadowMountPlus cold-boot autostart were
  verified with this port; the earlier per-core rendering matrix was run with
  the same P3 kstuff artifact and AniketosHEN 0.04w.
