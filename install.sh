#!/usr/bin/env bash
# Install the Rules Ninja KIE skills for Claude Code by linking skills/* into a skills directory.
#
# Usage:
#   ./install.sh                     link the skills into ~/.claude/skills
#   ./install.sh --target DIR        link them into DIR instead (for a project: <project>/.claude/skills)
#   ./install.sh --uninstall         remove the links (and only the links) that this repository created
#   ./install.sh --help
#
# Safe to run again: existing links to this repository are refreshed, and anything else already in the target is
# left alone with a warning. The script also writes DIR/.kie-drools-skills-home, a one line file with the path of
# this repository, which the skills use to find scripts/scaffold.py and the templates.
set -eu

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
ACTION=install

while [ $# -gt 0 ]; do
  case "$1" in
    --target) [ $# -ge 2 ] || { echo "--target needs a directory" >&2; exit 2; }; TARGET="$2"; shift 2 ;;
    --uninstall) ACTION=uninstall; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

MARKER="$TARGET/.kie-drools-skills-home"

points_here() {
  # true when $1 is a symlink whose target lives in this repository's skills directory
  [ -L "$1" ] || return 1
  local dest; dest="$(cd "$1" 2>/dev/null && pwd -P)" || return 1
  case "$dest" in "$HERE"/skills/*) return 0 ;; *) return 1 ;; esac
}

if [ "$ACTION" = install ]; then
  mkdir -p "$TARGET"
  linked=0; skipped=0
  for skill in "$HERE"/skills/*/; do
    name="$(basename "$skill")"
    dest="$TARGET/$name"
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      if points_here "$dest"; then
        rm "$dest"
      else
        echo "skip  $name: $dest exists and is not a link to this repository"
        skipped=$((skipped + 1))
        continue
      fi
    fi
    ln -s "${skill%/}" "$dest"
    echo "link  $name -> ${skill%/}"
    linked=$((linked + 1))
  done
  printf '%s\n' "$HERE" > "$MARKER"
  echo "home  $MARKER"
  echo "Installed $linked skill(s) into $TARGET${skipped:+ ($skipped skipped)}. Start a new Claude Code session to pick them up."
else
  removed=0
  for skill in "$HERE"/skills/*/; do
    name="$(basename "$skill")"
    dest="$TARGET/$name"
    if points_here "$dest"; then
      rm "$dest"; echo "unlink $name"; removed=$((removed + 1))
    elif [ -e "$dest" ] || [ -L "$dest" ]; then
      echo "skip   $name: $dest is not a link to this repository"
    fi
  done
  if [ -f "$MARKER" ] && [ "$(cat "$MARKER")" = "$HERE" ]; then rm "$MARKER"; echo "removed $MARKER"; fi
  echo "Removed $removed skill link(s) from $TARGET."
fi
