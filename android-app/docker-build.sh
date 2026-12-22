#!/usr/bin/env bash
# Builds the APK inside Docker, so no Android SDK or JDK is needed on this machine.
# The repo is mounted into the container; the result is android-app/build/TocaLaTecla.apk,
# owned by you. The signing key (emipiano.keystore + keystore.properties) must be in android-app/.
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=tocalatecla-android
if [ -n "${REBUILD_IMAGE:-}" ] || ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build -t "$IMAGE" android-app
fi
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e NEW_KEY="${NEW_KEY:-}" \
  -v "$PWD":/src -w /src "$IMAGE" android-app/build.sh
