# PhoneAgent OS

**An open-source, real-device autonomous Android agent platform powered by DeepSeek V4.1 (`deepseek-flash`, native vision + `reasoning_effort="max"`), a lightweight Kotlin Accessibility/Notification Portal APK, a passive MCP Server, and an offline Obsidian Mission Control console.**

> 让 AI 真正掌控一台原生安卓真机：零自定义输入法劫持、零盲等 `sleep()`、Set-of-Mark 视觉与剪枝语义树双编码、事件驱动通知监听与连发防抖、持久化 SQLite 记忆与策略体系、官方 FastMCP 接入，以及开箱即用的 Obsidian 深色实时飞行控制室。

![PhoneAgent Mission Control](docs/assets/mission-control.png)

---

## Core Highlights

- **Native Android Portal APK (`android-portal/`, Kotlin, API 30–36+ / Android 11–17):**
  - Multi-window `AccessibilityService` root resolution (captures popups/dialogs above the active window) + aggressive semantic tree pruning & icon-label folding (`< 800` tokens typical).
  - Event-driven UI settle detection (`ui.wait_idle` via `AccessibilityEvent` debounce — zero `sleep()` hacks).
  - Human-like Bezier deceleration swipe curves (`GestureDescription` + de Casteljau subdivision + 5% touch-slop escape).
  - Non-IME-hijacking Unicode/Chinese text injection (`ACTION_SET_TEXT` primary, `ClipboardManager + ACTION_PASTE` explicit fallback — never replaces your keyboard).
  - Real-time `NotificationListenerService` with `MessagingStyle` history extraction & `RemoteInput` inline reply.
  - `specialUse` Foreground Service (safe from Android 15+ `dataSync` 6-hour kill limits) + loopback-only `127.0.0.1:18765` WebSocket JSON-RPC 2.0 + `DUMP` / `SHELL_UID`-protected `TokenProvider`.
- **DeepSeek V4.1 Autonomous Brain (`host/phone_agent/`):**
  - Streams live `reasoning_content` at `reasoning_effort="max"` with native multimodal vision (`Set-of-Mark` numbered JPEG + compact semantic tree) and a rolling visual window.
  - Parallel execution for read-only tools (`memory`, `notif_list`, `app_list`) + strict single-action serialization for GUI mutations + stall/loop detection.
  - Persistent SQLite WAL memory (`contacts`, `conversation_log`, `app_landmarks`, `policies`, `approvals`, `task_runs`, `task_steps`).
  - Scoped trust policies (`contact > app > global`: `autonomous` / `draft_approval` / `observe_only`) + Hard SafetyGate (`secure_window`, payments, credentials, CAPTCHA/human verification, account deletion, and strict non-automation of AI clients).
- **Unified Runtime, Passive MCP Server & Live Mission Control UI:**
  - Single device-owning `daemon` with priority `DeviceArbiter` (`HUMAN_TAKEOVER > INTERACTIVE_MISSION > PROACTIVE_WATCH`), `NotificationDebouncer` (burst coalescing), cross-process device/port lock, and instant **Emergency Stop**.
  - Official Python `mcp` SDK (`FastMCP`) exposing 9 high-semantics tools (`phone_status`, `phone_observe`, `phone_act`, `phone_open_app`, `phone_push_media`, `phone_run_goal`, `phone_inbox`, `phone_memory`, `phone_policy`) over `stdio` or `streamable-http` (`trust_env=False` proxy-safe loopback).
  - Zero-build, offline, single-page Obsidian **Mission Control** (`http://127.0.0.1:18780/`) with live Raw/SoM clickable viewport, real-time streaming thinking trace, editable Approval Inbox, Watch stream, and Memory/Policy editor.

---

## Architecture

```text
  [External Agents (Antigravity / MCP Clients)]       [Live Mission Control (Web UI)]
                 │ (MCP: stdio / streamable-http)            │ (REST + WS /ws/events)
                 └────────────────────┬──────────────────────┘
                                      ▼
               ┌──────────────────────────────────────────────┐
               │        PhoneAgentRuntime (FastAPI Daemon)    │
               │  DeviceArbiter · WatchDaemon · EventBus      │
               │  DeepSeek V4.1 (max + Vision) · SafetyGate   │
               │  SQLite WAL Memory (Contacts/Policies/Runs)  │
               └──────────────────────┬───────────────────────┘
                                      │ adb forward (127.0.0.1:18765 WS JSON-RPC)
                                      ▼
               ┌──────────────────────────────────────────────┐
               │       Android Portal APK (Kotlin, ~12 files) │
               │  Accessibility · Notifications · Gestures    │
               │  TreePruner · SettleTracker · TextInjector   │
               └──────────────────────────────────────────────┘
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [CODING_RULES.md](CODING_RULES.md), and [docs/ROADMAP.md](docs/ROADMAP.md) for full wire contracts and invariants.

---

## Quick Start

### Prerequisites
- Android 11–17 physical device with **USB Debugging** enabled (works cleanly on Pixel, Honor, Xiaomi, etc.)
- PC with **ADB** (`Android SDK platform-tools`), **JDK 17** (if building APK locally), and **[uv](https://docs.astral.sh/uv/)** (Python 3.11+)
- A **DeepSeek API Key** (`DEEPSEEK_API_KEY`) for autonomous missions

### 1. Configure Environment
```bash
cp .env.example .env
# Edit .env and fill in your DEEPSEEK_API_KEY
```

### 2. Install & Bootstrap the Android Portal APK
On Windows (PowerShell):
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\bootstrap_device.ps1
```
Enable **PhoneAgent Portal** once in Android **Settings → Accessibility** (the app provides a one-tap shortcut). Re-running the bootstrap script verifies `a11y_connected=True notif_connected=True`.

### 3. Run Autonomous Missions, Mission Control, or MCP
```bash
cd host

# Verify live device connection
uv run phone-agent ping

# Capture Set-of-Mark screenshot + pruned semantic tree
uv run phone-agent inspect --out ./inspect_out

# Run a single autonomous DeepSeek V4.1 (max) mission
uv run phone-agent run "打开小红书浏览 3 篇推荐笔记并用中文总结" --max-steps 25

# Start the unified Daemon + Live Mission Control Web UI (http://127.0.0.1:18780/)
uv run phone-agent daemon

# Start the passive MCP server (requires daemon running)
uv run phone-agent mcp
# Or Streamable HTTP on http://127.0.0.1:18781/mcp
uv run phone-agent mcp --transport streamable-http
```

---

## Policy Modes & Safety

Policies resolve by specificity: `contact > app > global`.
- `autonomous`: DeepSeek V4.1 executes end-to-end with natural reply pacing (recommended for autonomous long-horizon tasks).
- `draft_approval`: intercepts outbound sends/replies before delivery and queues an editable draft in Mission Control Inbox.
- `observe_only`: reads and logs without mutating the device.

Regardless of policy mode, `SafetyGate` always halts on `SCREENSHOT_SECURE_WINDOW`, payment confirmations, credential/PIN inputs, CAPTCHA/human verification, account deletion, and AI client apps.

---

## Development & Tests

```bash
# Host tests & lint (149 tests)
cd host
uv run pytest
uv run ruff check .
uv run ruff format --check .

# Android Portal JVM unit tests & APK build (42 tests)
cd android-portal
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

## Antigravity Skill

A ready-to-use Antigravity skill is included at [.agents/skills/phone-control/SKILL.md](.agents/skills/phone-control/SKILL.md). Copy it into `~/.gemini/config/skills/phone-control/` for global availability across all workspaces.

## License

[MIT](LICENSE)
