#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(id -u) != 0 ]] || { echo "Run as a non-root Docker user" >&2; exit 1; }
uv venv --allow-existing --python 3.14 .venv
uv pip install --python .venv/bin/python aiohttp==3.14.5
npm ci --no-audit --no-fund
test -x node_modules/node/bin/node
test -x node_modules/.bin/claude
docker build -t thor-agentbench:1 build
rev=7e0611e77b54e2dea774cdc0aa00cf9f7ed6144f
repo=.deps/polyglot
if [[ ! -d $repo/.git ]]; then git init -q "$repo"; fi
if ! git -C "$repo" cat-file -e "$rev^{commit}" 2>/dev/null; then
  git -C "$repo" fetch --depth 1 https://github.com/Aider-AI/polyglot-benchmark.git "$rev"
fi
tmp=$(mktemp -d .deps/fixtures.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT
git -C "$repo" archive "$rev" python/exercises/practice | tar -x -C "$tmp"
.venv/bin/python make_polyglot.py "$tmp" "$tmp/suites"
if [[ -d suites/polyglot ]]; then
  diff -qr "$tmp/suites" suites/polyglot
else
  mv "$tmp/suites" suites/polyglot
fi
vendor=suites/visual-three/base/vendor
mkdir -p "$vendor/addons/controls"
cp node_modules/three/build/three.module.js node_modules/three/LICENSE "$vendor/"
cp node_modules/three/examples/jsm/controls/OrbitControls.js "$vendor/addons/controls/"
