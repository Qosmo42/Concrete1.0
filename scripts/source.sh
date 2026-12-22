#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
rev=1f0689771f6836bd774f0120a602a06e52c718eb
mkdir -p build
dest=build/nemo
if [ -e "$dest" ]; then echo "Move the existing $dest aside first." >&2; exit 1; fi
git init -q "$dest"
git -C "$dest" fetch --depth=1 "${NEMO_UPSTREAM:-https://github.com/linuxmint/nemo.git}" "$rev"
git -C "$dest" checkout -q --detach "$rev"
test "$(git -C "$dest" rev-parse HEAD)" = "$rev"
git -C "$dest" apply --index ../../packaging/nemo.patch
git -C "$dest" diff --cached --check
test "$(git -C "$dest" write-tree)" = '260f092c6f8e685d9922e86fa7530ab13fe9747e'
echo "Verified the patched source in $dest"
