#!/usr/bin/env bash
set -euo pipefail
docker compose up -d --build
echo "Gateway: http://localhost:5000"
echo "Prometheus: http://localhost:9090"
echo "Grafana: http://localhost:3000 (admin/admin)"
docker compose ps
