#!/usr/bin/env bash
# Configure and build BINORYX.
#
#   scripts/build/build.sh [build-dir]
#
# Requires: a C++20 compiler (Clang 16+ or GCC 12+), CMake >= 3.20, Ninja, and
# the Capstone development library. scripts/build/fetch_capstone.sh can install
# Capstone into third_party/ when the system does not provide it.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BUILD="${1:-$ROOT/build}"

if [[ -n "${BINORYX_CXX:-}" ]]; then
  CXX_COMPILER="$BINORYX_CXX"
elif command -v clang++ >/dev/null 2>&1; then
  CXX_COMPILER="$(command -v clang++)"
elif command -v g++ >/dev/null 2>&1; then
  CXX_COMPILER="$(command -v g++)"
elif python3 -c "import ziglang" >/dev/null 2>&1; then
  CXX_COMPILER="$ROOT/scripts/toolchain/zig-cxx"
  echo "note: no system C++ compiler, using the Zig-bundled Clang"
else
  echo "error: no C++20 compiler found (set BINORYX_CXX)" >&2
  exit 1
fi

CMAKE_ARGS=(
  -S "$ROOT" -B "$BUILD" -G Ninja
  -DCMAKE_BUILD_TYPE="${BINORYX_BUILD_TYPE:-Release}"
  -DCMAKE_CXX_COMPILER="$CXX_COMPILER"
)

if [[ -n "${BINORYX_CAPSTONE_INCLUDE_DIR:-}" ]]; then
  CMAKE_ARGS+=(-DBINORYX_CAPSTONE_INCLUDE_DIR="$BINORYX_CAPSTONE_INCLUDE_DIR")
fi
if [[ -n "${BINORYX_CAPSTONE_LIBRARY:-}" ]]; then
  CMAKE_ARGS+=(-DBINORYX_CAPSTONE_LIBRARY="$BINORYX_CAPSTONE_LIBRARY")
fi

cmake "${CMAKE_ARGS[@]}"
cmake --build "$BUILD" --parallel

# The engine links Capstone by SONAME; keep a sibling copy so the artefacts run
# without touching the system loader configuration.
mkdir -p "$BUILD/lib"
CAPLIB="$(grep -o '/[^ ;]*libcapstone\.so' "$BUILD/build.ninja" 2>/dev/null | head -1 || true)"
if [[ -n "$CAPLIB" && -f "$CAPLIB" ]]; then
  ln -sf "$CAPLIB" "$BUILD/lib/libcapstone.so.5"
fi

echo
echo "built:"
ls -1 "$BUILD/binoryx" "$BUILD/libbinoryx.so" 2>/dev/null || true
