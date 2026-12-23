# Harnesses and web clients as callers

Each harness host gets `TASKBRIDGE_MCP_TOKEN` from a 0600 file; the caller header names the harness
and the parent header lets chained tasks link back (`X-TaskBridge-Parent-Task` is used only if it
starts with `tb-`, so an unexpanded template is ignored).

```toml
# ~/.codex/config.toml
[mcp_servers.taskbridge]
url = "http://<gateway>:8013/mcp"
bearer_token_env_var = "TASKBRIDGE_MCP_TOKEN"
http_headers = { "X-TaskBridge-Caller" = "codex" }
env_http_headers = { "X-TaskBridge-Parent-Task" = "TASKBRIDGE_TASK_ID" }
```

```bash
# Claude Code (user scope)
claude mcp add --scope user --transport http taskbridge http://<gateway>:8013/mcp \
  -H 'Authorization: Bearer ${TASKBRIDGE_MCP_TOKEN}' -H 'X-TaskBridge-Caller: claude' \
  -H 'X-TaskBridge-Parent-Task: ${TASKBRIDGE_TASK_ID:-}'
```

```yaml
# ~/.hermes/config.yaml (token in ~/.hermes/.env)
mcp_servers:
  taskbridge:
    url: http://<gateway>:8013/mcp
    headers:
      Authorization: Bearer ${TASKBRIDGE_MCP_TOKEN}
      X-TaskBridge-Caller: hermes
```

Interactive shells source the token file (`. ~/.config/taskbridge/mcp.env` from `~/.bashrc`).

## ChatGPT and other web clients

Through an MCP portal (e.g. Cloudflare's, see [cloudflare-setup.md](cloudflare-setup.md)): in ChatGPT, Settings → Connectors (developer mode) → add a custom MCP connector with
the portal URL and sign in through its access policy. Ask it to pass `caller="chatgpt"` on `submit_task`.

