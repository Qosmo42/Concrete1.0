#!/usr/bin/env bash
# 只在目标主机运行。数据库与上传目录使用持久路径，切换版本只改 current 指针和服务配置。
set -euo pipefail
ROOT="${1:?project root required}"
NAME="${2:?release name required}"
[[ "$ROOT" =~ ^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ && "$NAME" =~ ^v[0-9]{8}-[a-f0-9]{8}-[a-zA-Z0-9]{8}$ ]]
DEST="$ROOT/releases/$NAME"
VERSION="${NAME:0:18}"
PACKAGE="$DEST/deploy/release-package.mjs"
exec 9>"$ROOT/.deploy.lock"
flock -n 9 || { echo 'Deployment in progress' >&2; exit 1; }
cd "$DEST"
PREVIOUS="$(node "$PACKAGE" prepare "$ROOT" "$NAME")"
npm ci --omit=dev --no-audit --no-fund
chmod 755 "$DEST" deploy/*.sh
mkdir -p "$ROOT/server/data"
sudo mkdir -p /var/backups/liuzhou
sudo chown ubuntu:ubuntu /var/backups/liuzhou
DB="$ROOT/server/data/liuzhou.db"
if [[ -f "$DB" || -n "$PREVIOUS" || -f "$ROOT/server.mjs" ]]; then
  DB_PATH="$DB" bash deploy/backup-db.sh
fi

# 对首个旧式版本也保存原配置，失败时可恢复原路径。校验新配置后才允许切换。
WORK="$(mktemp -d)"
CONFIGS=(/etc/systemd/system/liuzhou-online.service /etc/caddy/Caddyfile /etc/cron.d/liuzhou-backup)
SWITCHED=0
finish_release() {
  local result=$?
  trap - EXIT
  set +e
  if [[ "$SWITCHED" == 1 && "$result" != 0 ]]; then
    echo "[deploy] Activation failed, restoring former release" >&2
    if node "$PACKAGE" select "$ROOT" "$PREVIOUS" "$NAME"; then
      for file in "${CONFIGS[@]}"; do
        if sudo test -f "$WORK/old-${file##*/}"; then
          sudo cp -p "$WORK/old-${file##*/}" "$file"
        else
          sudo rm -f -- "$file"
        fi
      done
      sudo systemctl daemon-reload
      if sudo test -f "${CONFIGS[0]}"; then sudo systemctl restart liuzhou-online; else sudo systemctl stop liuzhou-online; fi
      if sudo test -f "${CONFIGS[1]}"; then sudo systemctl reload caddy || sudo systemctl restart caddy; fi
    else
      echo "[deploy] Automatic switch back failed. Inspect $WORK before recovery." >&2
      exit 1
    fi
  fi
  rm -r -- "$WORK"
  exit "$result"
}
trap finish_release EXIT
for file in "${CONFIGS[@]}"; do
  if sudo test -f "$file"; then sudo cp -p "$file" "$WORK/old-${file##*/}"; fi
done
sed "s|/opt/liuzhou-online|$ROOT|g" deploy/Caddyfile > "$WORK/Caddyfile"
sed "s|/opt/liuzhou-online|$ROOT|g" deploy/liuzhou-online.service > "$WORK/liuzhou-online.service"
sudo caddy validate --adapter caddyfile --config "$WORK/Caddyfile"
cat > "$WORK/liuzhou-backup" <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
0 20 * * * ubuntu DB_PATH='$DB' '$ROOT/current/deploy/backup-db.sh' >> /var/backups/liuzhou/backup.log 2>&1
CRON

node "$PACKAGE" select "$ROOT" "$NAME" "$PREVIOUS"
SWITCHED=1
for file in "${CONFIGS[@]}"; do
  sudo install -m 644 "$WORK/${file##*/}" "$file"
done
sudo systemctl daemon-reload
sudo systemctl enable liuzhou-online caddy
sudo systemctl restart liuzhou-online
sudo systemctl reload caddy || sudo systemctl restart caddy
for attempt in $(seq 1 24); do
  if curl -fsS --max-time 3 http://127.0.0.1:4200/api/health 2>/dev/null | node deploy/check-health.mjs "$VERSION" 2>/dev/null; then
    sudo systemctl is-active --quiet liuzhou-online
    sudo systemctl is-active --quiet caddy
    printf '%s\n' "$PREVIOUS" > "$ROOT/.previous-release"
    echo "[deploy] Origin verified, previous=${PREVIOUS:-legacy}"
    exit 0
  fi
  sleep 0.5
done
echo "[deploy] Origin health check failed" >&2
exit 1
