#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${APP_DIR}"

echo "停止并移除容器 ..."
if docker compose version >/dev/null 2>&1; then
  docker compose down
else
  docker-compose down
fi

read -rp "是否删除本地镜像 hr-mailbox:local？[y/N] " ans
[[ "${ans}" =~ ^[Yy]$ ]] && docker rmi hr-mailbox:local || true
echo "完成。配置、脚本与离线依赖保留在 ${APP_DIR}"
