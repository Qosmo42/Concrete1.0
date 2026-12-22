# Mini Spinnaker Journal

Living, append-only log of findings, hypotheses, the step-by-step plan, reasoning/decisions, open questions,
and test evidence. Conventions: `F#` finding, `H#` hypothesis, `D#` decision, `E#` evidence entry, `OQ#` open
question. Dates are UTC.

## Current status

| Milestone | Status | Gate evidence |
|---|---|---|
| M0 Environment, research log, docs skeleton | Done | E001 |
| M1 Domain model, SQLite store, simulated cloud | Done | E002 |
| M2 HTTP server and resource API | Done | E003 |
| M3 Pipelines, executor, expressions, triggers | Done | E004 |
| M4 Deployment strategies and safe rollback | Done | E005 |
| M5 Browser console, demo seed, Playwright E2E | Done | E006 |
| M6 Hardening, full verification, final docs | Done | E007, E008 |

---

## 2026-12-20 — Initial research and plan (M0)

### Findings

- **F1 — What Spinnaker is.** Open-source, multi-cloud continuous-delivery platform created at Netflix
  (Apache-2.0). Two core feature sets: application management (applications → clusters → server groups;
  load balancers and firewalls) and application deployment (pipelines of stages; manual, cron, webhook, CI,
  and registry triggers; deployment strategies). Sources: `https://spinnaker.io/`,
  `https://spinnaker.io/docs/concepts/`, `https://github.com/spinnaker` org listing (fetched 2026-12-20).
- **F2 — Pipeline model.** A pipeline is stage configuration (parameters, triggers, concurrency) plus a DAG
  of stages. Each stage can depend on one or more upstream stages, enabling sequential paths, parallel
  branches, and joins. Stage types include Deploy, Manual Judgment, Wait, Webhook, Resize/Disable/Enable/
  Destroy Server Group, Rollback, and more. Source: `https://spinnaker.io/docs/concepts/pipelines/`,
  `https://spinnaker.io/docs/reference/pipeline/stages/`,
  `https://spinnaker.io/docs/guides/user/pipeline/managing-pipelines/`.
- **F3 — Deployment strategies (documented behavior).** Deploy supports Highlander (old server groups are
  removed once the new one is healthy) and Blue/Green, formerly Red/Black (new group is enabled, previous
  group is disabled but kept for rollback). Rollback restores the previous known-good server group and
  ensures it is taking traffic before disabling the current group. Spinnaker also supports deploying with no
  impact on existing server groups. Sources: `https://spinnaker.io/docs/reference/pipeline/stages/`,
  `https://spinnaker.io/docs/guides/tutorials/codelabs/safe-deployments/`.
- **F4 — Triggers and expressions.** Manual execution is always available; common triggers are cron,
  webhooks, and other pipelines. Pipeline expressions use `${...}` syntax based on SpEL and are evaluated at
  the beginning of a stage; parameters and upstream stage data are available. Source:
  `https://spinnaker.io/docs/guides/user/pipeline/triggers/`,
  `https://spinnaker.io/docs/guides/user/pipeline/expressions/`.
- **F5 — Real architecture (behavioral reference).** Deck = browser UI; Gate = API gateway; Orca =
  orchestration engine; Clouddriver = cloud mutations + resource cache; Front50 = metadata persistence;
  Echo = events/notifications; Rosco = image baking; Igor = CI integration; Fiat = authorization; Kayenta =
  canary analysis; Keel = managed delivery. Documented deployment flow: Deck → Gate → Orca (persists
  execution) → Clouddriver (mutates cloud, persists task) → Orca polls task and instance health → Deck polls
  execution status. Sources: `https://spinnaker.io/docs/reference/architecture/microservices-overview/`,
  `https://spinnaker.io/docs/reference/architecture/load/`.
- **F6 — Environment.** Base Python 3.14.7; `uv 0.13.17`; Node 26.15.1; Go 1.27.4; Java 25.0.5.1; Chrome
  159.0.8154.58; Playwright Python with cached Chromium available; port 8770 free (8765/8766 belong to prior
  Roblox tooling, 8787 is the Nightwatch radar). `.venv` created with CPython 3.12.16 via uv containing
  pytest 9.2.0 and playwright 1.66.1 (dev-only).
- **F7 — Clean-room scope.** Spinnaker is Apache-2.0, but per user decision this project uses original code
  from public docs/observed behavior only; no source, logos, UI art, or assets copied. The mini collapses
  the microservice architecture into one process with logically separated modules and is not API-compatible
  with Spinnaker.
- **F8 — Existing global instructions.** `~/.claude/CLAUDE.md` already exists (4230 bytes,
  SHA-256 `b58967c2af544a420096373f8539b4021a4ef3d7092751d7d103b22fd797e452`) with Roblox, Roblox workflow,
  working-style, and Mini-Metaflow sections. Per user decision it is extended by appending only; existing
  content must remain byte-identical.

### Hypotheses (verdicts recorded at final gate)

- **H1 — Core pipeline semantics fit a single process.** A SQLite-backed DAG executor in one Python process
  can reproduce the selected Spinnaker semantics (parallel branches/joins, manual judgment pause/resume,
  manual/webhook/cron triggers, safe failure handling) without microservices. *Verdict: Confirmed (E004,
  E005, E008).*
- **H2 — Simulated cloud is sufficient for strategy semantics.** Explicit `enabled` and health states plus
  deterministic LB routing are enough to demonstrate and test Highlander, Red/Black, and safe rollback
  ordering. *Verdict: Confirmed (E002, E005, E008; simplified traffic/health model documented).*
- **H3 — Idempotency keys make recovery safe.** Recording `(execution_id, stage_id)` operation keys prevents
  duplicate server groups/resources when running stages are re-driven after a server restart. *Verdict:
  Confirmed (E004 restart tests; E005; E008).*
- **H4 — Restricted expression/cron subset is sufficient.** A safe, original expression evaluator (paths,
  comparisons, boolean operators, interpolation) plus a 5-field UTC cron parser covers useful conditions and
  triggers with no runtime dependencies. *Verdict: Confirmed (E004).*
- **H5 — Live browser/API testing is deterministic.** Running the real HTTP server with a temp SQLite DB and
  Playwright can verify the console flows reliably and quickly on this machine. *Verdict: Confirmed (E006,
  using system Chrome as the Playwright executable).*

### Step-by-step plan

- [x] **M0** Environment & docs skeleton: project tree, `pyproject.toml`, `.gitignore`, `.venv` (py3.12 +
  pytest + playwright), JOURNAL, project `CLAUDE.md`, append global pointer, verify existing global bytes.
- [x] **M1** Domain model, SQLite store, simulated cloud: errors/config, schema + repositories, resource
  validation, health/capacity/traffic/lifecycle/rollback/audit, unit tests.
- [x] **M2** HTTP server & resource API: router/JSON/errors, app/LB/firewall CRUD, cluster/server-group actions,
  health override, rollback, audit feed, static serving; integration tests.
- [x] **M3** Pipelines, executor, expressions, triggers: validation/DAG, scheduler, expression evaluator, cron,
  manual/webhook/cron triggers, stage types, persistence, concurrency, cancel, restart recovery/idempotency.
- [x] **M4** Deployment strategies & safe rollback end-to-end: Highlander, Red/Black, none; failure paths,
  ordering assertions, crash/restart duplicate prevention.
- [x] **M5** Browser console, demo seed, Playwright E2E: vanilla JS UI, DAG preview, execution controls,
  screenshots/logs.
- [x] **M6** Hardening, full verification, final docs: input/security review, full suite, live smoke, README/
  DESIGN, JOURNAL hypothesis verdicts, limitations, global pointer verification.

### Reasoning & decisions

- **D1 — Clean-room implementation.** Write all code from public documentation and observed behavior. Why:
  user selected clean-room mini-spinnaker; avoids copying source/assets and keeps the exercise focused on
  understanding the mechanisms. Spinnaker is cited only as behavioral inspiration.
- **D2 — Single process instead of microservices.** Collapse Gate/Orca/Clouddriver/Front50/Deck-like roles
  into modules of one Python process. Why: the learning target is delivery semantics (pipelines, stages,
  strategies, safety), not service discovery/network topology; a single process is deterministic, easy to
  run, and testable on this machine.
- **D3 — SQLite + JSON snapshots.** Normalized resource tables plus JSON pipeline/execution snapshots, WAL
  mode, transactional mutations under a store lock. Why: durable execution history and restart recovery with
  no external database; human-inspectable state; sufficient for a single-user local tool.
- **D4 — Simulated cloud provider.** Model applications/clusters/server groups/instances/LBs/firewalls with
  explicit health and traffic rules; configurable health delay/timeout; health overrides. Why: user selected
  simulated cloud; gives deterministic strategy/rollback tests without Docker/Kubernetes/cloud credentials.
- **D5 — Stdlib runtime, dev-only pytest/Playwright.** No third-party runtime imports. Why: portability,
  small trusted surface, and focus on semantics; pytest/Playwright are used only to verify behavior.
- **D6 — Restricted expression language and own cron parser.** Implement a small safe evaluator and 5-field
  UTC cron parser instead of embedding SpEL or adding dependencies. Expressions fail fast on unresolved
  paths. Why: avoids `eval`/arbitrary code execution and keeps the mini self-contained; deviations are
  documented.
- **D7 — Idempotent operations + persisted executions.** Every executor mutation records an operation key;
  startup re-drives RUNNING executions and leaves WAITING manual judgments paused. Why: restart recovery is a
  core property of a CD orchestrator and must not duplicate infrastructure or lose in-flight approvals.
- **D8 — Localhost-only, no auth.** Bind 127.0.0.1 by default and refuse non-loopback binds unless explicitly
  overridden; no users/RBAC (governance extras excluded by user). Why: scope control and honest security
  posture for a local single-user tool.
- **D9 — Docs split.** Full log in this file; project rules in `CLAUDE.md`; architecture in `DESIGN.md`;
  concise pointer appended to `~/.claude/CLAUDE.md`. Why: keeps global instructions small while preserving a
  complete audit trail.

### Open questions

- **OQ1 — Resolved (F20):** mini-specific trigger semantics are defined and documented: 5-field UTC cron,
  at-most-once per matching minute, no backfill; webhook 2xx/3xx success, 4xx fail, 5xx/network retry.
- **OQ2 — Resolved (E002, E004, E007):** no lock/runtime failures observed under 8-thread version allocation,
  parallel branch/join stages, or the 99-test suite; adequate for this local single-user scope.
- **OQ3 — Resolved (F30):** Playwright's bundled Chromium revision 1260 was not present, but launching with
  `executable_path="/usr/bin/google-chrome"` works; E2E tests use system Chrome when present.

### Test evidence

- **E001 — M0 gate (2026-12-20T14:40:19Z). PASS.** `pyproject.toml`, `.gitignore`, project `CLAUDE.md`,
  and `docs/JOURNAL.md` created; `.venv` has pytest 9.2.0 and Playwright importable; global
  `~/.claude/CLAUDE.md` grew from 4230 to 5072 bytes, its original 4230-byte prefix SHA-256
  remained `b58967c2af544a420096373f8539b4021a4ef3d7092751d7d103b22fd797e452` (byte-identical), and the
  appended tail contains `## Mini-Spinnaker project`. Raw log: `docs/evidence/E001-m0.txt`.

---

## 2026-12-20 — M1 domain model, SQLite store, simulated cloud

### Findings

- **F9 — SQLite concurrency/locking model.** A single shared connection guarded by an `RLock` with nested
  transactions implemented as `SAVEPOINT`s works cleanly for serialized API/executor mutations and allows
  composite domain operations without losing rollback atomicity. Verified by unit tests including 8-thread
  concurrent server-group version allocation (unique versions 1..8) and nested-transaction rollback (`E002`).
- **F10 — Health/traffic model.** Effective instance health is derived without writes: an explicit
  `health_override` wins, otherwise an instance is `STARTING` until `ready_at` and then `HEALTHY`. Server-group
  health is `UNHEALTHY` if any instance is unhealthy, `DEPLOYING` if any is still starting, otherwise
  `HEALTHY`. LB routes include only enabled, non-destroyed groups with healthy instances, weighted by healthy
  instance counts (75/25 verified with 3-vs-1 capacity; health override removes a group from the route).
- **F11 — Safe rollback ordering.** Rollback enables a previously disabled target, waits for health, verifies
  the target appears in the LB route with positive traffic, records `rollback.target_routed`, then disables
  the current group and records `rollback.completed`; audit sequence asserted in `E002`. On failure (unhealthy
  target), the target was reverted to disabled if it had been enabled by the rollback, current stayed enabled,
  and `rollback.failed`/`rollback.target_reverted` were recorded.
- **F12 — Slug validation.** Initial regex accepted trailing hyphens (`shop-`); fixed to require the slug end
  with `[a-z0-9]` and still allow single-character slugs; validated by unit tests.

### Decisions

- **D10 — Health overrides + deterministic clock.** Simulated instances use `ready_at` epoch timestamps and an
  optional health override; tests inject a `FakeClock` whose `sleep()` advances virtual time, keeping health
  polling deterministic while production defaults to real time (`0.25s` delay, `0.02s` poll). Why: strategy
  and rollback timing tests must be fast and reproducible.
- **D11 — Audit events as ordering evidence.** Resource operations append structured audit events inside the
  same transaction as the mutation; tests assert event sequence for rollback traffic safety. Why: proves the
  safe-ordering invariant rather than only the final state.
- **D12 — Idempotency records.** Mutating cloud operations accept an optional `operation_key`; if present, the
  first result is stored in the `idempotency` table and replay returns it without re-creating resources
  (verified by duplicate deploy/enable calls in `E002`).

### Test evidence

- **E002 — M1 gate (2026-12-20T14:43:35Z). PASS.** Command: `.venv/bin/python -m pytest -q tests/unit`.
  Result: **29 passed in 0.20s**. Covers validation (slug/capacity/LB/firewall), store persistence/nested
  rollback/cascade, cloud CRUD/health/traffic/resize/selectors/destroy/safe rollback/failure revert/route
  weights/idempotency/concurrent versions/delete guard. First attempt had 3 failures (test setup assumptions
  + trailing-hyphen slug bug) logged in `docs/evidence/E002-m1-attempt1.txt`; fixes applied, final raw log in
  `docs/evidence/E002-m1.txt`.

---

## 2026-12-20 — M2 HTTP server and resource API

### Findings

- **F13 — Threaded HTTP + shared SQLite works.** `ThreadingHTTPServer` with a per-server `API` instance and
  shared locked SQLite connection handled real concurrent requests and all resource endpoints successfully
  on the first run (`E003`). Server defaults bind loopback and reject `0.0.0.0` without an explicit unsafe
  override; the guard runs before opening the DB (no DB file created on refusal).
- **F14 — Error envelope and input limits.** API consistently returns JSON
  `{"error":{"code","message","details"}}` with 400 (bad JSON), 404 (unknown route/resource), 405 (wrong
  method), 409 (conflict), 413 (oversized body), 422 (validation). Bodies over 1,000,000 bytes are rejected by
  both the HTTP handler and `API._json_body`; non-object JSON is rejected. Verified over a real socket.
- **F15 — Static serving safety.** `_serve_static` resolves only files inside the package `web/` directory;
  URL-encoded traversal (`/%2e%2e/pyproject.toml`, `/%2e%2e%2fpyproject.toml`) returns 404. `/` serves
  `index.html` with `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`.
- **F16 — Resource action API coverage.** HTTP endpoints cover applications/clusters, load balancer and
  firewall CRUD (deletion blocked while referenced by live server groups), server-group read/resize/enable/
  disable/destroy/health override, cluster rollback, LB route view, audit feed with limit validation, and
  application deletion blocked during active executions (`E003`).

### Decisions

- **D13 — Original `/api/v1` surface.** The API is not patterned byte-for-byte after Spinnaker Gate; it uses a
  small original JSON contract with camelCase fields and explicit action endpoints. Why: clean-room scope and
  clarity; the browser console and tests share this single contract.
- **D14 — Thin API layer over Cloud.** `api.py` validates request envelope/shape and delegates all domain
  invariants to `Cloud`; `server.py` owns HTTP framing, limits, static files, and shutdown. Why: domain logic
  remains directly unit-testable and pipeline execution can reuse the same Cloud operations.
- **D15 — Static files from the package.** The browser console ships inside `mini_spinnaker/web/` and is served
  by the same origin/process, avoiding CORS and a separate dev server.

### Test evidence

- **E003 — M2 gate (2026-12-20T14:44:58Z). PASS.** Command:
  `.venv/bin/python -m pytest -q tests/unit tests/integration`. Result: **35 passed in 1.08s** (29 unit +
  6 integration; integration uses a real server on an ephemeral port and temp SQLite). First M2 run also passed
  (`docs/evidence/E003-m2-attempt1.txt`, 6 passed in 1.09s); final gate log `docs/evidence/E003-m2.txt`.

---

## 2026-12-20 — M3 pipelines, executor, expressions, triggers

### Findings

- **F17 — Restricted expression language works without `eval`.** The tokenizer/recursive-descent parser supports literals,
  context paths (`parameters.x`, `stages.<id>.outputs.<key>`), dot/bracket indexing, `== != < <= > >=`,
  `&& || !` (plus `and/or/not`), arithmetic, short-circuiting, and `${...}` interpolation preserving native
  types for whole-string templates. Syntax errors/unresolved paths/non-boolean conditions fail explicitly;
  unit evidence `E004` (36 expr+cron tests; two initial failures were test bugs: `parameters` is a valid
  context value, and one test omitted the `parameters` root from its context).
- **F18 — Pipeline schema/DAG validation.** Pipeline validation normalizes parameters/triggers/stages, rejects
  unknown fields, duplicate stage IDs/parameter names, unknown dependencies, self-dependencies, cycles, bad
  configs, and template syntax errors. Parameter coercion handles string/number/boolean/json and rejects unknown or
  missing required parameters. Webhook tokens are generated when omitted and enforced unique across pipelines;
  5-field cron schedules are validated and normalized (`E004`, 7 pipeline unit tests).
- **F19 — Persisted DAG executor + recovery.** Triggering snapshots the pipeline into execution state; the
  scheduler runs ready stages in parallel, handles joins, skips false `when` conditions (downstream still runs),
  persists manual judgment as `WAITING`, and supports cancel/stop. On restart, `RUNNING` stages are reset to
  `NOT_STARTED` and re-driven with idempotency keys; `WAITING` manual judgments survive restart. Tests confirm
  manual judgment survive restart and a restart mid-deploy reuses the same server group ID with exactly one
  `server_group.deployed` audit event (`E004`).
- **F20 — Cron semantics are deterministic.** Five-field UTC cron parser supports `*`, lists, ranges, steps,
  Sunday `0`/`7`, and OR semantics when both day-of-month and day-of-week are restricted. `tick_cron` fires at
  most once per matching minute (state persisted in `cron_state`), does not backfill other minutes, and records
  `cron.skipped` instead of crashing when a cron trigger cannot start (e.g., missing required parameter)
  (`E004`).
- **F21 — Webhook stage HTTP behavior.** Uses `http.client` directly: 2xx/3xx succeed, 4xx fail immediately, 5xx
  and connection errors retry up to `retries` (verified 404 one attempt, 500-then-200 two attempts, always-500 two
  attempts, 302 success). Requests carry templated headers/body and an `Idempotency-Key`. Webhook triggers support
  token lookup, parameter validation, disabled trigger 404, disabled pipeline 409, and
  `allowConcurrentExecutions=false` 409 (`E004`).
- **F22 — Failure/cancellation semantics.** A pipeline expression failure marks the stage `FAILED`, leaves
  downstream `NOT_STARTED`, and fails the execution; a sibling already running is allowed to complete before the
  execution becomes `FAILED` (`E005` test). Cancel/stop mark non-terminal stages `TERMINATED` immediately,
  terminate the execution, and signal active workers (verified wait stage cancel and manual-judgment stop).
  Pipeline edits after trigger do not affect the running execution snapshot (`E004`).
- **F23 — Initial M3 test failures were test assumptions, not engine defects.** First run had 2 failures:
  expected error text "unknown variable" vs actual "unknown property 'missing'" for a missing dict key, and a
  cron test ticked a date that also matched the first pipeline's schedule. Tests were corrected; engine behavior
  was already correct (`docs/evidence/m3-pipelines-integration-attempt1.txt`, corrected log
  `docs/evidence/m3-pipelines-integration.txt`).

### Decisions

- **D16 — Pipeline snapshot per execution.** Each triggered execution stores a deep copy of parameters, stages,
  and concurrency policy in `state.pipelineSnapshot`, so edits/deletes do not alter in-flight runs. Why:
  reproducible audits and safe editing.
- **D17 — Manual judgments are non-blocking persisted state.** A `manualJudgment` stage transitions to `WAITING`
  without occupying a worker thread; Continue records inputs and succeeds the stage, Stop terminates the
  execution. Why: approvals can wait arbitrarily long and survive restarts.
- **D18 — Failure waits for active siblings; cancellation is immediate.** On stage failure, no new stages start
  and waiting judgments are terminated, but already-running workers settle before the execution is marked
  `FAILED`; explicit cancel/stop transitions all non-terminal stages and the execution to `TERMINATED` at once.
  Why: avoids reporting an execution finished while its workers still mutate infrastructure, while user
  cancellation stays responsive.
- **D19 — Composed idempotency keys per strategy step.** Deploy stages use `<execution>:<stage>:deploy`,
  `:enable-new`, `:disable-old:<sg>`, `:destroy-old:<sg>` keys; resource stages record a single operation key.
  Why: crash recovery can replay any subset without duplicating server groups or re-enabling destroyed ones.
- **D20 — Pipeline/execution API conventions.** Lists return envelopes (`{"pipelines": [...]}`,
  `{"executions": [...]}`); manual run/webhook trigger return 202 with an execution view where stages are an
  ordered list. Why: explicit, UI-friendly contract independent of Spinnaker's Gate API.

### Test evidence

- **E004 — M3 gate (2026-12-20T14:51:14Z). PASS.** Command:
  `.venv/bin/python -m pytest -q tests/unit/test_expr.py tests/unit/test_cron.py tests/unit/test_pipelines.py tests/integration/test_pipelines_execution.py`.
  Result: **51 passed in 3.09s**. Raw log: `docs/evidence/E004-m3.txt`.

---

## 2026-12-20 — M4 deployment strategies and safe rollback

### Findings

- **F24 — Highlander pipeline path verified.** First deploy creates/enables a healthy server group and routes
  100% traffic. Second deploy enables the new group, then disables and destroys the old group; live clusters show
  only the new group, the old group is retrievable as `DESTROYED`, and audit order is
  `enabled new < disabled old < destroyed old` (`E005`).
- **F25 — Red/Black + rollback pipeline path verified.** Second deploy enables the new group then disables the
  old one, both remain live and healthy, traffic is 100% on new. A `rollback` stage re-enables the old group,
  verifies route inclusion before disabling new, records `target_routed < server_group.disabled(rollback) <
  rollback.completed`, and moves 100% traffic back. A second rollback returns traffic to the other retained
  group (`E005`).
- **F26 — Unhealthy new-group failure preserves old traffic.** With health delay 0.5s, overriding the new group
  to `UNHEALTHY` during deploy makes the stage fail with an `UNHEALTHY` error; the old group stays enabled/healthy
  with 100% traffic, the new group remains disabled/unhealthy, and no disable event targets the old group
  (`E005`).
- **F27 — Unhealthy rollback target fails safely.** Setting the previous group unhealthy causes rollback to fail
  with `UNHEALTHY`; the failed attempt re-enables then reverts the target (`rollback.target_reverted`), leaves the
  current group enabled and serving 100% traffic, and records `rollback.failed` (`E005`).
- **F28 — Resource-stage pipeline ops.** A pipeline with deploy (Red/Black) → resize → wait → disable current →
  enable newest → destroy newest succeeds and ends with the group `DESTROYED`, capacity desired 2 recorded at
  resize, and matching audit trail (`E005`).
- **F29 — Sibling failure handling.** A failing stage stops downstream stages while an already-running wait
  sibling completes; execution finishes `FAILED` only after the sibling settles (`E005`).

### Test evidence

- **E005 — M4 gate (2026-12-20T14:51:14Z). PASS.** Command:
  `.venv/bin/python -m pytest -q tests/integration/test_deploy_strategies.py`. Result: **6 passed in 2.47s**
  (first run passed; raw log `docs/evidence/E005-m4.txt`). Combined regression run
  `.venv/bin/python -m pytest -q tests/unit tests/integration` at same time: **92 passed in 6.73s**
  (`docs/evidence/m3m4-full.txt`).

---

## 2026-12-20 — M5 browser console, demo seed, Playwright E2E

### Findings

- **F30 — Playwright browser executable.** The project venv (Playwright 1.66.1) expected
  `chromium_headless_shell-1260`, which was not in the local cache, so the default launch failed. Launching
  Chromium with `executable_path="/usr/bin/google-chrome"` (Chrome 159) worked; E2E tests use system Chrome
  when present and otherwise fall back to Playwright's managed browser. Resolves OQ3.
- **F31 — Browser console works end to end.** The original vanilla HTML/CSS/JS SPA (hash routing, polling for
  active executions) passed Playwright flows covering: app/load-balancer/firewall creation; pipeline JSON
  editor with server-side Validate + DAG preview + save; manual run parameter form; manual judgment Wait →
  Continue; Red/Black second deploy; Rollback cluster; Highlander replacement; resize, simulated unhealthy/
  healthy/clear override, disable/enable, destroy; execution detail and audit log. Screenshots:
  `docs/evidence/E006-e2e-manual-judgment.png`, `E006-e2e-execution-succeeded.png`,
  `E006-e2e-clusters-rollback.png`, `E006-e2e-unhealthy-cluster.png`.
- **F32 — UI defects found and fixed during E2E.** (1) Browser requested `/favicon.ico` (404 console error);
  added an inline original SVG data-URI favicon. (2) HTML `pattern="[a-z0-9][a-z0-9-]*"` threw a JS RegExp
  `v`-flag console error; removed the client pattern and kept server-side slug validation with a title hint.
  (3) Flash text `"Simulated health set to healthy."` was a substring of the unhealthy message, so a test
  waiting on text raced; changed messages to distinct `"Simulated failure applied."` / `"Simulated health
  restored."`. First E2E run had 2 failures (expected 409/422 resource-console messages in the error test and
  the flash-text race); after fixes, all 3 E2E tests passed.
- **F33 — CLI tooling verified.** `validate-pipeline` accepts the example and rejects invalid JSON/schema;
  `seed-demo` creates the demo application/resources/pipelines and fails deterministically on a second seed;
  `server --port 0` prints its actual bound URL, serves health, and exits 0 cleanly on SIGTERM; binding
  `0.0.0.0` without `--allow-non-loopback` exits 2 without creating the DB (`E009`).
- **F34 — Graceful shutdown lock.** `MiniSpinnakerServer.shutdown()` now holds a lock for its full cleanup so
  the CLI signal-handler shutdown thread and the main-thread `finally` cleanup cannot exit mid-close.

### Decisions

- **D21 — Vanilla hash-routed SPA with polling.** The console is plain HTML/CSS/JS served from the package
  with hash routes and 800ms polling for active executions; no build step, CDN, framework, or WebSocket. Why:
  zero runtime dependencies, offline operation, simple same-origin API contract, and deterministic browser
  tests. All dynamic values are HTML-escaped before insertion.
- **D22 — Explicit, stable UI action messages + evidence screenshots.** Success/error flashes use distinct
  wording per action so users/tests do not confuse substrings; E2E tests save screenshots into
  `docs/evidence/` as gate artifacts. Why: unambiguous feedback and inspectable UI evidence.
- **D23 — System Chrome fallback for E2E.** Playwright launches `/usr/bin/google-chrome` when present
  (otherwise managed Chromium). Why: the installed Playwright revision was not cached locally, while system
  Chrome is available; keeps tests runnable without a browser download.
- **D24 — Idempotent server shutdown lock.** `MiniSpinnakerServer.shutdown()` serializes cleanup under a lock
  and returns only after the first closer finishes. Why: CLI signal shutdown and main-thread cleanup both call
  shutdown; the lock prevents exiting before DB/executor cleanup.

### Test evidence

- **E006 — M5 gate (2026-12-20T14:57Z). PASS.** Command: `.venv/bin/python -m pytest -q tests/e2e`.
  Result: **3 passed in 17.15s**. First attempt (`docs/evidence/E006-e2e-attempt1.txt`) had 2 failures due to
  UI/test issues described in F32; final raw log `docs/evidence/E006-e2e.txt`; screenshots listed in F31.

---

## 2026-12-20 — M6 hardening, full verification, final docs

### Findings

- **F35 — Full suite and a flaky oversized-body test.** First full-suite run: 98 passed, 1 failed because the
  test streamed a 1,000,001-byte body and the server closed the socket after rejecting `Content-Length` with
  413, surfacing `BrokenPipeError` client-side. Fixed the test to advertise the oversized `Content-Length`
  without streaming a body; the server behavior was already correct. Final full suite: **99 passed in 25.37s**
  (`E007`). The first-run failure log was superseded by the final passing `docs/evidence/E007-full.txt`;
  failure details are recorded in this entry and in the adjusted test.
- **F36 — stdlib-only runtime and global instructions.** Static AST scan of all 16 `mini_spinnaker/*.py`
  modules found zero non-stdlib/non-local imports (`docs/evidence/E008-imports.txt`). Final check showed
  `~/.claude/CLAUDE.md` is 5072 bytes with its original 4230-byte prefix SHA-256 intact and the
  appended `## Mini-Spinnaker project` section present (`docs/evidence/E008-final-checks.txt`). Repo `var/`
  remained empty; tests use temp DBs.
- **F37 — Live CLI smoke scenario.** Seeded a fresh temp DB, started `server --port 0 --health-delay 0.05`,
  ran `deploy-redblack` twice with manual judgments (images `shop:1`, `shop:2`), verified v2 enabled/100% and
  v1 disabled, ran `rollback-web`, verified v1 enabled/100% and v2 disabled, saw rollback audit events in
  order (`rollback.started`, `rollback.target_enabled`, `rollback.target_routed`, `rollback.completed`), and
  confirmed SIGTERM exit code 0 with empty stderr (`docs/evidence/E008-live-smoke.txt`).
- **F38 — Security/quality review notes.** Reviewed for eval/injection (no `eval`; parameterized SQL; UI
  escapes all dynamic content; expression evaluator uses an AST interpreter), local exposure (loopback guard,
  no CORS/auth, 1 MB request limit, static-path containment), and resource safety (transactional mutations,
  idempotent stage retries, bounded worker pool). Documented residual limitations: single-user/no auth,
  webhook stage can call arbitrary HTTP(S) URLs (SSRF if exposed), shutdown waits for in-flight webhook HTTP
  requests, simplified traffic/health model, no real Spinnaker compatibility.

### Decisions

- **D25 — Deterministic limit test without streaming.** The oversized-body integration test advertises a
  `Content-Length` above 1,000,000 with no body instead of streaming the bytes, because the server correctly
  rejects and closes before reading; this removes a client-side `BrokenPipe` race while still testing the
  server's size guard.
- **D26 — Final docs and scope freeze.** README/DESIGN/JOURNAL/project CLAUDE.md and the global pointer capture
  the implemented subset, evidence, and residual limitations; no governance extras, canary/Kayenta, real
  cloud/Docker providers, or real Spinnaker oracle were added, matching the user's clarified scope.

### Final hypothesis verdicts

- **H1 — Confirmed** (E004, E005, E008): single-process persisted DAG executor reproduces the selected
  pipeline semantics.
- **H2 — Confirmed** (E002, E005, E008): simulated cloud explicit enabled/health state plus healthy-instance
  traffic weighting demonstrates and tests Highlander, Red/Black, and safe rollback.
- **H3 — Confirmed** (E004, E005, E008): idempotency records prevent duplicate server groups on restart/replay.
- **H4 — Confirmed** (E004): restricted expression evaluator + 5-field UTC cron parser cover the planned cases
  with no runtime dependencies.
- **H5 — Confirmed** (E006): live server + Playwright with system Chrome verifies console flows reliably
  (3 E2E tests, screenshots saved).

### Test evidence

- **E007 — M6 full-suite gate (2026-12-20T14:57:37Z). PASS.** Command: `.venv/bin/python -m pytest -q`.
  Result: **99 passed in 25.37s** (unit + integration + E2E). Raw log: `docs/evidence/E007-full.txt`.
- **E008 — M6 hardening/imports/global/live-smoke gate (2026-12-20T14:57:52Z). PASS.**
  `docs/evidence/E008-imports.txt` (16 modules, `stdlib_only: True`),
  `docs/evidence/E008-live-smoke.txt` (`live_smoke: PASS`, server exit 0, empty stderr),
  `docs/evidence/E008-final-checks.txt` (global prefix intact, var empty, evidence files present).
- **E009 — CLI integration tests (2026-12-20T14:58:16Z). PASS.** Command:
  `.venv/bin/python -m pytest -q tests/integration/test_cli.py`. Result: **4 passed in 1.18s**. Raw log:
  `docs/evidence/E009-cli.txt`.

### Final documentation and scope

`README.md` (quickstart, capabilities, API summary, test commands, limitations) and `docs/DESIGN.md`
(architecture, schema, simulated cloud/strategy algorithms, pipeline/stage reference, execution engine,
security/limitations) are complete. Project rules live in `CLAUDE.md`; global `~/.claude/CLAUDE.md` contains
only the preserved original content plus a concise Mini-Spinnaker pointer section. All planned milestones
M0–M6 are complete with recorded evidence. Known limits remain as documented: single-user loopback-only
service without authentication, simulated cloud only, simplified traffic/health, restricted expression/cron
subsets (not Spinnaker-compatible), JSON pipeline editor rather than drag-and-drop UI, and no real Spinnaker
installation/oracle comparison.
