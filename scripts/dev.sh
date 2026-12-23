#!/usr/bin/env bash
# MYRIAD APIXTRACT — development launcher.
#
# Starts the FastAPI backend (with auto-reload) and the Vite dev server together.
# The dev server proxies /api to the backend, so open http://127.0.0.1:5173.
#
# Environment overrides:
#   APIXTRACT_PORT        backend port            (default 8000)
#   APIXTRACT_HOST        backend bind address    (default 127.0.0.1)
#   FRONTEND_PORT         Vite port               (default 5173)
#   PYTHON                Python interpreter      (default .venv/bin/python, then python3)
#   APIXTRACT_DATA_DIR    SQLite data directory   (default ./data)

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PY="${PYTHON:-}"
if [[ -z "$PY" ]]; then
  if [[ -x "$ROOT/.venv/bin/python" ]]; then
    PY="$ROOT/.venv/bin/python"
  else
    PY="$(command -v python3 || true)"
  fi
fi
if [[ -z "$PY" ]]; then
  echo "error: Python 3 was not found. Create a virtualenv first: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "error: npm was not found. Install Node.js and npm (Arch: sudo pacman -S nodejs npm)." >&2
  exit 1
fi

if [[ ! -d "$ROOT/frontend/node_modules" ]]; then
  echo "› Installing frontend dependencies (first run)…"
  (cd "$ROOT/frontend" && npm install)
fi

BACKEND_HOST="${APIXTRACT_HOST:-127.0.0.1}"
BACKEND_PORT="${APIXTRACT_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
export APIXTRACT_BACKEND_URL="${APIXTRACT_BACKEND_URL:-http://127.0.0.1:${BACKEND_PORT}}"

"$PY" -m uvicorn backend.main:app --host "$BACKEND_HOST" --port "$BACKEND_PORT" --reload &
BACKEND_PID=$!

( cd "$ROOT/frontend" && exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort ) &
FRONTEND_PID=$!

cleanup() {
  trap - INT TERM EXIT
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  wait "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "› Backend : ${BACKEND_HOST}:${BACKEND_PORT} (API docs at /api/docs)"
echo "› Frontend: http://127.0.0.1:${FRONTEND_PORT}  ← open this in your browser"
echo "› Press Ctrl+C to stop both servers."

# Exit as soon as either process stops so the other is cleaned up too.
wait -n "$BACKEND_PID" "$FRONTEND_PID"
