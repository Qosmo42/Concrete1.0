#!/usr/bin/env bash
set -euo pipefail
HOST="${1:-http://localhost:5000}"
mkdir -p test-reports
locust -f loadtest/locustfile.py --headless -u 30 -r 5 -t 2m --host "$HOST" --csv test-reports/locust
kubectl -n campusmart get hpa order-service || true
kubectl -n campusmart get pods -l app=order-service || true
