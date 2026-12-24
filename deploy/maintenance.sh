#!/usr/bin/env bash
# 在目标主机用 current/deploy/maintenance.sh on|off 切换。健康检查未通过时继续显示维护页。
set -euo pipefail

MODE="${1:-}"
if [[ "$MODE" != on && "$MODE" != off ]]; then
  echo "Usage: $0 {on|off}" >&2
  exit 1
fi
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ROOT="$(dirname "$(dirname "$APP_DIR")")"
[[ "$ROOT" =~ ^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ ]]
exec 9>"$ROOT/.deploy.lock"
flock -n 9 || { echo 'Deployment in progress' >&2; exit 1; }
[[ "$ROOT/current" -ef "$APP_DIR" ]] || { echo 'Use the active release' >&2; exit 1; }
WORK="$(mktemp -d)"
trap 'rm -r -- "$WORK"' EXIT
CONFIG=Caddyfile
if [[ "$MODE" == on ]]; then CONFIG=Caddyfile.maintenance; fi
sed "s|/opt/liuzhou-online|$ROOT|g" "$APP_DIR/deploy/$CONFIG" > "$WORK/Caddyfile"
sudo caddy validate --adapter caddyfile --config "$WORK/Caddyfile"

activate_config() {
  sudo cp -p /etc/caddy/Caddyfile "$WORK/previous"
  sudo install -m 644 "$WORK/Caddyfile" /etc/caddy/Caddyfile
  if ! sudo systemctl reload caddy; then
    sudo cp -p "$WORK/previous" /etc/caddy/Caddyfile
    echo 'Caddy reload failed. Restored previous configuration.' >&2
    exit 1
  fi
}

if [[ "$MODE" == on ]]; then
  DB_PATH="$ROOT/server/data/liuzhou.db" bash "$APP_DIR/deploy/backup-db.sh"
  activate_config
  sudo systemctl stop liuzhou-online
  echo 'Maintenance enabled.'
else
  VERSION="$(node -p 'require(process.argv[1]).buildVersion' "$APP_DIR/dist/build-meta.json")"
  sudo systemctl start liuzhou-online
  for attempt in $(seq 1 24); do
    if curl -fsS --max-time 3 http://127.0.0.1:4200/api/health 2>/dev/null | node "$APP_DIR/deploy/check-health.mjs" "$VERSION" 2>/dev/null; then
      sudo systemctl is-active --quiet liuzhou-online
      activate_config
      echo "Service $VERSION reopened."
      exit 0
    fi
    sleep 0.5
  done
  echo 'Origin health check failed. Maintenance page is still active.' >&2
  exit 1
fi
