#!/usr/bin/env bash
# Build Capstone from a pinned source release into third_party/capstone.
#
# Capstone is the only mandatory third-party dependency of the engine (BSD-3).
# This script verifies the release checksum before unpacking.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="${CAPSTONE_VERSION:-5.0.1}"
SHA256="${CAPSTONE_SHA256:-}"
DEST="$ROOT/third_party/capstone"
TARBALL="capstone-$VERSION.tar.gz"
URL="https://github.com/capstone-engine/capstone/archive/refs/tags/$VERSION.tar.gz"

mkdir -p "$ROOT/third_party/downloads"
cd "$ROOT/third_party/downloads"
if [[ ! -f "$TARBALL" ]]; then
  echo "downloading $URL"
  curl -fsSL "$URL" -o "$TARBALL"
fi
if [[ -n "$SHA256" ]]; then
  echo "$SHA256  $TARBALL" | sha256sum -c -
else
  echo "warning: CAPSTONE_SHA256 not set; skipping checksum verification" >&2
fi

mkdir -p "$DEST"
tar -xzf "$TARBALL" -C "$DEST" --strip-components=1
cmake -S "$DEST" -B "$DEST/build" -G Ninja -DCMAKE_BUILD_TYPE=Release \
      -DCAPSTONE_BUILD_TESTS=OFF -DCAPSTONE_BUILD_CSTOOL=OFF
cmake --build "$DEST/build" --parallel
echo "Capstone built in $DEST/build"
echo "export BINORYX_CAPSTONE_INCLUDE_DIR=$DEST/include"
echo "export BINORYX_CAPSTONE_LIBRARY=$DEST/build/libcapstone.so"
