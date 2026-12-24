#!/bin/sh
# Deciplain uninstaller: removes the application installed by install.sh. Your data is kept.
#
#   deciplain uninstall        (or: sh ~/.local/share/deciplain/current/uninstall.sh)
#
# Removed: ~/.local/share/deciplain (all installed versions), ~/.local/bin/deciplain, the applications-menu entry
# and its icons.
# Kept: ~/.local/state/deciplain (projects, settings, history, the browser profile), the keys in your system keyring,
# and your project folders. How to remove those yourself is printed at the end.
set -eu

DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}
STATE_HOME=${XDG_STATE_HOME:-$HOME/.local/state}
BASE=$DATA_HOME/deciplain
BIN=$HOME/.local/bin/deciplain

case "${1:-}" in
	-h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
	"") ;;
	*) echo "usage: deciplain uninstall" >&2; exit 2 ;;
esac

[ -d "$BASE" ] || { echo "Deciplain is not installed in $BASE."; exit 0; }

# 1. Close the window's server. Background project workers are never stopped from here: they may be in the middle of
#    approved work. Stop those projects first (in Deciplain, or: deciplain cli run stop --project-id <id> --actor <your name>); a paused worker keeps waiting.
cur=$(readlink -f "$BASE/current" 2>/dev/null || true)
if [ -n "$cur" ] && [ -x "$cur/.venv/bin/python" ]; then
	(cd "$cur" && "$cur/.venv/bin/python" -m backend.orchestrator_launcher --stop >/dev/null 2>&1) || true
	sleep 1
fi
busy=
for p in /proc/[0-9]*; do
	pid=${p#/proc/}
	[ "$pid" = "$$" ] && continue
	cmd=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null) || continue
	case "$cmd" in *"$BASE/versions/"*"/.venv/bin/python"*) busy="$busy
  $pid $cmd" ;; esac
done
if [ -n "$busy" ]; then
	echo "Deciplain is still running (a background project worker, or the server did not stop):$busy"
	echo "Stop the running projects in Deciplain (or: deciplain cli run stop --project-id <id> --actor <your name>), close"
	echo "Deciplain with: deciplain --stop, then run the uninstall again. Nothing was removed."
	exit 1
fi

# 2. The menu entry and icons, then the command and the application folder.
if [ -n "$cur" ] && [ -x "$cur/.venv/bin/python" ]; then
	(cd "$cur" && "$cur/.venv/bin/python" -m backend.orchestrator_launcher --remove-desktop-entry >/dev/null 2>&1) || true
fi
rm -f "$DATA_HOME/applications/luna-sol-orchestrator.desktop"
for f in "$DATA_HOME"/icons/hicolor/*/apps/deciplain.png "$DATA_HOME"/icons/hicolor/scalable/apps/deciplain.svg; do
	[ -f "$f" ] && rm -f "$f"
done
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA_HOME/applications" 2>/dev/null || true
if [ -f "$BIN" ] && grep -q "written by install.sh" "$BIN" 2>/dev/null; then rm -f "$BIN"; fi
rm -rf "$BASE"

STATE=$STATE_HOME/deciplain
[ -d "$STATE" ] || { [ -d "$HOME/.local/state/system_orchestrator" ] && STATE=$HOME/.local/state/system_orchestrator; }
echo "Deciplain is uninstalled."
echo
echo "Kept, so a later installation finds everything again:"
echo "  - your data: $STATE"
echo "  - your keys, in the system keyring (entries named 'Luna/Sol Provider Credential' and 'Luna/Sol Trusted Device')"
echo "  - your project folders, wherever you keep them"
echo
echo "To remove your data too, delete that folder yourself (rm -r \"$STATE\") and delete those keyring entries in"
echo "your keyring manager (KDE Wallet Manager, Seahorse 'Passwords and Keys', or KeePassXC)."
