<p align="center">
  <img src="./docs/assets/open-sky-banner.svg" alt="Open Sky — Voice-first desktop client for Orgo cloud Linux computers" width="100%" />
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0-0EA5E9?style=flat-square" alt="Apache-2.0 License" /></a>
  <a href="./.github/workflows/ci.yml"><img src="https://github.com/nickvasilescu/open-sky/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Node-%3E%3D22-34D399?style=flat-square&logo=node.js&logoColor=white" alt="Node 22+" />
  <img src="https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 45" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
</p>

---

**Open Sky** is a local, open-source macOS desktop application for driving **Orgo cloud Linux computers** by voice and text. It pairs **OpenAI `gpt-live-1.2`** (full-duplex WebRTC voice + opt-in live screen vision) with **Orgo's built-in `orgo-agent`** (fast server-side computer use over SSE) inside a security-hardened Electron desktop shell.

---

## <img src="./docs/icons/rocket.svg" width="22" height="22" align="absmiddle" alt="" />&nbsp; Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/voice.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; Full-Duplex GPT-Live-1.2 Voice</h3>
      Connects directly to OpenAI's <code>POST /v1/live/sessions</code> over WebRTC with barge-in, configurable voices (<code>marin</code>, <code>gleam</code>, <code>meridian</code>, <code>halo</code>, and more), live dual captions, and instant audio-level metering.
    </td>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/agent.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; Fast Orgo Computer Agent</h3>
      Uses <code>gpt-live-1.2</code> <strong>Client Delegation</strong> to dispatch tasks to Orgo's streaming <code>orgo-agent</code> (<code>POST /api/v1/chat/completions</code>), preserving multi-turn history and speaking verified results back aloud.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/cloud.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; 1-Click Cloud Linux Provisioning</h3>
      Spin up Orgo cloud Linux desktops (<code>Small</code>, <code>Medium</code> default, <code>Large</code>, or <code>XL</code> 6 vCPU / 32 GB RAM), manage workspaces, start/wake/restart/stop VMs, and interact directly over live embedded VNC (<code>@novnc/novnc</code>).
    </td>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/vision.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; Opt-In Live Screen Vision</h3>
      Off by default for privacy. Flip <strong>Vision</strong> on mid-call to stream a live 1280×720 H.264 feed of your cloud desktop into <code>gpt-live-1.2</code> via <code>canvas.captureStream()</code> and WebRTC <code>replaceTrack()</code>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/shield.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; Hardened Local-First Security</h3>
      Ephemeral random loopback port, per-launch 256-bit API token over sender-verified IPC, strict <code>Host</code>/<code>Origin</code>/CSP/navigation lockdown, and macOS Keychain-encrypted key storage (<code>safeStorage</code>).
    </td>
    <td width="50%" valign="top">
      <h3><img src="./docs/icons/privacy.svg" width="18" height="18" align="absmiddle" alt="" />&nbsp; Explicit Safety &amp; Stop Controls</h3>
      Double-tap <code>Esc</code> anytime for immediate local stream interruption and remote stop requests, lock both local and agent actions with <strong>View Only</strong>, and keep persistent Mic/Vision indicators visible in fullscreen.
    </td>
  </tr>
</table>

---

## <img src="./docs/icons/architecture.svg" width="22" height="22" align="absmiddle" alt="" />&nbsp; How It Works

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Open Sky Desktop App (macOS Electron)                │
│                                                                         │
│  ┌──────────────────────┐   WebRTC Audio + Opt-In H.264 Video Track     │
│  │  React UI + noVNC    │ ────────────────────────────────────────────► OpenAI gpt-live-1.2
│  │  (Strict CSP / Sand- │ ◄──── oai-events (transcripts + delegations)  (/v1/live/sessions)
│  │   boxed Renderer)    │                                               │
│  └──────────┬───────────┘                                               │
│             │ IPC Token Bootstrap + Authenticated 127.0.0.1:<ephemeral> │
│             ▼                                                           │
│  ┌──────────────────────┐   REST + Streaming SSE (AbortController)      │
│  │  Embedded Express    │ ────────────────────────────────────────────► Orgo AI API
│  │  Backend + Keychain  │   • /api/computers (Medium / Large / XL)      (www.orgo.ai/api)
│  │  (safeStorage)       │   • /api/v1/chat/completions (orgo-agent)     │
│  └──────────────────────┘   • wss://www.orgo.ai/desktops/{id}/ws/…      │
└─────────────────────────────────────────────────────────────────────────┘
```

1. **You talk (or type):** Microphone audio streams over WebRTC to `gpt-live-1.2`. If you opt into **Vision**, an offscreen 1280×720 mirror canvas captures frames from the live VNC display and attaches them to the same WebRTC peer connection.
2. **Client Delegation:** When `gpt-live-1.2` emits `session.delegation.created`, Open Sky extracts only fresh spoken instructions bound to the active computer and dispatches them to Orgo's streaming `orgo-agent`.
3. **Real-time feedback & interruption:** While `orgo-agent` clicks, types, and runs shell commands inside your cloud Linux desktop, Open Sky streams updates to the Live Feed, feeds quiet progress via `session.thinking.append`, and speaks the verified result via `session.commentary.append`. Interrupting by voice, switching computers, or tapping `Esc ×2` immediately aborts the local stream and requests cancellation.

---

## <img src="./docs/icons/rocket.svg" width="22" height="22" align="absmiddle" alt="" />&nbsp; Quick Start (Source Install)

### Prerequisites
- **Node.js 22+** (`>=22.0.0 <27.0.0`) and **npm 10+**
- An [Orgo API key](https://docs.orgo.ai) (`ORGO_API_KEY`)
- An [OpenAI API key](https://developers.openai.com/api/docs/models/gpt-live-1.2) (`OPENAI_API_KEY`) with `gpt-live-1.2` access

### Install & Launch

```bash
git clone https://github.com/nickvasilescu/open-sky.git
cd open-sky
npm ci
npm start
```

> **Development mode (Vite HMR + DevTools):**
> ```bash
> npm run dev
> ```
> DevTools and Vite HMR are explicitly gated behind `OPENSKY_DEV_MODE=1` so `npm start` always runs with production security boundaries.

### First-Run Setup
1. Click **Configure API Keys** (or press `Cmd+,`) to save your Orgo and OpenAI keys. Keys are encrypted via macOS Keychain (`safeStorage`) when available and stored with `0600` file permissions. Use the **Test** buttons to verify both keys and check `gpt-live-1.2` availability.
2. Launch a new Linux desktop (**Medium** `2 vCPU · 8 GB` is selected by default; choose **XL** `6 vCPU · 32 GB · 150 GB disk` for heavy workloads) or attach to an existing computer.
3. Click **Talk** (`Cmd+Shift+V`) to start a full-duplex voice session, or type directly into the bottom command dock.

---

## <img src="./docs/icons/keyboard.svg" width="22" height="22" align="absmiddle" alt="" />&nbsp; Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd+Shift+V` | Start / end `gpt-live-1.2` voice session |
| `Cmd+Shift+M` | Mute / unmute microphone |
| `Esc ×2` or `Cmd+.` | **Emergency Stop** — abort local agent stream, clear pending delegations, and request stop |
| `Cmd+Shift+K` or `Cmd+Shift+Space` | Focus the Open Sky command bar |
| `Ctrl+Cmd+F` | Toggle fullscreen cloud desktop (keeps Mic & Vision indicators visible) |
| `Cmd+,` | Open Settings & API Credentials |

---

## <img src="./docs/icons/shield.svg" width="22" height="22" align="absmiddle" alt="" />&nbsp; Security &amp; Privacy Summary

| Control | Behavior in Open Sky v0.1.0 |
| --- | --- |
| **Local API Auth** | Per-launch 256-bit random `X-OpenSky-Token` on every `/api/*` route, exact `Host` + `Origin` validation, `application/json` write enforcement, random ephemeral loopback port |
| **Secret Storage** | macOS Keychain via Electron `safeStorage`, `0600` config file mode, last-4-only key preview (`••••1234`), real **Remove Key** tombstones, secret redaction on upstream errors |
| **Orgo CLI Import** | Disabled by default — explicit opt-in toggle in Settings required to read `~/.orgo/credentials.json` |
| **Screen Vision** | **Off by default.** Turning Vision off immediately stops the capture loop and terminates the WebRTC video track |
| **View-Only Lock** | Blocks **both** local mouse/keyboard input and remote `orgo-agent` execution |
| **Verification** | `npm run typecheck`, `npm test`, `npm run build`, `npm run check:release`, `npm audit`, and Gitleaks run on every push in CI |

Read [`SECURITY.md`](./SECURITY.md) for the complete threat model and data-flow documentation, [`PROVENANCE.md`](./PROVENANCE.md) for the asset manifest, and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for open-source license notices (including `@novnc/novnc` MPL-2.0).

---

## License

Licensed under the **Apache License, Version 2.0** — see [`LICENSE`](./LICENSE).
