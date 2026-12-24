#!/usr/bin/env bash
# Double-click launcher for macOS (Finder opens .command files in the Terminal).
exec bash "$(dirname "$0")/iniciar-mac-linux.sh" "$@"
