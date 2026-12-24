#!/bin/bash
# Builds the self-contained macOS release artifacts (arm64): Sorne.app (embedded Python panel), .zip and .dmg.
# Usage: PYTHON=python packaging/build_macos.sh <version-tag>
set -e
cd "$(dirname "$0")/.."; VER="${1:-dev}"; PY="${PYTHON:-python}"; ROOT="$PWD"
$PY packaging/build_panel.py --name sorne-panel
rm -rf stage release dmgroot; mkdir -p stage release dmgroot
SORNE_PANEL_DIR="$ROOT/dist/sorne-panel" ./app/build_app.sh "$ROOT/stage"
echo "== smoke test of the bundled panel"
H=$(mktemp -d); SORNE_HOME=$H SORNE_DEMO=1 SORNE_PORT=8794 stage/Sorne.app/Contents/Resources/panel/sorne-panel --serve >/dev/null 2>&1 &
PID=$!; for i in $(seq 1 40); do curl -sf http://127.0.0.1:8794/ >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:8794/ > "$H/ui.html" && grep -q "<title>Sorne</title>" "$H/ui.html"; curl -sf http://127.0.0.1:8794/api/setup-status >/dev/null; kill $PID 2>/dev/null || true
ditto -c -k --keepParent stage/Sorne.app "release/Sorne-$VER-macos-arm64.zip"
cp -R stage/Sorne.app dmgroot/; ln -s /Applications dmgroot/Applications; cp packaging/macos-READ-ME-FIRST.txt dmgroot/
hdiutil create -volname "Sorne" -srcfolder dmgroot -ov -format UDZO "release/Sorne-$VER-macos-arm64.dmg" >/dev/null
ls -la release
