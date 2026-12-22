#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL_DIR="$HOME/.local/share/maelia"
APPS_DIR="$HOME/.local/share/applications"
ICONS_DIR="$HOME/.local/share/icons/hicolor"
DESKTOP_DIR="$(xdg-user-dir DESKTOP)"
BUNDLE_DIR="$PROJECT_DIR/src-tauri/target/release/bundle/appimage"

if [[ $# -gt 0 ]]; then
  APP_IMAGE="$1"
else
  mapfile -t APP_IMAGES < <(find "$BUNDLE_DIR" -maxdepth 1 -type f -name '*.AppImage' -print 2>/dev/null)
  if [[ ${#APP_IMAGES[@]} -eq 0 ]]; then
    echo "Aucune AppImage trouvée dans $BUNDLE_DIR" >&2
    echo "Compilez d’abord avec : npm run tauri build -- --bundles appimage" >&2
    exit 1
  fi
  APP_IMAGE="${APP_IMAGES[0]}"
fi

if [[ ! -f "$APP_IMAGE" ]]; then
  echo "AppImage introuvable : $APP_IMAGE" >&2
  exit 1
fi

install -Dm755 "$APP_IMAGE" "$INSTALL_DIR/Maelia.AppImage"
install -Dm644 "$PROJECT_DIR/src-tauri/icons/32x32.png" "$ICONS_DIR/32x32/apps/maelia.png"
install -Dm644 "$PROJECT_DIR/src-tauri/icons/128x128.png" "$ICONS_DIR/128x128/apps/maelia.png"
install -Dm644 "$PROJECT_DIR/src-tauri/icons/icon.png" "$ICONS_DIR/512x512/apps/maelia.png"

DESKTOP_ENTRY="$APPS_DIR/maelia.desktop"
mkdir -p "$APPS_DIR" "$DESKTOP_DIR"
cat > "$DESKTOP_ENTRY" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Maelia
GenericName=Studio de crochet
Comment=Créer, personnaliser et suivre vos patrons de crochet
Exec=/usr/bin/env WEBKIT_DISABLE_DMABUF_RENDERER=1 "$INSTALL_DIR/Maelia.AppImage"
Path=$INSTALL_DIR
Icon=maelia
Terminal=false
Categories=Graphics;
Keywords=crochet;patron;mailles;laine;création;
StartupNotify=true
EOF
chmod 755 "$DESKTOP_ENTRY"
install -m755 "$DESKTOP_ENTRY" "$DESKTOP_DIR/maelia.desktop"

# GNOME demande parfois une confirmation avant de lancer un raccourci du Bureau.
gio set "$DESKTOP_DIR/maelia.desktop" metadata::trusted true 2>/dev/null || true

desktop-file-validate "$DESKTOP_ENTRY"
update-desktop-database "$APPS_DIR" 2>/dev/null || true
gtk-update-icon-cache -f -t "$ICONS_DIR" 2>/dev/null || true

printf '\nMaelia est installée :\n'
printf '  Application : %s\n' "$INSTALL_DIR/Maelia.AppImage"
printf '  Menu        : %s\n' "$DESKTOP_ENTRY"
printf '  Bureau      : %s\n' "$DESKTOP_DIR/maelia.desktop"
