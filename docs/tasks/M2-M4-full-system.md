# Milestones 2–4 Full-System Task Brief (`M2–M4`)

> **Assigned to:** Codex (Implementer)
> **Architect / Reviewer:** Antigravity
> **Baseline:** Commit `d140cfa` (`M1` Android Portal APK + Python Device Bridge sealed with 93 passing tests).
> **Required Reading First:** `ARCHITECTURE.md`, `CODING_RULES.md`, and `docs/ROADMAP.md`. Every anti-defensive rule remains strictly binding across the entire `host/` codebase. Do NOT touch `android-portal/` or `scripts/bootstrap_device.ps1` unless a real defect blocks M2–M4 (none expected).

---

## Goal
Complete the entire remaining host stack (**M2 DeepSeek V4.1 Multimodal Max-Thinking Agent Kernel + SQLite Memory + Hard Safety Gate**, **M3 Unified Device Arbiter + Notification Burst WatchDaemon + Passive MCP Server**, and **M4 Live Mission Control Web UI**) as ONE clean, unified, zero-bloat Python architecture under `host/phone_agent/`.

---

## Key Architectural Invariants (Non-Negotiable)

1. **Single Device Owner (`PhoneAgentRuntime` inside `daemon`):**
   - `phone-agent daemon` is the single runtime process owning `PortalClient`, `AdbShell`, `PhoneController`, `MemoryStore`, `DeviceArbiter`, `DeepSeekClient`, `AgentKernel`, `WatchDaemon`, `EventBus`, and the FastAPI Mission Control + local Control API on `http://127.0.0.1:18780`.
   - `phone-agent mcp` (stdio default, or `streamable-http`) is a **thin passive client** talking to the running local Daemon over `http://127.0.0.1:18780` using `httpx.AsyncClient(base_url=..., trust_env=False)` (**MUST set `trust_env=False`** so a Windows system proxy NEVER intercepts localhost traffic!). This guarantees MCP, WatchDaemon, and Web UI share ONE `DeviceArbiter`, ONE live viewport, ONE Approval Inbox, and ONE Emergency Stop.
2. **Zero Heavy Frameworks:**
   - Do NOT add LangChain, LlamaIndex, SQLAlchemy, React, or Node/npm build steps.
   - Use direct `openai.AsyncOpenAI`, stdlib `sqlite3` (WAL mode + foreign keys + parameterized SQL), `fastapi` + `uvicorn`, official `mcp` SDK (`mcp.server.fastmcp.FastMCP`), and self-contained offline ES6/CSS static assets for Mission Control (zero external CDN scripts/fonts).
3. **Strict File Discipline:**
   - Target `< 250` lines per file (max `350`). Split cleanly by domain responsibility.
   - Zero `time.sleep` / `asyncio.sleep` for UI synchronization (only injectable async sleeper for intentional human-pacing delay and debouncer timer scheduling).
   - Zero silent `except Exception: pass` or speculative retry loops.

---

## Dependencies (`host/pyproject.toml`)
Add ONLY these runtime dependencies (keeping existing M1 deps intact):
- `openai>=1.60`
- `httpx>=0.28`
- `fastapi>=0.115`
- `uvicorn[standard]>=0.32`
- `mcp>=1.9`

---

## Module Blueprint & Exact Contracts

### 1. Configuration (`host/phone_agent/config.py`)
Single strict Pydantic v2 `Settings` model (explicit env loading via `Settings.from_env()` reading process env + optional `.env` file in CWD/repo root without silent fallbacks):
- `deepseek_api_key: str | None = None` (`DEEPSEEK_API_KEY`; validated lazily when creating `DeepSeekClient` so daemon/UI/tests boot cleanly without a key)
- `deepseek_base_url: str = "https://api.deepseek.com"` (`DEEPSEEK_BASE_URL`)
- `deepseek_model: str = "deepseek-flash"` (`DEEPSEEK_MODEL`)
- `deepseek_reasoning_effort: Literal["none", "low", "high", "max"] = "max"` (`DEEPSEEK_REASONING_EFFORT`)
- `data_dir: Path = Path.home() / ".phone-agent"` (`PHONE_AGENT_DATA_DIR`)
- `daemon_host: str = "127.0.0.1"` (`PHONE_AGENT_HOST`)
- `daemon_port: int = 18780` (`PHONE_AGENT_PORT`)
- `portal_port: int = 18765` (`PHONE_AGENT_PORTAL_PORT`)
- `device_serial: str | None = None` (`PHONE_AGENT_SERIAL`)
- `watch_debounce_s: float = 4.0`
- `watch_max_hold_s: float = 15.0`
- `max_agent_steps: int = 25`
- `visual_history_window: int = 3`

---

### 2. Persistent Structured Memory (`host/phone_agent/memory/store.py` & `models.py`)
SQLite database at `{data_dir}/memory.db` (`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;`), wrapped cleanly with typed Pydantic models and parameterized SQL:

#### Tables
1. `contacts`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `platform TEXT NOT NULL` (e.g. `com.tencent.mm`, `com.twitter.android`, `com.whatsapp`)
   - `handle TEXT NOT NULL` (display handle / conversation title / ID)
   - `display_name TEXT NOT NULL DEFAULT ''`
   - `notes TEXT NOT NULL DEFAULT ''` (relationship notes, preferences, context)
   - `style_hint TEXT NOT NULL DEFAULT ''` (e.g. "正式简洁", "轻松口语")
   - `trust_level TEXT NOT NULL DEFAULT 'normal'` (`'vip' | 'normal' | 'restricted'`)
   - `updated_at INTEGER NOT NULL` (epoch ms)
   - `UNIQUE(platform, handle)`
2. `conversation_log`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `platform TEXT NOT NULL`
   - `conversation_key TEXT NOT NULL`
   - `sender TEXT NOT NULL`
   - `direction TEXT NOT NULL CHECK(direction IN ('inbound', 'outbound'))`
   - `body TEXT NOT NULL`
   - `timestamp_ms INTEGER NOT NULL`
3. `app_landmarks`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `package_name TEXT NOT NULL`
   - `name TEXT NOT NULL`
   - `deep_link TEXT NOT NULL DEFAULT ''`
   - `hint TEXT NOT NULL DEFAULT ''`
   - `updated_at INTEGER NOT NULL`
   - `UNIQUE(package_name, name)`
4. `policies`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `scope_type TEXT NOT NULL CHECK(scope_type IN ('global', 'app', 'contact'))`
   - `scope_key TEXT NOT NULL` (`'*'` for global, `package_name` for app, `"{package_name}:{handle}"` for contact)
   - `mode TEXT NOT NULL CHECK(mode IN ('observe_only', 'draft_approval', 'autonomous'))`
   - `min_reply_delay_s REAL NOT NULL DEFAULT 3.0`
   - `max_reply_delay_s REAL NOT NULL DEFAULT 8.0`
   - `instructions TEXT NOT NULL DEFAULT ''`
   - `updated_at INTEGER NOT NULL`
   - `UNIQUE(scope_type, scope_key)`
   - **Precedence rule (`resolve_policy(package_name, handle)`):** `contact` > `app` > `global`. Seed default `('global', '*', 'draft_approval', 3.0, 8.0, '')` on DB init if absent.
5. `approvals`:
   - `id TEXT PRIMARY KEY` (e.g. `apr-<uuid8>`)
   - `run_id TEXT NOT NULL`
   - `kind TEXT NOT NULL CHECK(kind IN ('draft_reply', 'safety_gate', 'external_action'))`
   - `status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'executed'))`
   - `platform TEXT NOT NULL DEFAULT ''`
   - `conversation_key TEXT NOT NULL DEFAULT ''`
   - `title TEXT NOT NULL`
   - `proposed_action_json TEXT NOT NULL`
   - `reason TEXT NOT NULL`
   - `created_at INTEGER NOT NULL`
   - `resolved_at INTEGER`
6. `task_runs`:
   - `id TEXT PRIMARY KEY` (e.g. `run-<uuid8>`)
   - `source TEXT NOT NULL CHECK(source IN ('cli', 'web', 'mcp', 'watch'))`
   - `goal TEXT NOT NULL`
   - `status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'paused', 'awaiting_human', 'completed', 'failed', 'cancelled'))`
   - `final_summary TEXT NOT NULL DEFAULT ''`
   - `steps_count INTEGER NOT NULL DEFAULT 0`
   - `started_at INTEGER NOT NULL`
   - `finished_at INTEGER`
7. `task_steps`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `run_id TEXT NOT NULL REFERENCES task_runs(id) ON DELETE CASCADE`
   - `step_no INTEGER NOT NULL`
   - `tree_hash TEXT NOT NULL`
   - `reasoning TEXT NOT NULL`
   - `tool_calls_json TEXT NOT NULL`
   - `tool_results_json TEXT NOT NULL`
   - `created_at INTEGER NOT NULL`

---

### 3. DeepSeek V4.1 Multimodal Max-Thinking Client (`host/phone_agent/llm/deepseek.py`)
Must strictly obey DeepSeek V4.1 API contracts (verified Dec 2026):
- Uses `openai.AsyncOpenAI(api_key=..., base_url=...)`.
- Request payload:
  - `model = settings.deepseek_model` (default `"deepseek-flash"`)
  - `stream = True`
  - When `reasoning_effort != "none"`:
    - `reasoning_effort = settings.deepseek_reasoning_effort` (default `"max"`)
    - `extra_body = {"thinking": {"type": "enabled"}}`
    - **NEVER pass** `temperature`, `top_p`, `presence_penalty`, or `frequency_penalty`!
  - When `reasoning_effort == "none"`:
    - `extra_body = {"thinking": {"type": "disabled"}}`
- Stream assembly:
  - Extracts `delta.reasoning_content` (via `getattr(delta, "reasoning_content", None)`), `delta.content`, and incremental `delta.tool_calls` (indexed by `tc.index`).
  - Invokes optional async callbacks `on_reasoning_delta(text)` and `on_content_delta(text)` in real time for Mission Control streaming.
  - Returns typed `ModelTurn(reasoning_content: str, content: str, tool_calls: list[ToolCall], finish_reason: str)`.
- Message history contract (`ConversationBuilder`):
  - Assistant turns with `tool_calls` MUST include `"reasoning_content": turn.reasoning_content` in the serialized message dict (required by DeepSeek Thinking Mode to avoid 400 errors!).
  - Multimodal screenshots (`{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}`) MUST ONLY appear in `role: "user"` observation messages (NEVER inside `role: "assistant"` messages!).
  - **Rolling Visual Window:** Retain `image_url` blocks on only the most recent `visual_history_window` (default 3) observation messages; older observation messages automatically downgrade their image part to a concise text note `[previous screenshot omitted · tree_hash=<hash>]` while preserving full text, reasoning, and tool history.
- Provide a clean `ModelClient` Protocol interface so `AgentKernel` tests can inject a deterministic fake multimodal model with zero network calls.

---

### 4. Hard Safety Gate, Tool Registry & Agent Kernel (`host/phone_agent/agent/`)

#### A. `agent/safety.py` — `SafetyGate`
Pure, deterministic, fail-closed safety inspection:
- `inspect_observation(obs: ObserveResult) -> SafetyVerdict`:
  - Checks visible node text/desc/hint/resource_id and activity/package for hard triggers (case-insensitive):
    - `secure_window`: `obs.screenshot_error == "SCREENSHOT_SECURE_WINDOW"` (also caught directly when `PhoneController.observe` raises `PortalRpcError(-32011)`)
    - `payment`: patterns such as `确认支付`, `立即付款`, `免密支付`, `确认转账`, `支付密码`, `confirm payment`, `pay now`, `send money`, `authorize payment`
    - `credentials`: `输入密码`, `登录密码`, `enter password`, `passcode`, `two-factor`, `2fa code`, `cvv`
    - `verification`: `人机验证`, `安全验证`, `滑动验证`, `图形验证码`, `captcha`, `verify you are human`, `cloudflare turnstile`
    - `account_danger`: `注销账号`, `永久删除账号`, `delete account`, `deactivate account`
- `inspect_action(tool_name, args, obs, policy: Policy) -> SafetyVerdict`:
  - Blocks `input_text` targeting a password-labeled field.
  - When `policy.mode == "draft_approval"` and the action sends an external message (`reply_notification`, OR `input_text(..., submit=True)` / `tap_node` on a send button `发送` / `Send` / `回复` / `Reply` / `发布` / `Post` inside an external messaging/social app), intercepts BEFORE execution with `verdict.kind = "draft_reply"` so the kernel queues an editable Approval item instead of sending!
  - When `policy.mode == "observe_only"`, blocks any mutating GUI or reply action cleanly.

#### B. `agent/tools.py` — Explicit Tool Registry & Parallel/Serial Policy
Define strict OpenAI JSON-schema function definitions split explicitly into two sets:
- **Read-only tools (safe to execute in parallel via `asyncio.gather`):**
  - `memory_get_contact(platform, handle)`
  - `memory_upsert_contact(platform, handle, display_name?, notes?, style_hint?, trust_level?)`
  - `memory_list_landmarks(package_name?)`
  - `memory_save_landmark(package_name, name, deep_link?, hint?)`
  - `notif_list()`
  - `app_list()`
- **Mutating / Terminal tools (STRICTLY ONE per turn; subsequent mutating calls in the same model batch MUST return `{"status": "deferred", "reason": "Only one GUI-mutating action executes per screen observation; re-evaluate on the updated screen."}`):**
  - `tap_node(node_id: int)`
  - `tap(x: int, y: int)`
  - `long_press(x: int, y: int, duration_ms?: int)`
  - `swipe(start_x: int, start_y: int, end_x: int, end_y: int, duration_ms?: int)`
  - `input_text(text: str, node_id?: int, clear?: bool, submit?: bool)`
  - `global_action(action: "back"|"home"|"recents"|"notifications")`
  - `launch_app(package_name: str, deep_link?: str)`
  - `reply_notification(key: str, text: str)`
  - `request_human_approval(reason: str, kind?: "draft_reply"|"external_action", proposed_text?: str, conversation_key?: str)`
  - `finish(summary: str)`

#### C. `agent/kernel.py` — `AgentKernel`
Clean `Observe -> SafetyCheck -> Think(max) -> Dispatch -> Settle -> LoopCheck` loop:
- System prompt frames DeepSeek V4.1 as a **thoughtful, high-judgment autonomous Phone Agent** (NOT a mechanical instant-reply bot): check full context before acting, respect contact notes & style hints, never guess on sensitive/ambiguous matters, use `request_human_approval` whenever unsure or when policy requires approval.
- **Natural Pacing (`agent/pacing.py`):** Injectable async sleeper (`sleep_fn=asyncio.sleep`) applied ONLY before executing an autonomous outbound reply (`reply_notification` or confirmed send) using randomized delay in `[policy.min_reply_delay_s, policy.max_reply_delay_s]`. Never used as UI synchronization!
- **Stall / Loop Detector:** Tracks `(obs.result.tree_hash, tool_name, canonical_args)`. If the same `tree_hash` persists across 2 consecutive mutating actions or the exact action repeats on the same screen hash, appends an explicit diagnostic warning in the next `user` observation turn (`[STALL_DETECTED] Previous action did not change the screen ... Try a different approach or escalate.`).
- **Preemption & Cancellation:** Checks `lease.preempted` and `cancel_event` before every model call and before every mutating action.
- **Approval Resolution:** When a pending `draft_reply` or `external_action` approval is approved (optionally with `edited_text`), `AgentKernel.execute_approved(approval_id, edited_text)` executes the exact approved action under a fresh `INTERACTIVE_MISSION` lease and marks it `executed`.

---

### 5. Device Arbiter, Notification Debouncer & WatchDaemon (`host/phone_agent/daemon/`)

1. **`daemon/arbiter.py` — `DeviceArbiter`:**
   - Priority enum: `PROACTIVE_WATCH = 10`, `INTERACTIVE_MISSION = 50`, `HUMAN_TAKEOVER = 100`.
   - `acquire(priority, owner_id, wait=True) -> AsyncContextManager[DeviceLease]`:
     - Only ONE holder at a time.
     - If a higher-priority requester arrives while a lower-priority holder holds the lease, immediately sets `current_holder.preempted.set()` and wakes waiters; higher-priority waiters are served ahead of lower-priority waiters.
     - `emergency_stop()` acquires/locks `HUMAN_TAKEOVER` persistently (`takeover_active = True`), sets `preempted` on current holder, cancels active autonomous tasks, and rejects autonomous acquisitions until `release_takeover()` is called explicitly by the user!
2. **`daemon/debouncer.py` — `NotificationDebouncer`:**
   - Groups events by `(package_name, conversation_key)` where `conversation_key = event.conversation_title or event.title or event.key`.
   - Ignores `event.is_ongoing == True` and `event.package_name == "dev.phoneagent.portal"`.
   - Pure async scheduler with injectable `clock` & `sleep_fn` so unit tests run instantaneously (0ms real sleep!):
     - Flushes a `NotificationBatch` when `quiet_s` elapses after the latest event in that conversation OR `max_hold_s` elapses since the first buffered event in that burst.
3. **`daemon/watch.py` — `WatchDaemon`:**
   - Consumes `PortalClient.events()` (`Posted` events), pushes through `NotificationDebouncer`.
   - On batch flush:
     - Records inbound messages into `conversation_log`.
     - Broadcasts `notification.batch` on `EventBus`.
     - Resolves `Policy` for `(batch.package_name, batch.conversation_key)`:
       - `observe_only`: done (logged + visible in UI).
       - `draft_approval` / `autonomous`: submits a `PROACTIVE_WATCH` run to `AgentKernel` with full batch context, recent conversation history from SQLite, contact memory, and policy instructions.
4. **`daemon/runtime.py` — `PhoneAgentRuntime` & `EventBus`:**
   - Single composition root managing device lifecycle (connected vs disconnected/offline mode cleanly without crashing), `EventBus` (pub-sub to WebSocket clients with bounded per-subscriber queues so slow browsers never block the daemon), active run tasks, approval actions, and Emergency Stop.

---

### 6. Passive MCP Server (`host/phone_agent/mcp/server.py`)
Built with official `mcp.server.fastmcp.FastMCP("phone-agent")`, delegating to the running local Daemon via `httpx.AsyncClient(base_url=daemon_url, trust_env=False)`:
- Expose **exactly these 9 high-semantics tools**:
  1. `phone_status()`
  2. `phone_observe(include_screenshot: bool = True, annotate_som: bool = True)` -> returns `[TextContent(tree_text), ImageContent(type="image", data=b64, mimeType="image/jpeg")]` (or text-only if `include_screenshot=False`)
  3. `phone_act(action: Literal["tap_node","tap","long_press","swipe","input_text","global"], node_id: int | None = None, x: int | None = None, y: int | None = None, end_x: int | None = None, end_y: int | None = None, text: str | None = None, clear: bool = False, submit: bool = False, global_action: Literal["back","home","recents","notifications"] | None = None)`
  4. `phone_open_app(package_name: str, deep_link: str | None = None)`
  5. `phone_push_media(local_path: str, remote_dir: str = "/sdcard/Pictures/PhoneAgent")`
  6. `phone_run_goal(goal: str, max_steps: int | None = None)`
  7. `phone_inbox(action: Literal["list","approve","reject"] = "list", approval_id: str | None = None, edited_text: str | None = None)`
  8. `phone_memory(action: Literal["list_contacts","upsert_contact","list_landmarks","save_landmark"], platform: str | None = None, handle: str | None = None, display_name: str | None = None, notes: str | None = None, style_hint: str | None = None, trust_level: Literal["vip","normal","restricted"] | None = None, package_name: str | None = None, landmark_name: str | None = None, deep_link: str | None = None, hint: str | None = None)`
  9. `phone_policy(action: Literal["list","set"], scope_type: Literal["global","app","contact"] | None = None, scope_key: str | None = None, mode: Literal["observe_only","draft_approval","autonomous"] | None = None, min_reply_delay_s: float | None = None, max_reply_delay_s: float | None = None, instructions: str | None = None)`
- Supports `--transport stdio` (default) and `--transport streamable-http`.
- **Zero UI automation of Codex or Antigravity.**

---

### 7. Live Mission Control Web UI (`host/phone_agent/web/`)
FastAPI app (`web/app.py`) + clean, offline, zero-build static frontend (`web/static/index.html`, `styles.css`, `app.js`):

#### REST & WebSocket API Contract
- `GET /` -> Mission Control SPA (`index.html`), `GET /static/*` -> `styles.css`, `app.js`
- `GET /api/status` -> device connection, Portal ping info, lease owner, takeover flag, watch enabled, model config, pending approvals count
- `POST /api/observe` -> `{ "include_screenshot": bool, "annotate_som": bool }` -> observation metadata + base64 JPEG + formatted tree
- `POST /api/act` -> single manual/MCP device action (acquires appropriate lease; manual UI clicks acquire `HUMAN_TAKEOVER` or short `INTERACTIVE_MISSION`)
- `POST /api/apps/launch`, `POST /api/media/push`
- `GET /api/runs`, `POST /api/runs` (`{"goal", "source", "max_steps?"}`), `GET /api/runs/{run_id}`, `POST /api/runs/{run_id}/cancel`
- `GET /api/approvals`, `POST /api/approvals/{approval_id}/approve` (`{"edited_text?"}`), `POST /api/approvals/{approval_id}/reject`
- `GET /api/notifications`
- `GET /api/contacts`, `PUT /api/contacts`, `GET /api/landmarks`, `PUT /api/landmarks`
- `GET /api/policies`, `PUT /api/policies`
- `POST /api/watch/toggle` (`{"enabled": bool}`)
- `POST /api/emergency-stop` (`{"active": bool}`)
- `WS /ws/events` -> live JSON event stream (`status`, `viewport`, `run.started`, `run.reasoning_delta`, `run.step`, `run.finished`, `approval.created`, `approval.resolved`, `notification.batch`)

#### Aesthetic & UX Specification (Mandatory — Taste Bar!)
Build a **Precision Obsidian Flight-Deck Console** (inspired by Linear / Raycast / hardware telemetry tools — zero generic purple-gradient templates, zero emoji clutter, zero external CDN dependencies):
- **Design Tokens:**
  - Canvas `#0B0D10`, Panels `#12151B`, Elevated Inputs/Cards `#171B23`, Hairline Borders `rgba(255, 255, 255, 0.08)`
  - Ink Primary `#E8ECF3`, Ink Muted `#8A94A6`, Ink Dim `#5B6475`
  - Accents: Cobalt `#3B82F6` (active telemetry / thinking), Emerald `#10B981` (online / executed), Amber `#F59E0B` (awaiting human / draft approval), Crimson `#EF4444` (Emergency Stop / Safety Gate)
  - Fonts: UI sans (`"Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif`) + telemetry mono (`"JetBrains Mono", "Cascadia Code", Consolas, monospace`)
- **3-Column 100vh Layout (responsive cleanly down to 1280px):**
  1. **Top Telemetry Bar (52px):** `PhoneAgent` wordmark + connection status pill + current Lease pill (`IDLE` / `MISSION` / `WATCH` / `TAKEOVER`) + active model badge (`deepseek-flash · max`) + Watch toggle switch + prominent **Emergency Stop / Takeover** button.
  2. **Left Column (~360px) — Live Phone Viewport:**
     - Clean dark device bezel framing the live JPEG screen (`Raw` vs `SoM` toggle, `Refresh` button).
     - Direct click-to-tap on the phone canvas (projects display coordinates back to device screen coordinates accurately!) + `Back` / `Home` / `Recents` hardware bar + active package/activity & node-count telemetry footer.
     - Clean offline placeholder state when `--no-device` or USB unplugged (never broken image icon).
  3. **Center Column (flex 1) — Live DeepSeek V4.1 Thinking Stream & Mission Composer:**
     - Active/recent run selector + real-time streaming **Thinking Trace** (`reasoning_content` rendered in crisp monospace cards with auto-scroll & collapse toggle) interleaved with structured **Tool Call / Action / Settle / Safety** step cards.
     - Docked bottom **Mission Composer** (`textarea` + `Run Mission` / `Cancel` button).
  4. **Right Column (~380px) — Tabbed Operations Deck:**
     - **Inbox** (with live numeric badge): Pending Approval cards showing reason, platform/contact, **editable proposed reply textarea**, `Approve & Execute` / `Reject` buttons.
     - **Watch**: Live incoming/batched notifications stream + recent notifications list.
     - **Memory**: Clean CRUD forms & tables for **Contacts** (handle, notes, style hint, trust level), **Policies** (`global` / `app` / `contact` mode + delay window + custom instructions), and **Landmarks**.

---

### 8. CLI Extensions (`host/phone_agent/cli.py`)
Preserve all 4 M1 subcommands (`ping`, `inspect`, `watch-notifs`, `input`) intact, and add:
- `phone-agent run <goal> [--serial -s] [--max-steps N]` — runs a single DeepSeek V4.1 (`max`) mission directly from CLI with live streamed thinking/steps summary.
- `phone-agent daemon [--serial -s] [--host 127.0.0.1] [--port 18780] [--no-device]` — runs unified Daemon + Live Mission Control Web UI.
- `phone-agent mcp [--daemon-url http://127.0.0.1:18780] [--transport stdio|streamable-http] [--host 127.0.0.1] [--port 18781]` — runs passive MCP Server.

---

## Required Automated Verification (Must All Pass Before Handoff)

Run in `host/`:
1. `uv run pytest` — MUST include thorough, deterministic, zero-real-sleep unit & integration tests for every new subsystem:
   - `test_memory.py`: SQLite WAL init, CRUD for contacts/landmarks/policies/approvals/runs/steps, policy precedence (`contact > app > global`).
   - `test_deepseek.py`: streamed `reasoning_content` + incremental `tool_calls` assembly, `reasoning_effort="max"` & `thinking.type="enabled"`, zero forbidden sampling params (`temperature`/`top_p`/penalties), `reasoning_content` preserved on assistant tool-call turns, `image_url` strictly in `user` turns and pruned beyond `visual_history_window`.
   - `test_safety_and_kernel.py`: `SafetyGate` triggers (`secure_window`, `payment`, `credentials`, `verification`, `account_danger`), `draft_approval` interception creating pending approval instead of sending, parallel read-only + serialized single GUI-mutating tool dispatch with deferred message, stall/loop detector injection, full multi-step fake-model mission E2E + approval execution.
   - `test_arbiter_and_debouncer.py`: priority preemption (`HUMAN_TAKEOVER > INTERACTIVE_MISSION > PROACTIVE_WATCH`), `emergency_stop` cancellation & lock, 4 rapid notifications coalesced into 1 batch via quiet window & `max_hold_s` cap (zero real sleeps via injectable clock/sleeper!), ongoing & self-package filtering.
   - `test_mcp.py`: all 9 MCP tools verified against a real in-process FastAPI daemon (via ASGI/loopback HTTP with `trust_env=False`), including `phone_observe` returning both `TextContent` and `ImageContent`, `phone_run_goal`, `phone_inbox`, `phone_memory`, `phone_policy`.
   - `test_web.py`: FastAPI REST endpoints (status, observe, runs, approvals approve/reject, contacts, policies, emergency-stop), `/ws/events` real-time streaming of `run.reasoning_delta` and `approval.created`, and `/` serving valid HTML + static JS/CSS cleanly.
   - All existing 51 M1 tests MUST remain green!
2. `uv run ruff check .` and `uv run ruff format --check .` -> 0 errors.
3. Verify `android-portal` (`.\gradlew.bat :app:testDebugUnitTest`) remains green (if untouched, confirm clean `git status` on `android-portal/`).
4. Do NOT commit (`git commit`) — leave clean working tree changes for Architect full-system audit & live browser verification!
