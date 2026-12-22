#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${1:-$REPO_ROOT/.env}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Config file '$ENV_FILE' not found. Copy .env.example to .env first." >&2
  exit 1
fi

# shellcheck disable=SC1090
source "$ENV_FILE"

UGOS_LLAMA_SYCL_DIR="${UGOS_LLAMA_SYCL_DIR:-/volume2/@aiconsole/llamacppSycl/llama-sycl/llama-sycl}"
TARGET_WRAPPER="$UGOS_LLAMA_SYCL_DIR/llama-server"
BACKUP_WRAPPER="$UGOS_LLAMA_SYCL_DIR/llama-server.ugos.bak"
INSTALL_ETC="/etc/ugos-custom-llm"
INSTALL_LIB="/usr/local/lib/ugos-custom-llm"

if [[ $EUID -ne 0 ]]; then
  echo "Please run install.sh as root (sudo ./scripts/install.sh)." >&2
  exit 1
fi

if [[ ! -d "$UGOS_LLAMA_SYCL_DIR" ]] || [[ ! -x "$UGOS_LLAMA_SYCL_DIR/.llama-server" ]]; then
  echo "UGOS llama-sycl directory or .llama-server binary not found at: $UGOS_LLAMA_SYCL_DIR" >&2
  exit 1
fi

install -d -m 0755 "$INSTALL_ETC" "$INSTALL_LIB"
install -m 0755 "$REPO_ROOT/scripts/unix-tcp-proxy.py" "$INSTALL_LIB/unix-tcp-proxy.py"
install -m 0755 "$REPO_ROOT/scripts/remote-http-proxy.py" "$INSTALL_LIB/remote-http-proxy.py"

MODE="${UGOS_CUSTOM_MODE:-native}"
if [[ "$MODE" != "remote" ]]; then
  ABS_MODEL_DIR="${MODEL_STORAGE_DIR:-./models}"
  if [[ "$ABS_MODEL_DIR" != /* ]]; then
    ABS_MODEL_DIR="$(cd "$REPO_ROOT" && mkdir -p "$ABS_MODEL_DIR" && cd "$ABS_MODEL_DIR" && pwd)"
  fi
  if [[ "$MODE" == "native" ]] && [[ -n "${MODEL_FILE:-}" ]] && [[ ! -r "$ABS_MODEL_DIR/$MODEL_FILE" ]]; then
    echo "Warning: Native model file not found or unreadable at $ABS_MODEL_DIR/$MODEL_FILE" >&2
  fi
  {
    grep -v '^MODEL_STORAGE_DIR=' "$ENV_FILE"
    echo "MODEL_STORAGE_DIR=$ABS_MODEL_DIR"
  } > "$INSTALL_ETC/config.env"
else
  cp "$ENV_FILE" "$INSTALL_ETC/config.env"
fi

# Restrict config.env to root (protects optional REMOTE_API_KEY)
chmod 0600 "$INSTALL_ETC/config.env"

if [[ -f "$TARGET_WRAPPER" ]] && [[ ! -f "$BACKUP_WRAPPER" ]]; then
  cp -a "$TARGET_WRAPPER" "$BACKUP_WRAPPER"
  echo "Backed up original UGOS launcher to $BACKUP_WRAPPER"
fi

install -m 0755 "$REPO_ROOT/scripts/llama-server-wrapper.sh" "$TARGET_WRAPPER"
echo "Installed custom llama-server wrapper to $TARGET_WRAPPER (mode=${MODE})."
echo "Restart UGOS AI service if needed, or reload the target model in the UI."
