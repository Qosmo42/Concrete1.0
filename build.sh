#!/bin/sh
set -eu
cd "$(dirname "$0")"
out=${1:-"$PWD/motionscan_0.1-2_all.deb"}
stage=$(mktemp -d)
chmod 755 "$stage"
trap 'rm -rf "$stage"' EXIT HUP INT TERM
install -Dm644 packaging/control "$stage/DEBIAN/control"
install -Dm755 packaging/postinst "$stage/DEBIAN/postinst"
printf '%s\n' /etc/sudoers.d/90-motionscan > "$stage/DEBIAN/conffiles"
install -Dm440 packaging/sudoers "$stage/etc/sudoers.d/90-motionscan"
install -Dm755 bin/f5m-scan "$stage/usr/sbin/f5m-scan"
install -Dm755 bin/motionscan "$stage/usr/bin/motionscan"
install -Dm644 README.md "$stage/usr/share/doc/motionscan/README.md"
install -Dm644 PROTOCOL.md "$stage/usr/share/doc/motionscan/PROTOCOL.md"
install -Dm644 LICENSE "$stage/usr/share/doc/motionscan/copyright"
dpkg-deb --root-owner-group --build "$stage" "$out"
