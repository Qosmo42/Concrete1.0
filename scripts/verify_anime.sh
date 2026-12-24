#!/usr/bin/env bash
# ==============================================================================
# verify_anime.sh — Verify anime season structure & episode counts via Jikan API
# ==============================================================================
# Usage: ./verify_anime.sh "<anime_title>"
# Example: ./verify_anime.sh "attack on titan"
#
# Wrapper script that calls the Python implementation.
# ==============================================================================

set -euo pipefail

if [[ $# -ne 1 ]]; then
    echo "Usage: $0 <anime_title>"
    echo "Example: $0 \"attack on titan\""
    exit 1
fi

ANIME_TITLE="$1"

# Call the Python script beside this wrapper so the project works from any clone path.
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
python3 "$SCRIPT_DIR/verify_anime.py" "$ANIME_TITLE"