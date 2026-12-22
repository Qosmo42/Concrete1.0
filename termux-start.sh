#!/data/data/com.termux/files/usr/bin/bash
# Model Studio — Termux Master Launcher / Diagnostic Installer
# Browser UI runs locally; full Hunyuan3D inference runs on Kaggle T4x2.
set -u

REPO_URL="${MODEL_STUDIO_REPO:-https://github.com/rajahaider50/model-studio.git}"
APP_DIR="${MODEL_STUDIO_DIR:-$HOME/model-studio}"
PORT="${MODEL_STUDIO_PORT:-3000}"
LOG_FILE="$APP_DIR/termux-server.log"
PID_FILE="$APP_DIR/.termux-server.pid"
RUN_LOG="$HOME/model-studio-setup-$(date +%Y%m%d-%H%M%S).log"
FOREGROUND=0
PASS_COUNT=0
WARN_COUNT=0
FAIL_COUNT=0

usage() {
  cat <<'EOF'
Model Studio Termux Master Launcher

Usage:
  bash termux-start.sh              install/update, diagnose, and start server
  bash termux-start.sh --foreground run Vite in the current terminal
  bash termux-start.sh --stop       stop the background server
  bash termux-start.sh --status     show server status and health
  bash termux-start.sh --diagnose   validate the existing installation only

Environment:
  MODEL_STUDIO_DIR   install directory (default: ~/model-studio)
  MODEL_STUDIO_PORT  server port (default: 3000)
EOF
}

for arg in "$@"; do
  case "$arg" in
    --foreground) FOREGROUND=1 ;;
    --stop)
      if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
        PID="$(cat "$PID_FILE")"
        kill "$PID" 2>/dev/null || true
        echo "PASS: stopped Model Studio (PID $PID)"
      else
        echo "INFO: Model Studio is not running."
      fi
      rm -f "$PID_FILE"
      exit 0
      ;;
    --status)
      if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
        PID="$(cat "$PID_FILE")"
        echo "PASS: process is running (PID $PID, port $PORT)"
        curl -fsS --max-time 5 "http://127.0.0.1:$PORT/" >/dev/null \
          && echo "PASS: HTTP health check succeeded: http://127.0.0.1:$PORT" \
          || echo "FAIL: process exists but HTTP health check failed; inspect $LOG_FILE"
      else
        echo "INFO: Model Studio is not running."
      fi
      exit 0
      ;;
    --diagnose)
      FOREGROUND=2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "FAIL: unknown option: $arg" >&2; usage >&2; exit 2 ;;
  esac
done

exec > >(tee -a "$RUN_LOG") 2>&1

pass() { PASS_COUNT=$((PASS_COUNT + 1)); echo "PASS: $*"; }
warn() { WARN_COUNT=$((WARN_COUNT + 1)); echo "WARN: $*"; }
fail() { FAIL_COUNT=$((FAIL_COUNT + 1)); echo "FAIL: $*"; }

finish() {
  echo
  echo "==================== RESULT ===================="
  echo "PASS: $PASS_COUNT"
  echo "WARN: $WARN_COUNT"
  echo "FAIL: $FAIL_COUNT"
  echo "Setup log: $RUN_LOG"
  [[ -f "$LOG_FILE" ]] && echo "Server log: $LOG_FILE"
  if [[ "$FAIL_COUNT" -gt 0 ]]; then
    echo "RESULT: FAILED — read the FAIL lines above and the setup log."
  else
    echo "RESULT: READY — all required checks passed."
  fi
  echo "================================================="
}

trap 'rc=$?; if [[ $rc -ne 0 ]]; then fail "unexpected command failure at line $LINENO (exit $rc)"; finish; fi' EXIT

if ! command -v pkg >/dev/null 2>&1; then
  fail "This script must run inside Termux; pkg was not found."
  exit 1
fi
pass "Termux detected: $PREFIX"

# Do not abort on an individual package command; report the exact failure and continue only when safe.
echo
 echo "[1/7] Checking Termux packages"
if pkg update -y; then pass "Termux package index updated"; else fail "pkg update failed"; fi
if pkg install -y git nodejs-lts curl; then pass "git, nodejs-lts, and curl are installed"; else fail "required Termux packages could not be installed"; fi

if ! command -v git >/dev/null 2>&1; then fail "git command is unavailable"; exit 1; fi
if ! command -v node >/dev/null 2>&1; then fail "node command is unavailable"; exit 1; fi
if ! command -v npm >/dev/null 2>&1; then fail "npm command is unavailable"; exit 1; fi
pass "Runtime detected: node $(node --version), npm $(npm --version)"

echo
 echo "[2/7] Cloning or updating repository"
if [[ -d "$APP_DIR/.git" ]]; then
  if git -C "$APP_DIR" fetch --depth 1 origin main && git -C "$APP_DIR" reset --hard origin/main; then
    pass "repository updated: $APP_DIR"
  else
    fail "repository update failed; check network or GitHub access"
  fi
else
  if [[ -e "$APP_DIR" ]]; then
    warn "$APP_DIR exists but is not a Git repository; moving it to ${APP_DIR}.old"
    mv "$APP_DIR" "${APP_DIR}.old.$(date +%s)" || { fail "could not move old directory"; exit 1; }
  fi
  if git clone --depth 1 "$REPO_URL" "$APP_DIR"; then
    pass "repository cloned: $APP_DIR"
  else
    fail "repository clone failed: $REPO_URL"
    exit 1
  fi
fi

cd "$APP_DIR" || { fail "could not enter $APP_DIR"; exit 1; }
[[ -f package.json ]] && pass "package.json found" || { fail "package.json missing"; exit 1; }
[[ -f package-lock.json ]] && pass "package-lock.json found" || warn "package-lock.json missing; npm install will be used"

echo
 echo "[3/7] Installing JavaScript dependencies"
NPM_OK=0
if [[ -f package-lock.json ]]; then
  if npm ci --no-audit --no-fund; then
    NPM_OK=1
    pass "npm ci completed"
  else
    warn "npm ci returned an error; retrying with npm install fallback"
  fi
fi
if [[ "$NPM_OK" -eq 0 ]]; then
  if npm install --no-audit --no-fund --ignore-scripts=false; then
    NPM_OK=1
    pass "npm install fallback completed"
  else
    fail "npm dependency installation failed"
  fi
fi
if [[ "$NPM_OK" -eq 0 ]]; then
  echo "ERROR: npm failed. Save this setup log when reporting the issue: $RUN_LOG"
  exit 1
fi

# npm 12 may print an allow-scripts warning. It is only fatal if Vite cannot execute.
if npm config get ignore-scripts 2>/dev/null | grep -qx "true"; then
  warn "npm ignore-scripts=true; Vite/esbuild may be incomplete"
fi

 echo
 echo "[4/7] Validating Vite and project build"
if [[ -x node_modules/.bin/vite ]] && node_modules/.bin/vite --version >/dev/null 2>&1; then
  pass "Vite executable works"
else
  fail "Vite executable is missing or cannot start; inspect npm output and $RUN_LOG"
fi
if npm run typecheck; then
  pass "TypeScript typecheck passed"
else
  fail "TypeScript typecheck failed"
fi

if [[ "$FOREGROUND" -eq 2 ]]; then
  echo
  echo "[5/7] Diagnostic mode — no server will be started"
  [[ "$FAIL_COUNT" -eq 0 ]] && pass "diagnostic checks completed without failures"
  exit "$([[ "$FAIL_COUNT" -eq 0 ]] && echo 0 || echo 1)"
fi

echo
 echo "[5/7] Stopping any previous Model Studio process"
if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  OLD_PID="$(cat "$PID_FILE")"
  kill "$OLD_PID" 2>/dev/null || true
  sleep 1
  pass "stopped previous process $OLD_PID"
else
  pass "no previous launcher process found"
fi
rm -f "$PID_FILE"

 echo
 echo "[6/7] Preparing local URLs"
LOCAL_URL="http://127.0.0.1:$PORT"
LAN_IP=""
if command -v ip >/dev/null 2>&1; then
  LAN_IP="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
fi
pass "local URL prepared: $LOCAL_URL"
[[ -n "$LAN_IP" ]] && pass "Wi-Fi URL detected: http://$LAN_IP:$PORT" || warn "Wi-Fi IP not detected; use 127.0.0.1 on this phone"

 echo
 echo "[7/7] Starting and health-checking Model Studio"
if [[ "$FOREGROUND" -eq 1 ]]; then
  pass "starting foreground Vite server"
  exec npm run dev -- --host 0.0.0.0 --port "$PORT"
fi

nohup npm run dev -- --host 0.0.0.0 --port "$PORT" >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"
if kill -0 "$SERVER_PID" 2>/dev/null; then
  pass "Vite process is running (PID $SERVER_PID)"
else
  fail "Vite process exited; last server log lines follow"
  tail -60 "$LOG_FILE" || true
  exit 1
fi
READY=0
for attempt in $(seq 1 20); do
  if curl -fsS --max-time 3 "$LOCAL_URL/" >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done
if [[ "$READY" -eq 1 ]]; then
  pass "HTTP health check passed after ${attempt}s: $LOCAL_URL"
else
  fail "Vite process did not become HTTP-ready within 20 seconds; server log follows"
  tail -80 "$LOG_FILE" || true
  exit 1
fi

echo
echo "Open this URL in Chrome: $LOCAL_URL"
echo "For Full AI 3D, use Kaggle T4x2 and paste its HTTPS trycloudflare URL in the app."
finish
trap - EXIT
