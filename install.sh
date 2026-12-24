#!/bin/bash
# Installs Sorne on macOS (Apple Silicon or Intel).
# Usage: ./install.sh [--dock] [--login-item]   (test options: SORNE_APP_DIR=/some/dir SORNE_BIN_DIR=... SORNE_NO_LAUNCHD=1)
set -e
cd "$(dirname "$0")"; DIR="$(pwd)"
export PATH=/opt/homebrew/bin:$HOME/.local/bin:$PATH
command -v brew >/dev/null || { echo "Homebrew is required: https://brew.sh"; exit 1; }
command -v uv >/dev/null  || brew install uv
[ -d .venv ] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python anthropic keyring
APPDIR="${SORNE_APP_DIR:-/Applications}"; BINDIR="${SORNE_BIN_DIR:-$HOME/.local/bin}"
mkdir -p "$APPDIR"
if [ -d "$DIR/Sorne.app" ]; then   # release archive: prebuilt (ad-hoc signed, not notarized) app
  rm -rf "$APPDIR/Sorne.app"; cp -R "$DIR/Sorne.app" "$APPDIR/"; xattr -dr com.apple.quarantine "$APPDIR/Sorne.app" 2>/dev/null || true
else ./app/build_app.sh "$APPDIR"; fi
mkdir -p "$BINDIR" "$HOME/Library/LaunchAgents" "$HOME/.config/sorne"
for f in bin/sorne*; do ln -sf "$DIR/$f" "$BINDIR/$(basename "$f")"; done
[ -f "$HOME/.config/sorne/projects.json" ] || cp projects.example.json "$HOME/.config/sorne/projects.json"
PL="$HOME/Library/LaunchAgents/dev.sorne.panel.plist"
cat > "$PL" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>dev.sorne.panel</string>
<key>ProgramArguments</key><array><string>$DIR/.venv/bin/python</string><string>$DIR/panel.py</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:$HOME/.local/bin:/usr/bin:/bin</string></dict>
<key>WorkingDirectory</key><string>$DIR</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>/tmp/sorne-panel.log</string><key>StandardErrorPath</key><string>/tmp/sorne-panel.log</string>
</dict></plist>
PLIST
if [ -z "$SORNE_NO_LAUNCHD" ]; then
  launchctl bootout "gui/$(id -u)" "$PL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PL"
fi
APP="$APPDIR/Sorne.app"
for a in "$@"; do case "$a" in
  --dock) defaults read com.apple.dock persistent-apps | grep -q "Sorne" || { defaults write com.apple.dock persistent-apps -array-add "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>file://$APP/</string><key>_CFURLStringType</key><integer>15</integer></dict><key>file-label</key><string>Sorne</string></dict><key>tile-type</key><string>file-tile</string></dict>"; killall Dock; } ;;
  --login-item) osascript -e "tell application \"System Events\" to make login item at end with properties {path:\"$APP\", hidden:false}" ;;
esac; done
cat <<'MSG'

Installed. Open Sorne (Dock / Launchpad / `open -a Sorne`): the setup window asks for your Anthropic API key
and GitHub token, stores them in the macOS Keychain and prepares the cloud sandbox — no terminal needed.
Terminal alternative: `sorne-init`.
Optional: `sorne-setup-tailscale` (phone access with a PIN).
MSG
