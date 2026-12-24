# PS5 Payload Manager v0.6.6 (optional Kraken 14.00 utility)

**Optional utility.** PS5 Payload Manager is a standalone web dashboard for
installing, importing, inspecting, and autoloading payloads on a jailbroken
PS5. It is not required for Kraken, AniketosHEN, ShadowMountPlus, or RetroArch.

## Artifact

- **File:** `pldmgr_v0.6.6.elf`
- **Size:** `2,845,144` bytes
- **SHA-256:** `43817f3d8bc7ab7fde0d38b042b16bd5593999ffca00cbcceef0d9efde087e43`
  (also in `pldmgr_v0.6.6.elf.sha256`)
- **License:** GPL-3.0 (see [`LICENSE`](LICENSE))
- **Upstream:** [`itsPLK/ps5-payload-manager`](https://github.com/itsPLK/ps5-payload-manager)
  tag `v0.6.6`, commit `f4f014e8a6b7cd33cdf552e38c4e236ebde27a3d`
  (release published 2026-12-05)
- **Modification:** none. This is the unmodified upstream release ELF; the
  GitHub release asset digest and our downloaded SHA-256 both match
  `43817f3d…`. No firmware-offset or source patch was needed for PS5 14.00.

## What it does

- Web UI on **TCP `8084`**: `http://<PS5-IP>:8084/`
- Manages payload ELFs under `/data/pldmgr` (slots, favorites, history,
  USB scan, autoload sequence, payload API under `/api/v1/`)
- Fetches the official payload repository
  `https://itsplk.github.io/ps5-payloads-mirror/payloads_v2.json` (plus custom
  repositories); this is a repository of **payloads**, not a full app store
- Installs an optional PS5 Home launcher tile (`PLDM00001`) that opens the
  local web UI in the PS5 browser
- Launches payloads by sending them to the running `elfldr`/socksrv on TCP
  `9021`; Payload Manager itself is loaded through the same loader

## Loading on Kraken 14.00

The payload works directly from a jailbroken console over TCP `9021` — HEN is
not required to start it. With the console jailbroken and TCP `9021` open:

```sh
python3 - <<'PY'
import pathlib, socket
s = socket.create_connection(("<PS5-IP>", 9021))
s.sendall(pathlib.Path("artifacts/payload-manager/pldmgr_v0.6.6.elf").read_bytes())
s.close()
PY
```

Then open `http://<PS5-IP>:8084/` on a PC/phone, or use the installed
**Payload Manager** Home tile. `/shutdown` stops the HTTP daemon; sending the
ELF again replaces the running `pldmgr.elf` process.

For a persistent HEN setup, the upstream workflow is to add the ELF to HEN's
payload manager/autoload list (the path under `/data` is user-managed). The
raw-9021 standalone path above was validated both before and alongside a live
AniketosHEN; coexistence works in either order.

## Verified on retail PS5 14.00

On retail PS5 firmware 14.00 (`CFI-7119 B01X`), with Kraken `probe757` +
`elfldr` running and HEN **not** running:

- Raw send to `192.168.1.185:9021` started Payload Manager `v0.6.6` in ~4 s;
  console stayed alive and TCP `9021` remained open.
- Log confirmed: storage layout migration to v2, network/user service init,
  Home launcher app `PLDM00001` installed, HTTP server on port `8084`.
- `GET /` returned `HTTP 200` with the full 1,095,507-byte UI titled
  `Payload Manager v0.6.6 by PLK (f4f014e, built at 2026-12-05 00:28:04 UTC)`.
- `GET /version` returned `0.6.6`; `/getip` returned `192.168.1.185`;
  `/get_config`, `/list_payloads`, `/repository_payloads`, `/processes_list`,
  `/history_list`, `/sources_list`, `/autoload_status`, and
  `/api/v1/info` all responded correctly. The official cloud repository fetch
  succeeded and returned the live payload catalog.
- Process list showed `pldmgr.elf` (pid 83) alongside `elfldr.elf` (pid 82),
  and `SceNKWebProcess` (pid 84) started after the browser launch request.
- One harmless `MHD_USE_THREAD_PER_CONNECTION` warning and one
  `sceUserServiceGetInitialUser ret = 0x80940004` browser-launch log line were
  observed; the HTTP server and browser process both came up.

- **HEN coexistence and payload launch verified:** loaded kstuff P3 +
  AniketosHEN 2.1 on top of the running Payload Manager; HEN reached healthy
  state (`shellui:true`, `daemon`/`kstuff`/`toolbox` true, ShadowMountPlus and
  Orbit Store autostarted), while `pldmgr.elf` on TCP `8084` and `ftpsrv` on
  TCP `2121` kept running and responding.
- **Repository download/install/launch verified:** `POST
  /repository_install?id=ftpsrv` fetched the official mirror, verified its
  SHA-256 and installed slot `repo/ftpsrv@e8cce5d1` under
  `/data/pldmgr/payloads/repo/ftpsrv@e8cce5d1/`; `POST /api/v1/launch?id=ftpsrv`
  returned `ok`, spawned `ftpsrv.elf` and opened TCP `2121`; `/history_list`
  recorded the launched payload path.

Full evidence and API captures:
`Research/evidence/2026-12-23-payload-manager-14.00/` and
[`VERIFICATION.md`](VERIFICATION.md).

## Caveats

- **14.10 untested.** The ELF is built from the generic PS5 payload SDK with no
  14.00-specific offsets, so it is expected to be firmware-agnostic, but only
  retail 14.00 was exercised here.
- **HEN autoload entry not exercised:** coexistence with live AniketosHEN was
  verified by loading HEN after Payload Manager; adding `pldmgr` as a HEN
  payload/autostart entry remains a manual/user step.
- **Defaults are active:** on first start `AUTO_BROWSER_OPEN=true`, so the
  payload launches the PS5 browser to `http://127.0.0.1:8084`, and
  `AUTO_INSTALL_APP=true`, so it installs/updates the `PLDM00001` Home tile.
  Both can be changed in `/data/pldmgr/pldmgr_config.txt` or the UI.
- **Repository is payloads only.** For a full PS5 homebrew *app* store (like
  Orbit Store but for the wider catalog), see ProsperoStore / RecompStore;
  Payload Manager's cloud repository distributes payload ELFs such as
  PS5Upload, dump tools, kstuff, and utility payloads.
- **No Kraken auto-send yet.** `host.py` currently auto-sends kstuff and the
  AniketosHEN bootstrapper; loading Payload Manager remains manual or via HEN
  payload autostart.
- **Alpha risk unchanged.** Back up user data before experimenting; the
  standalone test itself only created `/data/pldmgr` files and the optional
  `PLDM00001` Home launcher.

## Credits

- **itsPLK** and contributors — PS5 Payload Manager
  (<https://github.com/itsPLK/ps5-payload-manager>), GPL-3.0.
- **John Törnblom / ps5-payload-dev** — PS5 Payload SDK used by the upstream
  project.
