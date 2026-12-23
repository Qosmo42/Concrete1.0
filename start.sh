#!/bin/sh
# Run from the project folder with "sh start.sh".
set -eu
cd "$(dirname "$0")"

# Prefer the user's Node. A Mac app's embedded Node can reject Vite's
# native modules, so use the standalone runtime for that case too.
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies"
if [ -x "$runtime/node/bin/node" ]; then
  case "$(command -v node || true)" in
    ""|*.app/Contents/*) PATH="$runtime/node/bin:$PATH" ;;
  esac
  export PATH="$PATH:$runtime/bin/fallback"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 24, reopen the terminal, and run sh start.sh again." >&2
  exit 1
fi

if [ ! -x node_modules/.bin/vite ]; then
  if ! command -v pnpm >/dev/null 2>&1; then
    echo "Install pnpm 11, reopen the terminal, and run sh start.sh again." >&2
    exit 1
  fi
  pnpm install --frozen-lockfile
fi

exec node dev.mjs --host 127.0.0.1 "$@"
