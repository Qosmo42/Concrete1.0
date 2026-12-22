#!/bin/bash
# launchd entrypoint for the worker: load env (ANTHROPIC_API_KEY lives there), run the agent loop.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${IA_ENV:-$HOME/.config/insuranceAgent/env}"
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  echo "run-worker.sh: ANTHROPIC_API_KEY not set in $ENV_FILE; not starting" >&2
  exit 1
fi
exec .venv/bin/python -m app.worker
