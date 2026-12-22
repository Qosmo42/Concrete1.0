#!/bin/bash
# Mini installer/deployer. Run by the bare repo's post-receive hook on every push to main,
# or by hand: ssh mini 'cd Developer/insuranceAgent && scripts/install.sh'. Idempotent.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="$(pwd)"
CFG="$HOME/.config/insuranceAgent"
ENV_FILE="$CFG/env"
PY="${PYTHON:-/opt/homebrew/bin/python3.12}"
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

mkdir -p "$CFG" logs data/uploads
chmod 700 "$CFG" logs data data/uploads
if [ ! -f "$ENV_FILE" ]; then
  cat >"$ENV_FILE" <<EOT
# insuranceAgent secrets — fill in, then re-run scripts/install.sh
ANTHROPIC_API_KEY=
NTFY_TOPIC=$(openssl rand -hex 16)
COOKIE_SECRET=$(openssl rand -hex 32)
# PASSCODE_HASH: run  .venv/bin/python -c 'from app.config import Settings; print(Settings.hash_passcode("YOUR-CODE"))'
PASSCODE_HASH=
AGENT_NAME=Clara
IA_PORT=8095
PUBLIC_BASE_URL=https://homeserver.local:8095
WIFI_IF=en0
EOT
  chmod 600 "$ENV_FILE"
  echo "wrote template $ENV_FILE — fill ANTHROPIC_API_KEY and PASSCODE_HASH"
fi
set -a; . "$ENV_FILE"; set +a
PORT="${IA_PORT:-8095}"

echo "== python venv"
[ -x .venv/bin/python ] || "$PY" -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt

echo "== tests"
.venv/bin/pip install -q -r requirements-dev.txt
.venv/bin/pytest -q

echo "== tls cert"
PUBLIC_HOST="${PUBLIC_HOST:-homeserver.local}" WIFI_IF="${WIFI_IF:-en0}" scripts/make-cert.sh "$CFG/tls"

echo "== db"
.venv/bin/python -c 'from app.config import Settings; from app.db import make_engine, init_db; s=Settings.from_env(); init_db(make_engine(s.db_path))'

UID_N="$(id -u)"
for NAME in web worker; do
  LABEL="com.graham.insuranceagent.$NAME"
  echo "== launchd $LABEL"
  PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
  mkdir -p "$(dirname "$PLIST")"
  sed "s|@REPO@|$REPO|g" "launchd/$LABEL.plist" > "$PLIST"
  launchctl bootout "gui/$UID_N/$LABEL" 2>/dev/null || true
  for i in 1 2 3; do launchctl bootstrap "gui/$UID_N" "$PLIST" 2>/dev/null && break; sleep 1; done
  launchctl kickstart -k "gui/$UID_N/$LABEL" 2>/dev/null || true
done

echo "== health"
for i in $(seq 1 30); do
  if curl -fsk --max-time 2 "https://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then
    echo "healthy: https://$(ipconfig getifaddr "${WIFI_IF:-en0}" 2>/dev/null || echo 127.0.0.1):$PORT"
    [ -z "${ANTHROPIC_API_KEY:-}" ] && echo "NOTE: worker will not start until ANTHROPIC_API_KEY is set in $ENV_FILE"
    exit 0
  fi
  sleep 1
done
echo "web did not become healthy; last log lines:" >&2
tail -20 logs/web.log >&2
exit 1
