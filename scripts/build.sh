#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(dpkg --print-architecture)" = amd64
if [[ ${1:-} != --prepared ]]; then scripts/source.sh; fi
cd build/nemo
dpkg-checkbuilddeps
export XML_CATALOG_FILES="/usr/share/xml/docbook/stylesheet/docbook-xsl/catalog.xml /etc/xml/catalog"
dpkg-buildpackage -us -uc -b -nc -rfakeroot
dbus-run-session -- xvfb-run -a meson test -C "obj-$(dpkg-architecture -qDEB_HOST_GNU_TYPE)" 'Transfer widget' --print-errorlogs
