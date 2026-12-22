#!/bin/bash
# Make a versioned installer and the corresponding complete source archive.
set -euo pipefail
packages=$(realpath "${1:-build}")
cd "$(dirname "$0")/.."
name=nemo-transfer-enhanced-0.1.0-rc.1-mint22.3-amd64
source=nemo-6.6.3-transfergraph3-source
tree=$(git -C build/nemo write-tree)
grep -Fq " = '$tree'" scripts/source.sh
mkdir -p dist
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/$name"
cp scripts/{install,restore-nemo}.py "$stage/$name/"
cp README.md LICENSE "$stage/$name/"
for pkg in nemo nemo-data nemo-dbg libnemo-extension1; do
    arch=amd64
    if [[ $pkg = nemo-data ]]; then arch=all; fi
    f="${pkg}_6.6.3+zena+transfergraph3_${arch}.deb"
    test "$(dpkg-deb -f "$packages/$f" Package)" = "$pkg"
    test "$(dpkg-deb -f "$packages/$f" Version)" = '6.6.3+zena+transfergraph3'
    test "$(dpkg-deb -f "$packages/$f" Architecture)" = "$arch"
    dpkg-deb --contents "$packages/$f" >/dev/null
    cp "$packages/$f" "$stage/$name/"
done
(cd "$stage/$name"; sha256sum *.deb > tested.sha256)
if [[ ${2:-} = --tested ]]; then
    cmp packaging/tested.sha256 "$stage/$name/tested.sha256"
fi
tar --owner=0 --group=0 --sort=name --mtime=@1797633600 -C "$stage" -czf "dist/$name.tar.gz" "$name"
git -C build/nemo archive --prefix="$source/" "$tree" | gzip -n > "dist/$source.tar.gz"
cp scripts/restore-nemo.py dist/
(cd dist; sha256sum "$name.tar.gz" "$source.tar.gz" restore-nemo.py > SHA256SUMS; sha256sum -c SHA256SUMS)
