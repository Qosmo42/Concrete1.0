#!/usr/bin/env bash
set -euo pipefail

# Usage: render_and_build.sh <diagram_spec.json> <figs_dir> <draft_md> <out_dir> <case_name>
if [ "$#" -lt 5 ]; then
  echo "Usage: $0 <diagram_spec.json> <figs_dir> <draft_md> <out_dir> <case_name>" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SPEC_JSON="$1"
FIGS_DIR="$2"
DRAFT_MD="$3"
OUT_DIR="$4"
CASE_NAME="$5"

if [ -f "$SPEC_JSON" ]; then
  echo "[1/2] Rendering patent diagrams..."
  python3 "$SCRIPT_DIR/diagram_renderer.py" --spec "$SPEC_JSON" --out-dir "$FIGS_DIR"
else
  echo "[1/2] No diagram_spec.json found at $SPEC_JSON, skipping diagram render."
fi

echo "[2/2] Building timestamped .md and .docx disclosure..."
python3 "$SCRIPT_DIR/build_disclosure_docx.py" --md "$DRAFT_MD" --out-dir "$OUT_DIR" --case-name "$CASE_NAME"

echo "Done."
