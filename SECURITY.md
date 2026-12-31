# Security Policy

## Threat Model & Architecture Boundaries

Open Sky runs as a local macOS Electron desktop application that connects to two external APIs you explicitly configure: **OpenAI** (`gpt-live-1.2` over WebRTC) and **Orgo** (cloud Linux VMs, VNC display WebSocket, and `orgo-agent`).

### 1. Local Loopback API Hardening
- **Ephemeral random port:** Production (`npm start`) binds `127.0.0.1` on an OS-assigned random port (`0`), never a predictable port.
- **Per-launch 256-bit auth token:** Every `/api/*` route requires `X-OpenSky-Token`, validated in constant time (`crypto.timingSafeEqual`) before body parsing or upstream calls.
- **Token delivery & rotation:** The token is delivered exclusively over sender-verified Electron IPC (`opensky:get-api-auth`) — never embedded in HTML, URLs, logs, or `localStorage`. Closing the main window immediately rotates the token and cancels active runs.
- **Origin, Host, and CSRF protection:**
  - `Host` must match the exact bound loopback address (prevents DNS rebinding).
  - `Origin: null`, foreign origins, and other localhost ports receive `403` with zero CORS headers.
  - All write methods (`POST`, `PUT`, `PATCH`, `DELETE`) require `Content-Type: application/json` (`415` otherwise).

### 2. Electron Renderer Isolation
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Strict Content Security Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self' wss://www.orgo.ai`, `frame-ancestors 'none'`).
- Navigation (`will-navigate`), redirects (`will-redirect`), and popups (`setWindowOpenHandler`) away from the exact app origin are blocked.
- `openExternal` strictly permits `https://` URLs only.
- Every IPC handler validates exact `BrowserWindow.webContents`, `mainFrame`, and trusted origin.
- Development privileges (DevTools, fixed proxy port, Vite HMR URL) are gated behind explicit `OPENSKY_DEV_MODE=1` — never `!app.isPackaged` — so `npm start` from source runs with production hardening.
- No ambient host clipboard IPC is exposed.

### 3. Credential Storage & Session Revocation
- When OS Keychain encryption is available (Electron `safeStorage`), API keys are encrypted on disk inside `open-sky-config.json` (mode `0600`, directory `0700`).
- Note for unsigned local macOS builds: if you rebuild or re-sign Electron locally, macOS Keychain may decline to decrypt entries from a previous ad-hoc signature. Open Sky preserves the stored file rather than silently discarding it and shows a clear warning so you can re-enter or reset keys.
- Key previews expose only the last 4 characters (`••••1234`).
- **Remove Key** writes a persistent tombstone so environment variables do not silently reactivate removed keys.
- Reading `~/.orgo/credentials.json` is **off by default** and requires explicit opt-in in Settings.
- Changing or removing credentials immediately cancels all active `orgo-agent` streams, ends the active WebRTC voice session, and drops cached VNC credentials.
- Upstream error strings are scrubbed to strip bearer tokens, query tokens, and secret-shaped strings before reaching the UI or voice context.

### 4. Data Flows & Privacy Controls
| Data | Destination | Default | How to Control |
| --- | --- | --- | --- |
| Microphone audio | OpenAI (`gpt-live-1.2` WebRTC) | Off until you click **Talk** | Mute (`Cmd+Shift+M`) or end voice session (immediately stops local tracks) |
| Cloud desktop video frames | OpenAI (`gpt-live-1.2` WebRTC) | **OFF by default** | Toggle **Vision** in top bar or Settings; off terminates canvas capture & stops video track immediately |
| Cloud VM screenshots & actions | Orgo (`orgo-agent`) | Runs only when you speak/type an instruction | Enable **View Only** to block both local input and remote agent actions; press `Esc ×2` to stop |

> **Important:** Turning off OpenAI **Vision** stops sending video frames to `gpt-live-1.2`, but when you delegate a task to Orgo's `orgo-agent`, Orgo's own agent still inspects screenshots inside your cloud Linux VM to complete the task.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories on [`nickvasilescu/open-sky`](https://github.com/nickvasilescu/open-sky/security/advisories/new) rather than opening a public issue.
