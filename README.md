# Mini Spinnaker

A clean-room, local **mini continuous-delivery platform** inspired by [Spinnaker](https://spinnaker.io/)
(the open-source multi-cloud CD platform created at Netflix; see https://github.com/spinnaker).

It runs as a single Python process with a JSON REST API, a small browser console, SQLite persistence, and a
deterministic **simulated cloud** (no Docker, Kubernetes, or cloud credentials needed). All code and UI here
are original; nothing is copied from Spinnaker, the API/schema are not Spinnaker-compatible, and it is meant
for learning and local experimentation, not production.

## Quickstart

Requirements: Python 3.12+. The runtime uses only the standard library; `pytest` and `playwright` are
dev-only extras.

```bash
# Clone and enter the repository (replace <owner> with the GitHub account hosting it)
git clone https://github.com/<owner>/mini-spinnaker.git
cd mini-spinnaker

# Optional: create a local virtualenv with test tools
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"

# 1. Optional: create demo application, resources, and pipelines in the default DB
.venv/bin/python -m mini_spinnaker seed-demo

# 2. Run the server + console (single-user, localhost only)
.venv/bin/python -m mini_spinnaker server --port 8770
# open http://127.0.0.1:8770
```

You can also run `python3 -m mini_spinnaker ...` with system Python; the runtime needs no third-party packages.

Useful options:

```bash
.venv/bin/python -m mini_spinnaker server --help
.venv/bin/python -m mini_spinnaker seed-demo --db /tmp/demo.db --app shop
.venv/bin/python -m mini_spinnaker validate-pipeline examples/deploy_redblack.json
```

`seed-demo` creates application `shop`, load balancer `shop-lb`, firewall `shop-fw`, and pipelines
`deploy-redblack` (webhook + manual judgment), `deploy-highlander`, and `rollback-web`.

## What you can do

- **Application resources:** create applications, load balancers, firewalls; deploy server groups in clusters;
  scale, enable/disable, destroy, toggle simulated health, inspect traffic routes, and roll back.
- **Pipelines:** define DAGs of stages with `dependsOn`, template parameters with `${...}` expressions, and
  conditional stages with `when`.
- **Stages:** `deploy` (`highlander`, `redblack`, `none`), `manualJudgment`, `wait`, `webhook`,
  `resizeServerGroup`, `disableServerGroup`, `enableServerGroup`, `destroyServerGroup`, `rollback`.
- **Triggers:** manual runs, per-pipeline webhook tokens, and 5-field UTC cron schedules.
- **Execution history:** persisted stage statuses/outputs/errors, pause at manual judgments (survives restarts),
  cancellation, and audit events.
- **Safe strategies:** traffic only reaches enabled, non-destroyed server groups with healthy instances; a new
  group must be healthy before traffic moves; rollback enables the target and confirms it is routed before
  disabling the current group.

## Example pipeline

```json
{
  "name": "deploy-web",
  "parameters": [{"name": "image", "default": "shop:1"}],
  "triggers": [{"type": "webhook"}],
  "stages": [
    {
      "id": "deploy",
      "type": "deploy",
      "config": {
        "cluster": "web",
        "image": "${parameters.image}",
        "capacity": {"min": 1, "max": 3, "desired": 1},
        "loadBalancer": "shop-lb",
        "firewall": "shop-fw",
        "strategy": "redblack",
        "healthTimeoutSeconds": 10
      }
    },
    {
      "id": "approve",
      "type": "manualJudgment",
      "dependsOn": ["deploy"],
      "config": {"instructions": "Promote?", "inputOptions": ["ship", "hold"]}
    },
    {"id": "settle", "type": "wait", "dependsOn": ["approve"], "config": {"seconds": 0.5}}
  ]
}
```

More samples are in `examples/`. Use the Pipelines tab's **New pipeline** editor (or `validate-pipeline`) to
validate stages, dependencies, and config before saving.

## HTTP API summary

Base: `/api/v1`. JSON bodies; errors use `{"error":{"code","message","details"}}`.

| Area | Endpoints |
|---|---|
| Health | `GET /health` |
| Applications | `GET/POST /applications`, `GET/DELETE /applications/{app}` |
| Resources | `GET /applications/{app}/clusters`, `GET /applications/{app}/server-groups[?cluster=]`, `GET .../server-groups/{id}` |
| Server-group actions | `POST .../server-groups/{id}/resize`, `/enable`, `/disable`, `/destroy`; `PUT .../health` with `{"healthy": true|false|null}` |
| Rollback | `POST /applications/{app}/clusters/{cluster}/rollback` (`targetServerGroupId` optional) |
| Load balancers / firewalls | `GET/POST /applications/{app}/load-balancers`, `GET/DELETE .../{name}`, `GET .../{name}/route`; `GET/POST .../firewalls`, `GET/DELETE .../{name}` |
| Pipelines | `GET/POST /applications/{app}/pipelines`, `POST .../pipelines/validate[?pipelineId=]`, `GET/PUT/DELETE .../pipelines/{id}`, `POST .../{id}/enable|disable|runs` |
| Executions | `GET /applications/{app}/executions`, `GET /executions`, `GET /executions/{id}`, `POST /executions/{id}/cancel`, `POST /executions/{id}/stages/{stageId}/continue|stop` |
| Triggers | `POST /webhooks/{token}` (JSON object of parameter overrides) |
| Audit | `GET /applications/{app}/audit[?limit=]`, `GET /audit` |

Manual run body: `{"parameters": {...}}` (optional). List endpoints return envelopes such as
`{"pipelines": [...]}` and `{"executions": [...]}`. Execution views include an ordered `stages` list.

## Testing

```bash
.venv/bin/python -m pytest -q                       # full suite
.venv/bin/python -m pytest -q tests/unit
.venv/bin/python -m pytest -q tests/integration
.venv/bin/python -m pytest -q tests/e2e
```

- Unit tests cover validation, SQLite store/transactions, simulated cloud state machine, expressions, cron, and
  pipeline schema.
- Integration tests start a real server on an ephemeral port with a temp SQLite DB and exercise resources,
  pipelines, manual/webhook/cron triggers, strategies, rollback safety, restart recovery, and CLI commands.
- E2E tests drive the browser console with Playwright against a live server. They use system Chrome
  (`/usr/bin/google-chrome`) when present, otherwise Playwright's managed Chromium. E2E screenshots/logs are
  written under `docs/evidence/` by the gate runs.

Test data is synthetic and lives in pytest temp directories; tests never touch the repo database or port 8770.

## License

MIT © Mini Spinnaker contributors. See [`LICENSE`](LICENSE). Spinnaker is a separate Apache-2.0 project by
Netflix and contributors; this repository is an original clean-room implementation and is not affiliated with
or endorsed by the Spinnaker project.

## Design, research log, and limitations

- Architecture, data model, stage/strategy semantics, and API details: [`docs/DESIGN.md`](docs/DESIGN.md).
- Findings, hypotheses, decisions, step-by-step plan, and raw gate evidence: [`docs/JOURNAL.md`](docs/JOURNAL.md).
- Project rules: [`CLAUDE.md`](CLAUDE.md).

**Scope / non-goals:** single-user localhost service with **no authentication** (non-loopback binds are refused
unless `--allow-non-loopback` is passed); simulated cloud only; simplified health/traffic model; no real
Spinnaker API/expression/cron compatibility; no RBAC, notifications, pipeline templates, image baking, CI
integrations, canary/Kayenta, Docker/Kubernetes, or cloud providers. The webhook stage can call arbitrary
`http(s)` URLs (useful locally, but SSRF-risk if ever exposed); do not expose this service to untrusted
networks. Graceful shutdown waits for any in-flight webhook HTTP request up to its configured timeout.
