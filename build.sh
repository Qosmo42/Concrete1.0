#!/bin/bash
# Rebuild the Qt Quick binary and the AppImage.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# 1. Build the Qt Quick binary
cmake -S src -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j"$(nproc)"

# 2. Fetch appimagetool if needed
TOOL="${APPIMAGETOOL:-/tmp/appimagetool-x86_64.AppImage}"
if [ ! -x "$TOOL" ]; then
  curl -fsSL -o "$TOOL" \
    https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage
  chmod +x "$TOOL"
fi

# 3. Assemble the AppDir
APPDIR="$ROOT/build/wayland-switcher.AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/wayland-switcher"
cp src/AppRun "$APPDIR/AppRun"
chmod +x "$APPDIR/AppRun"
cp build/wayland-switcher-gui "$APPDIR/usr/bin/"
cp src/wayland-switcher.py "$APPDIR/usr/share/wayland-switcher/"
cp src/wayland-switcher.desktop src/wayland-switcher.png "$APPDIR/"
ln -sf wayland-switcher.png "$APPDIR/.DirIcon"

# 4. Build the AppImage
APPIMAGE_EXTRACT_AND_RUN=1 ARCH=x86_64 "$TOOL" --no-appstream \
  "$APPDIR" "$ROOT/wayland-switcher.AppImage"
chmod +x "$ROOT/wayland-switcher.AppImage"
echo "Built: $ROOT/wayland-switcher.AppImage"
