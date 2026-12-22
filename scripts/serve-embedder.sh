#!/usr/bin/env bash
# Serve the bge-m3 embedding model via llama-server (ADR-002).
#
# Why -b/-ub 2048: the default physical batch size (512) rejects inputs longer
# than 512 tokens with HTTP 500. bge-m3 tokenizes a ~420-word chunk to ~782
# tokens, so the batch must exceed the longest chunk. See ADR-002.
#
# Usage:
#   scripts/serve-embedder.sh [MODEL_GGUF] [PORT]
# Defaults: MODEL_GGUF=~/models/bge-m3/bge-m3-Q8_0.gguf  PORT=8081
set -euo pipefail

MODEL="${1:-$HOME/models/bge-m3/bge-m3-Q8_0.gguf}"
PORT="${2:-8081}"

# Prefer a prebuilt CUDA llama-server if present, else a source build.
if [[ -x "$HOME/llama-prebuilt/cuda-12.8/llama-server" ]]; then
  SERVER="$HOME/llama-prebuilt/cuda-12.8/llama-server"
elif [[ -x "$HOME/llama.cpp/build/bin/llama-server" ]]; then
  SERVER="$HOME/llama.cpp/build/bin/llama-server"
else
  echo "llama-server not found (looked in ~/llama-prebuilt/cuda-12.8 and ~/llama.cpp/build/bin)" >&2
  exit 1
fi

if [[ ! -f "$MODEL" ]]; then
  echo "model not found: $MODEL" >&2
  echo "download it:" >&2
  echo "  mkdir -p ~/models/bge-m3 && curl -L -o ~/models/bge-m3/bge-m3-Q8_0.gguf \\" >&2
  echo "    https://huggingface.co/gpustack/bge-m3-GGUF/resolve/main/bge-m3-Q8_0.gguf" >&2
  exit 1
fi

echo "serving $MODEL on http://127.0.0.1:$PORT/v1/embeddings (CPU, -b/-ub 2048)"
exec "$SERVER" -m "$MODEL" --embeddings \
  --host 127.0.0.1 --port "$PORT" \
  -c 8192 -b 2048 -ub 2048 -t 8
