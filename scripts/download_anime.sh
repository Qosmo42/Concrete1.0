#!/usr/bin/env bash
# ==============================================================================
# download_anime.sh — Background worker for ANIME-BANK downloads
# ==============================================================================
# Usage: ./download_anime.sh <search_query> <s_index> <episode_range> <dub_or_sub> <output_subfolder>
# Example: ./download_anime.sh "attack on titan" 3 "1-12" dub "Attack on Titan/Season 2"
#
# Features:
#   - Runs with `caffeinate -i` to prevent macOS sleep during downloads
#   - 3-attempt retry loop with 60-second cooldown for curl exit 28 timeouts
#   - Cleans up .vtt/.part/.ytdl files on completion
#   - Logs all output to logs/download_<timestamp>.log
# ==============================================================================

set -euo pipefail

# ---- Configuration ----
# Default to the project directory; allow an explicit override when needed.
ANIME_BANK_ROOT="${ANIME_BANK_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
LOG_DIR="$ANIME_BANK_ROOT/logs"
MAX_ATTEMPTS=3
COOLDOWN_SECONDS=60

# ---- Argument Parsing ----
if [[ $# -ne 5 ]]; then
    echo "Usage: $0 <search_query> <s_index> <episode_range> <dub_or_sub> <output_subfolder>"
    echo "Example: $0 \"attack on titan\" 3 \"1-12\" dub \"Attack on Titan/Season 2\""
    exit 1
fi

SEARCH_QUERY="$1"
S_INDEX="$2"
EPISODE_RANGE="$3"
DUB_OR_SUB="$4"
OUTPUT_SUBFOLDER="$5"

# ---- Strict dub/sub validation ----
if [[ "$DUB_OR_SUB" != "dub" && "$DUB_OR_SUB" != "sub" ]]; then
    echo "Error: DUB_OR_SUB must be 'dub' or 'sub', got '$DUB_OR_SUB'"
    exit 1
fi

# ---- Derived Paths ----
DOWNLOAD_DIR="$ANIME_BANK_ROOT/library/$OUTPUT_SUBFOLDER"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
LOG_FILE="$LOG_DIR/download_${TIMESTAMP}.log"

# ---- Setup ----
mkdir -p "$DOWNLOAD_DIR"
mkdir -p "$LOG_DIR"

# Log function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG_FILE"
}

log "========================================="
log "Starting download job"
log "Search Query: $SEARCH_QUERY"
log "S Index: $S_INDEX"
log "Episode Range: $EPISODE_RANGE"
log "Dub/Sub: $DUB_OR_SUB"
log "Output Folder: $DOWNLOAD_DIR"
log "Log File: $LOG_FILE"
log "========================================="

# Build the ani-cli command with --dub before search query
ANI_CMD=(ani-cli -d -S "$S_INDEX" -e "$EPISODE_RANGE")

if [[ "$DUB_OR_SUB" == "dub" ]]; then
    ANI_CMD+=(--dub)
fi

ANI_CMD+=("$SEARCH_QUERY")

# Full command with environment variable and caffeinate
FULL_CMD=(
    caffeinate -i
    env "ANI_CLI_DOWNLOAD_DIR=$DOWNLOAD_DIR"
    "${ANI_CMD[@]}"
)

log "Command: ${FULL_CMD[*]}"

# ---- Retry Loop ----
attempt=1
success=false

while [[ $attempt -le $MAX_ATTEMPTS ]]; do
    log "Attempt $attempt of $MAX_ATTEMPTS..."

    # Capture attempt output to a temp file for timeout detection
    ATTEMPT_LOG=$(mktemp)

    set +e
    "${FULL_CMD[@]}" 2>&1 | tee -a "$LOG_FILE" "$ATTEMPT_LOG"
    exit_code=${PIPESTATUS[0]}
    set -e

    # Check for timeout/connection errors in attempt output even if exit_code is 0
    if grep -Eqi "curl.*exit 28|Connection error|could not fetch|No sources found" "$ATTEMPT_LOG"; then
        log "Detected timeout/connection error in output (curl exit 28 or similar)"
        exit_code=28
    fi

    rm -f "$ATTEMPT_LOG"

    if [[ $exit_code -eq 0 ]]; then
        log "Download completed successfully on attempt $attempt"
        success=true
        break
    else
        log "Download failed with exit code $exit_code on attempt $attempt"

        if [[ $attempt -lt $MAX_ATTEMPTS ]]; then
            log "Cooling down for $COOLDOWN_SECONDS seconds before retry..."
            sleep "$COOLDOWN_SECONDS"
        fi
    fi

    ((attempt++))
done

# ---- Post-Download Cleanup ----
log "Cleaning up temporary files (.vtt, .part, .ytdl)..."
find "$DOWNLOAD_DIR" -type f \( -name "*.vtt" -o -name "*.part" -o -name "*.ytdl" \) -delete 2>/dev/null || true

# Verify MP4 files exist
mp4_count=$(find "$DOWNLOAD_DIR" -type f -name "*.mp4" | wc -l | tr -d ' ')
log "Found $mp4_count MP4 file(s) in $DOWNLOAD_DIR"

# Inventory update log for auto-syncing memory.md
log "INVENTORY_UPDATE: $OUTPUT_SUBFOLDER | $mp4_count MP4s secured"

if [[ "$success" == "true" ]]; then
    log "========================================="
    log "JOB COMPLETED SUCCESSFULLY"
    log "========================================="
    exit 0
else
    log "========================================="
    log "JOB FAILED AFTER $MAX_ATTEMPTS ATTEMPTS"
    log "========================================="
    exit 1
fi