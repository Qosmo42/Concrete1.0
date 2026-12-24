#!/bin/bash
# Archive a labeled crib snapshot + sidecar JSON for offline model comparison.
# Usage: baby_crib_archive.sh <src> <dest_base> <json_b64>
set -euo pipefail

SRC="${1:-}"
DEST_BASE="${2:-}"
JSON_B64="${3:-}"

if [ -z "$SRC" ] || [ -z "$DEST_BASE" ]; then
  echo "baby_crib_archive: missing args (src=$SRC dest_base=$DEST_BASE)" >&2
  exit 1
fi

DAY=$(date +%Y-%m-%d)
DIR="/media/baby-crib-review/$DAY"
mkdir -p "$DIR"

if [ ! -f "$SRC" ]; then
  echo "baby_crib_archive: source not found: $SRC" >&2
  exit 1
fi

cp "$SRC" "$DIR/${DEST_BASE}.jpg"
echo "$JSON_B64" | base64 -d > "$DIR/${DEST_BASE}.json"
