#!/usr/bin/env bash
set -euo pipefail

# Serve Swift-Qwen4-35B-A3B-MLX-Imprint via Splash 1.9.0.
# Defaults to --language-only (512K context, ~19.6-23.1 GB RAM on 32 GB Apple Silicon).
# Pass --with-vision to load the BF16 vision tower (~434K in-RAM context).
# Any extra flags are forwarded directly to `splash serve`.

VISION_FLAG=(--language-only)
EXTRA_ARGS=()
for arg in "$@"; do
  if [[ "$arg" == "--with-vision" ]]; then
    VISION_FLAG=()
  else
    EXTRA_ARGS+=("$arg")
  fi
done

exec splash serve \
  --model imprintlabs/Swift-Qwen4-35B-A3B-MLX-Imprint \
  --draft-model incoai/Qwen4-35B-A3B-DFlash2 \
  --max-context "${SPLASH_MAX_CONTEXT:-512K}" \
  --state-format bf16 \
  --cached-states exact \
  --max-cache-disk 8G \
  --cache-history-spacing 4K \
  --persistent-cache \
  --port "${SPLASH_PORT:-8000}" \
  ${VISION_FLAG[@]+"${VISION_FLAG[@]}"} \
  ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
