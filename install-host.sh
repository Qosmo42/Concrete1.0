#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "用法: bash install-host.sh <Chrome扩展ID>"
  echo "提示: 在 chrome://extensions/ 页面找到 Enhanced Chrome Apps 的 ID，或直接复制插件页给出的命令。"
  exit 1
fi

EXT_ID="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NATIVE_DIR="${SCRIPT_DIR}/native-host"
HOST_SCRIPT="${NATIVE_DIR}/host.py"
LAUNCHER_SRC="${NATIVE_DIR}/launcher.c"
APP_BUNDLE="${NATIVE_DIR}/EnhancedChromeAppsHost.app"
APP_MACOS_DIR="${APP_BUNDLE}/Contents/MacOS"
APP_BINARY="${APP_MACOS_DIR}/EnhancedChromeAppsHost"
APP_PLIST="${APP_BUNDLE}/Contents/Info.plist"

HOST_NAME="com.enhanced.chromeapps"
BUNDLE_ID="com.enhanced.chromeapps.host"
TARGET_DIR="${HOME}/Library/Application Support/Google/Chrome/NativeMessagingHosts"
TARGET_MANIFEST="${TARGET_DIR}/${HOST_NAME}.json"

chmod +x "${HOST_SCRIPT}"

# Build a proper signed macOS .app bundle so macOS TCC recognizes
# EnhancedChromeAppsHost.app by name and can grant real Chrome App Data access.
rm -rf "${APP_BUNDLE}"
mkdir -p "${APP_MACOS_DIR}"

clang -O2 -Wall -Wextra -o "${APP_BINARY}" "${LAUNCHER_SRC}"

cat > "${APP_PLIST}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>Enhanced Chrome Apps Host</string>
  <key>CFBundleExecutable</key>
  <string>EnhancedChromeAppsHost</string>
  <key>CFBundleIdentifier</key>
  <string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Enhanced Chrome Apps Host</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>2.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF

codesign --force --deep --sign - --identifier "${BUNDLE_ID}" "${APP_BUNDLE}" >/dev/null

# Register with Chrome Native Messaging
mkdir -p "${TARGET_DIR}"
cat > "${TARGET_MANIFEST}" <<EOF
{
  "name": "${HOST_NAME}",
  "description": "Enhanced Chrome Apps local PWA reader",
  "path": "${APP_BINARY}",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://${EXT_ID}/"
  ]
}
EOF

# Remove any legacy cache directory if present
rm -rf "${HOME}/Library/Caches/com.enhanced.chromeapps"

echo "✅ 已构建并签名原生辅助应用:"
echo "   ${APP_BUNDLE}"
echo "✅ 已注册 Native Messaging Host:"
echo "   ${TARGET_MANIFEST}"
echo ""
echo "现在回到 Chrome 刷新 chrome://apps/："
echo "若 macOS 弹出「Enhanced Chrome Apps Host 想访问 Google Chrome 的数据」，请点击「允许」。"
