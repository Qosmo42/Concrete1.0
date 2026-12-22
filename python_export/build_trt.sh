#!/usr/bin/env bash
# Build the two fixed-shape engines serially, with a separate builder process for each.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source "$root/toolchain/activate.sh"
precision=${1:?Usage: build_trt.sh fp32|fp16 [model-directory]}
model_dir=${2:-"$root/artifacts/can-onnx"}
precision_flags=()
case "$precision" in
    fp32) ;;
    fp16) precision_flags+=(--fp16) ;;
    *) echo "Unsupported precision: $precision" >&2; exit 2 ;;
esac
dest="$model_dir/trt-$precision"
if [[ -e "$dest" ]]; then
    echo "Destination already exists: $dest; select a new model directory to rebuild." >&2
    exit 1
fi
stage=$(mktemp -d "$model_dir/.trt-$precision-XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
for name in vision_encoder noise_pred_net; do
    cmd=(trtexec "--onnx=$model_dir/$name.onnx" "--saveEngine=$stage/$name.engine"
         --noTF32 "${precision_flags[@]}" --skipInference --maxAuxStreams=0
         --memPoolSize=workspace:256 --builderOptimizationLevel=2
         --profilingVerbosity=detailed "--exportLayerInfo=$stage/$name.layers.json")
    echo "Building $name ($precision)"
    log="$stage/$name.build.log"
    printf '%q ' "${cmd[@]}" > "$log"
    printf '\n' >> "$log"
    if ! "${cmd[@]}" >> "$log" 2>&1; then
        cp "$log" "$model_dir/$name.$precision.failed.log"
        tail -40 "$log" >&2
        exit 1
    fi
    test -s "$stage/$name.engine"
    test -s "$stage/$name.layers.json"
done
mv -T -- "$stage" "$dest"
echo "Saved engines and build traces in $dest"
