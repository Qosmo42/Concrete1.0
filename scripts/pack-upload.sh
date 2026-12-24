#!/bin/sh
# 不用 wrangler 登入也能部署：把 functions/ 編成 _worker.js，打包成 site.zip
set -e
cd "$(dirname "$0")/.."
OUT=${1:-../deploy}
rm -rf "$OUT" && mkdir -p "$OUT/site"
git archive HEAD | tar -x -C "$OUT/site"
npx --yes wrangler pages functions build functions --outdir "$OUT/wout" --minify
cp "$OUT/wout/index.js" "$OUT/site/_worker.js"
cd "$OUT/site" && rm -rf functions migrations scripts src tests wrangler.toml README.md CLAUDE.md DEPLOY-LOG.md build.sh VERSION .gitignore package.json
rm -f ../site.zip && zip -qr ../site.zip . && echo "→ $OUT/site.zip"
