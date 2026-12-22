#!/bin/sh
set -eu

PRINT_ONLY=0
if [ "${1:-}" = "--print-cmd" ]; then
  PRINT_ONLY=1
fi

LLAMA_BIN="${LLAMA_SERVER_BIN:-}"
if [ -z "$LLAMA_BIN" ]; then
  if command -v llama-server >/dev/null 2>&1; then
    LLAMA_BIN="$(command -v llama-server)"
  else
    LLAMA_BIN="/app/llama-server"
  fi
fi

MODEL_FILE="${MODEL_FILE:-Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf}"
PLE_FILE="${PLE_FILE:-}"
MMPROJ_FILE="${MMPROJ_FILE:-mmproj-F16.gguf}"
SERVED_MODEL_ALIAS="${SERVED_MODEL_ALIAS:-Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF}"
PARALLEL_SLOTS="${PARALLEL_SLOTS:-7}"
CTX_SIZE="${CTX_SIZE:-65536}"
CTX_CHECKPOINTS="${CTX_CHECKPOINTS:-32}"
CACHE_RAM_MIB="${CACHE_RAM_MIB:-8192}"
GPU_LAYERS="${GPU_LAYERS:-999}"
THREADS="${THREADS:-8}"
THREADS_BATCH="${THREADS_BATCH:-12}"
BATCH_SIZE="${BATCH_SIZE:-2048}"
UBATCH_SIZE="${UBATCH_SIZE:-1024}"
FLASH_ATTN_FLAG="${FLASH_ATTN_FLAG:-off}"
KV_CACHE_TYPE="${KV_CACHE_TYPE:-f16}"
LLAMA_DEVICE_FLAG="${LLAMA_DEVICE_FLAG:-SYCL0}"
TEMP="${TEMP:-0.7}"
TOP_P="${TOP_P:-0.8}"
TOP_K="${TOP_K:-20}"
MIN_P="${MIN_P:-0.0}"
REASONING_BUDGET="${REASONING_BUDGET:-}"
EXTRA_LLAMA_ARGS="${EXTRA_LLAMA_ARGS:-}"

set -- \
  "$LLAMA_BIN" \
  --model "/models/${MODEL_FILE}" \
  --alias "$SERVED_MODEL_ALIAS" \
  --host 0.0.0.0 \
  --port 8080 \
  --kv-unified \
  -np "$PARALLEL_SLOTS" \
  -c "$CTX_SIZE" \
  --ctx-checkpoints "$CTX_CHECKPOINTS" \
  --cache-ram "$CACHE_RAM_MIB" \
  -ngl "$GPU_LAYERS" \
  -t "$THREADS" \
  --threads-batch "$THREADS_BATCH" \
  -b "$BATCH_SIZE" \
  -ub "$UBATCH_SIZE" \
  -fa "$FLASH_ATTN_FLAG" \
  --cache-type-k "$KV_CACHE_TYPE" \
  --cache-type-v "$KV_CACHE_TYPE" \
  --device "$LLAMA_DEVICE_FLAG" \
  --jinja \
  --temp "$TEMP" \
  --top-p "$TOP_P" \
  --top-k "$TOP_K" \
  --min-p "$MIN_P"

# Only attach Engram/PLE and lazy CPU-offload flags when PLE_FILE is set (e.g. Qwen4-35B-A3B).
if [ -n "$PLE_FILE" ]; then
  set -- "$@" \
    --ple "/models/${PLE_FILE}" \
    --load-mode mmap \
    --lazy-mode on \
    -ot per_layer_token_embd=CPU
fi

if [ -n "$MMPROJ_FILE" ]; then
  set -- "$@" --mmproj "/models/${MMPROJ_FILE}"
fi

if [ -n "$REASONING_BUDGET" ]; then
  set -- "$@" --reasoning-budget "$REASONING_BUDGET"
fi

if [ -n "$EXTRA_LLAMA_ARGS" ]; then
  # Intentional word splitting for optional user extra flags
  # shellcheck disable=SC2086
  set -- "$@" $EXTRA_LLAMA_ARGS
fi

if [ "$PRINT_ONLY" -eq 1 ]; then
  printf '%s\n' "$@"
  exit 0
fi

exec "$@"
