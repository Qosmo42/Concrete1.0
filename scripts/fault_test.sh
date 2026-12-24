#!/usr/bin/env bash
set -euo pipefail
echo "Pods before failure:"
kubectl -n campusmart get pods -l app=order-service
POD=$(kubectl -n campusmart get pod -l app=order-service -o jsonpath='{.items[0].metadata.name}')
echo "Deleting pod: $POD"
kubectl -n campusmart delete pod "$POD"
kubectl -n campusmart rollout status deployment/order-service --timeout=180s
echo "Pods after recovery:"
kubectl -n campusmart get pods -l app=order-service
kubectl -n campusmart port-forward svc/gateway 5000:5000 >/tmp/campusmart-pf.log 2>&1 &
PF=$!
sleep 5
curl -fs http://localhost:5000/api/health
kill $PF || true
