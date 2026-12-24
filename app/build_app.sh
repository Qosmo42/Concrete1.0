#!/bin/bash
# Builds "Sorne.app". Usage: app/build_app.sh [destination dir, default /Applications]
set -e
cd "$(dirname "$0")"; DEST="${1:-/Applications}"; APP="$DEST/Sorne.app"
swiftc icon.swift -o /tmp/nm_mkicon && /tmp/nm_mkicon
rm -rf /tmp/N.iconset && mkdir /tmp/N.iconset
for p in "16 icon_16x16" "32 icon_16x16@2x" "32 icon_32x32" "64 icon_32x32@2x" "128 icon_128x128" "256 icon_128x128@2x" "256 icon_256x256" "512 icon_256x256@2x" "512 icon_512x512" "1024 icon_512x512@2x"; do set -- $p; cp /tmp/narr_$1.png /tmp/N.iconset/$2.png; done
iconutil -c icns /tmp/N.iconset -o icon.icns
swiftc -O main.swift -o Sorne
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp Sorne "$APP/Contents/MacOS/Sorne"; cp icon.icns "$APP/Contents/Resources/icon.icns"
cat > "$APP/Contents/Info.plist" <<'PL'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Sorne</string>
<key>CFBundleDisplayName</key><string>Sorne</string>
<key>CFBundleIdentifier</key><string>dev.sorne.app</string>
<key>CFBundleExecutable</key><string>Sorne</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string><key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PL
if [ -n "$SORNE_PANEL_DIR" ]; then mkdir -p "$APP/Contents/Resources/panel" && cp -R "$SORNE_PANEL_DIR"/. "$APP/Contents/Resources/panel/"; fi
codesign --force --deep -s - "$APP"
echo "Built: $APP"
