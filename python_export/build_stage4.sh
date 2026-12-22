#!/usr/bin/env bash
# Build only one quantized graph at a time; --stronglyTyped derives precisions from ONNX.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source "$root/toolchain/activate.sh"
dir=$(realpath "${1:?provide the variant directory}")
exec 9>"$root/artifacts/can-stage4/.builder.lock"
flock 9
if test -e "$dir/noise_pred_net.engine"; then echo "Existing engine: $dir"; exit 1; fi
args=(trtexec "--onnx=$dir/noise_pred_net.onnx" --stronglyTyped --maxAuxStreams=0 --memPoolSize=workspace:256
      --builderOptimizationLevel=2 --profilingVerbosity=detailed --skipInference
      "--saveEngine=$dir/noise_pred_net.tmp.engine" "--exportLayerInfo=$dir/layers.json")
log=$(mktemp "$dir/build-XXXXXX.log")
printf '%q ' "${args[@]}" >"$log"
printf '\n' >>"$log"
MALLOC_ARENA_MAX=2 /usr/bin/time -v "${args[@]}" >>"$log" 2>&1
mv "$dir/noise_pred_net.tmp.engine" "$dir/noise_pred_net.engine"
echo "Built $dir/noise_pred_net.engine, log $log"
