#!/usr/bin/env bash
set -euo pipefail

UGOS_LLAMA_SYCL_DIR="${UGOS_LLAMA_SYCL_DIR:-/volume2/@aiconsole/llamacppSycl/llama-sycl/llama-sycl}"
TARGET_WRAPPER="$UGOS_LLAMA_SYCL_DIR/llama-server"
BACKUP_WRAPPER="$UGOS_LLAMA_SYCL_DIR/llama-server.ugos.bak"

if [[ $EUID -ne 0 ]]; then
  echo "Please run uninstall.sh as root (sudo ./scripts/uninstall.sh)." >&2
  exit 1
fi

if [[ -f "$BACKUP_WRAPPER" ]]; then
  cp -a "$BACKUP_WRAPPER" "$TARGET_WRAPPER"
  chmod 0755 "$TARGET_WRAPPER"
  echo "Restored original UGOS llama-server from $BACKUP_WRAPPER"
else
  echo "No backup found at $BACKUP_WRAPPER; nothing restored." >&2
  exit 1
fi

rm -rf /etc/ugos-custom-llm /usr/local/lib/ugos-custom-llm
echo "Removed /etc/ugos-custom-llm and /usr/local/lib/ugos-custom-llm."
