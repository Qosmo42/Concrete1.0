#!/usr/bin/env bash
# Usage: ./run_demo.sh M2U-B [--rounds 100]
set -euo pipefail
cd "$(dirname "$0")"
PY="${PYTHON:-python3}"
exec "$PY" run_demo.py "$@"
