#!/usr/bin/env bash
# resume-mailbox 部署：构建镜像 → 启动容器 → 等待健康
#   ./scripts/install.sh            # 首次部署 / 代码或依赖变更后重新部署
#   ./scripts/install.sh --no-build # 只重启（复用已有镜像）
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${APP_DIR}/.env"
ENV_EXAMPLE="${APP_DIR}/.env.example"
SERVICE_SRC="${APP_DIR}/mailbox_server.py"
DO_BUILD=1
[ "${1:-}" = "--no-build" ] && DO_BUILD=0

die() { echo "错误: $*" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || die "docker 未安装"
[ -f "${SERVICE_SRC}" ] || die "服务脚本不存在: ${SERVICE_SRC}"

if [ ! -f "${ENV_FILE}" ]; then
  cp "${ENV_EXAMPLE}" "${ENV_FILE}"
  echo "已根据 .env.example 创建 .env（如需鉴权请填 MAILBOX_TOKEN）"
fi
chmod 600 "${ENV_FILE}" 2>/dev/null || true

# shellcheck disable=SC1090
set -a; . "${ENV_FILE}"; set +a
PORT="${MAILBOX_PORT:-8190}"

if ss -lnt 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${PORT}$"; then
  if docker ps --filter "name=^hr-mailbox$" --format '{{.Ports}}' 2>/dev/null | grep -q ":${PORT}->"; then
    echo "端口 ${PORT} 由现有 hr-mailbox 容器占用，将重建容器"
  else
    die "端口 ${PORT} 已被其他进程占用，请修改 ${ENV_FILE} 中的 MAILBOX_PORT"
  fi
fi

cd "${APP_DIR}"
if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  die "docker compose / docker-compose 均不可用"
fi

if [ "${DO_BUILD}" -eq 1 ]; then
  echo "构建镜像 hr-mailbox:local ..."
  ${COMPOSE} build
fi

echo "启动容器 ..."
${COMPOSE} up -d --remove-orphans

echo "等待服务就绪 ..."
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/health" 2>/dev/null; then
    echo "服务已就绪: http://127.0.0.1:${PORT}/"
    break
  fi
  [ "$i" -eq 30 ] && { echo "启动超时，请查看: docker logs hr-mailbox" >&2; exit 1; }
  sleep 2
done

docker ps --filter name=hr-mailbox --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
