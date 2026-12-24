#!/usr/bin/env bash
# One-command deploy for Liuzhou Online (3D柳州O2O) to the Hong Kong production server.
#
# Usage:
#   npm run deploy
#   bash deploy/deploy.sh
#
# Reads target config & SSH key path from deploy/.secrets/server.env automatically.
# Never syncs deploy/.secrets/ or overwrites remote server/data/liuzhou.db.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SECRETS_ENV="${SCRIPT_DIR}/.secrets/server.env"

# Load local deploy config (non-password target config + SSH key path)
if [ -f "$SECRETS_ENV" ]; then
  set -a
  # shellcheck disable=SC1090
  source "$SECRETS_ENV"
  set +a
fi

DEPLOY_HOST="${DEPLOY_HOST:-${HK_HOST:-YOUR_SERVER_IP}}"
DEPLOY_USER="${DEPLOY_USER:-${HK_USER:-ubuntu}}"
DEPLOY_PORT="${DEPLOY_PORT:-${HK_PORT:-22}}"
REMOTE_DIR="${REMOTE_DIR:-${APP_DIR:-/opt/liuzhou-online}}"
DOMAIN="${DOMAIN:-your-domain.example.com}"

# Resolve SSH key (prefer explicit SSH_KEY env, else SSH_KEY_PATH from server.env, else deploy/.secrets/deploy_key)
if [ -z "${SSH_KEY:-}" ]; then
  DEFAULT_KEY_REL="${SSH_KEY_PATH:-deploy/.secrets/deploy_key}"
  if [[ "$DEFAULT_KEY_REL" = /* ]]; then
    SSH_KEY="$DEFAULT_KEY_REL"
  else
    SSH_KEY="${PROJECT_ROOT}/${DEFAULT_KEY_REL}"
  fi
fi

if [ ! -f "$SSH_KEY" ]; then
  echo "[deploy] ERROR: SSH key not found at: $SSH_KEY" >&2
  exit 1
fi
chmod 600 "$SSH_KEY" 2>/dev/null || true

SSH_OPTS=(-p "$DEPLOY_PORT" -i "$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=15)
RSYNC_RSH="ssh ${SSH_OPTS[*]}"
REMOTE="${DEPLOY_USER}@${DEPLOY_HOST}"

# 构建和验证在临时副本内进行。第一次网络发布操作之前必须通过所有验证。
[[ "$REMOTE_DIR" =~ ^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ ]] || { echo "[deploy] Invalid app dir" >&2; exit 1; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/liuzhou-deploy.XXXXXXXX")"
trap 'rm -rf -- "$WORK"' EXIT
# macOS 的临时目录常经 /var 符号链接。使用真实路径，让 Node 能识别直接执行的发布检查脚本。
CANDIDATE="$(cd "$WORK" && pwd -P)/candidate"
echo "==> [1/4] Checking a clean release candidate"
(cd "$PROJECT_ROOT" && npm run verify:release -- --stage "$CANDIDATE")
VERSION="$(node -p 'require(process.argv[1]).buildVersion' "$CANDIDATE/dist/build-meta.json")"
[[ "$VERSION" =~ ^v[0-9]{8}-[a-f0-9]{8}$ ]]
node "$CANDIDATE/deploy/release-package.mjs" verify "$CANDIDATE" "$VERSION"
if [[ "${SYNC_COS:-0}" == 1 && -n "${COS_BUCKET:-}" ]]; then
  (cd "$CANDIDATE" && node scripts/sync-cos.mjs)
fi

echo "==> [2/4] Copying only the verified package to a new release directory"
DEST="$(ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '$REMOTE_DIR/releases' && mktemp -d '$REMOTE_DIR/releases/$VERSION-XXXXXXXX'")"
NAME="${DEST##*/}"
[[ "$DEST" == "$REMOTE_DIR/releases/$NAME" && "$NAME" =~ ^${VERSION}-[a-zA-Z0-9]{8}$ ]]
rsync -az --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
  --exclude='.secrets/' --exclude='server/data/' --exclude='*.mp4' --exclude='node_modules/' \
  --exclude='.env*' --exclude='.git/' --exclude='.agents/' --exclude='_archive_*/' \
  -e "$RSYNC_RSH" "$CANDIDATE/" "$REMOTE:$DEST/"

echo "==> [3/4] Installing locked dependencies and activating $NAME"
ssh "${SSH_OPTS[@]}" "$REMOTE" "bash '$DEST/deploy/activate-release.sh' '$REMOTE_DIR' '$NAME'"

echo "==> [4/4] Checking public HTTPS version and access rules"
for attempt in 1 2 3 4; do
  if curl -fsS --max-time 15 "https://$DOMAIN/api/health" | node "$CANDIDATE/deploy/check-health.mjs" "$VERSION"; then
    break
  fi
  if [[ "$attempt" == 4 ]]; then exit 1; fi
  sleep 1
done
STATUS="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "https://$DOMAIN/deploy/.secrets/deploy_key")"
if [[ "$STATUS" != 403 && "$STATUS" != 404 ]]; then
  echo "[deploy] access isolation failed HTTP $STATUS" >&2
  exit 1
fi
echo "[deploy] $VERSION ready at https://$DOMAIN"
