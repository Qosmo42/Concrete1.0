#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET="${1:-agents}"
PRIMARY_DEST=""

install_skill_dir() {
  local dest="$1"
  mkdir -p "$(dirname "$dest")"
  rm -rf "$dest"
  cp -R "$SKILL_ROOT" "$dest"
  if [ -z "$PRIMARY_DEST" ]; then
    PRIMARY_DEST="$dest"
  fi
  echo "[omnidesk] Skill installed -> $dest"
}

case "$TARGET" in
  agents)
    install_skill_dir "${HOME}/.agents/skills/omnidesk-admin"
    ;;
  claude)
    install_skill_dir "${HOME}/.claude/skills/omnidesk-admin"
    ;;
  codex)
    install_skill_dir "${HOME}/.codex/skills/omnidesk-admin"
    ;;
  all)
    install_skill_dir "${HOME}/.agents/skills/omnidesk-admin"
    install_skill_dir "${HOME}/.claude/skills/omnidesk-admin"
    install_skill_dir "${HOME}/.codex/skills/omnidesk-admin"
    ;;
  *)
    echo "Usage: ./scripts/install.sh [agents|claude|codex|all]"
    exit 1
    ;;
esac

BIN_DIR="${HOME}/.local/bin"
mkdir -p "$BIN_DIR"
CLI_TARGET="${PRIMARY_DEST}/cli/omnidesk.mjs"
chmod +x "$CLI_TARGET" 2>/dev/null || true

cat > "${BIN_DIR}/omnidesk" <<EOF
#!/usr/bin/env bash
exec node "${CLI_TARGET}" "\$@"
EOF
chmod +x "${BIN_DIR}/omnidesk"

echo "[omnidesk] Global CLI wrapper installed -> ${BIN_DIR}/omnidesk"
if ! echo ":$PATH:" | grep -q ":${BIN_DIR}:"; then
  echo "[omnidesk] 请确保 ${BIN_DIR} 在 PATH 中，例如："
  echo '  export PATH="$HOME/.local/bin:$PATH"'
fi
echo "[omnidesk] 下一步执行设备配对授权："
echo '  omnidesk auth login --server "http://127.0.0.1:8788" --web-url "http://127.0.0.1:8788" --name "'"$(hostname)"'"'
