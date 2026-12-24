#!/bin/sh
# Deciplain installer for Linux: installs, updates or rolls back Deciplain for the current user (no root needed).
#
#   ./install.sh               install this release, or update an existing installation to it
#   ./install.sh --rollback    switch back to the release that was installed before the current one
#   ./install.sh --help
#
# What it writes (nothing else):
#   ~/.local/share/deciplain/versions/<version>/   the application and its private Python environment
#   ~/.local/share/deciplain/current               link to the release in use (previous: the one before)
#   ~/.local/bin/deciplain                         the command
#   ~/.local/share/applications/luna-sol-orchestrator.desktop and ~/.local/share/icons/hicolor/*/apps/deciplain.*
#
# Your data is never touched: projects, settings and the browser profile stay in ~/.local/state/deciplain (or
# $XDG_STATE_HOME/deciplain), and keys stay in your system keyring. Uninstall with: deciplain uninstall
set -eu

SRC_DIR=$(cd "$(dirname "$0")" && pwd)
DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}
BASE=$DATA_HOME/deciplain
BIN_DIR=$HOME/.local/bin
MIN_PY=3.11

say() { printf '%s\n' "$*"; }
fail() { printf 'deciplain install: %s\n' "$*" >&2; exit 1; }

usage() {
	sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
}

# Processes running from an installed release: the server and any background project worker (both run its python).
running_from() {
	dir=$1
	for p in /proc/[0-9]*; do
		pid=${p#/proc/}
		[ "$pid" = "$$" ] && continue
		cmd=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null) || continue
		case "$cmd" in *"$dir/.venv/bin/python"*) printf '  %s %s\n' "$pid" "$cmd" ;; esac
	done
}

# Stops the user-interface server of the release in use, if it runs. Background workers are left running.
stop_server() {
	cur=$(readlink -f "$BASE/current" 2>/dev/null) || return 0
	[ -x "$cur/.venv/bin/python" ] || return 0
	(cd "$cur" && "$cur/.venv/bin/python" -m backend.orchestrator_launcher --stop >/dev/null 2>&1) || true
}

write_command() {
	mkdir -p "$BIN_DIR"
	tmp="$BIN_DIR/.deciplain.$$"
	cat > "$tmp" <<EOF
#!/bin/sh
# Deciplain command, written by install.sh. Usage: deciplain [doctor|cli ...|version|rollback|uninstall|help]
BASE='$BASE'
APP=\$(readlink -f "\$BASE/current" 2>/dev/null) || APP=
PY="\$APP/.venv/bin/python"
if [ -z "\$APP" ] || [ ! -x "\$PY" ]; then
	echo "Deciplain is not installed correctly: run install.sh from a Deciplain release again." >&2
	exit 1
fi
cd "\$APP" || exit 1
case "\${1:-}" in
	doctor) shift; exec "\$PY" -m backend.doctor "\$@" ;;
	cli) shift; exec "\$PY" -m integration.operator_cli "\$@" ;;
	version|--version) cat "\$APP/VERSION"; exit 0 ;;
	rollback) shift; exec sh "\$APP/install.sh" --rollback "\$@" ;;
	uninstall) shift; exec sh "\$APP/uninstall.sh" "\$@" ;;
	help|-h|--help)
		echo "deciplain              open Deciplain (starts its local server when needed)"
		echo "deciplain --no-browser start the local server without opening a window"
		echo "deciplain --stop       stop the local server (background project workers keep running)"
		echo "deciplain doctor       check this computer and say how to fix what is missing"
		echo "deciplain cli ...      command-line operations (projects, sessions, Notion)"
		echo "deciplain version      show the installed version"
		echo "deciplain rollback     go back to the previously installed version"
		echo "deciplain uninstall    remove the application; your data and keys are kept"
		exit 0 ;;
esac
exec "\$PY" -m backend.orchestrator_launcher "\$@"
EOF
	chmod 755 "$tmp"
	mv -f "$tmp" "$BIN_DIR/deciplain"
}

menu_entry() {
	app=$1
	(cd "$app" && "$app/.venv/bin/python" -m backend.orchestrator_launcher --install-desktop-entry >/dev/null) \
		|| say "Note: the applications-menu entry could not be written; start Deciplain with the deciplain command."
	command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA_HOME/applications" 2>/dev/null || true
}

switch_to() {
	name=$1
	ln -sfn "versions/$name" "$BASE/.current.$$"
	mv -fT "$BASE/.current.$$" "$BASE/current"
}

case "${1:-}" in
	-h|--help) usage; exit 0 ;;
	--rollback)
		[ -f "$BASE/previous" ] || fail "there is no previous version to go back to."
		prev=$(cat "$BASE/previous")
		[ -x "$BASE/versions/$prev/.venv/bin/python" ] || fail "the previous version ($prev) is no longer installed."
		cur=$(basename "$(readlink -f "$BASE/current")")
		stop_server
		switch_to "$prev"
		printf '%s\n' "$cur" > "$BASE/previous"
		write_command
		menu_entry "$BASE/versions/$prev"
		say "Deciplain $prev is in use again (was $cur). Start it from the applications menu or with: deciplain"
		exit 0 ;;
	"") ;;
	*) usage >&2; exit 2 ;;
esac

# 1. This computer.
[ "$(uname -s)" = Linux ] || fail "Deciplain supports Linux only."
case "$(uname -m)" in
	x86_64) ;;
	*) say "Warning: Deciplain is tested on x86-64 only; continuing on $(uname -m)." ;;
esac
[ -f "$SRC_DIR/VERSION" ] || fail "run this script from a Deciplain release folder (VERSION is missing)."
VERSION=$(tr -d ' \n' < "$SRC_DIR/VERSION")
PYTHON=${PYTHON:-python3}
command -v "$PYTHON" >/dev/null 2>&1 || fail "Python 3 is missing. Install it with your package manager (python3), then run this again."
"$PYTHON" -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" \
	|| fail "Python $MIN_PY or newer is needed; this is $("$PYTHON" -c 'import platform; print(platform.python_version())')."
if ! "$PYTHON" -c "import venv, ensurepip" >/dev/null 2>&1; then
	fail "Python's venv module is missing. Debian/Ubuntu: sudo apt install python3-venv   Fedora: sudo dnf install python3   then run this again."
fi

# 2. The interface. Release archives include it; a source checkout is built here when Node.js is available.
if [ ! -f "$SRC_DIR/frontend/dist/index.html" ]; then
	command -v npm >/dev/null 2>&1 || fail "this folder has no built interface and Node.js (npm) is missing. Use a release archive, or install Node.js 18+ and run this again."
	say "Building the interface (npm ci, npm run build)..."
	(cd "$SRC_DIR/frontend" && npm ci --no-audit --no-fund && npm run build) || fail "the interface build failed."
fi

# 3. The release folder, with its own Python environment. A failed step leaves the installed version untouched.
mkdir -p "$BASE/versions"
TARGET=$BASE/versions/$VERSION
if [ -e "$TARGET" ]; then
	busy=$(running_from "$TARGET")
	if [ -n "$busy" ]; then
		say "Deciplain $VERSION is running from the folder this would replace:"
		printf '%s\n' "$busy"
		fail "close Deciplain (deciplain --stop) and stop running projects, then run this again."
	fi
fi
STAGE=$BASE/versions/.$VERSION.new.$$
trap 'rm -rf "$STAGE"' EXIT INT TERM
mkdir -p "$STAGE"
say "Installing Deciplain $VERSION into $TARGET ..."
(cd "$SRC_DIR" && tar --exclude=./.git --exclude=./frontend/node_modules --exclude='*/__pycache__' --exclude=./.venv -cf - .) \
	| (cd "$STAGE" && tar -xf -)
# --system-site-packages lets the environment use the distribution's dbus bindings (python3-dbus) for the keyring.
"$PYTHON" -m venv --system-site-packages "$STAGE/.venv"
"$STAGE/.venv/bin/python" -m pip install --disable-pip-version-check --no-input -q -r "$STAGE/requirements.txt" \
	|| fail "installing the Python packages failed (see above). Nothing was changed."
if [ -e "$TARGET" ]; then
	rm -rf "$BASE/versions/.$VERSION.old"
	mv "$TARGET" "$BASE/versions/.$VERSION.old"
fi
# Deciplain always runs the environment's python by path (never its generated scripts), so the folder can move.
mv "$STAGE" "$TARGET"
trap - EXIT INT TERM
(cd "$TARGET" && "$TARGET/.venv/bin/python" -c "import fastapi, uvicorn, pydantic, requests, httpx, backend.doctor") \
	|| fail "the installed environment does not start; run this again."
rm -rf "$BASE/versions/.$VERSION.old"

# 4. Switch to the new release. The previous one stays installed for 'deciplain rollback'.
old=$(basename "$(readlink -f "$BASE/current" 2>/dev/null)" 2>/dev/null || true)
if [ -n "$old" ] && [ "$old" != "$VERSION" ]; then
	stop_server
	printf '%s\n' "$old" > "$BASE/previous"
fi
switch_to "$VERSION"
write_command
menu_entry "$TARGET"

# 5. Releases older than the previous one are removed when nothing runs from them.
keep_prev=$(cat "$BASE/previous" 2>/dev/null || true)
for d in "$BASE"/versions/*; do
	[ -d "$d" ] || continue
	n=$(basename "$d")
	[ "$n" = "$VERSION" ] || [ "$n" = "$keep_prev" ] && continue
	[ -z "$(running_from "$d")" ] && rm -rf "$d"
done

say ""
say "Deciplain $VERSION is installed."
case ":$PATH:" in *":$BIN_DIR:"*) ;; *) say "Add $BIN_DIR to your PATH to use the deciplain command (most desktops do this after you log in again)." ;; esac
say "Open it from your applications menu, or run: deciplain"
say "Check this computer at any time with: deciplain doctor"
say ""
(cd "$TARGET" && "$TARGET/.venv/bin/python" -m backend.doctor --no-version-probe) || true
