#!/usr/bin/env bash
set -euo pipefail

# The upstream plugin is prebuilt, so package construction needs no KeePass
# runtime. Makepkg is deliberately run as the non-root workspace owner.
docker run --rm \
    -e "BUILD_UID=$(id -u)" -e "REFRESH_RELEASE=${REFRESH_RELEASE:-0}" \
    -v "$PWD:/work" archlinux:base-devel bash -euc '
        pacman -Syu --noconfirm --needed python git
        useradd --uid "$BUILD_UID" --create-home builder
        cd /work
        runuser -u builder -- python -m unittest discover -s tests -v
        if [[ "$REFRESH_RELEASE" == 1 ]]; then
            runuser -u builder -- bash -ec "python scripts/update.py && makepkg --printsrcinfo > .SRCINFO"
        else
            runuser -u builder -- bash -ec "makepkg --printsrcinfo | diff -u .SRCINFO -"
        fi
        runuser -u builder -- makepkg --nodeps --noconfirm --cleanbuild --clean --force
        package=$(runuser -u builder -- makepkg --packagelist)
        bsdtar -tf "$package" | grep -Fx usr/share/keepass/plugins/KeePassHttp.plgx
    '
