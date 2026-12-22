#!/bin/sh
# Open the local demo even when called from outside the extracted folder.
set -eu
root=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd)
page="$root/docs/index.html"
if [ ! -r "$page" ]; then
    printf 'Cannot find %s. Extract the whole Keyprint folder first.\n' "$page" >&2
    exit 1
fi
if command -v xdg-open >/dev/null && xdg-open "$page"; then
    exit 0
fi
if command -v gio >/dev/null && gio open "$page"; then
    exit 0
fi
printf 'Open %s in a desktop browser. For the optional server, see pilot/README.md.\n' "$page" >&2
exit 1
