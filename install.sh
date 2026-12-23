#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_WS="$(dirname "$REPO_DIR")"
BIN_DIR="${INSTALL_DIR:-$HOME/.local/bin}"

RESERVED_KEYWORDS="do if then else elif fi case esac for select while until done in function time coproc"

is_reserved() {
  local word="$1"
  for kw in $RESERVED_KEYWORDS; do
    if [ "$word" = "$kw" ]; then
      return 0
    fi
  done
  return 1
}

sh_quote() {
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

# 1. Prompt for trigger command name
while true; do
  read -r -p "Trigger command name (e.g. my, ws, dev): " TRIGGER
  TRIGGER="${TRIGGER#"${TRIGGER%%[![:space:]]*}"}"
  TRIGGER="${TRIGGER%"${TRIGGER##*[![:space:]]}"}"

  if [ -z "$TRIGGER" ]; then
    echo "Please enter a command name."
    continue
  fi

  if ! printf '%s' "$TRIGGER" | grep -Eq '^[a-zA-Z0-9][a-zA-Z0-9_-]*$'; then
    echo "Invalid name. Use letters, digits, '-' or '_' (starting with a letter or digit)."
    continue
  fi

  if is_reserved "$TRIGGER"; then
    echo "'$TRIGGER' is a reserved shell keyword and cannot be used as a bare command."
    continue
  fi

  TARGET="$BIN_DIR/$TRIGGER"
  if command -v "$TRIGGER" >/dev/null 2>&1; then
    EXISTING="$(command -v "$TRIGGER")"
    if [ "$EXISTING" != "$TARGET" ] || ! grep -q "Installed by gh-workspace" "$TARGET" 2>/dev/null; then
      read -r -p "'$TRIGGER' already exists ($EXISTING). Overwrite/shadow it? [y/N]: " CONFIRM
      case "$CONFIRM" in
        [yY]|[yY][eE][sS]) ;;
        *) continue ;;
      esac
    fi
  fi
  break
done

# 2. Prompt for workspace folder
read -r -p "Projects directory [$DEFAULT_WS]: " WS_DIR
WS_DIR="${WS_DIR:-$DEFAULT_WS}"
WS_DIR="${WS_DIR/#\~/$HOME}"

if [ ! -d "$WS_DIR" ]; then
  echo "Directory does not exist: $WS_DIR" >&2
  exit 1
fi
WS_DIR="$(cd "$WS_DIR" && pwd)"

# 3. Install wrapper
mkdir -p "$BIN_DIR"
TARGET="$BIN_DIR/$TRIGGER"
rm -f "$TARGET"

cat >"$TARGET" <<EOF
#!/usr/bin/env sh
# Installed by gh-workspace
export GH_WORKSPACE_DIR=$(sh_quote "$WS_DIR")
export GH_WORKSPACE_CMD=$(sh_quote "$TRIGGER")
exec python3 $(sh_quote "$REPO_DIR/gh_workspace.py") "\$@"
EOF

chmod +x "$TARGET" "$REPO_DIR/gh_workspace.py"

echo ""
echo "Installed '$TRIGGER' -> $TARGET"
echo "Workspace: $WS_DIR"
echo ""
echo "Commands:"
echo "  $TRIGGER gh:pull [all]"
echo "  $TRIGGER gh:clone [owner]"
echo "  $TRIGGER gh:push [all]"
echo "  $TRIGGER gh:status"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo ""
    echo "Note: $BIN_DIR is not in your PATH. Add this to your shell config:"
    echo "  export PATH=\"$BIN_DIR:\$PATH\""
    ;;
esac
