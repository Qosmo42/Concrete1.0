#!/bin/zsh
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
PAGES_DIR="/Users/cg/Documents/lck1315.github.io/BlockTube"
PORT="${1:-8787}"
LOG_DIR="$DIR/.tunnel_logs"
mkdir -p "$LOG_DIR"

# 기존 프로세스 정리
pkill -f "BlockTube_mac/web_server.py" 2>/dev/null || true
pkill -f "cloudflared tunnel --url http://localhost:$PORT" 2>/dev/null || true
sleep 0.5

echo "1) BlockTube 무광고 스트림 서버 시작 (port $PORT)..."
nohup "$DIR/.venv/bin/python" "$DIR/web_server.py" "$PORT" </dev/null > "$LOG_DIR/server.log" 2>&1 &
SERVER_PID=$!

for i in {1..15}; do
  if curl -s --max-time 2 "http://127.0.0.1:$PORT/api/health" | grep -q '"ok": true'; then
    break
  fi
  sleep 0.4
done

echo "2) Cloudflare 무료 터널 연결 중..."
rm -f "$LOG_DIR/tunnel.log"
nohup /opt/homebrew/bin/cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" </dev/null > "$LOG_DIR/tunnel.log" 2>&1 &
TUNNEL_PID=$!

TUNNEL_URL=""
for i in {1..30}; do
  TUNNEL_URL=$(grep -Eo 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | head -n 1 || true)
  if [[ -n "$TUNNEL_URL" ]]; then
    break
  fi
  sleep 0.5
done

if [[ -z "$TUNNEL_URL" ]]; then
  echo "❌ 터널 URL을 얻지 못했습니다. 로그: $LOG_DIR/tunnel.log"
  exit 1
fi

echo "✅ 터널 연결 성공: $TUNNEL_URL"
UPDATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
JSON_PAYLOAD="{\"endpoint\": \"$TUNNEL_URL\", \"updatedAt\": \"$UPDATED_AT\"}"

echo "$JSON_PAYLOAD" > "$DIR/docs/endpoint.json"
if [[ -d "$PAGES_DIR" ]]; then
  echo "$JSON_PAYLOAD" > "$PAGES_DIR/endpoint.json"
  cd "/Users/cg/Documents/lck1315.github.io"
  git add BlockTube/endpoint.json
  if ! git diff --cached --quiet; then
    git commit -m "Auto-update BlockTube ad-free tunnel endpoint ($UPDATED_AT)"
    git push origin main
  fi
fi

echo "🚀 완료! 이제 https://lck1315.github.io/BlockTube/ 에서 광고 0%로 자동 연결됩니다!"
echo "   - 서버 PID: $SERVER_PID / 터널 PID: $TUNNEL_PID"
