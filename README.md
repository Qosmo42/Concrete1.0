# JARVIS — Personal Voice-Controlled PC Assistant

A local-first Windows 11 voice assistant with a cinematic HUD dashboard, built with Node.js, Express, WebSockets, React, Tailwind CSS, and the Gemini API (`@google/genai`).

- **Windows 11 (`win32`)**: Runs in **LIVE MODE** on `http://127.0.0.1:8765` (localhost only), controlling Start Menu apps, files, Gmail, screenshots, volume, clipboard, screen lock, and approval-gated system actions.
- **Non-Windows (Linux/macOS / AI Studio preview)**: Automatically runs in **DEMO MODE** with simulated PC data so you can preview the entire HUD safely. Real Gemini API reasoning still runs when `GEMINI_API_KEY` is configured.

---

## Features

- **Multilingual Gemini Brain**: Understands **Urdu, Roman Urdu, Hindi, and English** and replies concisely in the same language you used. Uses `@google/genai` (`gemini-helium`) with a server-side function-calling loop.
- **Memory & Context**: Keeps the last 20 conversation turns plus a local `memory.json` of facts and preferences you ask JARVIS to remember.
- **Hands-Free Voice**: Continuous browser `SpeechRecognition` with wake word `"Jarvis"` (`ur-PK`, automatic fallback to `en-US`), push-to-talk button, live Web Audio waveform, and spoken replies via `speechSynthesis`.
- **Approval Gate**: Sensitive actions never run automatically. JARVIS posts an Approval Card with exact details (including email `To`, `Subject`, and full `Body`) and **Approve / Reject** buttons — or say `"haan bhejo"`.
- **Hard Safety Guardrails**: Payments, purchases, and account/password changes are permanently blocked. Text read from emails, files, and web pages is wrapped as untrusted **DATA**, never executed as instructions. A red **STOP ALL** button cancels running work and clears pending approvals immediately.
- **PIN Protection**: Locked behind `JARVIS_PIN` from `.env` before any command, tool, or WebSocket action works.
- **Audit Trail**: Every tool call is recorded in the live Audit Log panel and appended to `audit.log`.

---

## Windows 11 Setup

### Prerequisites
- **Node.js 20+** (Node.js 22 LTS recommended)
- **Google Chrome or Microsoft Edge** (for Web Speech API voice recognition)
- A **Gemini API key** from Google AI Studio
- *(Optional)* A **Gmail account** with 2-Step Verification and a 16-character **App Password**

### 1. Install Dependencies
Open PowerShell or Windows Terminal inside the project folder:

```powershell
npm install
```

### 2. Configure `.env`
Copy `.env.example` to `.env`:

```powershell
copy .env.example .env
```

Edit `.env` in Notepad or VS Code:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GMAIL_USER=you@gmail.com
GMAIL_APP_PASSWORD=xxxx xxxx xxxx xxxx
JARVIS_PIN=4829
ALLOWED_FOLDERS=C:\Users\YourName\Documents,C:\Users\YourName\Desktop,C:\Users\YourName\Downloads
JARVIS_PORT=8765
```

### 3. Build & Start
For production-speed local usage:

```powershell
npm run build
npm start
```

Or run directly in one command (Node + `tsx`):

```powershell
npm start
```

Open your browser at:

```
http://127.0.0.1:8765
```

Enter your `JARVIS_PIN`, grant microphone permission when prompted, and say **"Jarvis, what time is it?"** or **"Jarvis, mera inbox check karo"**.

> **Note on Phone Access**: By default, JARVIS binds strictly to `127.0.0.1` (localhost only) for security. The dashboard UI is fully responsive so if you ever use a local HTTPS reverse proxy or tunnel (e.g., Tailscale), your phone browser displays a compact HUD layout.

---

## Tool Permissions

### Runs Immediately
- `open_app` (auto-discovers Windows Start Menu `.lnk` shortcuts)
- `open_url` (validates `http:` / `https:` only)
- `web_search`
- `tell_time`
- `search_files` (confined strictly to `ALLOWED_FOLDERS`)
- `open_file` (confined strictly to `ALLOWED_FOLDERS`)
- `read_file_summary` (`.txt`, `.md`, `.csv`, `.json`, `.pdf`, `.docx`)
- `read_inbox` (read-only Gmail IMAP summary)
- `system_stats` (`systeminformation` CPU, RAM, disk, battery, network)
- `clipboard_read`
- `set_reminder` / `list_reminders`
- `remember_fact` (saves to `memory.json`)
- `take_screenshot`
- `set_volume`
- `lock_screen`

### Requires Explicit Approval
- `send_email` (Gmail SMTP via `nodemailer`)
- `write_file`, `move_file`, `delete_file` (also confined to `ALLOWED_FOLDERS`)
- `run_shell_command`
- `keyboard_mouse_control`
- `shutdown_restart`

### Permanently Blocked
- Payments, banking, purchases, card transfers
- Account, email, or password changes

---

## Troubleshooting

| Issue | Fix |
|---|---|
| `GEMINI_API_KEY is missing` | Add your key to `.env` and restart `npm start`. |
| `Gmail credentials missing` | Set both `GMAIL_USER` and a 16-char `GMAIL_APP_PASSWORD` in `.env` (not your normal Gmail password). |
| `ALLOWED_FOLDERS is empty` | Add comma-separated absolute folder paths in `.env`, e.g. `C:\Users\Ali\Documents`. |
| Voice recognition doesn't start | Use Chrome or Edge on `http://127.0.0.1:8765` and allow Microphone access. Use the **Push to Talk** button as backup. |
| Port 8765 already in use | Change `JARVIS_PORT=8766` in `.env` and restart. |

---

## Project Structure

```
server.ts               # Express + WebSocket + Vite/static server
server/
  config.ts             # Environment loader, LIVE/DEMO detection, diagnostics
  auth.ts               # Scrypt/timing-safe PIN gate & in-memory session tokens
  audit.ts              # Append-only audit.log + live broadcast ring buffer
  memory.ts             # Local memory.json + 20-turn rolling history
  state.ts              # Authoritative server HUD state & reminders ticker
  system.ts             # systeminformation telemetry + DEMO simulator
  windows.ts            # Windows 11 Start Menu discovery & OS actions
  files.ts              # Confined file search, open, PDF/DOCX/TXT reader & editor
  email.ts              # Read-only IMAP inbox + SMTP sender (nodemailer)
  tools.ts              # Gemini tool declarations, policy gate & executor
  brain.ts              # @google/genai tool-loop engine & voice approval check
src/
  components/           # Modular Iron-Man HUD components & Arc-Reactor Orb
  lib/                  # WebSocket client & Web Speech / Web Audio engine
  App.tsx               # Responsive HUD dashboard
```
