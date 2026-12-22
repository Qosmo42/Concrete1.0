#!/usr/bin/env bash
set -euo pipefail

SKILL_NAME="launch-shield-pro"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Installing ${SKILL_NAME} (Starlake)..."

for target in \
  "$HOME/.claude/skills/${SKILL_NAME}" \
  "$HOME/.gemini/skills/${SKILL_NAME}" \
  "$HOME/.codex/skills/${SKILL_NAME}"
do
  mkdir -p "$(dirname "$target")"
  rm -rf "$target"
  cp -r "$SCRIPT_DIR" "$target"
  rm -rf "$target/.git"
  echo "  -> Installed to $target"
done

echo ""
echo "Done! Try:"
echo "  python3 \"$HOME/.claude/skills/${SKILL_NAME}/scripts/shield_audit.py\" scan . --out-txt ثغرات.txt"
echo "  python3 \"$HOME/.claude/skills/${SKILL_NAME}/scripts/shield_ui.py\" --port 8844"
