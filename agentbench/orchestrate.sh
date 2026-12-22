#!/usr/bin/env bash
# Run one configuration against an already running server. Never manage host services.
set -euo pipefail
cd "$(dirname "$0")"
usage() {
  echo "usage: ./orchestrate.sh CONFIG polyglot [EXERCISE ...] | CONFIG visual-three|visual-ui|boxoffice" >&2
  exit 2
}
(( $# >= 2 )) || usage
config=$1 suite=$2
shift 2
agent=${config##*-}
case $agent in pi|claude) ;; *) usage ;; esac
case ${config%-*} in
  stock-dual) label=stock ;;
  stock-marlin) label=marlin ;;
  abl-dual|abl-nocache) label=abl ;;
  qwen) label=qwen ;;
  *) usage ;;
esac
[[ -x .venv/bin/python && -d suites/polyglot ]] || { echo 'Run ./setup.sh first' >&2; exit 1; }
export RESULTS_DIR=results
if [[ -n ${RUN_ID:-} ]]; then
  [[ $RUN_ID =~ ^[a-zA-Z0-9_-]+$ ]] || usage
  export RESULTS_DIR="results/$RUN_ID"
fi
failed=0
session() {
  local tag="$1/$config${2:+/$2}" path="suites/$1${2:+/$2}" limit=$3
  local dest="$RESULTS_DIR/$tag" log="logs/${RUN_ID:-default}/$tag.log"
  if [[ -f $dest/session.json || -f $dest/failed ]]; then echo "skip $tag"; return; fi
  if [[ -e $dest ]]; then echo "Move incomplete run $dest aside first" >&2; exit 1; fi
  mkdir -p "$(dirname "$log")"
  echo "run $tag"
  local start=$SECONDS
  if ! BENCH_SUITE="$path" BENCH_TAG="$tag" BENCH_TURN_TIMEOUT="$limit" \
       .venv/bin/python run.py "$label" "$agent" >"$log" 2>&1; then
    tail -6 "$log" >&2
    # Setup errors are not model failures. Stop instead of scoring the whole suite.
    [[ -s $dest/events.jsonl && -e $dest/before.json ]] || exit 1
    [[ -e $dest/failed ]] || echo "wall=$((SECONDS-start))" > "$dest/failed"
    failed=1
  fi
}
case $suite in
  polyglot)
    exercises=("$@")
    if (( $# == 0 )); then
      for dir in suites/polyglot/*; do exercises+=("${dir##*/}"); done
    fi
    for ex in "${exercises[@]}"; do
      [[ $ex =~ ^[a-z0-9-]+$ && -f suites/polyglot/$ex/meta.json ]] || usage
      session polyglot "$ex" 600
    done
    .venv/bin/python grade_polyglot.py "$RESULTS_DIR/polyglot/$config" "${exercises[@]}" ;;
  boxoffice)
    (( $# == 0 )) || usage
    session boxoffice "" 420
    ./grade.sh "boxoffice/$config" ;;
  visual-three|visual-ui)
    (( $# == 0 )) || usage
    session "$suite" "" 900
    if [[ -n ${CHROME:-} ]]; then
      node_modules/node/bin/node render_visual.mjs "${suite#visual-}" "$RESULTS_DIR/$suite/$config"
    fi ;;
  *) usage ;;
esac
.venv/bin/python summarize.py
exit "$failed"
