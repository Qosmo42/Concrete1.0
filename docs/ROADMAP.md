# PhoneAgent Roadmap (Vertical Slices)

Each milestone delivers an independently runnable, real-device-verified vertical slice on **HONOR CRT-AN00 (MagicOS 8.0 / Android 14)**. No milestone starts until the previous milestone passes both automated checks and live hardware review.

## Milestone 1: End-to-End Device Nervous System (`M1`)
- **Deliverables:**
  - `android-portal/`: Minimal Kotlin APK (`PortalAccessibilityService`, `PortalNotificationService`, `PortalForegroundService`, `PortalWsServer`, `RootResolver`, `TreePruner`, `SettleTracker`, `GestureEngine`, `TextInjector`, `ScreenshotCapture`, minimal status `MainActivity`).
  - `scripts/bootstrap_device.ps1`: Build APK, install via ADB, grant `ACCESS_RESTRICTED_SETTINGS` & battery whitelist, configure `adb forward tcp:18765 tcp:18765`.
  - `host/phone_agent/device/`: Async WS JSON-RPC client, strict Pydantic v2 wire models, thin `AdbShell` helper (wake, deep-link, MediaStore push, cooldown `screencap` fallback), Set-of-Mark JPEG annotator + compact text formatter, CLI `phone-agent inspect` & `phone-agent demo`.
- **Objective Acceptance Gate (HONOR CRT-AN00):**
  1. Compiles cleanly with local JDK 17 + Android SDK 34; installs & runs with zero crashes.
  2. `ui.observe` returns valid SoM annotated JPEG (<180KB) + pruned semantic tree in `< 500ms`.
  3. Natural-curve tap/swipe + Chinese text input (`你好，PhoneAgent 测试`) succeeds without switching user IME, synchronized by `ui.wait_idle` (zero `sleep()`).
  4. Real-time notification push (`event.notification_posted`) received live on host.
  5. Strict `CODING_RULES.md` audit passes with zero defensive bloat.

## Milestone 2: DeepSeek V4.1 Autonomous Phone Agent Kernel (`M2`)
- **Deliverables:**
  - `host/phone_agent/llm/`: Native DeepSeek V4.1 (`deepseek-flash`) client with `reasoning_effort="max"`, `thinking.type="enabled"`, native multimodal vision inputs, strict `reasoning_content` preservation across tool calls, parallel-vs-sequential tool dispatch rules.
  - `host/phone_agent/agent/`: `Observe -> Think(max) -> Act -> Settle -> Verify` kernel, stall/loop detector, Hard Safety Gate (`AWAITING_HUMAN`).
  - `host/phone_agent/memory/`: SQLite store for contacts, conversation notes, learned app landmarks, and structured task journals.
- **Objective Acceptance Gate (HONOR CRT-AN00):**
  1. DeepSeek V4.1 completes a real multi-step cross-screen mission end-to-end on the physical phone with `reasoning_effort="max"`, logging clean reasoning traces and verified state transitions.
  2. Safety Gate deterministically halts on `SCREENSHOT_SECURE_WINDOW` / password / payment / verification rules.

## Milestone 3: Unified Device Arbiter, Notification Watch & MCP Server (`M3`)
- **Deliverables:**
  - `host/phone_agent/daemon/`: Priority `DeviceLease` arbiter (`HUMAN_TAKEOVER > INTERACTIVE_MISSION > PROACTIVE_WATCH`), per-conversation notification burst debouncer, per-app/contact trust policy engine (`observe_only` / `draft_approval` / `autonomous`), natural human pacing.
  - `host/phone_agent/mcp/`: Passive, high-semantics MCP Server (~9 tools) exposing observation, actions, media push, goal delegation to DeepSeek V4.1, inbox, memory, and policies.
- **Objective Acceptance Gate:**
  1. Burst notifications (4 rapid messages) coalesce into 1 batched DeepSeek evaluation.
  2. Concurrent MCP mission + incoming notification serialize cleanly via `DeviceLease` without fighting over screen focus.
  3. MCP server passes full schema & round-trip integration tests.

## Milestone 4: Live Mission Control Web UI (`M4`)
- **Deliverables:**
  - `host/phone_agent/web/`: Local dark-mode engineering console (`localhost:18780`) with live phone viewport + Set-of-Mark overlay toggle + click-through control, live DeepSeek V4.1 thinking/tool stream, draft/safety Approval Inbox, contact memory & policy editor, and 1-click Emergency Stop / Manual Takeover.
- **Objective Acceptance Gate:**
  1. Real-time browser verification: viewport updates, live `reasoning_content` streams cleanly, approving/rejecting a queued draft executes/discards cleanly, Emergency Stop immediately preempts an active run.
