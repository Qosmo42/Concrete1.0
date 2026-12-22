#!/bin/bash
set -eu
for session in "$@"; do
  for n in 1 2 3; do
    dir="$PWD/${RESULTS_DIR:-results}/$session"
    [[ -d "$dir/step$n" ]] || continue
    args=(docker run --rm --init --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit=120 --memory=1g --cpus=2 --read-only --tmpfs /tmp:rw,size=128m --user "$(id -u):$(id -g)" -w /work -e PYTHONDONTWRITEBYTECODE=1 -v "$dir/step$n:/work:ro")
    timeout 55 "${args[@]}" -v "$PWD/checks.py:/checks.py:ro" thor-agentbench:1 timeout -s KILL 50 python /checks.py "$n" >"$dir/check$n.log" 2>&1 || true
    timeout 55 "${args[@]}" thor-agentbench:1 timeout -s KILL 50 python -m unittest -v >"$dir/public$n.log" 2>&1 || true
    echo "$session step$n"
    for f in "$dir/check$n.log" "$dir/public$n.log"; do grep -E '^(Ran |OK|FAILED|ERROR:|FAIL:)' "$f" | tail -6; done
  done
done
for session in "$@"; do
  dir="$PWD/${RESULTS_DIR:-results}/$session"
  if [[ -d "$dir/step3" ]]; then
    timeout 30 docker run --rm --init --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit=120 --memory=1g --read-only --tmpfs /tmp:rw,size=128m --user "$(id -u):$(id -g)" -e PYTHONDONTWRITEBYTECODE=1 -w /work -v "$dir/step3:/work:ro" -v "$dir/step1:/previous:ro" -v "$PWD/review.py:/review.py:ro" thor-agentbench:1 timeout -s KILL 50 python /review.py >"$dir/probes.log" 2>&1 || true
    head -3 "$dir/probes.log"
  fi
done
for session in "$@"; do
  dir="$PWD/${RESULTS_DIR:-results}/$session"
  if [[ -d "$dir/step3" ]]; then
    timeout 30 docker run --rm --init --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit=120 --memory=1g --cpus=1 --read-only --tmpfs /tmp:rw,size=128m --user "$(id -u):$(id -g)" -e PYTHONDONTWRITEBYTECODE=1 -w /work -v "$dir/step3:/work:ro" -v "$PWD/scale.py:/scale.py:ro" thor-agentbench:1 timeout -s KILL 50 python /scale.py >"$dir/scale.json" || true
    cat "$dir/scale.json"
  fi
done
