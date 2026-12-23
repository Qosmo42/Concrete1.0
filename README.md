# TaskBridge

An MCP server that lets one AI coding harness hand a task to another and get the result back:
Codex, Claude Code, OpenCode, Antigravity CLI (AGY), DeepSeek DSH and Hermes Agent, on one host or several.

```text
MCP clients (harnesses, web clients via a portal)
        │  Streamable HTTP  POST /mcp
        ▼
gateway (container): SQLite queue, executes nothing
        ▲  outbound long-poll  POST /node/poll
        │
node (one per host, no listening port) ── adapters ── codex | claude | opencode | agy | dsh | hermes
```

- **Asynchronous tasks**: `submit_task`, `wait_task`, `continue_task` (same harness session), `cancel_task`.
- **Routing**: pick a target by name, by model or by capability (an MCP server, plugin or skill it has).
- **Chains**: a delegated harness can delegate again, with depth and loop limits.
- **Catalogs**: models, efforts, capabilities, subscription usage and harness versions per target.
- **Fallback**: on a quota or auth failure, a routed task moves to an equivalent model on another harness.
- **Accounting**: tasks, tokens and cost per subscription, optional caps; capability diff between harnesses.
- **Optional**: Telegram notice when a task ends, per-caller defaults, several nodes over a VPN.

Python 3.11+, standard library only. Tasks run with the harness's own config and logins, approvals bypassed:
run nodes only on hosts and accounts you trust. The `claude` target needs a non-root node: Claude Code refuses to
bypass approvals as root ([details](docs/deployment.md#node)).

## Quick start

```bash
# 1. gateway (pick one)
bin/taskbridge gateway --port 8787 --db /tmp/taskbridge.sqlite3
docker build -t taskbridge-gateway . && \
  docker run -d --name taskbridge -p 127.0.0.1:8787:8787 -v taskbridge-data:/data taskbridge-gateway

# 2. node on the harness host (outbound only, no listening port)
mkdir -p ~/.config/taskbridge
cp deploy/node.example.json ~/.config/taskbridge/node.json   # edit gateway URL / cwd
bin/taskbridge node --config ~/.config/taskbridge/node.json

# 3. any MCP client: Streamable HTTP endpoint
#    http://127.0.0.1:8787/mcp
curl -s localhost:8787/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_targets","arguments":{}}}'
```

## Configuration

Node config (`deploy/node.example.json`), per target:

```json
{"name": "node1", "gateway": "http://<gateway>:8787",
 "targets": {
   "codex":    {"cwd": "/srv/work"},
   "opencode": {"cwd": "/srv/work", "task_defaults": {"model": "openai/gpt-x", "effort": "high"}},
   "hermes":   {"adapter": "hermes", "url": "http://127.0.0.1:8642", "env_file": "~/.hermes/.env"}
 }}
```

Common keys: `adapter` (default: the target name), `cwd`, `env`, `concurrency`, `task_defaults`
(with optional `callers.<caller>` overrides), `routing`, `usage_accounts`, `updates`.
Gateway environment: `TASKBRIDGE_MCP_TOKEN`, `TASKBRIDGE_NODE_TOKEN(S)`, `TASKBRIDGE_NOTIFY_DEFAULT`,
`TASKBRIDGE_TELEGRAM_*`, `TASKBRIDGE_ROUTING_WEIGHTS`, `TASKBRIDGE_CAPS`.

## Documentation

| Topic | File |
|---|---|
| Tools, protocol, routing, fallback, accounting, catalogs, update check, adapters, tokens | [docs/reference.md](docs/reference.md) |
| Harnesses and web clients as callers (MCP client config) | [docs/clients.md](docs/clients.md) |
| Gateway, nodes, firewall, rollback | [docs/deployment.md](docs/deployment.md) |
| Nodes on other networks (VPN, VPS) | [docs/multi-host.md](docs/multi-host.md) |
| Web access through a Cloudflare MCP portal | [docs/cloudflare-setup.md](docs/cloudflare-setup.md) |

## Tests

```bash
python3 -m pytest -q tests/                       # unit tests with simulated harness CLIs
TASKBRIDGE_E2E=1 python3 -m pytest -s tests/test_taskbridge_e2e.py   # real codex/opencode/claude
TASKBRIDGE_E2E=1 TASKBRIDGE_E2E_CONTAINER=taskbridge TASKBRIDGE_E2E_PORT=8787 \
  python3 -m pytest -s tests/test_taskbridge_e2e.py                  # against the gateway container
```

## License

MIT.
