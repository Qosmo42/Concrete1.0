#!/usr/bin/env bash
# Idempotent installer for awesome-free-astra-6.3 Codex profile, AGENTS.md block, and 12 Agent Skills.
# Never modifies your existing ~/.codex/config.toml or your own AGENTS.md rules.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"
SKILLS_DIR="$CODEX_DIR/skills"
AGENTS_FILE="$CODEX_DIR/AGENTS.md"
START_MARKER="<!-- awesome-free-astra-6.3:start -->"
END_MARKER="<!-- awesome-free-astra-6.3:end -->"

mkdir -p "$CODEX_DIR" "$SKILLS_DIR"

# 1. Install Codex profile (codex -p astra)
cp "$REPO_DIR/configs/astra.config.toml" "$CODEX_DIR/astra.config.toml"

# 2. Install all astra-* skills
SKILL_COUNT=0
for skill_path in "$REPO_DIR"/skills/astra-*; do
  if [[ -d "$skill_path" ]]; then
    skill_name="$(basename "$skill_path")"
    rm -rf "$SKILLS_DIR/$skill_name"
    cp -R "$skill_path" "$SKILLS_DIR/$skill_name"
    SKILL_COUNT=$((SKILL_COUNT + 1))
  fi
done

# 3. Upsert marked block in AGENTS.md without touching user lines
python3 - "$REPO_DIR/AGENTS.md" "$AGENTS_FILE" "$START_MARKER" "$END_MARKER" <<'PY'
import sys
from pathlib import Path

src_path, dst_path, start_m, end_m = map(str, sys.argv[1:5])
src = Path(src_path).read_text(encoding="utf-8")
s_idx = src.index(start_m)
e_idx = src.index(end_m) + len(end_m)
block = src[s_idx:e_idx]

dst = Path(dst_path)
if dst.exists():
    existing = dst.read_text(encoding="utf-8")
    if start_m in existing and end_m in existing:
        a = existing.index(start_m)
        b = existing.index(end_m) + len(end_m)
        updated = existing[:a] + block + existing[b:]
    else:
        sep = "\n\n" if existing and not existing.endswith("\n\n") else ("" if not existing else "")
        updated = existing.rstrip() + ("\n\n" if existing.strip() else "") + block + "\n"
else:
    updated = block + "\n"

dst.write_text(updated, encoding="utf-8")
PY

echo "Installed awesome-free-astra-6.3 into $CODEX_DIR:"
echo "  - Profile: $CODEX_DIR/astra.config.toml (run with: codex -p astra)"
echo "  - Skills:  $SKILL_COUNT Agent Skills in $SKILLS_DIR"
echo "  - Rules:   marked block updated in $AGENTS_FILE"
