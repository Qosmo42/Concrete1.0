#!/usr/bin/env bash
set -euo pipefail
minikube start --memory=4096 --cpus=2
minikube addons enable metrics-server || true
eval "$(minikube docker-env)"
./scripts/build_images.sh latest
kubectl apply -k k8s/
kubectl -n campusmart rollout status deployment/postgres --timeout=180s
kubectl -n campusmart rollout status deployment/gateway --timeout=180s
kubectl -n campusmart get pods,svc,hpa,pvc
echo "Gateway: $(minikube service gateway -n campusmart --url)"
echo "Grafana: $(minikube service grafana -n campusmart --url)"
