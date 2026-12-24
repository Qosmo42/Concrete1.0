#!/bin/sh
# Builds a Deciplain release archive from a public source tree (a checkout of the repository):
#
#   tools/build_release.sh [OUT_DIR]      (default OUT_DIR: release-out/)
#
# Produces OUT_DIR/deciplain-<version>.tar.gz, which includes the built interface so that installing needs no
# Node.js, and OUT_DIR/deciplain-<version>.tar.gz.sha256. The archive is reproducible: files are sorted, owners and
# times are fixed (SOURCE_DATE_EPOCH, default: the last commit, else 0) and gzip stores no name or time.
# The tree is scanned for personal paths and secrets first; the build stops on a finding.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=${1:-$ROOT/release-out}
[ -f "$ROOT/VERSION" ] || { echo "VERSION is missing: run this in the public source tree." >&2; exit 1; }
VERSION=$(tr -d ' \n' < "$ROOT/VERSION")
NAME=deciplain-$VERSION
if [ -z "${SOURCE_DATE_EPOCH:-}" ]; then
	SOURCE_DATE_EPOCH=$(git -C "$ROOT" log -1 --format=%ct 2>/dev/null || echo 0)
fi

python3 -B "$ROOT/tools/export_public_tree.py" --scan "$ROOT"

(cd "$ROOT/frontend" && npm ci --no-audit --no-fund && npm run build)

mkdir -p "$OUT"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT INT TERM
mkdir "$STAGE/$NAME"
(cd "$ROOT" && tar --exclude=./.git --exclude=./frontend/node_modules --exclude='*/__pycache__' --exclude=./.venv \
	--exclude=./release-out --exclude="./$(basename "$OUT")" --exclude=./EXPORT_MANIFEST.json -cf - .) | (cd "$STAGE/$NAME" && tar -xf -)
[ -f "$STAGE/$NAME/frontend/dist/index.html" ] || { echo "the interface build is missing" >&2; exit 1; }
tar --sort=name --mtime="@$SOURCE_DATE_EPOCH" --owner=0 --group=0 --numeric-owner \
	--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime \
	-C "$STAGE" -cf - "$NAME" | gzip -n -9 > "$OUT/$NAME.tar.gz"
(cd "$OUT" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256")
echo "built $OUT/$NAME.tar.gz"
cat "$OUT/$NAME.tar.gz.sha256"
