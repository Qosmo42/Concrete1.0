# Multi-host: nodes outside the gateway's LAN

The gateway executes nothing; every host that runs harnesses runs a node that polls the gateway
outbound. A node on another network (a VPS, a laptop) only needs to reach the gateway's `/node/*`
and, if its harnesses call TaskBridge, `/mcp`. Nothing listens on the node host.

Values below are placeholders: `gateway.lan` / `100.64.0.10` (gateway), `vps.example.net` /
`100.64.0.20` (remote node).

```text
LAN host "agent" ──┐ LAN
LAN host "hermes" ─┼──────► gateway :8013 ◄── Portal / Cloudflare tunnel (web callers)
VPS "remote1" ────────┘ VPN (Tailscale, WireGuard) 100.64.0.20 → 100.64.0.10
```

## Steps

1. **VPN.** Join both the gateway host and the remote host to the same tailnet (or WireGuard mesh).
   Prefer ACLs that allow only `tag:taskbridge-node → tag:taskbridge-gateway:8013`.
   Do not expose port 8013 on a public interface.
2. **Firewall on the gateway.** Add the remote node's VPN address to the allowlist next to the LAN hosts:
   ```nft
   ip saddr { 192.0.2.14, 192.0.2.21, 100.64.0.20 } tcp dport 8013 accept
   ```
3. **Token.** Generate a token for the node and add it to the gateway env (one entry per node):
   ```bash
   TASKBRIDGE_NODE_TOKENS={"agent": "…", "hermes": "…", "remote1": "…"}
   ```
   Restart the gateway. The node token is valid only for its own node name.
4. **Node.** On the remote host, copy the app (`git archive <sha>`), write `~/.config/taskbridge/node.json`
   with `"name": "remote1"` and `"gateway": "http://100.64.0.10:8013"`, put
   `TASKBRIDGE_NODE_TOKEN=…` in `~/.config/taskbridge/tokens.env` (0600) and install
   `deploy/taskbridge-node.user.service` (`loginctl enable-linger <user>` so it runs without a login).
5. **Check.** `list_targets` shows the new node's targets as online; run a short task on one.

## Notes

- Latency: the node long-polls, so a VPN hop adds only round-trip time to start and finish.
- A lost VPN link looks like a lost node: its running tasks fail with `node_lost` after `TASKBRIDGE_NODE_LOST_S` (60 s)
  and its targets go offline until it reconnects.
- Use a plain HTTP URL only inside the VPN; across the internet, put TLS in front of the gateway
  (e.g. `tailscale serve`) and keep the bearer tokens.
- Web callers keep using the Portal; they never need VPN access.
