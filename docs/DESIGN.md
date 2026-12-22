# Mini Spinnaker Design

Mini Spinnaker is a clean-room local mini continuous-delivery platform inspired by Spinnaker's public
documentation. It collapses Spinnaker's microservice architecture into one Python process with clear module
boundaries while preserving core delivery mechanics: application resources, server groups, traffic-aware
deployment strategies, DAG pipelines, triggers, manual judgments, execution history, and safe rollback.

It is **not** a Spinnaker API/schema clone and shares no code or assets with Spinnaker.

## 1. Module mapping

| Mini module | Inspired by Spinnaker service | Responsibility |
|---|---|---|
| `server.py` + `web/` | Deck + serving | Threaded HTTP server, static console, request limits, loopback guard |
| `api.py` | Gate | JSON API `/api/v1`, request shape validation, error envelope |
| `executor.py` | Orca | Pipeline CRUD/snapshot, execution scheduler, stage runners, triggers, recovery, idempotency |
| `cloud.py` | Clouddriver | Simulated cloud resources, health, traffic routes, lifecycle operations, safe rollback, audit |
| `store.py` + `db.py` | Front50 | SQLite schema, repositories, atomic transactions, metadata, execution history |
| `pipelines.py` | Pipeline validation | Parameter/trigger/stage normalization, DAG/topology and config validation |
| `expr.py` | Pipeline expressions | Restricted `${...}` evaluator/interpolation without `eval` |
| `cron.py` | Cron triggers | 5-field UTC cron parser/matcher |
| `cli.py` + `seed.py` | Local tooling | `server`, `seed-demo`, `validate-pipeline`; original demo data |

### Process and threading model

- One process: `ThreadingHTTPServer` handles requests; a daemon scheduler thread drives executions and cron;
  stage work runs on a bounded `ThreadPoolExecutor` (default 8 workers).
- SQLite uses WAL mode (file DBs), foreign keys, and one shared connection guarded by a reentrant lock.
  Nested `transaction()` calls become `SAVEPOINT`s; outer transactions use `BEGIN IMMEDIATE`.
- Cloud/resource mutations and executor state transitions run inside transactions under this lock, so API
  actions and stage workers cannot interleave partially applied changes.
- Manual judgments do not occupy worker threads; they persist as `WAITING` state.

## 2. SQLite schema

| Table | Key fields / purpose |
|---|---|
| `applications` | `name` slug PK, display name, description, timestamps |
| `load_balancers` | `id`, application, name (unique per app), protocol, port, health path |
| `firewalls` | `id`, application, name, `rules_json` (CIDR, protocol, portRange) |
| `server_groups` | `id`, application, cluster, name, version (unique per app/cluster), image, capacity min/max/desired, zone, LB/firewall names, enabled, destroyed, timestamps, `operation_key`, `instance_seq` |
| `instances` | `id`, server_group_id, seq, zone, base health (`STARTING`), `ready_at` epoch, nullable `health_override` (`HEALTHY`/`UNHEALTHY`) |
| `pipelines` | `id`, application, name (unique per app), enabled, `definition_json` (description, concurrency, parameters, triggers, stages), timestamps |
| `executions` | `id`, application, pipeline_id/name, status, trigger/parameters/state JSON, started/finished/updated timestamps, error |
| `idempotency` | `operation_key` PK, application, kind, `result_json`, timestamp |
| `audit_events` | autoincrement `seq`, application, actor, operation, target, details JSON, timestamp |
| `cron_state` | `(pipeline_id, trigger_index)` PK → `last_fired_minute` |

Timestamps are ISO-8601 UTC strings with millisecond precision; health readiness uses epoch floats.

## 3. Simulated cloud model

### Applications, clusters, server groups, instances

- An application owns load balancers, firewalls, pipelines, executions, and clusters (clusters are derived by
  grouping live server groups by `cluster` name).
- Server groups are named `<app>-<cluster>-vNNN`; versions are allocated atomically per `(app, cluster)` and
  never reused. New groups start **disabled** with `desired` instances.
- Effective instance health is computed on read: `health_override` wins, otherwise `STARTING` until
  `ready_at`, then `HEALTHY`. New/resized instances get `ready_at = now + health_delay` (default 0.25s).
- Server-group health: `UNHEALTHY` if any instance is unhealthy; `DEPLOYING` if any is still starting;
  `HEALTHY` when all are healthy; `EMPTY` with no instances. Destroyed groups report status `DESTROYED`.
- Capacity: `min >= 0`, `max >= 1`, `min <= desired <= max`, `desired >= 1`. Resizing adds/removes instances
  by deterministic sequence number.

### Load balancers, firewalls, traffic

- A load balancer routes traffic only to **enabled, non-destroyed** server groups with at least one
  `HEALTHY` instance.
- Route weights are proportional to healthy instance counts (e.g., 3 healthy vs 1 healthy = 75% / 25%).
  A group with zero healthy instances receives 0% even when enabled.
- Route entries expose server group id/name/cluster/image, healthy/total instance counts, and percentage.
- Firewalls store validated ingress rules and associations with server groups; the simulator does not filter
  packets.

### Mutations, audit, idempotency

- Every mutation (`deploy`, `enable`, `disable`, `resize`, `destroy`, `health override`, `rollback`) runs in a
  transaction, validates state before changing anything, and appends an audit event inside the same
  transaction. Tests assert audit order for safety properties.
- Mutating operations accept an optional `operation_key`; the first result is stored in `idempotency` and
  replayed calls return it without repeating side effects.
- Application deletion is refused while executions are `RUNNING`; otherwise it cascades resources, pipelines,
  executions, idempotency records, cron state, and audit events. LB/firewall deletion is refused while
  referenced by live server groups.

### Deployment strategy algorithms

**None (no traffic impact):** create group disabled → wait for health → leave disabled.

**Highlander:**
1. Create new group disabled.
2. Wait for health; failure/timeout leaves all old groups and traffic untouched.
3. Enable new group (traffic begins).
4. Disable then destroy each other live group in the cluster.

**Red/Black (blue-green):**
1. Create new group disabled.
2. Wait for health; failure/timeout leaves old traffic untouched.
3. Enable new group.
4. Disable other enabled groups in the cluster; keep them running and healthy for rollback.

**Safe rollback (ad-hoc or `rollback` stage):**
1. Determine current = highest-version enabled live group; default target = highest-version live group other
   than current (or explicit target). Refuse destroyed/missing targets.
2. Record `rollback.started`; enable target if disabled and record `rollback.target_enabled`.
3. Wait for target health outside the write transaction; verify the target appears in its LB route with
   positive traffic (or health only if it has no LB).
4. Record `rollback.target_routed`, then disable all other enabled groups in the cluster, then record
   `rollback.completed`.
5. On any failure: revert the target to disabled if this rollback enabled it, record
   `rollback.target_reverted`/`rollback.failed`, and leave current traffic untouched.

Executor operations use composed idempotency keys (`<execution>:<stage>:deploy`, `:enable-new`,
`:disable-old:<sg>`, `:destroy-old:<sg>`) so crash recovery can replay partway through a strategy safely.

## 4. Pipelines, stages, expressions

### Pipeline document

```json
{
  "name": "deploy-web",
  "description": "...",
  "enabled": true,
  "allowConcurrentExecutions": true,
  "parameters": [{"name": "image", "type": "string", "required": false, "default": "shop:1"}],
  "triggers": [{"type": "webhook", "enabled": true, "token": "generated-or-supplied"}],
  "stages": [{"id": "deploy", "type": "deploy", "name": "deploy", "dependsOn": [], "when": null, "config": {}}]
}
```

- Names are lowercase slugs. Stage IDs match `[A-Za-z_][A-Za-z0-9_]*`; parameters match
  `[A-Za-z_][A-Za-z0-9_]*`.
- Parameters support `string`, `number`, `boolean`, and `json`; types are coerced/validated at pipeline
  validation and trigger time. Unknown parameters are rejected; required parameters need a value or default.
- Triggers: `webhook` (optional `token`; URL-safe 16-128 chars, unique across pipelines, generated if omitted)
  and `cron` (`schedule` validated as 5-field UTC cron). Manual execution is always available.
- Stages form a DAG via `dependsOn`; duplicate IDs, self/unknown dependencies, and cycles are rejected.
  `when` is a boolean expression evaluated when the stage becomes ready.
- Edits affect future runs only: each trigger snapshots the pipeline definition into the execution.

### Stage reference

| Type | Config | Notes |
|---|---|---|
| `deploy` | `cluster`, `image`, `capacity`, optional `loadBalancer`, `firewall`, `zone`, `strategy` (`highlander`/`redblack`/`none`, default `none`), `healthTimeoutSeconds` (default 10) | `cluster`, `image`, LB/FW/zone accept `${...}` templates |
| `manualJudgment` | optional `instructions`, `inputOptions` (strings) | Stage pauses `WAITING`; Continue/Stop via execution API; inputs validated against options |
| `wait` | `seconds` (0-3600, fractional allowed) | Deadline persists across restart |
| `webhook` | `url`, `method` (GET/POST/PUT/PATCH/DELETE), `headers`, `body`, `retries` (0-5), `retryDelaySeconds`, `timeoutSeconds` | 2xx/3xx success; 4xx fail; 5xx/network retry; sends `Idempotency-Key`; outputs status/body/headers/attempts |
| `resizeServerGroup` | `cluster`, `capacity`, optional `selector`, `serverGroupId` | selector: newest/oldest/previous/current (default newest) |
| `enableServerGroup` / `disableServerGroup` / `destroyServerGroup` | `cluster`, optional `selector`, `serverGroupId` | same target selection |
| `rollback` | `cluster`, optional `targetServerGroupId`, `timeoutSeconds` | uses safe rollback ordering |

### Expressions

- `${...}` in stage config strings is evaluated when the stage starts. A string that is exactly one
  `${expr}` keeps the expression's native type; mixed text interpolates to strings.
- Context roots: `parameters`, `stages.<id>.status`, `stages.<id>.outputs`, `stages.<id>.name/type`, and
  `execution`.
- Supported syntax: string/number/boolean/null literals, paths, dot/bracket indexing, `== != < <= > >=`,
  `&& || !` (`and/or/not`), `+ - * / %`, parentheses.
- No arbitrary code execution; missing paths/syntax errors/type errors are explicit `ExpressionError`s. An
  error in a stage `when` or template fails that stage (fail-fast, unlike Spinnaker's permissive expression
  fallback).
- A false `when` marks the stage `SKIPPED`; `SKIPPED` counts as a satisfied dependency so downstream stages
  still run (mini-specific rule, documented rather than copied).

### Cron

- 5 fields: minute (0-59), hour (0-23), day-of-month (1-31), month (1-12), day-of-week (0-7, Sunday 0/7).
- Supports `*`, lists, ranges, steps (`*/n`, `a-b/n`, `a/n`).
- When both day-of-month and day-of-week are restricted (not exactly `*`), either matching is sufficient;
  otherwise both must match. Times are UTC.
- The scheduler ticks cron each loop; `cron_state` guarantees at most one trigger per pipeline/trigger index
  per minute, with no backfill of missed minutes. Failed starts (e.g., missing required parameter) are
  recorded as `cron.skipped` audit events.

## 5. Execution engine

### State and statuses

- Execution statuses: `RUNNING`, `SUCCEEDED`, `FAILED`, `TERMINATED`.
- Stage statuses: `NOT_STARTED`, `RUNNING`, `WAITING`, `SUCCEEDED`, `FAILED`, `SKIPPED`, `TERMINATED`.
- Execution state JSON stores `pipelineSnapshot`, `stageOrder`, per-stage definition/status/attempts/timestamps/
  outputs/error/resolvedConfig/wait deadline, `cancelRequested`, and `failure`.
- Raw execution records persist trigger, resolved parameters, and timestamps; the API view exposes `stages` as
  an ordered list.

### Scheduling

- Scheduler ticks (default 50ms or on wake): cron tick → schedule ready stages for each `RUNNING` execution →
  finalize completed/failed executions.
- A stage is ready when every dependency is `SUCCEEDED` or `SKIPPED`. Independent ready stages are submitted
  in parallel to the bounded worker pool; multiple dependencies form a join.
- Before a stage starts, `when` is evaluated, config templates are resolved, and the stage transitions to
  `RUNNING` (or `WAITING` for manual judgment) with its resolved config persisted.
- Manual judgment Continue records outputs `{decision: "continue", inputs}` and succeeds the stage; Stop marks
  the stage `TERMINATED` with decision `stop`, terminates other non-terminal stages, and terminates the
  execution.
- Stage failure records the error, marks waiting judgments `TERMINATED`, stops scheduling downstream stages,
  and lets already-running siblings settle. When no stage worker remains active, the execution becomes
  `FAILED`. `NOT_STARTED` stages stay `NOT_STARTED`.
- Cancel marks all non-terminal stages and the execution `TERMINATED` immediately and signals active workers
  through a per-execution event; workers that complete after cancellation do not overwrite terminal state.
- A pipeline with `allowConcurrentExecutions=false` rejects a new trigger (409) while a `RUNNING` execution
  exists for it. Disabled pipelines reject triggers (409).

### Restart recovery

- On startup, `RUNNING` executions are scanned: stages left `RUNNING` are reset to `NOT_STARTED` (clearing
  resolved config/error/timestamps, keeping wait deadlines), `WAITING` manual judgments stay paused, and a
  persisted failure with no active stages is finalized as `FAILED`.
- Re-driven stages reuse their idempotency keys, so a deploy interrupted after creating a group adopts the
  existing group rather than creating a duplicate; tests verify a mid-deploy restart produces one group and
  one `server_group.deployed` audit event.
- On graceful shutdown, workers interrupted by executor stop leave their stage `RUNNING` rather than marking
  it failed, so the next start recovers them. Webhook calls are at-least-once (the `Idempotency-Key` header is
  supplied for receivers that honor it).

## 6. HTTP API and console

- JSON only under `/api/v1`; request bodies over 1,000,000 bytes are rejected with 413; invalid JSON is 400;
  validation errors 422; conflicts/state errors 409; missing resources/routes 404; wrong method 405; unexpected
  errors 500 with a generic message (details logged server-side).
- Default bind `127.0.0.1:8770`. Non-loopback hosts are refused unless `--allow-non-loopback` is explicitly
  passed. No authentication/RBAC/CORS headers: intended for a single local user.
- Static console files live in `mini_spinnaker/web/` and are served from the package; path resolution rejects
  traversal outside that directory. All dynamic HTML is escaped client-side.
- Console views: applications, clusters (server groups, health, traffic, resize/enable/disable/health
  override/destroy, rollback), load balancers (routes), firewalls, pipelines (list, run form, JSON editor with
  server-side validation and DAG preview), executions (history, stage progress/outputs/errors, manual
  judgment controls, cancel), and audit events. Polling (800ms) refreshes active executions; no WebSocket/CDN
  dependencies.

## 7. Known limitations

- Single-process, single-user, localhost; no auth, TLS, HA, or multi-tenancy.
- Simulated cloud only; simplified health/traffic (no real network traffic, no packet filtering, no autoscaling
  policies, no partial traffic weights beyond healthy-instance ratio).
- No real Spinnaker compatibility (Gate API, SpEL expression language, cron extensions, plugins, RBAC,
  notifications, pipeline templates, baking, CI integrations, Kayenta/canary).
- Pipeline definitions are edited as JSON in the console (validated by the server), not a drag-and-drop stage
  configurator.
- In-flight webhook HTTP requests cannot be interrupted mid-request on shutdown; stop waits for the configured
  timeout. Webhook stages can call arbitrary HTTP(S) URLs (SSRF risk if exposed).
- Application-level auth and audit immutability are out of scope; audit events are deleted with their
  application.
