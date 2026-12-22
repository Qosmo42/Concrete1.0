#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAMILY="${FAMILY:-qwen36}"
QUANT="${QUANT:-}"
ENGRAM="${ENGRAM:-q8}"
MODEL_DIR="$REPO_ROOT/models"
SKIP_MMPROJ=0

usage() {
  cat <<'EOF'
Usage: download-model.sh [OPTIONS] [MODEL_DIR]

Zero-dependency resumable curl downloader for Qwen3.6-35B-A3B and Qwen4-35B-A3B GGUFs.

Options:
  --family <qwen36|qwen4>   Model family (default: qwen36)
                              qwen36 = Qwen3.6-35B-A3B (fast local upgrade, no Engram)
                              qwen4  = Qwen4-35B-A3B  (requires Engram/PLE table)
  --quant <preset>          Quant preset:
                              For qwen36: q4km (default, 20.61 GiB - best for native mode & Docker)
                                          q4kxl (20.82 GiB - native mode & Docker)
                                          iq4xs (16.51 GiB - Docker warm/ondemand ONLY;
                                                 incompatible with UGOS native RunFfnMoeFusion)
                              For qwen4:  iq4xs (default, 19.11 GiB), q4kxl (23.02 GiB), q3kxl (18.03 GiB)
  --engram <q8|iq4nl>       Engram table for qwen4 only (default: q8)
                              q8    = engram-Q8_0   (20.27 GiB, fastest CPU lookup)
                              iq4nl = engram-IQ4_NL (10.73 GiB, saves ~10 GiB RAM/disk)
  --dir <PATH>              Target model directory (default: ./models)
  --skip-mmproj             Skip downloading mmproj-F16.gguf (0.84 GiB)
  -h, --help                Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --family)
      FAMILY="${2:-}"
      shift 2
      ;;
    --quant)
      QUANT="${2:-}"
      shift 2
      ;;
    --engram)
      ENGRAM="${2:-}"
      shift 2
      ;;
    --dir)
      MODEL_DIR="${2:-}"
      shift 2
      ;;
    --skip-mmproj)
      SKIP_MMPROJ=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      MODEL_DIR="$1"
      shift
      ;;
  esac
done

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: 'curl' not found." >&2
  exit 1
fi

download_file() {
  local base="$1"
  local rel="$2"
  local label="$3"
  local dest="$MODEL_DIR/$rel"
  mkdir -p "$(dirname "$dest")"
  echo "Downloading $rel ($label)..."
  curl -fL -C - --progress-bar -o "$dest" "$base/$rel"
}

case "$FAMILY" in
  qwen36|3.6)
    BASE_URL="${HF_BASE_URL:-https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF/resolve/main}"
    QUANT="${QUANT:-q4km}"
    case "$QUANT" in
      q4kxl|UD-Q4_K_XL)
        MODEL_REL="Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf"
        MODEL_SIZE="20.82 GiB"
        ;;
      iq4xs|UD-IQ4_XS)
        MODEL_REL="Qwen3.6-35B-A3B-UD-IQ4_XS.gguf"
        MODEL_SIZE="16.51 GiB"
        ;;
      q4km|UD-Q4_K_M|Q4_K_M)
        MODEL_REL="Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"
        MODEL_SIZE="20.61 GiB"
        ;;
      *)
        echo "Unsupported --quant '$QUANT' for qwen36. Use q4kxl, iq4xs, or q4km." >&2
        exit 1
        ;;
    esac
    echo "Target directory: $MODEL_DIR"
    download_file "$BASE_URL" "$MODEL_REL" "$MODEL_SIZE"
    if [[ "$SKIP_MMPROJ" -eq 0 ]]; then
      download_file "$BASE_URL" "mmproj-F16.gguf" "0.84 GiB"
    fi
    ;;
  qwen4|4)
    BASE_URL="${HF_BASE_URL:-https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main}"
    QUANT="${QUANT:-iq4xs}"
    case "$QUANT" in
      iq4xs|UD-IQ4_XS)
        MODEL_REL="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
        MODEL_SIZE="19.11 GiB"
        ;;
      q4kxl|UD-Q4_K_XL)
        MODEL_REL="UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf"
        MODEL_SIZE="23.02 GiB"
        ;;
      q3kxl|UD-Q3_K_XL)
        MODEL_REL="UD-Q3_K_XL/Qwen4-35B-A3B-UD-Q3_K_XL-00001-of-00002.gguf"
        MODEL_SIZE="18.03 GiB"
        ;;
      *)
        echo "Unsupported --quant '$QUANT' for qwen4. Use iq4xs, q4kxl, or q3kxl." >&2
        exit 1
        ;;
    esac
    case "$ENGRAM" in
      q8|Q8_0)
        ENGRAM_REL="engram/Qwen4-35B-A3B-engram-Q8_0.gguf_file"
        ENGRAM_SIZE="20.27 GiB"
        ;;
      iq4nl|IQ4_NL)
        ENGRAM_REL="engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf_file"
        ENGRAM_SIZE="10.73 GiB"
        ;;
      *)
        echo "Unsupported --engram '$ENGRAM'. Use q8 or iq4nl." >&2
        exit 1
        ;;
    esac
    echo "Target directory: $MODEL_DIR"
    download_file "$BASE_URL" "$MODEL_REL" "$MODEL_SIZE"
    download_file "$BASE_URL" "$ENGRAM_REL" "$ENGRAM_SIZE"
    if [[ "$SKIP_MMPROJ" -eq 0 ]]; then
      download_file "$BASE_URL" "mmproj-F16.gguf" "0.84 GiB"
    fi
    ;;
  *)
    echo "Unsupported --family '$FAMILY'. Use qwen36 or qwen4." >&2
    exit 1
    ;;
esac

echo "Download complete."
