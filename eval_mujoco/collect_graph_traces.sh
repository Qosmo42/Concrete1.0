#!/usr/bin/env bash
# Run with diffusion-sim activated, outside latency/closed-loop benchmarking.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source "$root/toolchain/activate.sh"
out=${1:-"$root/results/can-graph-ab/profile"}
mkdir -p "$out"
for mode in python-trt graph-off graph-on; do
    log="$out/$mode.log"
    nsys profile --capture-range=cudaProfilerApi --capture-range-end=stop --sample=none \
        --cpuctxsw=none --trace=cuda,nvtx --cuda-event-trace=false --cuda-graph-trace=node \
        --export=sqlite -o "$out/$mode" python "$root/eval_mujoco/profile_graph_can.py" --mode "$mode" > "$log" 2>&1
done
# Coarser control for launch overhead introduced by tracing 1,460 individual graph nodes.
nsys profile --capture-range=cudaProfilerApi --capture-range-end=stop --sample=none \
    --cpuctxsw=none --trace=cuda,nvtx --cuda-event-trace=false --cuda-graph-trace=graph \
    --export=sqlite -o "$out/graph-on-coarse" python "$root/eval_mujoco/profile_graph_can.py" \
    --mode graph-on > "$out/graph-on-coarse.log" 2>&1
