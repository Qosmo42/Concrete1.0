#!/bin/zsh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:-8080}"
open "http://localhost:$PORT" 2>/dev/null || true
exec "$DIR/.venv/bin/python" "$DIR/web_server.py" "$PORT"
