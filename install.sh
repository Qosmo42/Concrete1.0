#!/usr/bin/env bash
# 软著全流程技能 · macOS / Linux 一键安装
# 用法：bash install.sh [--agent auto|all|claude|codex|dsh] [--project DIR] [--no-deps] [--check]
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PY="$(command -v python3 || command -v python || true)"
if [ -z "$PY" ]; then
  echo "== 未找到 Python，尝试自动安装 Python 3 =="
  if command -v brew >/dev/null 2>&1; then
    brew install python
  elif command -v apt-get >/dev/null 2>&1; then
    sudo -n apt-get update && sudo -n apt-get install -y python3 python3-pip python3-venv
  elif command -v dnf >/dev/null 2>&1; then
    sudo -n dnf install -y python3 python3-pip
  fi
  PY="$(command -v python3 || command -v python || true)"
fi
if [ -z "$PY" ]; then
  echo "仍找不到 Python。请先安装 Python 3.10+ 后重跑本脚本。"
  exit 1
fi

exec "$PY" "$DIR/install.py" "$@"
