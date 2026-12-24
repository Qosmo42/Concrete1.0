#!/bin/sh
# Generic AI-review archiver: saves labeled image + verdict JSON for training/eval.
# args: review_type  src_image  label  json_b64
TYPE="$1"; SRC="$2"; LABEL="$3"; JSON_B64="$4"
DAY=$(date +%Y-%m-%d)
TS=$(date +%Y-%m-%d_%H-%M-%S)
DIR="/media/${TYPE}-review/${DAY}"
mkdir -p "$DIR" 2>/dev/null
BASE="${DIR}/${TS}_${LABEL}"
[ -f "$SRC" ] && cp "$SRC" "${BASE}.jpg"
printf '%s' "$JSON_B64" | base64 -d > "${BASE}.json" 2>/dev/null
exit 0
