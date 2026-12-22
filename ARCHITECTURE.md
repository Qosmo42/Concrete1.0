# PhoneAgent Architecture

> **Single Source of Truth.** Every implementation choice in `android-portal/` and `host/` MUST conform to the contracts and invariants in this document. If an invariant conflicts with reality on device, stop and report the conflict rather than working around it with defensive hacks.

## 1. System Vision & Core Principles

**PhoneAgent** turns a dedicated Android device (device-agnostic Android 11–17 / API 30+, verified initially on **HONOR CRT-AN00 / Android 14** and engineered for zero-code-change migration to **Google Pixel / Android 15–17**) into a unified, deeply reasoning autonomous mobile agent powered by **DeepSeek V4.1** (`deepseek-flash`, native vision + 1M context + `reasoning_effort="max"`), while exposing a clean, strictly passive **MCP Server** and **Live Mission Control Web UI** on the host PC.

### Non-Negotiable Principles
1. **DeepSeek V4.1 IS the Phone Agent (Not a Dumb Auto-Responder):**
   - DeepSeek V4.1 runs with native vision and `reasoning_effort="max"`. It reasons about full context, images, conversation history, and whether/when/how to act.
   - Human-like pacing is built into the core: message bursts are debounced before reasoning; replies are never robotic 0.1s blasts; ambiguous or high-risk actions escalate cleanly to the human.
2. **Event-Driven, Never `sleep()`-Driven:**
   - UI actions wait on Android `AccessibilityEvent` settle detection (quiet-window debounce) rather than blind fixed delays.
   - Incoming messages arrive via `NotificationListenerService` push events over WebSocket, never screen-polling loops.
3. **Dual-Encoded Observation (Set-of-Mark Vision + Pruned Semantic Tree):**
   - DeepSeek V4.1 receives BOTH a compressed JPEG screenshot annotated with crisp numbered element badges `[1]..[N]` AND a compact semantic index table (`< 800 tokens` typical).
   - Actions target deterministic `node_id`s whenever available, falling back to normalized/pixel coordinates only for non-accessibility surfaces (Canvas/Flutter/WebView images).
4. **Zero-Ban Boundary (Strict Isolation):**
   - PhoneAgent NEVER automates, drives, or sends messages to Codex Desktop, Antigravity, or any AI IDE/client. Collaboration between architect (Antigravity) and implementer (Codex Desktop) happens strictly via this Git repository.
5. **No IME Hijacking:**
   - Text input uses `AccessibilityNodeInfo.ACTION_SET_TEXT` first, falling back to `ClipboardManager` + `ACTION_PASTE` (`KEYCODE_PASTE` when needed). Never install or force-switch a custom virtual keyboard IME.
6. **Hard Safety Gate:**
   - Payments/transfers, password/PIN entry, account deletion, security verification / CAPTCHA / bot-check screens MUST immediately transition the active run to `AWAITING_HUMAN` and notify the user. Never attempt to bypass security or verification gates.

---

## 2. Repository Structure

```text
phone-agent/
├── ARCHITECTURE.md               # This file — system contracts & invariants
├── CODING_RULES.md               # Anti-defensive programming constitution
├── docs/
│   ├── ROADMAP.md                # M1..M4 vertical slices & acceptance gates
│   └── tasks/                    # Per-milestone Codex implementation briefs
├── android-portal/               # Minimal Kotlin Companion APK (compileSdk/targetSdk 34)
│   ├── build.gradle.kts
│   ├── settings.gradle.kts
│   ├── gradle/wrapper/
│   └── app/src/main/java/dev/phoneagent/portal/
│       ├── PortalApp.kt
│       ├── MainActivity.kt               # Single minimal permission/health screen
│       ├── core/
│       │   ├── RootResolver.kt           # Multi-window root resolution (active + higher overlays)
│       │   ├── TreePruner.kt             # Aggressive semantic pruning -> compact indexed nodes
│       │   ├── SettleTracker.kt          # AccessibilityEvent debounce settle detector
│       │   └── Protocol.kt               # Typed JSON-RPC 2.0 request/response/event models
│       ├── service/
│       │   ├── PortalAccessibilityService.kt
│       │   ├── PortalNotificationService.kt
│       │   ├── PortalForegroundService.kt
│       │   ├── GestureEngine.kt          # Natural-curve tap/longPress/swipe via GestureDescription
│       │   ├── TextInjector.kt           # ACTION_SET_TEXT + clipboard-paste fallback
│       │   └── ScreenshotCapture.kt      # API 30+ Accessibility screenshot -> resized JPEG + cooldown guard
│       └── server/
│           └── PortalWsServer.kt         # Localhost WebSocket JSON-RPC + event broadcast
├── host/                         # Python 3.11+ (managed with uv)
│   ├── pyproject.toml
│   └── phone_agent/
│       ├── cli.py                # CLI entrypoints (`inspect`, `run`, `daemon`, `mcp`)
│       ├── device/
│       │   ├── protocol.py       # Strict Pydantic v2 wire schemas matching Portal
│       │   ├── ws_client.py      # Async WebSocket JSON-RPC client + event stream
│       │   ├── adb.py            # Thin ADB shell helper (wake, deep-link, media push, screencap fallback)
│       │   ├── som.py            # Set-of-Mark JPEG badge annotator + compact text formatter
│       │   └── controller.py     # Unified high-level PhoneController facade
│       ├── llm/                  # [M2] DeepSeek V4.1 multimodal max-thinking client
│       ├── agent/                # [M2] Observe->Think->Act->Settle->Verify kernel + SafetyGate
│       ├── memory/               # [M2] SQLite contacts, conversations, landmarks, journal
│       ├── daemon/               # [M3] DeviceArbiter (priority lease) + Notification WatchDaemon
│       ├── mcp/                  # [M3] Passive high-semantics MCP Server
│       └── web/                  # [M4] Live Mission Control Web UI (FastAPI + WS)
└── scripts/
    └── bootstrap_device.ps1      # One-shot HONOR/Android 14 build, install, appops, whitelist, forward
```

---

## 3. Wire Protocol Contract (`android-portal` <-> `host`)

### Transport
- **Local WebSocket Server** bound strictly to `127.0.0.1:18765` on Android, exposed to host PC via `adb forward tcp:18765 tcp:18765` (future LAN mode opt-in only with explicit config).
- **Authentication:** Bearer token passed via `Authorization: Bearer <token>` header or `?token=<token>` query param. Token is generated once on device, stored in private prefs, and readable by host over ADB via a small read-only `ContentProvider` (`content://dev.phoneagent.portal/token`) or printed in `adb logcat` / `bootstrap_device.ps1` (never hardcoded in source).
- **Framing:** UTF-8 JSON text frames. Binary data (JPEG screenshots) are base64-encoded inside `result.screenshot.base64` (at ~80–140KB per resized JPEG, base64 overhead is negligible and keeps framing dead simple and debuggable).

### Message Types

#### A. Host -> Device: JSON-RPC 2.0 Request
```json
{
  "jsonrpc": "2.0",
  "id": "req-001",
  "method": "ui.observe",
  "params": {
    "include_screenshot": true,
    "max_image_dim": 1080,
    "jpeg_quality": 82
  }
}
```

#### B. Device -> Host: JSON-RPC 2.0 Response
Success:
```json
{
  "jsonrpc": "2.0",
  "id": "req-001",
  "result": { ... }
}
```
Structured Error (MUST use explicit machine-readable error codes, never vague strings):
```json
{
  "jsonrpc": "2.0",
  "id": "req-001",
  "error": {
    "code": -32010,
    "message": "SCREENSHOT_COOLDOWN",
    "data": { "retry_after_ms": 650 }
  }
}
```

#### C. Device -> Host: Server-Push Event Frame (no `id`)
```json
{
  "jsonrpc": "2.0",
  "method": "event.notification_posted",
  "params": { ... }
}
```

### Canonical Error Codes
| Code | Name | Meaning |
| :--- | :--- | :--- |
| `-32600` | `INVALID_REQUEST` | Malformed JSON-RPC envelope |
| `-32601` | `METHOD_NOT_FOUND` | Unknown RPC method |
| `-32602` | `INVALID_PARAMS` | Missing or invalid parameter |
| `-32603` | `INTERNAL_ERROR` | Unexpected boundary exception inside RPC dispatch (logged with full stack trace on device; prevents client hang) |
| `-32001` | `A11Y_UNAVAILABLE` | AccessibilityService is not connected |
| `-32002` | `NOTIF_UNAVAILABLE` | NotificationListenerService is not connected |
| `-32003` | `NODE_NOT_FOUND` | `node_id` not present in current snapshot (stale snapshot) |
| `-32004` | `ACTION_FAILED` | OS rejected gesture or node action |
| `-32010` | `SCREENSHOT_COOLDOWN` | Android API 30+ `ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT` |
| `-32011` | `SCREENSHOT_SECURE_WINDOW` | Foreground window has `FLAG_SECURE` (host MUST treat as sensitive!) |
| `-32012` | `NOTIFICATION_NOT_FOUND` | Notification key expired or dismissed |
| `-32013` | `NO_INLINE_REPLY` | Notification has no `RemoteInput` action |

### Canonical RPC Methods (M1 Surface — Strict & Minimal)

1. `system.ping` -> `{ "ok": true, "version": "0.1.0", "a11y_connected": bool, "notif_connected": bool, "sdk_int": 34, "screen": { "width": 1080, "height": 2388, "rotation": 0 } }`
2. `ui.observe`
   - Params: `{ "include_screenshot": bool (default true), "max_image_dim": int (default 1080), "jpeg_quality": int (default 82) }`
   - Result:
     ```json
     {
       "snapshot_id": "snap-17",
       "timestamp_ms": 1766028000123,
       "package_name": "com.tencent.mm",
       "activity_name": ".ui.LauncherUI",
       "keyboard_visible": false,
       "has_active_root": true,
       "tree_hash": "a1b2c3d4",
       "screen": { "width": 1080, "height": 2388 },
       "nodes": [
         {
           "id": 1,
           "role": "button",
           "text": "发送",
           "desc": "",
           "hint": "",
           "resource_id": "btn_send",
           "bounds": [920, 2180, 1056, 2268],
           "clickable": true,
           "editable": false,
           "scrollable": false,
           "checkable": false,
           "checked": false,
           "focused": false,
           "selected": false,
           "enabled": true
         }
       ],
       "screenshot": {
         "width": 488,
         "height": 1080,
         "mime": "image/jpeg",
         "base64": "..."
       }
     }
     ```
   - **Screenshot failure contract:** If `include_screenshot=true` and Android returns `ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT` or `ERROR_TAKE_SCREENSHOT_SECURE_WINDOW`, return the semantic tree with `"screenshot": null` AND `"screenshot_error": "SCREENSHOT_COOLDOWN" | "SCREENSHOT_SECURE_WINDOW"` (never silently swallow or return black pixels).
3. `ui.wait_idle`
   - Params: `{ "quiet_ms": 250, "timeout_ms": 4000 }`
   - Waits until `SettleTracker` observes no `WINDOW_STATE_CHANGED` / `WINDOW_CONTENT_CHANGED` events for `quiet_ms`, or `timeout_ms` elapses.
   - Result: `{ "settled": bool, "elapsed_ms": int, "event_count": int }`
4. `action.tap_node` -> Params `{ "snapshot_id": str, "node_id": int }` -> Resolves node from snapshot cache; attempts `ACTION_CLICK` if clickable, else taps safe inner center via `GestureEngine`. Returns `{ "ok": true }`.
5. `action.tap` -> Params `{ "x": int, "y": int, "duration_ms": int (default 55) }` -> Returns `{ "ok": true }`.
6. `action.long_press` -> Params `{ "x": int, "y": int, "duration_ms": int (default 650) }` -> Returns `{ "ok": true }`.
7. `action.swipe` -> Params `{ "start_x": int, "start_y": int, "end_x": int, "end_y": int, "duration_ms": int (default 360) }` -> Returns `{ "ok": true }`.
   - **Gesture realism invariant:** `GestureEngine` MUST implement natural curve motion (slight quadratic arc + 5% initial escape segment to avoid accidental long-press trigger + ease-out pacing), NOT teleport/rigid linear steps.
8. `action.input_text` -> Params `{ "text": str, "snapshot_id": str?, "node_id": int?, "clear": bool (default false), "submit": bool (default false) }`
   - Resolves target node (or current `FOCUS_INPUT` node).
   - Step 1: Try `AccessibilityNodeInfo.ACTION_SET_TEXT` (preserving existing text when `clear=false` unless empty).
   - Step 2: If node rejects `ACTION_SET_TEXT`, focus node -> set `ClipboardManager` text -> perform `ACTION_PASTE`.
   - Returns `{ "ok": true, "method": "set_text" | "clipboard_paste" }`.
9. `action.global` -> Params `{ "action": "back" | "home" | "recents" | "notifications" }` -> Returns `{ "ok": true }`.
10. `app.launch` -> Params `{ "package_name": str, "deep_link": str? }` -> Invoked via active `AccessibilityService` context (Android 14–17 BAL exemption). Returns `{ "ok": true }`.
11. `app.list` -> Returns installed launchable apps `[{ "package_name", "label" }]`.
12. `notif.list` -> Returns `{ "active": NotificationEvent[], "recent": NotificationEvent[] }` (active status-bar notifications + bounded recent ring buffer of last 50).
13. `notif.reply` -> Params `{ "key": str, "text": str }` -> Executes `RemoteInput` PendingIntent inline reply if supported and returns `{ "ok": true }`; fails explicitly with `-32013 NO_INLINE_REPLY` otherwise.

### Server-Push Events
- `event.notification_posted`:
  ```json
  {
    "key": "0|com.tencent.mm|...",
    "package_name": "com.tencent.mm",
    "post_time_ms": 1766028000000,
    "title": "张总",
    "text": "明天的方案发我一下",
    "big_text": "",
    "sub_text": "",
    "conversation_title": "",
    "messages": [
      { "sender": "张总", "text": "在吗", "time_ms": 1766027990000 },
      { "sender": "张总", "text": "明天的方案发我一下", "time_ms": 1766028000000 }
    ],
    "is_ongoing": false,
    "has_inline_reply": true
  }
  ```
- `event.notification_removed`: `{ "key": str, "package_name": str, "timestamp_ms": int }`

---

## 4. Semantic Tree Pruning Spec (Critical for Token & Precision Quality)

Raw Android Accessibility trees contain 200–600 nested layout wrappers (`FrameLayout`, `LinearLayout`, `ViewGroup`). Dumping raw trees wastes thousands of tokens and degrades reasoning.

`TreePruner` MUST enforce these exact rules:
1. **Multi-Window Root Resolution** (learned from `mobilerun-portal`):
   - Resolve `rootInActiveWindow` plus any `TYPE_APPLICATION` windows with `layer > activeLayer`, sorted by `layer DESC`.
   - When `rootInActiveWindow == null`, fall back to resolving active/visible `TYPE_APPLICATION` (and `TYPE_SYSTEM` if no app window exists) roots sorted by `layer DESC`, deriving `package_name` from the primary resolved root and setting `has_active_root = roots.isNotEmpty()`.
   - Guard against cycles (`IdentityHashMap` / active path set) and depth > 48.
   - Always `recycle()` every `AccessibilityNodeInfo` and `AccessibilityWindowInfo` cleanly.
2. **Visibility Filtering:**
   - Drop nodes with empty/degenerate bounds (`width < 4 || height < 4`), `isVisibleToUser == false`, or `< 5%` intersection with screen bounds — **preserving** ancestors that contain kept descendants.
3. **Semantic Merging & Wrapper Collapse:**
   - Collapse ANY non-interactive node whose `text`, `desc`, and `hint` are all blank — **except `webview`** (which signals a visual/web surface to DeepSeek V4.1) — by promoting its kept descendants upward. This eliminates both layout containers and decorative unlabeled `ImageView` / spacer `TextView` noise.
   - If a clickable container wraps non-interactive descendant `text` or `image` nodes that carry a non-blank label (`text.ifBlank { desc }`), fold those labels into the clickable container's `text` (joined with `" · "`, deduplicated) so both text rows and icon-only buttons become ONE clean clickable control (e.g. `[12] button "张总 · 明天的方案发我一下 · 11:42"` or `[15] button "点赞"`).
4. **Compact Role Normalization:**
   - Map `className` to concise semantic roles: `button`, `input`, `text`, `image`, `checkbox`, `switch`, `list`, `tab`, `webview`, `item`.
   - Strip package prefixes from `resource_id` (`com.tencent.mm:id/btn_send` -> `btn_send`).
5. **Deterministic Top-to-Bottom, Left-to-Right Indexing:**
   - Assign sequential `1..N` IDs sorted by `(bounds.top / 24, bounds.left)` so Set-of-Mark badges read naturally like a page.

---

## 5. DeepSeek V4.1 Agent Contract (M2+)

- **Base URL:** `https://api.deepseek.com` (OpenAI-compatible client).
- **Default Model:** `deepseek-flash` (routes to `DeepSeek-V4.1-Flash-1214`, native `DeepSeek-ViT` vision + 1M context + parallel tool calling).
- **Thinking Configuration:**
  - Always enabled with `reasoning_effort="max"` and `extra_body={"thinking": {"type": "enabled"}}`.
  - **NEVER pass** `temperature`, `top_p`, `presence_penalty`, or `frequency_penalty` when thinking is enabled.
- **Multi-Turn Tool Loop Invariant:**
  - Every assistant message containing `tool_calls` MUST preserve its exact `reasoning_content` field when appended to the active turn's message history (required by DeepSeek API).
- **Parallel Tool Call Safety:**
  - DeepSeek V4.1 may emit parallel tool calls. The executor MUST allow parallel execution ONLY for pure read-only tools (`memory_read`, `notif_list`, `app_list`). Any GUI-mutating action MUST execute strictly one at a time, followed by `ui.wait_idle` and fresh `ui.observe` before executing a subsequent GUI action (if the model batches two GUI actions, execute only the first and return a structured tool message noting the second was deferred pending re-observation).

---

## 6. Device Arbitration & Human Pacing (M3+)

- **Single `DeviceLease` Arbiter:**
  - Priority order: `HUMAN_TAKEOVER (100) > INTERACTIVE_MISSION (50) > PROACTIVE_WATCH (10)`.
  - If a higher-priority lease arrives, lower-priority runs pause cleanly at the next step boundary.
- **Notification Burst Debouncer:**
  - Per `(package_name, conversation_key)` debounce window (default `4.0s`, max hold `15.0s`): when someone sends multiple rapid messages, batch them into a single context packet before invoking DeepSeek V4.1.
- **Trust Policy Matrix (per App / Contact):**
  - `observe_only`: log to memory & summarize for user.
  - `draft_approval` (default for external contacts): DeepSeek composes the reply / action plan and queues it in Mission Control Inbox for 1-click user approval.
  - `autonomous`: DeepSeek executes end-to-end with natural pacing (still strictly bounded by Hard Safety Gate).
- **Hard Safety Gate:**
  - Always trips `AWAITING_HUMAN` on: `SCREENSHOT_SECURE_WINDOW`, password input nodes (`isPassword`), detected payment/transfer confirmation UIs, account deletion/security dialogs, or CAPTCHA/human-verification screens.
