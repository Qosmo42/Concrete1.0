#!/usr/bin/env bash
set -euo pipefail
TAG="${1:-v2}"
docker build -t "campusmart/gateway:${TAG}" services/gateway
minikube image load "campusmart/gateway:${TAG}" || true
kubectl -n campusmart set image deployment/gateway gateway="campusmart/gateway:${TAG}"
kubectl -n campusmart rollout status deployment/gateway --timeout=180s
kubectl -n campusmart rollout history deployment/gateway
