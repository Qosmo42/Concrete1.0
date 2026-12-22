#!/usr/bin/env bash
# Clone the two original research repositories, read-only, at the commits the
# reproduction was performed against. They are placed OUTSIDE this repository
# (default ../_sources) and are never modified or pushed to.
set -euo pipefail
DEST="${CHRI_SOURCES_DIR:-$(cd "$(dirname "$0")/../../.." && pwd)/_sources}"
mkdir -p "$DEST"
clone() {  # name url sha
  if [ ! -d "$DEST/$1/.git" ]; then git clone --quiet "$2" "$DEST/$1"; fi
  git -C "$DEST/$1" fetch --quiet origin
  git -C "$DEST/$1" -c advice.detachedHead=false checkout --quiet "$3"
  echo "$1 @ $(git -C "$DEST/$1" rev-parse --short HEAD) -> $DEST/$1"
}
clone garch-source  https://github.com/upspal/GARCH-Volatility-Estimation.git 2b937865d9054cab9338775f936a0d3457307efb
clone kmeans-source https://github.com/upspal/K-Means-on-Stocks.git            8d5d79c59aab0944c8ed1bee70c6191fe84c5197
