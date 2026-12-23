#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
bin="$HOME/.local/bin"
apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
for path in "$bin/gaming-mode" "$bin/gaming-mode-session" "$bin/gaming-mode-ui" "$bin/gaming-mode-applications.json" "$apps/gaming-mode.desktop"; do
  if [[ -e "$path" || -L "$path" ]]; then
    echo "Existing installation at $path; refusing to overwrite." >&2
    exit 1
  fi
done
mkdir -p "$bin" "$apps"
install -m 755 bin/gaming-mode bin/gaming-mode-session bin/gaming-mode-ui "$bin/"
install -m 644 bin/gaming-mode-applications.json "$bin/"
cat > "$apps/gaming-mode.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Gaming Mode
Comment=Toggle reversible gaming-focused resource settings
Exec="$bin/gaming-mode-ui"
Icon=input-gaming
Terminal=false
Categories=Utility;
DESKTOP
printf 'Installed at %s\n' "$bin"
