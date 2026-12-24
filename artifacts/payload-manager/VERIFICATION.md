# PS5 Payload Manager v0.6.6 — retail PS5 14.00 verification

Tested: **2026-12-23**, retail PS5 `CFI-7119 B01X`, firmware **14.00**.

## Artifact

- File: `pldmgr_v0.6.6.elf` — `2,845,144` bytes
- SHA-256: `43817f3d8bc7ab7fde0d38b042b16bd5593999ffca00cbcceef0d9efde087e43`
- Upstream release: `itsPLK/ps5-payload-manager` `v0.6.6`
  (tag commit `f4f014e8a6b7cd33cdf552e38c4e236ebde27a3d`,
  release asset digest `sha256:43817f3d8bc7ab7fde0d38b042b16bd5593999ffca00cbcceef0d9efde087e43`)
- ELF was **not modified** for 14.00.

## Pre-test state

- Console was jailbroken via Kraken `probe757`; `elfldr` (pid 82) was listening
  on TCP `9021`.
- AniketosHEN was **not** running: TCP `5055` and `9048` were closed.
- `192.168.1.185:8084` was closed before the test.

## Deployment

Raw ELF bytes were sent to `192.168.1.185:9021` using a Python socket. The
sender log is saved at
`Research/evidence/2026-12-23-payload-manager-14.00/send.log`.

Port `8084` opened after ~4 seconds. Startup log:

```
[PLDMGR] Starting Payload Manager v0.6.6 on port 8084...
[PLDMGR] Starting one-time storage layout migration...
[PLDMGR] Migration completed successfully. Layout v2 active.
[PLDMGR] Initializing system services...
[PLDMGR] Network Controller initialized.
[PLDMGR] User Service initialized.
[PLDMGR] Installing browser launcher app (PLDM00001)...
[Notify] Installing Payload Manager App...
[PLDMGR] Launcher app installed successfully.
[Notify] Payload Manager App Ready!
Warning: MHD_USE_THREAD_PER_CONNECTION must be used only with MHD_USE_INTERNAL_POLLING_THREAD. Flag MHD_USE_INTERNAL_POLLING_THREAD was added. Consider setting MHD_USE_INTERNAL_POLLING_THREAD explicitly.
[PLDMGR] Server is running. Visit /shutdown to exit.
[PLDMGR] Launching browser: http://127.0.0.1:8084
[sceSystemServiceLaunchWebBrowser] sceUserServiceGetInitialUser ret = 0x80940004
```

The `MHD_USE_THREAD_PER_CONNECTION` warning is a libmicrohttpd advisory (the
server still started); the user-service line did not prevent the browser
process from starting (`SceNKWebProcess` pid 84 appeared in `/processes_list`).

## HTTP/API checks

Captured response files are under
`Research/evidence/2026-12-23-payload-manager-14.00/`:

| Endpoint/check | Result |
|---|---|
| `GET /` | `HTTP 200`, `1,095,507` bytes; title `Payload Manager v0.6.6 by PLK (f4f014e, built at 2026-12-05 00:28:04 UTC)` |
| `GET /version` | `0.6.6` |
| `GET /getip` | `192.168.1.185` |
| `GET /api/v1/info` | `{"ok":true,"version":"0.6.6","api":1,"enabled":true}` |
| `GET /get_config` | default config returned (`AUTO_BROWSER_OPEN:true`, `AUTO_INSTALL_APP:true`, `PAYLOAD_API_ENABLED:true`, etc.) |
| `GET /list_payloads` | `{"self":{"id":"pldmgr","running_version":"0.6.6","pending_version":""},"items":[]...}` |
| `GET /repository_payloads` | live official repository fetched; catalog returned (e.g. `ps5upload v13.1.56`, `ps5-dump-forge v0.7.1`) |
| `GET /sources_list` | Official Repository source listed |
| `GET /processes_list` | showed `elfldr.elf` pid 82, `pldmgr.elf` pid 83, `SceNKWebProcess` pid 84, plus system processes |
| `GET /history_list` | empty history, HTTP 200 |
| `GET /autoload_status` | disabled state, HTTP 200 |
| `GET /update_check` | `{"status":"none"}` |

Port `9021` stayed open and the console stayed reachable after the test.

## HEN coexistence and repository install/launch tests

After the standalone test, the running Payload Manager was left in place while
Kraken's host auto-loaded kstuff P3 + AniketosHEN 2.1 over TCP `9021`:

- HEN reached `shellui:true`, `services={daemon:true,kstuff:true,toolbox:true}`,
  ShadowMountPlus `running:true`, Orbit Store `running:true`; TCP `9021` stayed
  open.
- `pldmgr.elf` (pid 83) stayed running on TCP `8084`, and `ftpsrv.elf` stayed
  running on TCP `2121`, while HEN was live.

Repository download/install/launch via Payload Manager:

```
POST /repository_install?id=ftpsrv   (X-PLDMGR-Request: 1)
  -> {"ok":true,"slot":"repo/ftpsrv@e8cce5d1","id":"ftpsrv","version":"v0.23",
      "filename":"ftpsrv_v0.23.elf","refreshed":false}
  -> /list_payloads showed /data/pldmgr/payloads/repo/ftpsrv@e8cce5d1/ftpsrv_v0.23.elf
  -> /api/v1/status?id=ftpsrv installed:true, latest_version:v0.23

POST /api/v1/launch?id=ftpsrv  (X-PLDMGR-Request: 1)
  -> {"ok":true,"slot":"repo/ftpsrv@e8cce5d1","version":"v0.23"}
  -> ftpsrv.elf pid 85 started; TCP 2121 open
  -> /history_list recorded the launched payload path
```

Evidence captures: `Research/evidence/2026-12-23-payload-manager-14.00/tests/`
(`repository_install_ftpsrv.out`, `launch_ftpsrv.out`,
`history_after_launch.json`).

## Limitations / not yet tested

- 14.10 not tested.
- HEN payload-autostart installation (loading pldmgr as a HEN payload/autostart
  entry) and visual Home-tile launch were not captured; raw 9021 and HEN
  coexistence were verified.
- Screenshot/UI interaction not captured for Payload Manager's own UI (HTTP UI,
  API and process effects verified); `SceNKWebProcess` started, confirming the
  browser launch path ran.
