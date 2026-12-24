#!/bin/sh
# Builds Deciplain.app and a disk image for one Mac architecture. Runs on macOS (GitHub's macos-15 runners):
#
#   packaging/macos/build_app.sh SOURCE_TREE OUT_DIR arm64|x86_64 VERSION
#
# SOURCE_TREE needs the built interface (frontend/dist), as in a release tree. The app carries its own Python
# (python-build-standalone, checked against a pinned SHA-256), so users never install Python. The app is ad-hoc
# signed only (no Apple Developer ID yet): macOS asks the user to confirm the first launch (see the docs).
set -eu
SRC=$(cd "$1" && pwd); OUT=$2; ARCH=$3; VERSION=$4
HERE=$(cd "$(dirname "$0")" && pwd)
COMMON=$HERE/../common

PBS_TAG=20261215
PY=3.13.18
case "$ARCH" in
	arm64) TRIPLE=aarch64-apple-darwin; SHA=181427362c2020b901e316118aecf7f1c8960a5cba34981c597e2dde35b01793 ;;
	x86_64) TRIPLE=x86_64-apple-darwin; SHA=7acd7e68e2acfc14a3ef90b9b542083a098cd2a34372827cc3169482b7516391 ;;
	*) echo "architecture must be arm64 or x86_64" >&2; exit 2 ;;
esac
TARBALL=cpython-$PY+$PBS_TAG-$TRIPLE-install_only.tar.gz
URL=https://github.com/astral-sh/python-build-standalone/releases/download/$PBS_TAG/cpython-$PY%2B$PBS_TAG-$TRIPLE-install_only.tar.gz

mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT INT TERM
curl -fsSL -o "$WORK/$TARBALL" "$URL"
echo "$SHA  $WORK/$TARBALL" | shasum -a 256 -c -

APP=$WORK/dmg/Deciplain.app
RES=$APP/Contents/Resources
mkdir -p "$APP/Contents/MacOS" "$RES"
tar -xzf "$WORK/$TARBALL" -C "$RES"          # -> Resources/python
PYBIN=$RES/python/bin/python3
"$PYBIN" -m pip install --disable-pip-version-check --no-input --quiet --no-cache-dir -r "$SRC/requirements.txt"
"$PYBIN" "$COMMON/stage_app.py" "$SRC" "$RES/app" >/dev/null
# The launcher runs Python isolated (-I); this .pth puts the application on its path, relative to site-packages.
SITE=$("$PYBIN" -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')
printf '../../../../app\n' > "$SITE/deciplain-app.pth"
"$PYBIN" "$COMMON/make_icons.py" --icns "$RES/Deciplain.icns"

cat > "$APP/Contents/MacOS/Deciplain" <<'LAUNCH'
#!/bin/sh
# Opens Deciplain: starts its local server if needed and opens the app window in a Chromium-family browser or Firefox.
# "Deciplain doctor" checks the computer instead (changes nothing).
CONTENTS=$(cd "$(dirname "$0")/.." && pwd)
MODULE=backend.orchestrator_launcher
if [ "${1:-}" = doctor ]; then MODULE=backend.doctor; shift; fi
cd "$CONTENTS/Resources/app" && exec "$CONTENTS/Resources/python/bin/python3" -I -X utf8 -m "$MODULE" "$@"
LAUNCH
chmod 755 "$APP/Contents/MacOS/Deciplain"

SHORT=$(printf '%s' "$VERSION" | sed -E 's/^([0-9]+\.[0-9]+\.[0-9]+).*/\1/')
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleName</key><string>Deciplain</string>
	<key>CFBundleDisplayName</key><string>Deciplain</string>
	<key>CFBundleIdentifier</key><string>me.boussen.deciplain</string>
	<key>CFBundleExecutable</key><string>Deciplain</string>
	<key>CFBundleIconFile</key><string>Deciplain</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>$SHORT</string>
	<key>CFBundleVersion</key><string>$VERSION</string>
	<key>LSMinimumSystemVersion</key><string>11.0</string>
	<key>LSUIElement</key><true/>
	<key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

find "$APP" -name __pycache__ -type d -prune -exec rm -rf {} +
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"

cp "$HERE/README-FIRST.txt" "$WORK/dmg/Read me first.txt"
ln -s /Applications "$WORK/dmg/Applications"
DMG=$OUT/Deciplain-$VERSION-macos-$ARCH-experimental.dmg
# hdiutil sometimes fails with "Resource busy" while the system still scans the new files; try again a few times.
tries=0
until hdiutil create -volname "Deciplain $VERSION" -srcfolder "$WORK/dmg" -ov -format UDZO "$DMG" >/dev/null; do
  tries=$((tries + 1))
  [ "$tries" -ge 5 ] && { echo "hdiutil create failed $tries times" >&2; exit 1; }
  sleep $((tries * 5))
done
echo "built $DMG"
