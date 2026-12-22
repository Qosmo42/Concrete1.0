---
name: phone-control
description: >-
  Control a real connected Android phone autonomously via PhoneAgent OS (Android Portal APK + DeepSeek V4.1 multimodal max-thinking agent + Obsidian Mission Control + passive MCP server).
  Use this skill whenever the user says "手机操控技能", "控制手机", "操控手机", "用手机打开...", "用手机刷/发...", "帮我看手机通知", "手机接管", or asks to run autonomous tasks, inspect screens, send messages/comments, push media, or manage policies/memory on a connected Android device.
---

# Phone Control Skill (PhoneAgent OS)

Operate a real connected Android phone (Android 11–17) end-to-end through **PhoneAgent OS** — using structured Set-of-Mark vision + pruned Accessibility trees, non-IME-hijacking Chinese text injection, natural Bezier gestures, and **DeepSeek V4.1** (`deepseek-flash`, `reasoning_effort="max"`).

## 1. Locate the PhoneAgent Installation

Check for PhoneAgent in this order:
1. Current workspace (if `host/pyproject.toml` and `android-portal/` exist here).
2. Installed local clone at `$PHONE_AGENT_REPO` or `~/.gemini/antigravity/scratch/phone-agent`.

Always run host CLI commands inside `<repo>/host` via `uv run phone-agent ...` with UTF-8 enabled on Windows (`$env:PYTHONUTF8 = "1"`).

## 2. Preflight & Device Readiness Check

Before running any task on the phone:
1. Check connected devices via `adb devices`. If multiple devices exist, pass `-s <SERIAL>`.
2. Wake the screen if needed: `adb [-s <SERIAL>] shell input keyevent KEYCODE_WAKEUP`.
3. Verify Portal health:
   ```powershell
   uv run phone-agent ping [-s <SERIAL>]
   ```
   - Expected: `{"ok":true, ..., "a11y_connected":true, "notif_connected":true, ...}`.
   - If Portal is not installed on a new phone (e.g., migrating to a new Google Pixel), run the one-shot bootstrap script from `<repo>`:
     ```powershell
     powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\bootstrap_device.ps1 [-DeviceSerial <SERIAL>]
     ```
     Then have the user toggle **PhoneAgent Portal** on in Android **Settings → Accessibility** once (or verify `a11y_connected=true`).

## 3. Choose the Right Execution Mode

### Mode A — Autonomous DeepSeek V4.1 Mission (Recommended for Multi-Step Tasks)
Use when the user asks to browse apps, read posts/messages, summarize content, reply to contacts, or run multi-step workflows:
```powershell
$env:PYTHONUTF8 = "1"
uv run phone-agent run "<清晰具体的中文目标>" [-s <SERIAL>] --max-steps 35
```
- **Step budget guidance:**
  - Quick single-app lookup / single reply: `--max-steps 12`
  - Browse 3–5 posts & summarize / selective interaction: `--max-steps 35` to `45`
- **Important:** `phone-agent run` acquires an exclusive device lock. If `phone-agent daemon` is already running, submit missions to the running daemon (`POST http://127.0.0.1:18780/api/runs` or MCP `phone_run_goal`) instead of launching a competing `phone-agent run` process!

### Mode B — Direct Inspection / Atomic Control
Use when you want to see the phone screen yourself or inject text directly:
- Inspect screen (saves `raw.jpg`, `som.jpg` with numbered badges, and `tree.txt`):
  ```powershell
  uv run phone-agent inspect [-s <SERIAL>] --out <temp_dir>
  ```
  Then read `<temp_dir>/som.jpg` and `<temp_dir>/tree.txt` to inspect the live screen directly.
- Inject Chinese/Unicode text without switching IME:
  ```powershell
  uv run phone-agent input [-s <SERIAL>] --text "<内容>" [--node <ID>] [--clear]
  ```
- Stream live notifications:
  ```powershell
  uv run phone-agent watch-notifs [-s <SERIAL>]
  ```

### Mode C — Unified Daemon, Mission Control Web UI & MCP Server
- Start the persistent background runtime + Obsidian Mission Control UI (`http://127.0.0.1:18780/`):
  ```powershell
  uv run phone-agent daemon [-s <SERIAL>]
  ```
- Start the passive 9-tool MCP server backed by the running daemon:
  ```powershell
  uv run phone-agent mcp
  # Or Streamable HTTP on http://127.0.0.1:18781/mcp:
  uv run phone-agent mcp --transport streamable-http
  ```

## 4. Policies, Memory & Safety Boundaries

- **Policies (`contact > app > global`)** live in SQLite (`~/.phone-agent/memory.db`):
  - `autonomous`: DeepSeek V4.1 executes end-to-end with natural reply pacing (best for autonomous long-horizon tasks).
  - `draft_approval`: intercepts outbound sends/replies and queues editable approvals in Mission Control Inbox.
  - `observe_only`: read-only observation and logging.
- To inspect or update global/app/contact policy from CLI when daemon is offline:
  ```python
  from phone_agent.config import Settings
  from phone_agent.memory.store import MemoryStore
  store = MemoryStore(Settings.from_env().data_dir)
  store.set_policy("global", "*", "autonomous", min_reply_delay_s=1.5, max_reply_delay_s=3.5)
  ```
- **Hard Guardrails (Never Violate):**
  - Never automate, drive, or message AI client apps (Codex, Antigravity, ChatGPT, Claude, Gemini).
  - Never attempt to bypass payments, credentials/PIN entry, CAPTCHAs/human verification, or account deletion screens — let `SafetyGate` pause cleanly for the human.
  - Never commit or print `.env` / `DEEPSEEK_API_KEY` or user private database files.

## 5. Verification Before Reporting Back

After any phone mission:
1. Verify exit status (`completed` vs `awaiting_human` vs `failed`) and read the final `finish` summary.
2. For external actions (comments/messages/posts), confirm visual verification (toast/counter update or follow-up `inspect` screenshot) rather than assuming success.
3. Report concisely what was executed, key findings/messages sent, and any pending approvals or errors.
