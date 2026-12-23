# TaskBridge behind a Cloudflare MCP server portal

This guide shows one way to make a self-hosted TaskBridge gateway available to MCP clients
(Claude, ChatGPT and others) through a Cloudflare One **MCP server portal**. The gateway stays on a
private network: it has no public hostname and no open inbound port. This layout has been used in
practice. Commands use the `cf` CLI. Every value in `<ANGLE_BRACKETS>` is a placeholder for your
own value.

```text
MCP client ─► https://<PORTAL_HOST>/mcp             Access: portal app, OAuth (401 without a login)
               └─ portal server "taskbridge"         Access: per-server app (only the people you allow)
                  └─ Secure Web Gateway ─► Cloudflare Tunnel ─► <GATEWAY_IP>:<GATEWAY_PORT>/mcp
                                                                  (Bearer MCP token, firewall allowlist)
node host ─► <GATEWAY_IP>:<GATEWAY_PORT>/node/*                   (Bearer node token, outbound only)
```

TaskBridge runs every task with approvals bypassed on the node host. Anyone who can submit a task
can run code there. Treat access to the portal server like shell access.

## Placeholders

| Placeholder | Meaning |
|---|---|
| `<GATEWAY_IP>`, `<GATEWAY_PORT>` | private address and port where the gateway container is published |
| `<TUNNEL_HOST_IP>` | private source address of the host running `cloudflared` |
| `<NODE_HOST_IP>` | private source address of the host running the TaskBridge node and the harnesses |
| `<TUNNEL_ID>` | the Cloudflare Tunnel that serves your private network |
| `<PORTAL_HOST>`, `<PORTAL_ID>` | hostname and id of the MCP server portal |
| `<ALLOWED_EMAIL>` | identity allowed to use TaskBridge (repeat for each person) |

## 1. Tokens

Generate two random secrets and keep them in mode-0600 env files on the gateway host and the node
host. Never commit them.

```bash
umask 077
python3 -c "import secrets as s; print('TASKBRIDGE_MCP_TOKEN=' + s.token_urlsafe(32)); print('TASKBRIDGE_NODE_TOKEN=' + s.token_urlsafe(32))" > tokens.env
```

- `TASKBRIDGE_MCP_TOKEN` guards `/mcp`. The portal sends it, and so do harnesses on the node host
  that call TaskBridge themselves (delegation chains).
- `TASKBRIDGE_NODE_TOKEN` guards `/node/*`. Only the node sends it; the runner strips it from
  harness environments.

The tokens matter because the tunnel route reaches the origin without going through the per-server
Access policy (see step 7).

## 2. Gateway container on a private address

Publish the container only on the private interface, never on `0.0.0.0`:

```yaml
services:
  gateway:
    build: ./src                       # git archive <sha> Dockerfile .dockerignore taskbridge
    restart: unless-stopped
    env_file: tokens.env
    ports: ["<GATEWAY_IP>:<GATEWAY_PORT>:8787"]
    volumes: [taskbridge-data:/data]
volumes: {taskbridge-data: {}}
```

Allow the port only from the tunnel host and the node host. For example, with nftables:

```nft
table inet taskbridge {}
delete table inet taskbridge
table inet taskbridge {
  chain ingress {
    type filter hook prerouting priority -110; policy accept;
    ip daddr <GATEWAY_IP> tcp dport <GATEWAY_PORT> ip saddr != { <TUNNEL_HOST_IP>, <NODE_HOST_IP> } drop
  }
}
```

Apply it with `nft -f <file>`. If your `nftables.conf` starts with `flush ruleset`, do not reload
the whole service on a running Docker host: that also deletes Docker's rules.

Check: `/healthz` answers 200 from both allowed hosts and times out from any other host.
`POST /mcp` without the token answers 401.

## 3. Private route through the tunnel

Run `cloudflared` on `<TUNNEL_HOST_IP>` for tunnel `<TUNNEL_ID>`. Route only the gateway address,
not the whole subnet:

```bash
cf network routes cidr create --network <GATEWAY_IP>/32 --body '{"tunnel_id": "<TUNNEL_ID>", "comment": "TaskBridge gateway"}'
```

## 4. Portal

If you have no MCP server portal yet, create one and protect it with an Access app of type
`mcp_portal` on `<PORTAL_HOST>`. That app's policy decides who may sign in to the portal at all.
Check that an unauthenticated request is refused:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{}' https://<PORTAL_HOST>/mcp   # 401
```

The 401 carries a `WWW-Authenticate: Bearer` header pointing at your team's OAuth server.

## 5. Register the gateway as a portal server

```bash
cf mcp servers create --id taskbridge --name TaskBridge \
  --hostname "http://<GATEWAY_IP>:<GATEWAY_PORT>/mcp" \
  --auth-type bearer --auth-credentials "$TASKBRIDGE_MCP_TOKEN" \
  --secure-web-gateway true
```

**Gotcha:** `--secure-web-gateway true` is required for a private origin. Without it the portal
sends the request to the public edge instead of the tunnel. The sync then fails with
`HTTP 403 | error code: 1003` ("direct IP access not allowed"), and the server stays in `error`.
`cf mcp servers update` cannot change `hostname` or `auth_type`: to move the origin, delete the
server and create it again.

## 6. Per-server Access app

Every portal server needs its own Access app of type `mcp`, with an allow policy. Without one the
server is **silently missing** from the consent screen, and no error is shown.

```bash
cf zero-trust access applications create --body '{
  "type": "mcp", "name": "TaskBridge", "session_duration": "24h",
  "destinations": [{"type": "via_mcp_server_portal", "mcp_server_id": "taskbridge"}],
  "policies": [{"name": "TaskBridge access", "decision": "allow", "precedence": 1,
                "include": [{"email": {"email": "<ALLOWED_EMAIL>"}}]}]}'
```

Keep this policy narrower than the portal's. A family or team group that may use other servers
should not automatically be able to run code on your node host.

## 7. Attach, sync, check

```bash
cf mcp portals read <PORTAL_ID>        # copy the current "servers" array
# add {"server_id": "taskbridge", "default_disabled": false, "on_behalf": false},
# keeping every existing entry as it is (on_behalf, updated_tools, updated_prompts)
cf mcp portals update <PORTAL_ID> --servers @servers.json --dry-run
cf mcp portals update <PORTAL_ID> --servers @servers.json
cf mcp servers sync taskbridge
cf mcp servers read taskbridge         # status "ready", 8 tools
```

`deploy/register-portal.sh` in this repository runs steps 5–7 and keeps the existing servers. It
supports `--dry-run`.

## 8. WARP devices: the path that skips the portal

The per-server Access app from step 6 is checked **only for traffic that comes through the
portal**. A private network route (step 3) is also reachable by devices enrolled in your Zero Trust
organization with the WARP client, if their device profile routes that IP through WARP. Such a
device can open `http://<GATEWAY_IP>:<GATEWAY_PORT>/` directly. That request goes WARP → Cloudflare
→ tunnel → origin. It arrives from the tunnel host, so it also passes the origin firewall, and no
per-server Access app is ever checked.

Ways to close it, from strongest:

1. **Bearer tokens (step 1).** A direct request without the token gets 401 on `/mcp` and
   `/node/*`. This covers every path, which is why both tokens are required.
2. **Split Tunnels.** Exclude `<GATEWAY_IP>/32` from the WARP device profiles. This changes only
   enrolled devices, not the portal's own traffic.
3. **Gateway network policy.** Block destination `<GATEWAY_IP>` port `<GATEWAY_PORT>` for WARP
   users, for example
   `cf zero-trust gateway rules create --action block --filters l4 --traffic 'net.dst.ip == <GATEWAY_IP> and net.dst.port == <GATEWAY_PORT>' --identity '<selector for WARP users>'`.
   The portal also reaches the origin through Secure Web Gateway, so a rule without an identity or
   device selector may block the portal itself. After adding a rule, run
   `cf mcp servers sync taskbridge` and check that the server stays `ready`.

Check from an enrolled device: `/healthz` must time out (options 2 and 3) or `/mcp` must answer 401
(option 1).

## 9. Node on the harness host

The node connects outbound only, to `/node/*`. Install it as a systemd service from a pinned
checkout:

```bash
git worktree add --detach <APP_DIR> <sha>
# node.json: "gateway": "http://<GATEWAY_IP>:<GATEWAY_PORT>", targets and their cwd
systemctl enable --now taskbridge-node   # see deploy/taskbridge-node.service; EnvironmentFile=tokens.env
```

For delegation chains, give a harness an MCP entry for TaskBridge whose headers come from the
environment the node sets. OpenCode example:

```json
{"type": "remote", "url": "http://<GATEWAY_IP>:<GATEWAY_PORT>/mcp",
 "headers": {"Authorization": "Bearer {env:TASKBRIDGE_MCP_TOKEN}",
             "X-TaskBridge-Parent-Task": "{env:TASKBRIDGE_TASK_ID}"}}
```

## 10. Consent

Each user connects the portal in their MCP client, signs in through Access, and approves
TaskBridge on the consent screen. TaskBridge shows up only for people allowed by the step-6 policy.
Then enable its tools in the client.

## Rollback

Remove `taskbridge` from the portal's servers, then delete the server
(`cf mcp servers delete taskbridge`) and its Access app. Stop the container, delete the firewall
table and the `/32` route, and disable the node service.
