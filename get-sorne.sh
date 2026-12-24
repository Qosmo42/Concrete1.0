#!/bin/bash
# One-line macOS installer:  curl -fsSL https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.sh | bash
# Downloads the latest release with curl (so macOS does not quarantine it) and installs Sorne.app.
set -e
REPO="mykytasch/Sorne"; DEST="${SORNE_INSTALL_DIR:-/Applications}"
[ "$(uname -s)" = "Darwin" ] || { echo "This installer is for macOS."; exit 1; }
[ "$(uname -m)" = "arm64" ] || { echo "The prebuilt app targets Apple Silicon (arm64). On Intel Macs install from source — see the README."; exit 1; }
echo "Looking up the latest Sorne release…"
URL=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | grep -o '"browser_download_url": *"[^"]*macos-arm64\.zip"' | head -1 | sed 's/.*"\(http[^"]*\)"/\1/')
[ -n "$URL" ] || { echo "Could not find a macOS download in the latest release."; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
echo "Downloading $URL"; curl -fL --progress-bar -o "$TMP/sorne.zip" "$URL"
ditto -x -k "$TMP/sorne.zip" "$TMP/x"
mkdir -p "$DEST"; rm -rf "$DEST/Sorne.app"; cp -R "$TMP/x/Sorne.app" "$DEST/"
xattr -dr com.apple.quarantine "$DEST/Sorne.app" 2>/dev/null || true
echo "Installed: $DEST/Sorne.app"
[ -n "$SORNE_NO_OPEN" ] || open "$DEST/Sorne.app"
