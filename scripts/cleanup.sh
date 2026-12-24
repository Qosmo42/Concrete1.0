#!/usr/bin/env bash
set -euo pipefail
DELAY="${1:-120}"
echo "Waiting ${DELAY} seconds before cleanup..."
sleep "$DELAY"
kubectl delete namespace campusmart --ignore-not-found=true || true
docker compose down -v || true
docker images --format '{{.Repository}}:{{.Tag}}' | grep 'campusmart' | xargs -r docker rmi || true
echo "Cleanup completed."
