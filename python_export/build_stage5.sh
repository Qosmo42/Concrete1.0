#!/usr/bin/env bash
# Build a probe or U-Net using the same TensorRT builder settings as stage 4.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source "$root/toolchain/activate.sh"
case "${1:-}" in arm1|arm2|arm3|arm4|probe-original|probe-fused) arm=$1 ;; *) exit 2 ;; esac
dir="$root/artifacts/can-stage5/$arm"
exec 9>"$root/artifacts/can-stage5/.builder.lock"
flock 9
test ! -e "$dir/noise_pred_net.engine"
args=(trtexec "--onnx=$dir/noise_pred_net.onnx" --stronglyTyped --maxAuxStreams=0
      --memPoolSize=workspace:256 --builderOptimizationLevel=2 --profilingVerbosity=detailed
      --skipInference "--saveEngine=$dir/noise_pred_net.tmp.engine" "--exportLayerInfo=$dir/layers.json")
if [[ $arm != probe-original && $arm != arm3 ]]; then
    args+=("--staticPlugins=$root/build/stage5/libcan_plugins.so")
fi
log=$(mktemp "$dir/build-XXXXXX.log")
printf '%q ' "${args[@]}" >"$log"
printf '\n' >>"$log"
echo "$log"
MALLOC_ARENA_MAX=2 /usr/bin/time -v "${args[@]}" >>"$log" 2>&1
mv "$dir/noise_pred_net.tmp.engine" "$dir/noise_pred_net.engine"
