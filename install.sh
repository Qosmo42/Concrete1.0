#!/bin/sh
# macshell-niri: install MacShell (https://github.com/0-ss/MacShell, made for Hyprland) on niri.
#
#   ./install.sh                 install / update (MacShell at the commit this port was tested with)
#   ./install.sh --latest        use upstream's newest commit instead (patches fail loudly if upstream changed)
#   ./install.sh --ref <commit>  use a specific upstream tag / commit
#   ./install.sh --niri          also add the keybinds / rules include to your niri config
#   ./install.sh --uninstall     remove MacShell, MacLock and the start script (settings are kept)
#
# Installs:
#   ~/.config/quickshell/MacShell     the shell (+ Hyprland.qml singleton and compat/hyprctl shim)
#   ~/.config/quickshell/MacLock      the lock screen
#   ~/.config/hypr-macshell/scripts   upstream's helper scripts (Game Mode, video wallpapers...)
#   ~/.local/share/fonts/macshell     the Open Runde UI font
#   ~/.local/bin/macshell-start       starts the shell with the shim on its PATH, restarts it if it crashes
# Your settings (~/.config/macbar, ~/.config/macdock, ~/.config/macwidgets, ~/.config/macshell) are never overwritten.
set -eu

TESTED_REF="a4144b3"   # MacShell 0.5.3
UPSTREAM="${MACSHELL_REPO:-https://github.com/0-ss/MacShell}"

HERE=$(cd "$(dirname "$0")" && pwd)
CONF="${XDG_CONFIG_HOME:-$HOME/.config}"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
QS="$CONF/quickshell"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/macshell-niri"
SRC="$CACHE/upstream"
BACKUP="$DATA/macshell-niri/previous"

ref="$TESTED_REF"; niri_include=0; uninstall=0
while [ $# -gt 0 ]; do
    case "$1" in
        --latest) ref="" ;;
        --ref) shift; ref="${1:?--ref needs a tag or commit}" ;;
        --niri) niri_include=1 ;;
        --uninstall) uninstall=1 ;;
        -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
    esac
    shift
done

say() { printf '==> %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }

if [ "$uninstall" = 1 ]; then
    pkill -f '/macshell-start' 2>/dev/null || true
    pkill -f 'qs -c MacShell' 2>/dev/null || true
    rm -rf "$QS/MacShell" "$QS/MacLock" "$HOME/.local/bin/macshell-start" "$DATA/fonts/macshell"
    if [ -f "$CONF/niri/macshell.kdl" ]; then
        rm -f "$CONF/niri/macshell.kdl"
        sed -i '\|^include "\./macshell\.kdl"$|d' "$CONF/niri/config.kdl" 2>/dev/null || true
    fi
    say "removed MacShell and MacLock (settings in ~/.config/macbar, macdock, macwidgets, macshell are kept)"
    exit 0
fi

# ── requirements ──
missing=""
for c in niri qs python3 git jq; do command -v "$c" >/dev/null 2>&1 || missing="$missing $c"; done
[ -z "$missing" ] || { echo "missing:$missing (Arch: sudo pacman -S niri quickshell python git jq)" >&2; exit 1; }
for c in grim slurp wl-copy cliphist wf-recorder ddcutil brightnessctl inotifywait wtype; do
    command -v "$c" >/dev/null 2>&1 || opt="${opt:-} $c"
done
[ -z "${opt:-}" ] || warn "optional tools not found:${opt} (screenshots, clipboard history, recording, brightness, Trash, menu shortcuts)"

# ── upstream ──
if [ -d "$SRC/.git" ]; then
    git -C "$SRC" fetch -q origin
else
    mkdir -p "$CACHE"
    git clone -q "$UPSTREAM" "$SRC"
fi
if [ -n "$ref" ]; then git -C "$SRC" checkout -q --detach "$ref"
else git -C "$SRC" checkout -q --detach origin/HEAD; fi
say "MacShell $(cat "$SRC/MacShell/VERSION") ($(git -C "$SRC" rev-parse --short HEAD))"

# ── build the niri version in a temporary folder ──
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
cp -a "$SRC/MacShell" "$SRC/MacLock" "$TMP/"
rm -rf "$TMP/MacLock/__pycache__"
python3 "$HERE/patches.py" "$TMP"
for d in MacShell MacLock; do
    cp "$HERE/compat/Hyprland.qml" "$TMP/$d/Hyprland.qml"
    mkdir -p "$TMP/$d/compat"
    install -m755 "$HERE/compat/hyprctl" "$TMP/$d/compat/hyprctl"
done

# ── install (the previous copy is kept in ~/.local/share/macshell-niri/previous) ──
mkdir -p "$QS" "$BACKUP"
for d in MacShell MacLock; do
    if [ -d "$QS/$d" ]; then rm -rf "$BACKUP/$d"; mv "$QS/$d" "$BACKUP/$d"; fi
    mv "$TMP/$d" "$QS/$d"
done
rm -f "$CONF/macbar/liquidglass.frag.qsb"       # shader cache of the previous version

mkdir -p "$CONF/hypr-macshell/scripts"
cp -a "$SRC/hypr-macshell/scripts/." "$CONF/hypr-macshell/scripts/"
chmod +x "$CONF/hypr-macshell/scripts/"*.sh "$CONF/hypr-macshell/scripts/"*.py 2>/dev/null || true

mkdir -p "$DATA/fonts/macshell"
cp -f "$SRC/MacShell/assets/fonts/"*.otf "$DATA/fonts/macshell/"
command -v fc-cache >/dev/null 2>&1 && fc-cache -f "$DATA/fonts" >/dev/null 2>&1 || true

install -Dm755 "$HERE/bin/macshell-start" "$HOME/.local/bin/macshell-start"

# UI sounds (synthesized; needs numpy). Without them MacShell is simply silent.
if [ ! -f "$DATA/sounds/macshell/pop.wav" ]; then
    if python3 -c 'import numpy' 2>/dev/null; then
        mkdir -p "$DATA/sounds/macshell"
        python3 "$CONF/hypr-macshell/scripts/macshell-make-sounds.py" "$DATA/sounds/macshell" >/dev/null 2>&1 \
            && say "UI sounds -> $DATA/sounds/macshell" || warn "could not generate the UI sounds"
    else
        warn "no UI sounds: install python-numpy and run ./install.sh again if you want them"
    fi
fi

# MacLock's PAM stack: the first one this system has
mkdir -p "$CONF/macshell"
touch "$CONF/macshell/env"
if ! grep -q 'MACLOCK_PAM=' "$CONF/macshell/env"; then
    for p in hyprlock swaylock login; do
        if [ -f "/etc/pam.d/$p" ]; then printf 'export MACLOCK_PAM=%s\n' "$p" >> "$CONF/macshell/env"; say "MacLock uses PAM stack /etc/pam.d/$p"; break; fi
    done
fi

# ── niri include (opt-in) ──
if [ "$niri_include" = 1 ]; then
    if [ -f "$CONF/niri/macshell.kdl" ] && ! cmp -s "$HERE/niri/macshell.kdl" "$CONF/niri/macshell.kdl"; then
        warn "$CONF/niri/macshell.kdl exists and differs: left as it is (the shipped one is $HERE/niri/macshell.kdl)"
    else
        cp "$HERE/niri/macshell.kdl" "$CONF/niri/macshell.kdl"
    fi
    grep -q '^include "\./macshell\.kdl"' "$CONF/niri/config.kdl" || printf '\ninclude "./macshell.kdl"\n' >> "$CONF/niri/config.kdl"
    if niri validate >/dev/null 2>&1; then say "niri include added (~/.config/niri/macshell.kdl)"
    else warn "niri validate failed: a keybind in macshell.kdl may clash with one of yours. Check: niri validate"; fi
fi

say "installed. Start it now with:  macshell-start &   (stop other bars / notification daemons first)"
pgrep -f 'qs -c MacShell' >/dev/null 2>&1 && say "MacShell is running: restart it to use this version (pkill -f 'qs -c MacShell'; macshell-start restarts it)"
exit 0
