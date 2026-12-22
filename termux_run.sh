#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8844}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required. In Termux, run: pkg install python"
  exit 1
fi

echo "Starting Launch Shield Pro UI on http://127.0.0.1:${PORT}"
echo "Press Ctrl+C to stop."
exec python3 "$SCRIPT_DIR/scripts/shield_ui.py" --host 127.0.0.1 --port "$PORT"
