#!/usr/bin/env bash
# Run every test layer: native unit tests, differential suite, Python API.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BUILD="${1:-$ROOT/build}"

export LD_LIBRARY_PATH="$BUILD/lib:$BUILD:${LD_LIBRARY_PATH:-}"

echo "== native unit tests"
"$BUILD/binoryx_native_tests" $(ls "$ROOT"/tests/binaries/*.so 2>/dev/null || true)

echo
echo "== differential suite"
python3 "$ROOT/tests/run_tests.py" --engine "$BUILD/binoryx"

echo
echo "== python API tests"
PYTHONPATH="$ROOT/python" python3 "$ROOT/tests/python/test_api.py"
