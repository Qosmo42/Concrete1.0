#!/bin/sh
# takes find_phone() with its constants and variables, word for word, from the host program's source (deps/, not part of this repository)
cd "$(dirname "$0")"; F=../deps/nbt_native_service.c; [ -f $F ] || { echo "first: python3 tools/get_deps.py --tests"; exit 1; }; mkdir -p build
{ grep -E '^static int g_phone_(present|kind);' $F; sed -n '/^#define USB_VENDOR_PEIKER/,/^#define BRIDGE_PRODUCT/p' $F; sed -n '/^static int g_carplay;/,/^static unsigned found_aoa/p' $F; sed -n '/^static int find_phone(/,/^}/p' $F; } > build/original.inc
cc -O1 -w -Ibuild ns.c -o build/ns.$$ && mv build/ns.$$ build/ns && [ -x build/ns ]   # several tests may build it at the same time
