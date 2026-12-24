#!/usr/bin/env bash
set -euo pipefail
TAG="${1:-latest}"
for service in gateway user-service product-service order-service; do
  docker build -t "campusmart/${service}:${TAG}" "services/${service}"
done
docker images | grep campusmart
