#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "[theme-studio] Error: Node.js (>= 18) is required but was not found in PATH." >&2
  echo "Install Node.js from https://nodejs.org/ and re-run this script." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "${SCRIPT_DIR}/install.mjs" "$@"
