#!/usr/bin/env bash
# Build the optional Cython accelerator against the already-built engine.
#
#   scripts/build/build_cython.sh [build-dir]
#
# Produces python/binoryx/_native*.so, which the `binoryx` package picks up
# automatically in place of the ctypes bindings.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BUILD="${1:-$ROOT/build}"

export BINORYX_INCLUDE_DIR="$ROOT/include"
export BINORYX_LIBRARY_DIR="$BUILD"
export CC="${CC:-$ROOT/scripts/toolchain/zig-cc}"

cd "$ROOT/python"
"${PYTHON:-python3}" setup.py build_ext --inplace
echo "built:"
ls -1 "$ROOT"/python/binoryx/_native*.so
