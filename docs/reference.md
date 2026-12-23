# Reference

Details behind the [README](../taskbridge/README.md).

## Protocol

Streamable HTTP, JSON responses, no SSE. Two modes: legacy `initialize` (2025-06-18,
2025-03-26, 2024-11-05; an `Mcp-Session-Id` is issued but not enforced) and the stateless
2026-07-28 revision (`server/discover`, version and client capabilities in each request's
`_meta`, results carry `resultType`; `tools/list` also `cacheScope` and a numeric `ttlMs`,
which the Cloudflare portal requires). The portal tries 2026-07-28 first.
`TASKBRIDGE_HTTP_LOG=1` logs each request and its JSON-RPC method (no bodies, no tokens).

## Tools

| Tool | What it does |
|---|---|
| `list_targets` | targets, node, online, queued/running counts, model catalog, capabilities |
| `find_capability(query, kind?)` | MCP servers, plugins, skills and models matching `query`, with the targets offering each |
| `submit_task(target?, prompt, capability?, prefer?, cwd?, isolate?, session_id?, timeout_s?, model?, effort?, caller?, parent_task_id?, notify?, fallback?)` | queues, returns `task_id`; without `target` the gateway picks one (see Routing) |
| `wait_task(task_id, max_wait_s ≤ 50)` | waits for the end or the limit, returns the state |
| `get_task(task_id)` | state, normalized result, log tail |
| `list_tasks(status?, target?, limit?)` | recent tasks |
| `cancel_task(task_id)` | queued: cancelled at once; running: the harness process group is killed |
| `continue_task(task_id, prompt)` | new task, same target, same harness session |
| `capability_diff(source?, targets?)` | MCP servers, plugins and skills each target lacks or adds versus the source harness |
| `refresh_targets(target?)` | re-discover models now; waits up to 45 s |

States: `queued → running → succeeded | failed | cancelled | timed_out`.
Result: `status, summary, output, files_changed, artifacts, exit_code,
session_id, usage, log_tail` (+ `cwd`, `worktree` when isolated, `error`, `denied`).

`denied` lists the tool calls Claude Code refused (`tool`, `input` cut at 500 characters); the `summary` ends with
their count. A denied call does not fail the task: Claude skips it and goes on, so check `denied` even when the status
is `succeeded`. It happens even with approvals bypassed, e.g. when removing a top-level directory. Other harnesses do
not report it.

Tasks run with every approval bypassed (`--dangerously-bypass-approvals-and-sandbox`,
`--auto`, `--permission-mode bypassPermissions`): permissions are out of
scope by decision. Claude Code refuses this mode as root: run its node as a
non-root user ([deployment.md](deployment.md#node)). `isolate=true` runs in a fresh worktree of `cwd`
(must be a git repo) under the node's data root.

## Chains and the anti-loop guard

A task's parent comes from `parent_task_id` or the `X-TaskBridge-Parent-Task`
header; `caller` from the argument or `X-TaskBridge-Caller`. Depth is
parent + 1, at most 3, and a target may not appear twice in a chain. The
node gives every harness `TASKBRIDGE_TASK_ID`, `TASKBRIDGE_DEPTH`,
`TASKBRIDGE_URL`, and appends its task id to the prompt, so a harness that
has TaskBridge as an MCP server can send the header from its environment.
OpenCode example (used by the e2e test through the node's per-target `env`):

```json
{"mcp": {"servers": {"taskbridge": {"type": "remote", "url": "http://GATEWAY:8787/mcp",
  "headers": {"X-TaskBridge-Parent-Task": "{env:TASKBRIDGE_TASK_ID}", "X-TaskBridge-Caller": "opencode"}}}}}
```

## Model catalog

Each node discovers per target at start, daily at `refresh_at` (04:00 node
local time) and on `refresh_targets`:

- Codex: `codex debug models` (listed models, their reasoning efforts) and defaults from `~/.codex/config.toml`.
- OpenCode: server API `opencode api model.list` (the background service): every model's
  `variants` are its efforts (`--model provider/model#effort`), `experimental.defaultVariant`
  its default; `model.default` gives the default model (OpenCode updates it to the last
  model used). `--standalone` returns no models, so if the service is down the refresh fails
  and the previous catalog stays, marked `stale`; with no previous catalog the names from
  `opencode models` are used without efforts. An effort without a model runs on the default model.
- Claude Code: no list command; aliases and efforts from the node config.

`submit_task` rejects a `model`/`effort` not in the catalog with the allowed
values. A failed refresh keeps the last catalog marked `stale` and tasks
still run.

### Defaults for delegated tasks

Per target in the node config: `"task_defaults": {"model": "...", "effort": "..."}`.
Precedence: task arguments > `task_defaults` > the harness's own default (its config, e.g.
`opencode.json` `model` or `~/.codex/config.toml`). A default effort the chosen model does not
support is skipped. Shown in `list_targets` as `catalog.task_defaults`.

### What a task inherits

The harness runs as the node's user with its own config: global and project config from
`cwd` (MCP servers, plugins, skills, AGENTS.md/CLAUDE.md, settings, auth/OAuth logins).
TaskBridge changes only:

- approvals: bypassed (`--dangerously-bypass-approvals-and-sandbox`, `bypassPermissions`, `--auto`);
- prompt: a short `[TaskBridge context …]` footer (task id, depth, how to delegate);
- env: adds `TASKBRIDGE_TASK_ID/TARGET/DEPTH/URL` and the target's `env` from the node config
  (e.g. `OPENCODE_CONFIG_CONTENT` merging the TaskBridge MCP entry); removes `TASKBRIDGE_NODE_TOKEN`;
- OpenCode runs `--standalone` (private server, same config files, not the background service);
- Codex adds `--skip-git-repo-check`; `isolate` runs in a new git worktree instead of `cwd`.

## Capabilities

The same refresh lists what each harness can use (`catalog.capabilities`,
entries `{kind, name, enabled, detail?}`; `enabled` = usable now, e.g. MCP connected):

- Codex: `codex mcp list --json`; plugins from `[plugins]` in `~/.codex/config.toml`
  (`codex plugin list` queries remote marketplaces and can hang); skills in `~/.codex/skills`, `~/.agents/skills`.
- Claude Code: `claude mcp list` (text, health-checks every server: ~15 s), `claude plugin list --json`
  without `@builtin`; skills in `~/.claude/skills` (three levels, synced skills included).
- OpenCode: `opencode api mcp.list`, `plugin.list` (non-builtin), `skill.list`.

Override skill folders per target with `skills_dirs`. A failed capability listing keeps
the previous list and sets `capabilities_error`; models are unaffected.

## Routing

`submit_task` without `target` takes `capability` (`semble`, or `mcp:semble`,
`plugin:…`, `skill:…`, exact name, case-insensitive) and/or `model` (exact id, or
`…/model` on harnesses that prefix the provider: `sonnet` matches `claude` and
OpenCode `claude-agent/sonnet`). Candidates are online targets offering it with it
enabled and not already in the delegation chain.

- `prefer: "caller"` (default): the caller's own harness (`caller` / `X-TaskBridge-Caller`
  equal to a target name) if it is a candidate, otherwise the score.
- `prefer: "score"`: highest `load·free_slots + cost·[subscription=1, api=0, unset=0.5] +
  quality·routing.quality (default 0.5)`; ties by name. Weights from
  `TASKBRIDGE_ROUTING_WEIGHTS` (JSON, default all 1) on the gateway; `routing: {"cost",
  "quality"}` per target in the node config.

The task stores `routing` (requested, chosen, reason, candidates with scores, skipped).
A harness inside a running chain cannot be picked again, so a delegated task needing
the caller's own MCP goes elsewhere or fails with the skipped list: the caller should
use the tool directly.

## Subscription usage

The node checks each subscription account: every `usage_poll_s` (default 1800), right
after the next window reset (+60 s), and 5 min after a task fails with a quota-like error;
never twice within 5 min. Endpoints are the ones the CLIs use (undocumented): only the
HTTP status of a failure is kept, never tokens or bodies.

| Account | Source | Covers |
|---|---|---|
| `codex` | `GET chatgpt.com/backend-api/wham/usage` (Codex OAuth, `~/.codex/auth.json`); fallback: last `rate_limits` in `~/.codex/sessions` | target codex |
| `claude` | `GET api.anthropic.com/api/oauth/usage` (`~/.claude/.credentials.json`, `anthropic-beta: oauth-2025-04-20`) | target claude, OpenCode `claude-agent/*` |
| `agy` | `agy usage` (remaining % per model group) | target agy |
| `<target>:<provider>` | none: only task errors | e.g. `opencode:openai`, `opencode:mistral` |

Each record (`catalog.usage.<account>` in `list_targets`): `status` (`available`,
`limited` until `until`, `unavailable` on HTTP 402/403/429, `unknown` when the check
fails otherwise), `plan`, `windows` (`used_percent`, `resets_at`), `checked_at`, `error`.
A quota-like task failure (402, 429, rate/usage limit, quota, credits, insufficient balance) sets the account
`limited` for 5 min (polled accounts, then the real check decides) or 30 min (others).
Routing skips targets whose account is `unavailable` or `limited`, listing them in
`skipped`; an explicit `target` still runs and the result carries a `warning`.
Model → account mapping per target: `usage_accounts` (`{"claude-agent/": "claude"}`;
`""` = every model).

## Restarts and lost nodes

The queue lives in SQLite. After a gateway restart nodes reconnect within
seconds; running tasks continue on the node and report their results;
queued tasks stay queued. A node that stops polling for
`TASKBRIDGE_NODE_LOST_S` (60 s) gets its running tasks failed with reason
`node_lost`; so does a running task the node no longer reports.

## More adapters: AGY, DSH, Hermes

| Adapter | Command / API | Model id | Notes |
|---|---|---|---|
| `agy` | `agy --output-format json --dangerously-skip-permissions --print=<prompt>` | from `agy models` | efforts `none`..`max`; `session_id` = AGY conversation id |
| `dsh` | `dsh --profile headless --json --permission-mode danger-full-access --approval-policy never` | `provider:model` | no `--model` flag: the model is set by a per-task `--patch` overlay of `agent-default-model` |
| `hermes` | `python -m taskbridge.hermes_client` → `POST /v1/runs` on the local Hermes API | `provider/model` | key `API_SERVER_KEY` from `env_file`; approvals answered `session`; SIGTERM → `POST /stop` |

DSH reads `DEEPSEEK_API_KEY` from the node's environment (agent: `tokens.env`, 0600). DeepSeek's
`402 Insufficient Balance` counts as a quota error, so the account `dsh:deepseek-official` is set aside
until the next check; a transport error (network) does not.

AGY interactive use: a headless task saves the conversation, so `agy --conversation <session_id>`
opens it in the TUI; `continue_task` resumes it headless. Hermes discovery lists only providers that
are authenticated in Hermes (`/api/model/options`); capabilities come from `/v1/skills` and `/v1/toolsets`.
The Hermes profile default may point to a provider that no longer works: pass `model` explicitly
or set `task_defaults` on the target.

## Notifications

Optional end-of-task message to Telegram, sent by the gateway (nodes never hold the bot token):

- per task: `notify: true|false` on `submit_task` / `continue_task` (kept by `continue_task`);
- default when absent: env `TASKBRIDGE_NOTIFY_DEFAULT` (`0` if unset);
- destination: `TASKBRIDGE_TELEGRAM_BOT_TOKEN`, `TASKBRIDGE_TELEGRAM_CHAT_ID`, optional
  `TASKBRIDGE_TELEGRAM_THREAD_ID` (forum topic). Unset token = notifications off.

The message holds task id, target, status and the first 500 characters of the summary (or the failure reason).
Failures are logged with the error type only (never the URL or token) and do not affect the task.

## Per-caller defaults

`task_defaults` on a target may hold `callers.<caller>` overrides. Precedence:
task arguments > `task_defaults.callers.<caller>` > `task_defaults` > the harness's own default.

```json
"codex": {"task_defaults": {"model": "gpt-6", "effort": "high",
                            "callers": {"chatgpt": {"effort": "low"}}}}
```

Callers through a portal cannot be identified by header: they pass `caller` (e.g. `chatgpt`).

## Update check

Each node checks every harness it serves twice a day (`update_check_s`, default 43200; `0` turns it
off). It only reports; it never installs anything. Per target, `catalog.install` holds:

| Field | Meaning |
|---|---|
| `method` | `npm`, `apt`, `uv/pipx`, `git` (checkout behind a launcher script), `native installer`, `curl installer`, `binary`, `missing` |
| `installed` | from the package manifest, `dpkg`, the latest git tag, or `<binary> --version` |
| `latest` | npm registry, `apt-cache policy`, PyPI, GitHub releases, or a JSON manifest |
| `status` | `update available`, `up to date`, `unknown` (with `error` when the check failed) |

`list_targets` also returns `updates`, one line per node and harness, e.g.
`node1/codex: 0.177.4 -> 0.179.0 (npm, update available)`.
Detection can be overridden per target with
`"updates": {"binary": "...", "npm": "...", "github": "owner/repo", "pypi": "...", "git": "<checkout>", "json": "<url>#<path>"}`.
Built-in sources for installers without a registry: Claude Code (npm `@anthropic-ai/claude-code`),
OpenCode (GitHub `anomalyco/opencode`), Hermes (GitHub `NousResearch/hermes-agent`), AGY (Antigravity release manifest).

## Tokens

The gateway can require static bearer tokens (unset = open, for local use):

- `TASKBRIDGE_MCP_TOKEN` on `/mcp`: an MCP portal sends it (bearer auth to the origin);
  harnesses on the node host send it from their environment (see [clients.md](clients.md)).
- `TASKBRIDGE_NODE_TOKEN` on `/node/*`: only the node. The runner removes it from harness environments.

These tokens protect the origin; they do not identify callers (`caller` is a free argument).

`TASKBRIDGE_NODE_TOKENS` on the gateway is a JSON object `{"<node name>": "<token>"}`: each node may only
poll and report as itself. `TASKBRIDGE_NODE_TOKEN` stays valid for any node name not in the map
(single-node setups). Tokens live in 0600 env files, never in `node.json`.

## Fallback

A task that fails with a quota or auth error (402, 429, quota, insufficient balance, 401, 403, not logged in, invalid key…)
is retried with the same prompt on another harness, on a model of the same tier:

- allowed by `fallback` on `submit_task`: default `true` when the gateway routed the task (no `target`),
  `false` with an explicit `target`; `continue_task` never falls back (the session belongs to one harness);
- tier: `fast` when the model name contains flash, mini, nano, haiku, lite, small, fast, free; otherwise `strong`.
  Correct it per target in the node config: `"routing": {"tiers": {"<model id>": "fast"}}`;
- candidates: online targets not yet tried, not in the delegation chain, whose subscription is usable and under its caps;
  with an explicit `cwd`, only targets on the same node. The target's default model is preferred when its tier matches;
- at most 2 retries; the effort is dropped (each harness uses its own default).

The failed task keeps its result and gets `fallback_task_id`; the retry has `fallback_of` and
`routing.fallback` (`cause`, `tier`, `tried`, `candidates`, `chosen`). `wait_task` follows the retries and returns the
last one with `fallback_path`. With no candidate, the failed task records `routing.fallback.chosen: null`.

## Accounting and caps

Each task stores the subscription `account` it ran on and, when finished, `usage` normalized from the harness report
(`tokens_in`, `tokens_out`, `cost_usd`, whichever the harness gives). `list_targets.accounting` sums per account
for `day` (UTC), `week` (7 days) and `month`: `tasks`, `failed`, `tokens`, `cost_usd`.

Optional caps on the gateway, `TASKBRIDGE_CAPS` (JSON), keys `<window>_<unit>` with window `day|week|month`
and unit `tasks|tokens|cost_usd`:

```json
{"claude": {"day_tasks": 50}, "opencode:openai": {"month_cost_usd": 20}}
```

An account over a cap is treated like a limited subscription: routing and fallback skip it; an explicit target still
runs and the submit result carries a `warning`.

## Capability diff

`capability_diff(source="claude", targets?)` compares MCP servers, plugins and skills (case-insensitive name per kind)
of the source harness with every other target: `manifest` (the source's list) and per target `missing`, `extra`,
`common`. Report only: aligning harnesses is a manual decision.
