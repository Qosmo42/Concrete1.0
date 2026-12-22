# Milestone 1 Task Brief: End-to-End Device Nervous System (`M1`)

> **Assigned to:** Codex (Implementer)
> **Architect / Reviewer:** Antigravity
> **Required Reading First:** `ARCHITECTURE.md` and `CODING_RULES.md` (every rule is binding).

## Goal
Build a working, clean, high-craft **Android Portal APK + Python Host Bridge** that works identically across Android 14–17 devices (tested immediately on the connected **HONOR CRT-AN00 / Android 14** and seamlessly portable to **Google Pixel / Android 15–17** with zero code changes) over `adb forward tcp:18765 tcp:18765`, observes the screen via **Set-of-Mark JPEG + pruned semantic UI tree**, executes **natural-curve gestures & non-IME-hijacking Chinese text input** synchronized by **event-driven UI settle detection**, and streams **real-time notifications** (with `MessagingStyle` history & `RemoteInput` support) over WebSocket JSON-RPC 2.0.

---

## Local Toolchain Facts (Verified on This Machine)
- **OS:** Windows (PowerShell 5.1)
- **JDK:** Java 17 (`JAVA_HOME`)
- **Android SDK:** `%LOCALAPPDATA%\Android\Sdk` (`platforms/android-34`, `build-tools/34.0.0`)
- **Gradle Wrapper:** Pre-installed in `android-portal/gradlew.bat` (Gradle 8.13). Use AGP `8.7.3`, Kotlin `2.0.21`, `compileSdk = 34`, `targetSdk = 34`, `minSdk = 30`, `jvmTarget = "17"`.
- **Python / Package Manager:** `uv` is installed (`host/` must be a standard `uv`-managed Python 3.11+ project).

---

## Deliverables

### Part A: `android-portal/` (Minimal Kotlin Companion APK)
Package / `applicationId`: `dev.phoneagent.portal`

Keep the APK ruthlessly small and focused (~12 Kotlin source files, zero cloud/WebRTC/custom-IME/dashboard bloat):

1. **Dependencies:** Only `androidx.core:core-ktx`, `org.java-websocket:Java-WebSocket:1.6.0`, plus JUnit 4 + `org.json:json:20240303` for JVM unit tests. (Avoid heavy Material/AppCompat UI bloat — `MainActivity` can extend `android.app.Activity` directly with a clean programmatic layout showing: Accessibility status, Notification Listener status, Foreground Service/WS port status, current token copy button, and one-tap Settings shortcuts!)
2. **`core/RootResolver.kt`:**
   - Resolve `service.rootInActiveWindow` plus all `TYPE_APPLICATION` windows with `layer > activeLayer` (sorted by `layer DESC`), deduplicating by `windowId` / object identity.
   - Always recycle `AccessibilityWindowInfo`s and duplicate/unconsumed roots cleanly.
3. **`core/TreePruner.kt`:**
   - Implement exact pruning rules from `ARCHITECTURE.md §4`:
     - Cycle guard (identity set on active path) + max depth `48`.
     - Visibility filtering (`width >= 4`, `height >= 4`, `isVisibleToUser`, `>= 5%` overlap with screen bounds) while preserving ancestors of kept descendants.
     - Collapse non-interactive, non-text layout wrappers (`FrameLayout`, `LinearLayout`, `RelativeLayout`, `ConstraintLayout`, `ViewGroup`, `View`).
     - Fold non-clickable descendant text into clickable parent containers (joined by `" · "`, deduplicated).
     - Compact role normalization (`button`, `input`, `text`, `image`, `checkbox`, `switch`, `list`, `tab`, `webview`, `item`) and short `resource_id` stripping (`pkg:id/foo` -> `foo`).
     - Deterministic reading-order IDs `1..N` sorted by `(bounds.top / 24, bounds.left)`.
   - Also compute a stable `tree_hash` (e.g. first 8 hex chars of SHA-256 over package + pruned nodes' role/text/bounds) so host can detect screen changes reliably.
   - Design `TreePruner` over a pure Kotlin `RawNode` data model so it is **100% JVM unit-testable without Robolectric**!
4. **`core/SettleTracker.kt`:**
   - Receives `onUiEvent(timestampMs, eventType)` from `PortalAccessibilityService` (`TYPE_WINDOW_STATE_CHANGED`, `TYPE_WINDOW_CONTENT_CHANGED`, `TYPE_VIEW_SCROLLED`).
   - Implements `waitIdle(quietMs: Long, timeoutMs: Long): SettleResult(settled, elapsedMs, eventCount)` using proper lock/condition signaling (zero busy-wait loops, zero `Thread.sleep` polling).
   - Pure JVM unit-testable with an injectable clock.
5. **`service/GestureEngine.kt`:**
   - Uses `AccessibilityService.dispatchGesture` with `CompletableFuture` callback (`GestureResultCallback.onCompleted` / `onCancelled`) so calls return true/false ONLY after Android actually finishes the gesture!
   - `tap(x, y, durationMs)`: clean touch stroke.
   - `longPress(x, y, durationMs)`: sustained press.
   - `swipe(startX, startY, endX, endY, durationMs)`: MUST implement a smooth natural curve — initial 5% escape segment (10ms) to break long-press touch slop, subtle perpendicular quadratic arc proportional to distance, and ease-out deceleration pacing.
6. **`service/TextInjector.kt`:**
   - Resolves target node (by `(snapshot_id, node_id)` or `FOCUS_INPUT`).
   - Tier 1: `ACTION_SET_TEXT` (if `clear == false` and node has non-empty non-hint text, append cleanly; if `clear == true`, replace directly).
   - Tier 2 (only if `ACTION_SET_TEXT` returns false): click/focus node -> set `ClipboardManager` primary clip -> `ACTION_PASTE`.
   - If `submit == true` and node supports `ACTION_IME_ENTER` (API 30+), perform `ACTION_IME_ENTER`.
   - Return explicit method used (`"set_text"` or `"clipboard_paste"`) or fail with `-32004 ACTION_FAILED`.
7. **`service/ScreenshotCapture.kt`:**
   - Single long-lived `ExecutorService` (never allocate per call).
   - Uses API 30+ `AccessibilityService.takeScreenshot(Display.DEFAULT_DISPLAY, ...)`.
   - Scales down proportionally so `max(width, height) <= max_image_dim` (default `1080`), compresses to JPEG (`jpeg_quality`, default `82`), and deterministically closes `HardwareBuffer` + recycles both source and scaled `Bitmap`s in `finally`.
   - Maps `ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT` -> structured error `SCREENSHOT_COOLDOWN` (with `retry_after_ms`), and `ERROR_TAKE_SCREENSHOT_SECURE_WINDOW` -> structured error `SCREENSHOT_SECURE_WINDOW`.
8. **`service/PortalNotificationService.kt`:**
   - Extends `NotificationListenerService`.
   - Extracts `key`, `package_name`, `post_time_ms`, `title`, `text`, `big_text`, `sub_text`, `conversation_title`, `is_ongoing`, `messages` (parsed from `Notification.EXTRA_MESSAGES` / `MessagingStyle` bundles!), and `has_inline_reply` (detecting `Action` with `RemoteInput`).
   - Maintains a thread-safe bounded ring buffer (last 50 notifications) + active `StatusBarNotification` lookup map for `notif.list` and `notif.reply` (`RemoteInput.addResultsToIntent` + `action.actionIntent.send`).
   - Pushes `event.notification_posted` and `event.notification_removed` to `PortalWsServer`.
9. **`service/PortalForegroundService.kt` + `server/PortalWsServer.kt` + `TokenProvider.kt`:**
   - `PortalForegroundService`: persistent foreground service using **`foregroundServiceType="specialUse"`** (MUST include `<property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Local device automation WebSocket bridge" />` in `AndroidManifest.xml`; **DO NOT use `dataSync`**, which enforces a 6-hour kill timeout on Android 15+/Pixel!) hosting `PortalWsServer` on `127.0.0.1:18765` with `isReuseAddr = true`.
   - `PortalWsServer`: authenticates Bearer token (`Authorization: Bearer <token>` or `?token=<token>`), dispatches all 13 canonical JSON-RPC 2.0 methods from `ARCHITECTURE.md §3` on a single serialized command executor (preventing concurrent gesture races) while allowing `system.ping` / `notif.list` on a lightweight executor.
   - `TokenProvider`: minimal exported `ContentProvider` (`content://dev.phoneagent.portal/token`, protected or ADB-shell-readable) so `bootstrap_device.ps1` / host can fetch the generated local token over ADB without manual copy-paste.
   - Snapshot node cache: `ui.observe` stores a bounded recent map of `snapshot_id -> Map<Int, NodeHandle>` (storing bounds + accessibility node reference or stable bounds/locator; **CRITICAL**: do NOT leak unrecycled `AccessibilityNodeInfo`s across snapshots — recycle the previous snapshot's nodes immediately when a new snapshot is taken or clear on disconnect!).

---

### Part B: `scripts/bootstrap_device.ps1`
A crisp, idempotent Windows PowerShell 5.1 script supporting optional `-DeviceSerial` and `-SkipBuild`:
1. Ensures `android-portal/local.properties` points to `$env:LOCALAPPDATA\Android\Sdk` (or `$env:ANDROID_HOME`).
2. Builds debug APK via `.\gradlew.bat :app:assembleDebug` (unless `-SkipBuild`).
3. Installs via `adb install -r` onto target device.
4. Applies HONOR / Android 14 setup commands cleanly:
   - `adb shell appops set dev.phoneagent.portal ACCESS_RESTRICTED_SETTINGS allow`
   - `adb shell dumpsys deviceidle whitelist +dev.phoneagent.portal`
   - `adb shell cmd notification allow_listener dev.phoneagent.portal/dev.phoneagent.portal.service.PortalNotificationService`
   - Starts `PortalForegroundService` / `MainActivity`.
5. Sets up `adb forward tcp:18765 tcp:18765`.
6. Reads token via `adb shell content query --uri content://dev.phoneagent.portal/token` and prints connection readiness (plus Accessibility toggle instruction if `a11y_connected` is still false).

---

### Part C: `host/` (Python 3.11+ `uv` Project — Device Client, SoM Annotator & CLI)
1. **`host/pyproject.toml`:**
   - Dependencies: `pydantic>=2.9`, `websockets>=13.0`, `pillow>=10.4`, `typer>=0.12`, `rich>=13.9`.
   - Dev dependencies: `pytest>=8.3`, `pytest-asyncio>=0.24`, `ruff>=0.7`.
   - Script entrypoint: `phone-agent = "phone_agent.cli:app"`.
2. **`phone_agent/device/protocol.py`:**
   - Strict Pydantic v2 models matching `ARCHITECTURE.md §3` field-for-field (`PingResult`, `UiNode`, `ScreenshotData`, `ObserveResult`, `SettleResult`, `NotificationEvent`, `RpcError`, typed `PortalRpcError` exception carrying `code`, `message`, `data`).
3. **`phone_agent/device/ws_client.py`:**
   - Clean async WebSocket JSON-RPC 2.0 client (`PortalClient`) with:
     - Request-ID correlation (`asyncio.Future`), per-call timeouts, explicit `PortalRpcError` raising.
     - Async event queue / subscriber callback for `event.notification_posted` and `event.notification_removed`.
     - Explicit `connect()` / `close()` async context manager.
4. **`phone_agent/device/adb.py`:**
   - Thin async wrapper over `adb` (`asyncio.create_subprocess_exec`, never shell=True) strictly for OS primitives Portal cannot do alone:
     - `fetch_portal_token()` (queries `content://dev.phoneagent.portal/token`)
     - `setup_forward(local_port=18765, remote_port=18765)`
     - `wake_and_check_screen()` (checks `dumpsys power` / `dumpsys window`, wakes screen if off)
     - `open_deep_link(uri, package_name=None)` (`am start -a android.intent.action.VIEW -d ...`)
     - `push_media(local_path, remote_dir="/sdcard/Pictures/PhoneAgent")` -> pushes file AND triggers `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE` so social apps immediately see it in Gallery!
     - `screencap_jpeg(max_image_dim=1080, jpeg_quality=82)` (used ONLY when `ui.observe` returns `screenshot_error == "SCREENSHOT_COOLDOWN"`).
5. **`phone_agent/device/som.py`:**
   - `annotate_screenshot(jpeg_bytes: bytes, nodes: list[UiNode], screen_size: tuple[int, int]) -> bytes`:
     - Maps full-screen node bounds proportionally onto resized screenshot dimensions.
     - Draws crisp, high-contrast Set-of-Mark bounding boxes (subtle semi-transparent outline + compact solid numbered pill `[1]`, `[2]` placed cleanly at top-left without obscuring center text) for interactive nodes (`clickable || editable || scrollable || checkable`).
     - Returns JPEG bytes (`quality=84`).
   - `format_semantic_tree(obs: ObserveResult) -> str`:
     - Renders an ultra-compact, LLM-ready representation (header with package/activity/keyboard + 1 line per node: `[id] role "text" (flags) [x1,y1,x2,y2]`).
6. **`phone_agent/device/controller.py`:**
   - Unified `PhoneController` combining `PortalClient` + `AdbShell` + `som`:
     - `observe(include_screenshot=True, annotate_som=True)` -> handles `SCREENSHOT_COOLDOWN` cleanly via `adb.screencap_jpeg`, while propagating `SCREENSHOT_SECURE_WINDOW` explicitly without faking a screenshot!
     - `tap_node`, `tap`, `long_press`, `swipe`, `input_text`, `global_action`, `launch_app` — each automatically calls `wait_idle()` after mutating the UI (zero `sleep()`).
7. **`phone_agent/cli.py`:**
   - `phone-agent ping` — verifies ADB forward, token fetch, WS connection, and prints Portal status.
   - `phone-agent inspect --out <dir>` — captures live observation, saves `raw.jpg`, `som.jpg`, and `tree.txt`, prints timing & token-size estimate.
   - `phone-agent watch-notifs` — streams live `event.notification_posted` events cleanly to terminal.
   - `phone-agent input --text "..." [--node N] [--clear]` — tests live Chinese text injection.

---

## Required Automated Tests (Must Pass Before Handoff)
1. **Android JVM unit tests** (`android-portal`: `.\gradlew.bat :app:testDebugUnitTest`):
   - `TreePrunerTest`: wrapper collapse, clickable-parent text folding, off-screen/tiny node culling, ancestor preservation, cycle & max-depth protection, deterministic reading-order IDs, stable `tree_hash`.
   - `SettleTrackerTest`: settles after `quietMs` with no events, resets debounce window on bursts, hits `timeoutMs` cleanly on continuous chatter.
   - `ProtocolTest`: JSON-RPC success/error/event serialization parity.
2. **Android APK build** (`.\gradlew.bat :app:assembleDebug` succeeds cleanly).
3. **Host Python tests & lint** (`host`: `uv run pytest` and `uv run ruff check .`):
   - `test_protocol.py`: round-trip schema parity with Kotlin wire format (including `SCREENSHOT_COOLDOWN`, `SCREENSHOT_SECURE_WINDOW`, `MessagingStyle` notification payloads).
   - `test_som.py`: coordinate scaling from `1080x2388` to resized `488x1080` JPEG, badge rendering without crash on edge bounds, compact tree formatting.
   - `test_ws_client.py`: real loopback async WebSocket test verifying JSON-RPC correlation, structured `PortalRpcError` propagation, and server-push event streaming.

---

## Explicit Non-Goals for M1 (Do NOT Implement Yet)
- Do NOT implement DeepSeek V4.1 LLM client or Agent loop (that is M2).
- Do NOT implement SQLite memory, DeviceArbiter, notification debouncer, or MCP server (M2/M3).
- Do NOT implement Web UI (M4).
- Do NOT add custom IME keyboard, cloud login, WebRTC streaming, or SMS bridge.
