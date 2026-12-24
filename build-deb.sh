#!/bin/sh
# Builds deepick-printer.deb (any architecture) into dist/; needs dpkg-deb. The version is the app's in config.yaml.
set -eu
cd "$(dirname "$0")"
version=$(sed -n 's/^version: *"\(.*\)"/\1/p' deepick_printer/config.yaml)
grep -qx "VERSION = \"$version\"" deepick_printer/deepick-printer.py || { echo "VERSION in deepick-printer.py is not $version" >&2; exit 1; }
root=$(mktemp -d)
trap 'rm -r "$root"' EXIT
chmod 755 "$root"
install -d "$root/DEBIAN" "$root/usr/bin" "$root/usr/lib/systemd/system" dist
install -m 755 deepick_printer/deepick-printer.py "$root/usr/bin/deepick-printer"
install -m 755 debian/deepick-printer-setup "$root/usr/bin/deepick-printer-setup"
install -D -m 644 LICENSE "$root/usr/share/doc/deepick-printer/copyright"
install -m 644 debian/deepick-printer.service "$root/usr/lib/systemd/system/deepick-printer.service"
install -m 755 debian/postinst debian/prerm debian/postrm "$root/DEBIAN/"
cat > "$root/DEBIAN/control" <<CONTROL
Package: deepick-printer
Version: $version
Architecture: all
Maintainer: deepick
Depends: python3 (>= 3.7)
Section: net
Priority: optional
Homepage: https://github.com/deepick/deepick-printer
Description: prints deepick's receipts on an ESC/POS printer
 Runs beside a receipt printer, fetches its receipts from deepick over HTTPS
 and writes them to the printer, at a USB port or in the local network.
CONTROL
dpkg-deb --build --root-owner-group "$root" dist/deepick-printer.deb
