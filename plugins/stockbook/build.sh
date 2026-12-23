#!/bin/sh
set -eu
cd "$(dirname "$0")"
out=${1:-"$PWD/zoe-stockbook_0.1-1_all.deb"}
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT HUP INT TERM
chmod 755 "$stage"
install -Dm644 packaging/control "$stage/DEBIAN/control"
install -Dm755 packaging/zoe-stockbook "$stage/usr/bin/zoe-stockbook"
install -Dm644 stockbook.py "$stage/usr/lib/zoe-stockbook/stockbook.py"
install -Dm644 stockbook_core.py "$stage/usr/lib/zoe-stockbook/stockbook_core.py"
install -Dm644 packaging/zoe-stockbook.desktop "$stage/usr/share/applications/zoe-stockbook.desktop"
install -Dm644 README.md "$stage/usr/share/doc/zoe-stockbook/README.md"
install -Dm644 LICENSE "$stage/usr/share/doc/zoe-stockbook/copyright"
dpkg-deb --root-owner-group --build "$stage" "$out"
