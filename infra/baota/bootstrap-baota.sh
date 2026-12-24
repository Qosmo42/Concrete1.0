#!/usr/bin/env bash
# OmniDesk AI 宝塔面板多站点安全隔离一键初始化与容器编排启动脚本
# 保证：仅监听 127.0.0.1 高位空闲回环端口，绝不触碰宝塔原有 Nginx 全局配置、MySQL、PHP、Redis 及其他网站目录
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$APP_DIR"

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "用法: bash infra/baota/bootstrap-baota.sh <管理后台域名, 如 cs.example.com>"
  exit 1
fi

DOMAIN_CLEAN="$(echo "$DOMAIN" | sed -E 's#^https?://##; s#/.*$##')"
DOMAIN_ESCAPED="$(echo "$DOMAIN_CLEAN" | sed 's/\./\\./g')"

is_port_used() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -lnt 2>/dev/null | awk '{print $4}' | grep -E "(:|\.])${port}$" >/dev/null 2>&1
  elif command -v netstat >/dev/null 2>&1; then
    netstat -lnt 2>/dev/null | awk '{print $4}' | grep -E "(:|\.])${port}$" >/dev/null 2>&1
  else
    return 1
  fi
}

pick_free_port() {
  local preferred="$1"
  local p="$preferred"
  while is_port_used "$p"; do
    p=$((p + 10))
  done
  echo "$p"
}

if ! command -v docker >/dev/null 2>&1; then
  echo "[omnidesk] 错误: 未检测到 docker，请先在宝塔面板「Docker」模块一键安装 Docker 与 Docker Compose。"
  exit 2
fi

if [ ! -f ".env" ]; then
  GW_PORT="$(pick_free_port 18788)"
  PG_PORT="$(pick_free_port 54388)"
  RD_PORT="$(pick_free_port 16388)"
  MN_API_PORT="$(pick_free_port 19100)"
  MN_CON_PORT="$(pick_free_port 19101)"

  PG_PASS="$(openssl rand -hex 20)"
  RD_PASS="$(openssl rand -hex 20)"
  MN_PASS="$(openssl rand -hex 20)"
  MASTER_KEY="$(openssl rand -hex 32)"
  JWT_KEY="$(openssl rand -hex 32)"
  INTERNAL_TOKEN="$(openssl rand -hex 24)"
  ADMIN_PASS="Omd@$(openssl rand -base64 15 | tr -dc 'A-Za-z0-9' | head -c 14)"

  cat > .env <<EOF
NODE_ENV=production

GATEWAY_BIND_IP=127.0.0.1
GATEWAY_PORT=${GW_PORT}
PUBLIC_WEB_URL=https://${DOMAIN_CLEAN}
PUBLIC_API_URL=https://${DOMAIN_CLEAN}
CONSOLE_HOST_REGEX=^(${DOMAIN_ESCAPED}|localhost|127\.0\.0\.1)(:[0-9]+)?$
CONSOLE_HOSTS=${DOMAIN_CLEAN},localhost,127.0.0.1
FAQ_CNAME_TARGET=${DOMAIN_CLEAN}

POSTGRES_PORT=${PG_PORT}
POSTGRES_DB=omnidesk
POSTGRES_USER=omnidesk
POSTGRES_PASSWORD=${PG_PASS}
DATABASE_URL=postgresql://omnidesk:${PG_PASS}@postgres:5432/omnidesk

REDIS_PORT=${RD_PORT}
REDIS_PASSWORD=${RD_PASS}
REDIS_URL=redis://:${RD_PASS}@redis:6379/0

MINIO_API_PORT=${MN_API_PORT}
MINIO_CONSOLE_PORT=${MN_CON_PORT}
MINIO_ROOT_USER=omnidesk
MINIO_ROOT_PASSWORD=${MN_PASS}
MINIO_BUCKET=omnidesk-assets
S3_ENDPOINT=http://minio:9000

API_PORT=3100
AI_ENGINE_PORT=8100
AI_ENGINE_URL=http://ai-engine:8100
API_UPSTREAM=api:3100
AI_ENGINE_UPSTREAM=ai-engine:8100

APP_MASTER_KEY=${MASTER_KEY}
JWT_SECRET=${JWT_KEY}
INTERNAL_API_TOKEN=${INTERNAL_TOKEN}
ADMIN_INIT_USERNAME=admin
ADMIN_INIT_PASSWORD=${ADMIN_PASS}
ADMIN_INIT_NAME=超级管理员
AUTH_DEV_BYPASS=false
SWAGGER_ENABLED=false

ALLOW_PRIVATE_AI_ENDPOINTS=false
RELEASES_DIR=/data/releases
SEED_DEMO_DATA=false
EOF
  chmod 600 .env
  echo "[omnidesk] 已生成生产级 .env (权限 600)，所有回环端口均已完成冲突避让检测 (GATEWAY_PORT=${GW_PORT})。"
else
  echo "[omnidesk] 检测到已有 .env，保留现有密钥与配置不覆盖。"
fi

mkdir -p data/releases

echo "[omnidesk] 正在校验 Docker Compose 编排配置..."
docker compose -p omnidesk -f docker-compose.yml -f docker-compose.prod.yml config -q

echo "[omnidesk] 正在构建并启动独立隔离容器组 (project: omnidesk)..."
docker compose -p omnidesk -f docker-compose.yml -f docker-compose.prod.yml up -d --build

GW_PORT_ACTUAL="$(grep -E '^GATEWAY_PORT=' .env | cut -d= -f2)"
echo "[omnidesk] 正在等待网关与后端服务健康就绪 (127.0.0.1:${GW_PORT_ACTUAL})..."
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${GW_PORT_ACTUAL}/api/health" >/dev/null 2>&1; then
    echo "[omnidesk] 服务启动并验收通过！"
    curl -fsS "http://127.0.0.1:${GW_PORT_ACTUAL}/api/health"
    echo ""
    echo "[omnidesk] 请将宝塔站点 (${DOMAIN_CLEAN}) 的反向代理目标指向: http://127.0.0.1:${GW_PORT_ACTUAL}"
    exit 0
  fi
  sleep 2
done

echo "[omnidesk] 警告: 等待健康检查超时，请运行 docker compose -p omnidesk logs --tail=80 查看日志"
exit 3
