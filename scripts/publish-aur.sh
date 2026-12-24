#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${AUR_SSH_PRIVATE_KEY:?Configure the AUR publication SSH key}"
: "${AUR_SSH_KNOWN_HOSTS:?Configure verified AUR SSH host keys}"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
printf '%s\n' "$AUR_SSH_PRIVATE_KEY" > "$scratch/aur-key"
printf '%s\n' "$AUR_SSH_KNOWN_HOSTS" > "$scratch/known_hosts"
unset AUR_SSH_PRIVATE_KEY

export GIT_SSH_COMMAND="ssh -i $scratch/aur-key -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$scratch/known_hosts"
git clone ssh://aur@aur.archlinux.org/keepass-plugin-http-alan-null.git "$scratch/aur"
cd "$scratch/aur"
if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
    git symbolic-ref HEAD refs/heads/master
fi
# The AUR repository contains only the package recipe and generated metadata.
cp "$GITHUB_WORKSPACE/PKGBUILD" "$GITHUB_WORKSPACE/.SRCINFO" .
git add PKGBUILD .SRCINFO
if ! git diff --cached --quiet; then
    git -c user.name='data219' \
        -c user.email='data219@users.noreply.github.com' \
        commit -m "Update KeePassHTTP package"
    git push origin HEAD:master
fi
