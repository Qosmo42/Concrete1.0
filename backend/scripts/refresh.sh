#!/usr/bin/env bash
# Refresh the dashboard to the latest trading day:
#   1. download the current price snapshot (the frozen reference snapshot is untouched)
#   2. rebuild risk_dashboard.json and the Risk Committee Note
#   3. regenerate the golden values for the browser-side range backtests
#   4. run the backend tests
# Usage: bash backend/scripts/refresh.sh [--end YYYY-MM-DD]
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/fetch_current.py "$@"
python -m risk_engine.build --vintage current
python -m risk_engine.reporting.generate_note
python scripts/backtest_golden.py
python -m pytest -q
echo "Done. Review the changes, run the frontend tests (cd frontend && npm test), then commit and push to redeploy."
