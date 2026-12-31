#!/bin/bash
# 双击启动 Roundtable，并打开网页。关掉这个窗口就会停止。
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
PORT="${PORT:-4317}"; export PORT
URL="http://localhost:$PORT"

# 已经在运行就直接打开
if curl -s -m 3 "$URL/" | grep -q '<title>Roundtable'; then
  open "$URL"; exit 0
fi
if ! command -v node >/dev/null || [ "$(node -p 'parseInt(process.versions.node)')" -lt 20 ]; then
  echo "需要 Node.js 20 以上，请到 https://nodejs.org 下载安装，然后再双击一次。"
  read -r -p "按回车关闭"; exit 1
fi
# 等它启动好再打开网页
(for _ in $(seq 30); do curl -s -m 1 -o /dev/null "$URL/" && open "$URL" && break; sleep 0.5; done) &
exec node src/server.js
