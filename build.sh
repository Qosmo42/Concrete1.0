#!/usr/bin/env bash
set -euo pipefail

APP_NAME="quickshare"
OUT_DIR="dist"
mkdir -p "$OUT_DIR"

echo "Running tests..."
go test -v ./...

echo "Building linux/amd64..."
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$OUT_DIR/${APP_NAME}-linux-amd64" .

echo "Building linux/arm64..."
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags="-s -w" -o "$OUT_DIR/${APP_NAME}-linux-arm64" .

ls -lh "$OUT_DIR"
