#!/usr/bin/env bash
# Publish this repository to GitHub and attach the ISO as a release.
# Prerequisites: GitHub CLI (https://cli.github.com) logged in with `gh auth login`,
#                scrub.iso and scrub.iso.sha256 next to this script (download from the chat / build with build-iso.sh).
# Usage: ./publish.sh [repo-name] [--private]        (default: scrub-secure-erase, public)
set -euo pipefail
cd "$(dirname "$0")"
NAME="${1:-scrub-secure-erase}"; VIS="--public"; [ "${2:-}" = "--private" ] && VIS="--private"
TAG="v1.0.0"
command -v gh >/dev/null || { echo "install the GitHub CLI: https://cli.github.com"; exit 1; }
gh auth status >/dev/null || { echo "run: gh auth login"; exit 1; }
[ -f scrub.iso ] && [ -f scrub.iso.sha256 ] || { echo "put scrub.iso and scrub.iso.sha256 in this folder first"; exit 1; }
sha256sum -c scrub.iso.sha256
[ -d .git ] || git init -q -b main
git add -A && git commit -q -m "Scrub $TAG" || true
gh repo create "$NAME" $VIS --source=. --remote=origin --push \
  --description "Bootable USB tool: secure-erase SSD/NVMe drives (NIST 800-88, PCI DSS, IEEE 2883) and generate PDF sanitization reports"
gh release create "$TAG" scrub.iso scrub.iso.sha256 --title "Scrub $TAG" --notes-file RELEASE_NOTES.md
echo "Published: $(gh repo view --json url -q .url)/releases/tag/$TAG"
