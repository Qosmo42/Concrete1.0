#!/bin/bash
# Local dev: web on http://127.0.0.1:8095 (no TLS) + worker, against data/dev.db.
# FakeClient unless USE_REAL_CLAUDE=1 and ANTHROPIC_API_KEY are exported.
set -euo pipefail
cd "$(dirname "$0")/.."
export IA_DATA="$PWD/data/dev" DEBUG=1 IA_PORT="${IA_PORT:-8095}" PUBLIC_BASE_URL="http://127.0.0.1:${IA_PORT:-8095}"
export PASSCODE_HASH="${PASSCODE_HASH:-$(.venv/bin/python -c 'from app.config import Settings; print(Settings.hash_passcode("1234"))')}"
export COOKIE_SECRET="${COOKIE_SECRET:-dev-secret}"
mkdir -p "$IA_DATA"
.venv/bin/python -m app.worker &
WORKER=$!
trap 'kill $WORKER 2>/dev/null || true' EXIT
echo "dev passcode: 1234"
exec .venv/bin/uvicorn app.web.asgi:app --host 127.0.0.1 --port "$IA_PORT" --reload
