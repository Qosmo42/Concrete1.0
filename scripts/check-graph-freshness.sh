#!/usr/bin/env bash
# check-graph-freshness.sh: has the code moved since graphify-out/graph.json was built?
#
# Read-only: never writes, never uses the network, never runs graphify. It lists the
# files changed after the graph was built, so Claude knows where to trust source over
# the graph.
#   git repo, graph committed and clean: changes since the commit that last touched it
#   git repo otherwise: tracked and untracked (not ignored) files newer than the graph
#   no git: files newer than the graph, skipping dependency and build folders
#
# Exit codes: 0 fresh, 10 stale, 11 no graph, 12 usage or runtime error.
# --hook (for a SessionStart hook): one line only when a graph exists, always exit 0.
set -u

usage() {
  cat <<'EOF'
usage: check-graph-freshness.sh [--graph PATH] [--json] [--list N] [--hook]

Reports whether a Graphify graph predates the files it describes.
  --graph PATH  graph file, relative to the project (default graphify-out/graph.json)
  --json        print one JSON object instead of a text line
  --list N      changed paths to name in the text line (default 5)
  --hook        SessionStart mode: silent without a graph, always exit 0
Project directory: $CLAUDE_PROJECT_DIR when set, else the current directory.
Exit codes: 0 fresh, 10 stale, 11 no graph, 12 error.
EOF
}

graph="graphify-out/graph.json"
json=0
list=5
hook=0
case " $* " in *" --hook "*) hook=1 ;; esac

fail() {
  printf 'check-graph-freshness: %s\n' "$1" >&2
  [ "$hook" -eq 1 ] && exit 0
  exit 12
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --graph) [ "$#" -ge 2 ] || fail "--graph needs a path"; graph=$2; shift 2 ;;
    --json) json=1; shift ;;
    --list)
      [ "$#" -ge 2 ] || fail "--list needs a number"
      case "$2" in '' | *[!0-9]*) fail "--list needs a number" ;; esac
      list=$2; shift 2 ;;
    --hook) shift ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; fail "unknown option: $1" ;;
  esac
done

cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || fail "cannot enter ${CLAUDE_PROJECT_DIR:-.}"

out_dir=$(dirname "$graph")
cli=false
command -v graphify >/dev/null 2>&1 && cli=true

json_str() { # enough escaping for file paths
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  s=${s//$'\t'/\\t}
  s=${s//$'\r'/\\r}
  printf '"%s"' "$s"
}

if [ ! -s "$graph" ]; then
  [ "$hook" -eq 1 ] && exit 0
  if [ "$json" -eq 1 ]; then
    printf '{"status":"none","graph":%s,"graphify_cli":%s}\n' "$(json_str "$graph")" "$cli"
  else
    hint=""
    [ "$cli" = true ] && hint=" | to build one offline: graphify extract . --code-only"
    printf 'graph: none | %s not found | use rg -n -w and line-range reads%s\n' "$graph" "$hint"
  fi
  exit 11
fi

mtime_of() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null; }
iso_time() { date -u -d "@$1" '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date -u -r "$1" '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || printf '%s' "$1"; }

keep_path() { # stdin: one path per line; drops the graph's own folder and noise files
  local p prefix=""
  [ "$out_dir" = "." ] || prefix="$out_dir/"
  while IFS= read -r p; do
    case "$p" in
      '' | "$graph" | *.log | *.lock | *-lock.json | *.lockb | .DS_Store | */.DS_Store) continue ;;
    esac
    if [ -n "$prefix" ]; then
      case "$p" in "$prefix"*) continue ;; esac
    fi
    printf '%s\n' "$p"
  done
}

newer_than_graph() { # $1=1 also skips build output folders (used when there is no git to ask)
  local prune=(-name .git -o -name node_modules -o -name .venv -o -name venv -o -name __pycache__
    -o -name .tox -o -name .next -o -name .cache -o -name .gradle -o -name .mypy_cache -o -name .pytest_cache)
  [ "$1" -eq 1 ] && prune+=(-o -name dist -o -name build -o -name target)
  find . \( "${prune[@]}" \) -prune -o -type f -newer "$graph" -print 2>/dev/null | sed 's|^\./||'
}

untracked_newer() { # untracked, not ignored, modified after $built
  local p t
  git ls-files -z --others --exclude-standard -- . 2>/dev/null | tr '\0' '\n' | while IFS= read -r p; do
    t=$(mtime_of "$p") || continue
    [ "${t:-0}" -gt "$built" ] && printf '%s\n' "$p"
  done
}

in_git=false
command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1 && in_git=true

method=mtime
commit=""
if [ "$in_git" = true ] && git ls-files --error-unmatch -- "$graph" >/dev/null 2>&1 &&
  git diff --quiet HEAD -- "$graph" >/dev/null 2>&1; then
  commit=$(git log -1 --format=%H -- "$graph" 2>/dev/null)
  [ -n "$commit" ] && method=commit
fi

# shortcut: paths containing newlines are split in two; fine for real repos
if [ "$method" = commit ]; then
  built=$(git log -1 --format=%ct "$commit" 2>/dev/null)
  [ -n "$built" ] || fail "cannot read the commit time of $graph"
  changed=$({
    git diff --relative --name-only -z "$commit" -- . 2>/dev/null | tr '\0' '\n'
    untracked_newer
  } | keep_path | LC_ALL=C sort -u)
elif [ "$in_git" = true ]; then
  built=$(mtime_of "$graph")
  [ -n "$built" ] || fail "cannot read the modification time of $graph"
  # shortcut: a deletion committed after the build is invisible here; graphify update . catches it
  changed=$({
    LC_ALL=C comm -12 <(newer_than_graph 0 | LC_ALL=C sort -u) \
      <(git ls-files -z --cached --others --exclude-standard -- . 2>/dev/null | tr '\0' '\n' | LC_ALL=C sort -u)
    git ls-files -z --deleted -- . 2>/dev/null | tr '\0' '\n'
    git diff --relative --name-only -z --diff-filter=D HEAD -- . 2>/dev/null | tr '\0' '\n'
  } | keep_path | LC_ALL=C sort -u)
else
  method="find"
  built=$(mtime_of "$graph")
  [ -n "$built" ] || fail "cannot read the modification time of $graph"
  changed=$(newer_than_graph 1 | keep_path | LC_ALL=C sort -u)
fi

count=0
[ -n "$changed" ] && count=$(printf '%s\n' "$changed" | wc -l | tr -d ' ')
when=$(iso_time "$built")
report=none
[ -f "$out_dir/GRAPH_REPORT.md" ] && report="$out_dir/GRAPH_REPORT.md"

if [ "$json" -eq 1 ] && [ "$hook" -eq 0 ]; then
  status=fresh
  [ "$count" -gt 0 ] && status=stale
  printf '{"status":"%s","graph":%s,"report":%s,"method":"%s","built_at":"%s","built_epoch":%s,"changed_count":%s,"changed":[' \
    "$status" "$(json_str "$graph")" "$([ "$report" = none ] && echo false || echo true)" "$method" "$when" "$built" "$count"
  n=0
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    [ "$n" -lt 200 ] || break
    [ "$n" -eq 0 ] || printf ','
    json_str "$p"
    n=$((n + 1))
  done <<EOF
$changed
EOF
  printf '],"truncated":%s,"graphify_cli":%s}\n' "$([ "$count" -gt 200 ] && echo true || echo false)" "$cli"
else
  tag=""
  [ "$hook" -eq 1 ] && tag="[shuba-tokens] "
  if [ "$count" -eq 0 ]; then
    printf '%sgraph: fresh | built %s (%s) | no files changed since | report: %s\n' "$tag" "$when" "$method" "$report"
  else
    names=""
    [ "$list" -gt 0 ] && names=$(printf '%s\n' "$changed" | head -n "$list" | paste -sd ',' - | sed 's/,/, /g')
    [ "$count" -gt "$list" ] && names="$names (+$((count - list)) more)"
    refresh="refresh: graphify update ."
    [ "$cli" = true ] || refresh="graphify not on PATH, so read source there"
    printf '%sgraph: STALE | built %s (%s) | %s changed since: %s | trust source over the graph for these; %s\n' \
      "$tag" "$when" "$method" "$count" "$names" "$refresh"
  fi
fi

[ "$hook" -eq 1 ] && exit 0
[ "$count" -eq 0 ] && exit 0
exit 10
