# Coding Rules & Anti-Defensive Programming Constitution

> **Read this before writing a single line of code.** Code that violates these rules will be rejected in review and reverted rather than patched over.

## 1. Anti-Defensive Programming Rules (Zero Tolerance)

1. **Fail Fast at Boundaries, Trust Internal Invariants:**
   - Validate untrusted external inputs ONCE at system boundaries (JSON-RPC ingress, HTTP/MCP ingress, LLM tool argument parsing, ADB stdout parsing).
   - Inside internal modules, rely on strict static types (Kotlin non-null types, Python Pydantic v2 / typed dataclasses). Do NOT litter internal functions with redundant `if x is None`, `isinstance(...)`, or `getattr(obj, "foo", None)` checks for guaranteed fields.

2. **No Silent Error Swallowing:**
   - NEVER write `except Exception: pass`, `catch (_: Exception) {}`, or return fake empty data (`return []`, `return ""`, `return True`) when an operation actually failed.
   - Exceptions must either be translated at a boundary into a **typed, machine-readable error** (see `ARCHITECTURE.md` error codes) OR propagate cleanly so bugs surface immediately.

3. **No Blind `sleep()` Synchronization:**
   - NEVER use `time.sleep(...)` / `Thread.sleep(...)` to "hope the UI finished loading".
   - Wait on explicit events (`ui.wait_idle` backed by `AccessibilityEvent` quiet-window debounce, or explicit condition predicates with structured timeouts).
   - The ONLY permitted timed waits are: (a) gesture stroke duration / intentional human-pacing delay in the pacing module, and (b) WebSocket reconnect backoff.

4. **No Unrequested Fallback Labyrinths or Compatibility Shims:**
   - Do NOT invent 3 fallback layers "just in case". Only implement fallbacks explicitly specified in `ARCHITECTURE.md` (specifically: `ACTION_SET_TEXT` -> `clipboard_paste`, and `SCREENSHOT_COOLDOWN` -> host ADB `screencap`).
   - Do NOT add legacy alias endpoints, dual parameter names (`package` AND `packageName`), or unused abstraction interfaces (`IWebSocketTransportFactoryImpl`).

5. **No Speculative Retry Loops:**
   - Do NOT wrap broken actions in `for _ in range(3): try: ...`. Retries hide root causes and cause double-taps / duplicate messages sent to real people!
   - If an action fails, report the exact failure once to the caller / agent loop so it can re-observe and decide intelligently.

## 2. Structural & Aesthetic Standards

1. **Small, Sharp, Single-Responsibility Files:**
   - Target `< 250` lines per file. If a file grows past `350` lines, split along a clean domain boundary.
   - Delete dead code immediately; zero commented-out blocks, zero `TODO: handle later` placeholders in shipped paths.

2. **Strict Schema Parity:**
   - Wire schemas in Kotlin (`Protocol.kt`) and Python (`protocol.py`) MUST match field-for-field with zero undocumented keys.
   - Every RPC method and error code must match `ARCHITECTURE.md`.

3. **Resource Hygiene (Android Critical):**
   - Every `AccessibilityNodeInfo`, `AccessibilityWindowInfo`, `Bitmap`, and `HardwareBuffer` MUST be deterministically closed/recycled in `finally` / `use` blocks.
   - Reuse single long-lived executors/dispatchers; NEVER allocate a new `ExecutorService` per RPC request.

4. **Observability Over Printf Spam:**
   - Structured logging (`structlog` or stdlib structured logger in Python; concise `Log.i/w/e` tags in Kotlin). Log state transitions, latency, and errors — never dump base64 images into logs.

## 3. Verification Discipline

- Every milestone MUST include focused, fast, deterministic unit tests for pure logic (tree pruning, SoM coordinate mapping, protocol serialization, debounce/arbiter logic) that run with zero mocks of trivial getters.
- Never weaken or skip an assertion to make a test pass.
