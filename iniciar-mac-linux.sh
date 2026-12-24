#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "=================================================="
echo "  VagaXcore - Inicio rapido (macOS / Linux)"
echo "=================================================="
echo

UV_CMD=""
if command -v uv >/dev/null 2>&1; then
  UV_CMD="uv"
elif [ -x "$HOME/.local/bin/uv" ]; then
  UV_CMD="$HOME/.local/bin/uv"
fi

if [ -z "$UV_CMD" ]; then
  echo "[1/3] Instalando o uv (gerenciador rapido de Python)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  if [ -x "$HOME/.local/bin/uv" ]; then
    UV_CMD="$HOME/.local/bin/uv"
  elif command -v uv >/dev/null 2>&1; then
    UV_CMD="uv"
  fi
fi

if [ -z "$UV_CMD" ]; then
  echo "Nao foi possivel localizar o uv automaticamente."
  echo "Instale em: https://docs.astral.sh/uv/getting-started/installation/"
  exit 1
fi

echo "[2/3] Preparando o ambiente local..."
# --inexact keeps optional extras that were installed by hand.
"$UV_CMD" sync --inexact

echo "[3/3] Abrindo o VagaXcore. O navegador abre quando ele estiver pronto."
echo "Mantenha esta janela aberta enquanto usar o navegador. Para encerrar: Ctrl+C."
echo
if [ -z "${VAGAXCORE_NO_BROWSER:-}" ]; then
  # The server opens the browser when it is ready, on the port it really uses.
  export VAGAXCORE_OPEN_BROWSER=1
fi

exec "$UV_CMD" run vxcore serve "$@"
