#!/usr/bin/env bash
# Clean uninstaller for awesome-free-astra-6.3. Removes only what install.sh added.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"
SKILLS_DIR="$CODEX_DIR/skills"
AGENTS_FILE="$CODEX_DIR/AGENTS.md"
START_MARKER="<!-- awesome-free-astra-6.3:start -->"
END_MARKER="<!-- awesome-free-astra-6.3:end -->"

rm -f "$CODEX_DIR/astra.config.toml"

for skill_path in "$REPO_DIR"/skills/astra-*; do
  if [[ -d "$skill_path" ]]; then
    rm -rf "$SKILLS_DIR/$(basename "$skill_path")"
  fi
done

if [[ -f "$AGENTS_FILE" ]]; then
  python3 - "$AGENTS_FILE" "$START_MARKER" "$END_MARKER" <<'PY'
import sys
from pathlib import Path

dst = Path(sys.argv[1])
start_m, end_m = sys.argv[2], sys.argv[3]
text = dst.read_text(encoding="utf-8")
if start_m in text and end_m in text:
    a = text.index(start_m)
    b = text.index(end_m) + len(end_m)
    cleaned = (text[:a].rstrip() + "\n\n" + text[b:].lstrip()).strip()
    if cleaned:
        dst.write_text(cleaned + "\n", encoding="utf-8")
    else:
        dst.unlink()
PY
fi

echo "Uninstalled awesome-free-astra-6.3 from $CODEX_DIR."
