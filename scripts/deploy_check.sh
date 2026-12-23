#!/usr/bin/env bash
# deploy_check.sh — Pre-deploy checklist untuk NongkrongCek Anywhere
# Jalankan: bash scripts/deploy_check.sh
# Exit code 1 jika ada item yang FAIL

set -euo pipefail

# Warna terminal
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # Reset warna

PASS_COUNT=0
FAIL_COUNT=0
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo -e "${BLUE}╔════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  NongkrongCek Pre-Deploy Checklist     ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════╝${NC}"
echo ""

# Helper: print PASS atau FAIL
check() {
  local label="$1"
  local result="$2"  # 0 = pass, 1 = fail
  if [ "$result" -eq 0 ]; then
    echo -e "  ${GREEN}✓ PASS${NC}  ${label}"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo -e "  ${RED}✗ FAIL${NC}  ${label}"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

echo -e "${YELLOW}[1] Keamanan — Credentials Hardcode${NC}"

# Cek tidak ada API key OpenAI yang hardcode
if grep -rq "sk-" "$ROOT_DIR" \
    --include="*.js" --include="*.ts" --include="*.py" \
    --exclude-dir=".git" --exclude-dir="node_modules" --exclude-dir="venv" 2>/dev/null; then
  check "Tidak ada string 'sk-' (OpenAI key) di codebase" 1
else
  check "Tidak ada string 'sk-' (OpenAI key) di codebase" 0
fi

# Cek file .env tidak di-commit (ada di .gitignore)
if [ -f "$ROOT_DIR/.gitignore" ] && grep -q "^\.env$" "$ROOT_DIR/.gitignore"; then
  check ".env ada di .gitignore" 0
else
  check ".env ada di .gitignore" 1
fi

# Cek tidak ada password literal di source code
if grep -rq "password.*=.*['\"][^'\"]\+['\"]" "$ROOT_DIR" \
    --include="*.js" --include="*.ts" --include="*.py" \
    --exclude-dir=".git" --exclude-dir="node_modules" --exclude-dir="venv" \
    --exclude="*.example" 2>/dev/null; then
  check "Tidak ada password hardcode di source code" 1
else
  check "Tidak ada password hardcode di source code" 0
fi

echo ""
echo -e "${YELLOW}[2] Struktur File — Dockerfile & Konfigurasi${NC}"

# Cek setiap Dockerfile ada
for svc in api bot scraper; do
  if [ -f "$ROOT_DIR/$svc/Dockerfile" ]; then
    check "Dockerfile ada: /$svc/Dockerfile" 0
  else
    check "Dockerfile ada: /$svc/Dockerfile" 1
  fi
done

# Cek docker-compose.yml ada
if [ -f "$ROOT_DIR/docker-compose.yml" ]; then
  check "docker-compose.yml ada di root folder" 0
else
  check "docker-compose.yml ada di root folder" 1
fi

# Cek .env.example ada
if [ -f "$ROOT_DIR/.env.example" ]; then
  check ".env.example ada di root folder" 0
else
  check ".env.example ada di root folder" 1
fi

# Cek README.md ada
if [ -f "$ROOT_DIR/README.md" ]; then
  check "README.md ada di root folder" 0
else
  check "README.md ada di root folder" 1
fi

echo ""
echo -e "${YELLOW}[3] Environment Variables — .env.example Kelengkapan${NC}"

REQUIRED_VARS=(
  "DATABASE_URL"
  "POSTGRES_USER"
  "POSTGRES_PASSWORD"
  "OLLAMA_URL"
  "CHROMADB_URL"
  "TELEGRAM_BOT_TOKEN"
  "TWILIO_ACCOUNT_SID"
  "TWILIO_AUTH_TOKEN"
  "NEXT_PUBLIC_API_URL"
  "PORT"
  "CACHE_TTL_SECONDS"
  "SCRAPE_INTERVAL_DAYS"
)

if [ -f "$ROOT_DIR/.env.example" ]; then
  for var in "${REQUIRED_VARS[@]}"; do
    if grep -q "^${var}=" "$ROOT_DIR/.env.example"; then
      check "Variabel ${var} ada di .env.example" 0
    else
      check "Variabel ${var} ada di .env.example" 1
    fi
  done
else
  check ".env.example ditemukan (skip variable checks)" 1
fi

echo ""
echo -e "${YELLOW}[4] Docker Compose — Validasi Konfigurasi${NC}"

if command -v docker &>/dev/null; then
  # Dry-run docker compose config
  if docker compose -f "$ROOT_DIR/docker-compose.yml" config --quiet 2>/dev/null; then
    check "docker-compose.yml valid (dry-run config)" 0
  else
    check "docker-compose.yml valid (dry-run config)" 1
  fi
else
  echo -e "  ${YELLOW}~ SKIP${NC}  Docker tidak ditemukan, lewati validasi compose"
fi

echo ""
echo -e "${YELLOW}[5] Dependencies — Package Files${NC}"

# Cek package.json di api dan bot
for svc in api bot; do
  if [ -f "$ROOT_DIR/$svc/package.json" ]; then
    check "package.json ada: /$svc/package.json" 0
  else
    check "package.json ada: /$svc/package.json" 1
  fi
done

# Cek requirements.txt
if [ -f "$ROOT_DIR/requirements.txt" ]; then
  check "requirements.txt ada di root" 0
else
  check "requirements.txt ada di root" 1
fi

echo ""
echo -e "${BLUE}════════════════════════════════════════${NC}"
echo -e "  Hasil: ${GREEN}${PASS_COUNT} PASS${NC} / ${RED}${FAIL_COUNT} FAIL${NC}"
echo -e "${BLUE}════════════════════════════════════════${NC}"

if [ "$FAIL_COUNT" -gt 0 ]; then
  echo -e "${RED}Deploy BELUM AMAN. Perbaiki item FAIL di atas dulu.${NC}"
  exit 1
else
  echo -e "${GREEN}Semua check PASS! Siap untuk deploy.${NC}"
  exit 0
fi
