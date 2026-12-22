#!/usr/bin/env bash
# Usage: ./init.sh <workspace> [project-dir...|--all]
# Creates <workspace>/WORKSPACE_STANDARD.md if missing and AGENTS.md in each
# project dir (or every subfolder with --all) that does not have one yet.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ $# -ge 1 ] || { echo "usage: $0 <workspace> [project-dir...|--all]" >&2; exit 2; }
ws=$(cd "$1" && pwd)
shift

std="$ws/WORKSPACE_STANDARD.md"
if [ -e "$std" ]; then
  echo "kept: $std"
else
  cp "$here/assets/WORKSPACE_STANDARD.md" "$std"
  echo "created: $std"
fi

if [ $# -eq 0 ] || [ "$1" = "--all" ]; then
  set -- "$ws"/*/
  [ "$1" != "$ws/*/" ] || { echo "no subdirectories in $ws"; exit 0; }
fi

for d in "$@"; do
  d=${d%/}
  mem="$d/AGENTS.md"
  if [ -e "$mem" ]; then
    echo "kept: $mem"
    continue
  fi
  sed "s|<WORKSPACE>|$ws|; s|<Project name>|$(basename "$d")|; s|<path>|$d|" \
    "$here/assets/AGENTS.template.md" > "$mem"
  echo "created: $mem"
done
