#!/usr/bin/env bash
# Build the cross-architecture test fixtures.
#
#   scripts/cross_compile/cross_compile.sh <source.c> <output-dir>
#
# Targets are produced with the Zig toolchain, so no NDK install is required.
# Android shared objects are linked without libc so that only the fixture's own
# code is present, which keeps the decompiler's input focused.
set -euo pipefail
SRC="${1:?usage: cross_compile.sh <source.c> <output-dir>}"
OUT="${2:?usage: cross_compile.sh <source.c> <output-dir>}"
mkdir -p "$OUT"
ZIG="${ZIG:-python3 -m ziglang}"
NAME="$(basename "${SRC%.c}")"

build() {
  local target="$1" suffix="$2"
  for opt in 0 1 2 3; do
    $ZIG cc -target "$target" -shared -fPIC -nostdlib -fno-sanitize=all -O"$opt" \
        "$SRC" -o "$OUT/${NAME}_${suffix}_O${opt}.so"
    echo "  $OUT/${NAME}_${suffix}_O${opt}.so"
  done
}

echo "cross-compiling $SRC"
build x86_64-linux-gnu x86_64
build aarch64-linux-android aarch64_android
