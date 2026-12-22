#!/bin/bash
# launchd entrypoint for the web process: load env, serve HTTPS on all interfaces (CIDR allow-list in app).
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${IA_ENV:-$HOME/.config/insuranceAgent/env}"
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
TLS="${IA_TLS:-$HOME/.config/insuranceAgent/tls}"
if [ ! -s "$TLS/key.pem" ] || [ ! -s "$TLS/cert.pem" ]; then
  echo "run-web.sh: missing $TLS/key.pem or cert.pem (run scripts/make-cert.sh)" >&2
  exit 1
fi
PORT="${IA_PORT:-8095}"
echo "run-web.sh: serving https://0.0.0.0:$PORT"
exec .venv/bin/uvicorn app.web.asgi:app --host 0.0.0.0 --port "$PORT" \
  --ssl-keyfile "$TLS/key.pem" --ssl-certfile "$TLS/cert.pem" \
  --no-server-header --log-level info --no-access-log
