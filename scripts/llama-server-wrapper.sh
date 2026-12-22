#!/usr/bin/env bash
# Drop-in replacement for UGOS AI Console's llama-server launcher.
# Preserves original behavior for all non-intercepted models and routes
# the configured model (e.g. Qwen3.5-35B-A3B-GGUF) to one of four modes:
#   native   -> zero-Docker upgrade directly on UGOS .llama-server (llama.opt.so)
#   warm     -> always-on local Docker llama-server via Unix->TCP proxy
#   ondemand -> ephemeral local Docker llama-server bound directly to Unix socket
#   remote   -> remote LAN GPU / OpenAI-compatible endpoint via HTTP-aware Unix proxy

set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
CONFIG_ENV="${UGOS_CUSTOM_LLM_ENV:-/etc/ugos-custom-llm/config.env}"

if [[ -f "$CONFIG_ENV" ]]; then
  # shellcheck disable=SC1090
  source "$CONFIG_ENV"
fi

UGOS_CUSTOM_MODE="${UGOS_CUSTOM_MODE:-native}"
INTERCEPT_MODEL_MATCH="${INTERCEPT_MODEL_MATCH:-Qwen3.5-35B-A3B-GGUF}"
SERVED_MODEL_ALIAS="${SERVED_MODEL_ALIAS:-Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF}"
WARM_BIND_PORT="${WARM_BIND_PORT:-18080}"
MODEL_STORAGE_DIR="${MODEL_STORAGE_DIR:-/volume2/docker/ugos-custom-llm/models}"
MODEL_FILE="${MODEL_FILE:-Qwen3.6-35B-A3B-UD-Q4_K_M.gguf}"
PLE_FILE="${PLE_FILE:-}"
MMPROJ_FILE="${MMPROJ_FILE:-mmproj-F16.gguf}"
NATIVE_CHAT_TEMPLATE_FILE="${NATIVE_CHAT_TEMPLATE_FILE:-auto}"
EXTRA_LLAMA_ARGS="${EXTRA_LLAMA_ARGS:-}"
LLAMA_CPP_IMAGE="${LLAMA_CPP_IMAGE:-ghcr.io/ggml-org/llama.cpp:server-intel}"
LLAMA_DEVICE_FLAG="${LLAMA_DEVICE_FLAG:-SYCL0}"
FLASH_ATTN_FLAG="${FLASH_ATTN_FLAG:-off}"
KV_CACHE_TYPE="${KV_CACHE_TYPE:-f16}"
PARALLEL_SLOTS="${PARALLEL_SLOTS:-7}"
CTX_SIZE="${CTX_SIZE:-65536}"
CTX_CHECKPOINTS="${CTX_CHECKPOINTS:-32}"
CACHE_RAM_MIB="${CACHE_RAM_MIB:-8192}"
GPU_LAYERS="${GPU_LAYERS:-999}"
THREADS="${THREADS:-8}"
THREADS_BATCH="${THREADS_BATCH:-12}"
BATCH_SIZE="${BATCH_SIZE:-2048}"
UBATCH_SIZE="${UBATCH_SIZE:-1024}"
TEMP="${TEMP:-0.7}"
TOP_P="${TOP_P:-0.8}"
TOP_K="${TOP_K:-20}"
MIN_P="${MIN_P:-0.0}"
REASONING_BUDGET="${REASONING_BUDGET:-}"
RENDER_GID="${RENDER_GID:-105}"
VIDEO_GID="${VIDEO_GID:-44}"
MEM_LIMIT="${MEM_LIMIT:-32g}"
UGOS_SOCK_DIR="${UGOS_SOCK_DIR:-/run/ugreen/llama-gw-socks}"
PROXY_SCRIPT="${PROXY_SCRIPT:-/usr/local/lib/ugos-custom-llm/unix-tcp-proxy.py}"
REMOTE_PROXY_SCRIPT="${REMOTE_PROXY_SCRIPT:-/usr/local/lib/ugos-custom-llm/remote-http-proxy.py}"
ORIG_BINARY="${ORIG_BINARY:-$DIR/.llama-server}"

REMOTE_BASE_URL="${REMOTE_BASE_URL:-}"
REMOTE_MODEL_ID="${REMOTE_MODEL_ID:-}"
REMOTE_API_KEY="${REMOTE_API_KEY:-}"
REMOTE_STRIP_LLAMACPP_FIELDS="${REMOTE_STRIP_LLAMACPP_FIELDS:-true}"
REMOTE_VERIFY_TLS="${REMOTE_VERIFY_TLS:-true}"
REMOTE_TIMEOUT="${REMOTE_TIMEOUT:-300}"
REMOTE_PROBE_TIMEOUT="${REMOTE_PROBE_TIMEOUT:-5}"
REMOTE_HEALTH_ALWAYS_OK="${REMOTE_HEALTH_ALWAYS_OK:-false}"

passthrough_orig() {
  export OCL_ICD_VENDORS="$DIR/ocl-vendors"
  export OCL_ICD_FILENAMES="$DIR/libintelocl.so:$DIR/libigdrcl.so"
  export LD_LIBRARY_PATH="$DIR${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  exec "$ORIG_BINARY" "$@"
}

MODEL_ARG=""
HOST_ARG=""
args=("$@")
i=0
while [[ $i -lt ${#args[@]} ]]; do
  arg="${args[$i]}"
  case "$arg" in
    -m|--model)
      if [[ $((i + 1)) -lt ${#args[@]} ]]; then
        MODEL_ARG="${args[$((i + 1))]}"
        i=$((i + 2))
        continue
      fi
      ;;
    --model=*)
      MODEL_ARG="${arg#--model=}"
      ;;
    --host)
      if [[ $((i + 1)) -lt ${#args[@]} ]]; then
        HOST_ARG="${args[$((i + 1))]}"
        i=$((i + 2))
        continue
      fi
      ;;
    --host=*)
      HOST_ARG="${arg#--host=}"
      ;;
  esac
  i=$((i + 1))
done

# Only intercept when -m matches INTERCEPT_MODEL_MATCH and --host is a Unix socket path
if [[ -z "$INTERCEPT_MODEL_MATCH" ]] || [[ "$MODEL_ARG" != *"$INTERCEPT_MODEL_MATCH"* ]] || [[ "$HOST_ARG" != /* ]]; then
  passthrough_orig "$@"
fi

case "$UGOS_CUSTOM_MODE" in
  native)
    TARGET_MODEL="$MODEL_STORAGE_DIR/$MODEL_FILE"
    if [[ ! -r "$TARGET_MODEL" ]]; then
      echo "Target model '$TARGET_MODEL' is missing or unreadable in native mode; falling back to original binary." >&2
      passthrough_orig "$@"
    fi

    TARGET_MMPROJ=""
    if [[ -n "$MMPROJ_FILE" ]]; then
      if [[ -r "$MODEL_STORAGE_DIR/$MMPROJ_FILE" ]]; then
        TARGET_MMPROJ="$MODEL_STORAGE_DIR/$MMPROJ_FILE"
      else
        echo "Warning: MMPROJ file '$MODEL_STORAGE_DIR/$MMPROJ_FILE' not found or unreadable; skipping custom mmproj override." >&2
      fi
    fi

    native_args=()
    seen_mmproj=0
    seen_rb=0
    seen_chat_template=0
    i=0
    while [[ $i -lt ${#args[@]} ]]; do
      arg="${args[$i]}"
      case "$arg" in
        -m|--model)
          if [[ $((i + 1)) -lt ${#args[@]} ]]; then
            native_args+=("$arg" "$TARGET_MODEL")
            i=$((i + 2))
            continue
          fi
          ;;
        --model=*)
          native_args+=("--model=$TARGET_MODEL")
          i=$((i + 1))
          continue
          ;;
        --mmproj)
          if [[ $((i + 1)) -lt ${#args[@]} ]]; then
            seen_mmproj=1
            if [[ -n "$TARGET_MMPROJ" ]]; then
              native_args+=("--mmproj" "$TARGET_MMPROJ")
            fi
            i=$((i + 2))
            continue
          fi
          ;;
        --mmproj=*)
          seen_mmproj=1
          if [[ -n "$TARGET_MMPROJ" ]]; then
            native_args+=("--mmproj=$TARGET_MMPROJ")
          fi
          i=$((i + 1))
          continue
          ;;
        --slot-save-path)
          if [[ $((i + 1)) -lt ${#args[@]} ]]; then
            slot_dir="${args[$((i + 1))]%/}/ugos-custom-llm"
            mkdir -p "$slot_dir" 2>/dev/null || true
            native_args+=("--slot-save-path" "$slot_dir")
            i=$((i + 2))
            continue
          fi
          ;;
        --slot-save-path=*)
          slot_val="${arg#--slot-save-path=}"
          slot_dir="${slot_val%/}/ugos-custom-llm"
          mkdir -p "$slot_dir" 2>/dev/null || true
          native_args+=("--slot-save-path=$slot_dir")
          i=$((i + 1))
          continue
          ;;
        --reasoning-budget)
          if [[ $((i + 1)) -lt ${#args[@]} ]]; then
            seen_rb=1
            native_args+=("$arg" "${args[$((i + 1))]}")
            i=$((i + 2))
            continue
          fi
          ;;
        --reasoning-budget=*)
          seen_rb=1
          native_args+=("$arg")
          i=$((i + 1))
          continue
          ;;
        --chat-template-file)
          if [[ $((i + 1)) -lt ${#args[@]} ]]; then
            seen_chat_template=1
            native_args+=("$arg" "${args[$((i + 1))]}")
            i=$((i + 2))
            continue
          fi
          ;;
        --chat-template-file=*)
          seen_chat_template=1
          native_args+=("$arg")
          i=$((i + 1))
          continue
          ;;
      esac
      native_args+=("$arg")
      i=$((i + 1))
    done

    if [[ -n "$TARGET_MMPROJ" ]] && [[ "$seen_mmproj" -eq 0 ]]; then
      native_args+=(--mmproj "$TARGET_MMPROJ")
    fi
    if [[ "$seen_chat_template" -eq 0 ]]; then
      if [[ "$NATIVE_CHAT_TEMPLATE_FILE" == "auto" ]]; then
        auto_tpl="$(dirname "$MODEL_ARG")/chat_template.jinja"
        if [[ -r "$auto_tpl" ]]; then
          native_args+=(--chat-template-file "$auto_tpl")
        fi
      elif [[ -n "$NATIVE_CHAT_TEMPLATE_FILE" ]] && [[ "$NATIVE_CHAT_TEMPLATE_FILE" != "none" ]] && [[ -r "$NATIVE_CHAT_TEMPLATE_FILE" ]]; then
        native_args+=(--chat-template-file "$NATIVE_CHAT_TEMPLATE_FILE")
      fi
    fi
    if [[ -n "$REASONING_BUDGET" ]] && [[ "$seen_rb" -eq 0 ]]; then
      native_args+=(--reasoning-budget "$REASONING_BUDGET")
    fi
    if [[ -n "$EXTRA_LLAMA_ARGS" ]]; then
      read -r -a extra_arr <<< "$EXTRA_LLAMA_ARGS"
      native_args+=("${extra_arr[@]}")
    fi

    # Keep UGOS's default OpenCL + llama.opt.so path (do not force level_zero:0)
    passthrough_orig "${native_args[@]}"
    ;;
  warm)
    exec python3 "$PROXY_SCRIPT" \
      --unix-socket "$HOST_ARG" \
      --tcp-host 127.0.0.1 \
      --tcp-port "$WARM_BIND_PORT" \
      --socket-mode 0660
    ;;
  ondemand)
    CONTAINER_NAME="ugos-custom-llama-ondemand-$$"
    cleanup() {
      docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
    }
    trap cleanup EXIT INT TERM

    rm -f "$HOST_ARG"

    docker_args=(
      docker run --rm --init
      --name "$CONTAINER_NAME"
      --device /dev/dri:/dev/dri
      --group-add "$RENDER_GID"
      --group-add "$VIDEO_GID"
      --memory "$MEM_LIMIT"
      --ulimit memlock=-1
      -e ONEAPI_DEVICE_SELECTOR=level_zero:0
      -e ZES_ENABLE_SYSMAN=1
      -e UR_L0_ENABLE_RELAXED_ALLOCATION_LIMITS=1
      -v "$MODEL_STORAGE_DIR:/models:ro"
      -v "$UGOS_SOCK_DIR:$UGOS_SOCK_DIR"
      "$LLAMA_CPP_IMAGE"
      --model "/models/$MODEL_FILE"
      --host "$HOST_ARG"
      --alias "$SERVED_MODEL_ALIAS"
      --kv-unified
      -np "$PARALLEL_SLOTS"
      -c "$CTX_SIZE"
      --ctx-checkpoints "$CTX_CHECKPOINTS"
      --cache-ram "$CACHE_RAM_MIB"
      -ngl "$GPU_LAYERS"
      -t "$THREADS"
      --threads-batch "$THREADS_BATCH"
      -b "$BATCH_SIZE"
      -ub "$UBATCH_SIZE"
      -fa "$FLASH_ATTN_FLAG"
      --cache-type-k "$KV_CACHE_TYPE"
      --cache-type-v "$KV_CACHE_TYPE"
      --device "$LLAMA_DEVICE_FLAG"
      --jinja
      --temp "$TEMP"
      --top-p "$TOP_P"
      --top-k "$TOP_K"
      --min-p "$MIN_P"
    )

    if [[ -n "$PLE_FILE" ]]; then
      docker_args+=(
        --ple "/models/$PLE_FILE"
        --load-mode mmap
        --lazy-mode on
        -ot per_layer_token_embd=CPU
      )
    fi
    if [[ -n "$MMPROJ_FILE" ]]; then
      docker_args+=(--mmproj "/models/$MMPROJ_FILE")
    fi
    if [[ -n "$REASONING_BUDGET" ]]; then
      docker_args+=(--reasoning-budget "$REASONING_BUDGET")
    fi

    "${docker_args[@]}" &
    child_pid=$!
    wait "$child_pid"
    ;;
  remote)
    if [[ -z "$REMOTE_BASE_URL" ]]; then
      echo "REMOTE_BASE_URL is empty in remote mode; falling back to original binary." >&2
      passthrough_orig "$@"
    fi

    remote_args=(
      python3 "$REMOTE_PROXY_SCRIPT"
      --unix-socket "$HOST_ARG"
      --socket-mode 0660
      --remote-base-url "$REMOTE_BASE_URL"
      --served-alias "$SERVED_MODEL_ALIAS"
      --timeout "$REMOTE_TIMEOUT"
      --probe-timeout "$REMOTE_PROBE_TIMEOUT"
      --context-length "$CTX_SIZE"
      --slots "$PARALLEL_SLOTS"
    )

    if [[ -n "$REMOTE_MODEL_ID" ]]; then
      remote_args+=(--remote-model-id "$REMOTE_MODEL_ID")
    fi

    case "$REMOTE_HEALTH_ALWAYS_OK" in
      true|TRUE|1|yes|YES)
        remote_args+=(--health-always-ok)
        ;;
    esac

    case "$REMOTE_STRIP_LLAMACPP_FIELDS" in
      false|FALSE|0|no|NO)
        remote_args+=(--no-strip-llamacpp-fields)
        ;;
      *)
        remote_args+=(--strip-llamacpp-fields)
        ;;
    esac

    case "$REMOTE_VERIFY_TLS" in
      false|FALSE|0|no|NO)
        remote_args+=(--no-verify-tls)
        ;;
      *)
        remote_args+=(--verify-tls)
        ;;
    esac

    # Pass REMOTE_API_KEY via environment so it never appears in ps/process arguments
    export REMOTE_API_KEY
    exec "${remote_args[@]}"
    ;;
  *)
    echo "Unknown UGOS_CUSTOM_MODE '$UGOS_CUSTOM_MODE', falling back to original binary." >&2
    passthrough_orig "$@"
    ;;
esac
