#!/usr/bin/env bash
# Register the TaskBridge gateway as an upstream server of a Cloudflare MCP portal (`cf` CLI).
#
#   TASKBRIDGE_PORTAL_ID=<portal> TASKBRIDGE_ORIGIN=http://<gateway>:8013/mcp \
#   TASKBRIDGE_MCP_TOKEN=... TASKBRIDGE_ALLOWED_EMAILS=you@example.com deploy/register-portal.sh [--dry-run]
#
# 1. MCP server `taskbridge`, auth_type bearer: the portal sends TASKBRIDGE_MCP_TOKEN to the origin,
#    so tunnel/WARP traffic that skips the portal is refused by the gateway itself. secure_web_gateway
#    must be true: it routes through Zero Trust to the tunnel; without it the private IP fails with 1003.
# 2. Access app type mcp for that server with its own allow policy (emails given here, not a shared group):
#    without it the server is silently missing from the consent screen.
# 3. Attach to the portal, keeping every existing server and its settings unchanged.
# 4. Sync tools.
set -euo pipefail

PORTAL_ID="${TASKBRIDGE_PORTAL_ID:?set TASKBRIDGE_PORTAL_ID}"
SERVER_ID="taskbridge"
ORIGIN="${TASKBRIDGE_ORIGIN:?set TASKBRIDGE_ORIGIN (http://<gateway>:8013/mcp)}"
DRY=()
[[ "${1:-}" == "--dry-run" ]] && DRY=(--dry-run)
: "${TASKBRIDGE_MCP_TOKEN:?set TASKBRIDGE_MCP_TOKEN (same value as in the gateway tokens.env)}"
: "${TASKBRIDGE_ALLOWED_EMAILS:?set TASKBRIDGE_ALLOWED_EMAILS (comma-separated, personal)}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if cf mcp servers read "$SERVER_ID" >/dev/null 2>&1; then
  # update cannot change hostname or auth type: delete and recreate the server to move the origin
  echo "server $SERVER_ID exists: refreshing token and gateway routing"
  cf mcp servers update "$SERVER_ID" --secure-web-gateway true \
    --auth-credentials "$TASKBRIDGE_MCP_TOKEN" "${DRY[@]}" >/dev/null
else
  cf mcp servers create --id "$SERVER_ID" --name TaskBridge --hostname "$ORIGIN" \
    --description "Delegate tasks to coding harnesses" \
    --auth-type bearer --secure-web-gateway true --auth-credentials "$TASKBRIDGE_MCP_TOKEN" "${DRY[@]}" >/dev/null
fi

python3 - "$WORK/app.json" "$SERVER_ID" "$TASKBRIDGE_ALLOWED_EMAILS" <<'EOF'
import json, sys
path, server, emails = sys.argv[1:]
json.dump({"type": "mcp", "name": "TaskBridge",
           "destinations": [{"type": "via_mcp_server_portal", "mcp_server_id": server}],
           "session_duration": "24h", "auto_redirect_to_identity": False,
           "policies": [{"name": "TaskBridge personal access", "decision": "allow", "precedence": 1,
                         "include": [{"email": {"email": e.strip()}} for e in emails.split(",") if e.strip()]}]},
          open(path, "w"))
EOF
if cf zero-trust access applications list 2>/dev/null | python3 -c "
import json, sys
apps = json.load(sys.stdin); apps = apps.get('result', apps) if isinstance(apps, dict) else apps
sys.exit(0 if any(d.get('mcp_server_id') == '$SERVER_ID' for a in apps for d in a.get('destinations') or []) else 1)"; then
  echo "Access app for $SERVER_ID already exists: left unchanged"
else
  cf zero-trust access applications create --body "$(cat "$WORK/app.json")" "${DRY[@]}" >/dev/null
fi

cf mcp portals read "$PORTAL_ID" | python3 -c "
import json, sys
portal = json.load(sys.stdin); portal = portal.get('result', portal)
keep = ('server_id', 'default_disabled', 'on_behalf', 'updated_tools', 'updated_prompts')
servers = [{k: s[k] for k in keep if s.get(k) is not None} for s in portal['servers']]
if not any(s['server_id'] == '$SERVER_ID' for s in servers):
    servers.append({'server_id': '$SERVER_ID', 'default_disabled': False, 'on_behalf': False})
json.dump(servers, open('$WORK/servers.json', 'w'))
print('portal servers:', [s['server_id'] for s in servers])"
cf mcp portals update "$PORTAL_ID" --servers "@$WORK/servers.json" "${DRY[@]}" >/dev/null

if [[ ${#DRY[@]} -eq 0 ]]; then
  cf mcp servers sync "$SERVER_ID" >/dev/null
  cf mcp servers read "$SERVER_ID" | python3 -c "
import json, sys
s = json.load(sys.stdin); s = s.get('result', s)
print('status:', s.get('status'), 'tools:', sorted(t['name'] for t in s.get('tools') or []))"
fi
echo "done${DRY:+ (dry run)}"
