#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v mvn >/dev/null 2>&1; then
  echo "Error: Maven ('mvn') is not installed or not on PATH. Install JDK 17+ and Maven first." >&2
  exit 1
fi

if [[ -z "${DB_PASSWORD:-}" ]]; then
  echo "Warning: DB_PASSWORD is empty. Export DB_PASSWORD if your MySQL account requires a password." >&2
fi

if [[ -z "${ADMIN_PASSWORD:-}" ]]; then
  echo "Warning: ADMIN_PASSWORD is empty. The default admin account (admin@helphands.demo) will not be seeded." >&2
fi

cd "$SCRIPT_DIR"
exec mvn spring-boot:run
