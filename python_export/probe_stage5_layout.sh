#!/usr/bin/env bash
# Compare independent and forced input layouts on the frozen representative probe.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source "$root/toolchain/activate.sh"
python_bin=${PYTHON:-python}
frozen="$root/artifacts/can-stage5/probe-fused"
scratch="$root/artifacts/can-stage5-layout"
results="$root/results/can-stage5/layout-diagnostic"
official="$root/build/stage5/libcan_plugins.so"
diagnostic="$root/build/stage5-layout/libcan_plugins.so"
mkdir -p "$scratch" "$results"
exec 9>"$root/artifacts/can-stage5/.builder.lock"
flock 9

sha256sum "$frozen"/noise_pred_net.{onnx,data,engine} "$official" "$diagnostic" >"$results/fingerprints.sha256"
build_probe() {
    local policy=$1
    local dir="$scratch/$policy"
    mkdir -p "$dir"
    local args=(trtexec "--onnx=$frozen/noise_pred_net.onnx" --stronglyTyped --maxAuxStreams=0
                --memPoolSize=workspace:256 --builderOptimizationLevel=2 --profilingVerbosity=detailed
                --skipInference "--saveEngine=$dir/noise_pred_net.tmp.engine"
                "--exportLayerInfo=$results/$policy.layers.json" "--staticPlugins=$diagnostic")
    printf '%q ' "${args[@]}" >"$results/$policy.build.log"
    printf '\n' >>"$results/$policy.build.log"
    CAN_GN_LAYOUT_POLICY="$policy" MALLOC_ARENA_MAX=2 /usr/bin/time -v "${args[@]}" >>"$results/$policy.build.log" 2>&1
    mv "$dir/noise_pred_net.tmp.engine" "$dir/noise_pred_net.engine"
}
build_probe mixed
build_probe input-hwc8
sha256sum "$scratch"/{mixed,input-hwc8}/noise_pred_net.engine >>"$results/fingerprints.sha256"

probe="$root/eval_mujoco/probe_stage5.py"
"$python_bin" "$probe" --plugin "$official" --engine "$frozen/noise_pred_net.engine" \
    --output "$results/official.json" --samples "$results/official.npz" >"$results/official.runtime.log" 2>&1
CAN_GN_LAYOUT_TRACE=1 "$python_bin" "$probe" --plugin "$diagnostic" \
    --engine "$scratch/mixed/noise_pred_net.engine" --engine "$scratch/input-hwc8/noise_pred_net.engine" \
    --output "$results/diagnostic.json" --samples "$results/diagnostic.npz" >"$results/diagnostic.runtime.log" 2>&1

"$python_bin" - "$results" "$frozen/layers.json" <<'PY'
import json
import sys
from pathlib import Path

import numpy as np

directory = Path(sys.argv[1])
official = json.loads((directory / "official.json").read_text())
diagnostic = json.loads((directory / "diagnostic.json").read_text())
with np.load(directory / "official.npz") as before, np.load(directory / "diagnostic.npz") as after:
    expected = before["probe-fused"].astype(np.float32)
    comparisons = {}
    for policy in after.files:
        errors = np.abs(expected - after[policy].astype(np.float32))
        comparisons[policy] = dict(
            error_max=float(errors.max()),
            error_p99=float(np.percentile(errors, 99)),
            bitwise_equal=bool(np.array_equal(before["probe-fused"].view(np.uint16), after[policy].view(np.uint16))),
        )
def reformats(path):
    layers = json.loads(path.read_text())["Layers"]
    return dict(top_level=sum(layer["LayerType"] == "Reformat" for layer in layers),
                trt_transpose_kernels=sum(layer["Name"].startswith("__myl_Tran") for layer in layers))


result = dict(
    engine_reformats={"official": reformats(Path(sys.argv[2])),
                      **{policy: reformats(directory / f"{policy}.layers.json") for policy in comparisons}},
    official_median_gpu_us=official["median_gpu_us"]["probe-fused"],
    diagnostic_median_gpu_us=diagnostic["median_gpu_us"],
    comparisons=comparisons,
    cross_process_timing=True,
)
(directory / "comparison.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps(result))
PY
sha256sum --check "$results/fingerprints.sha256" >"$results/fingerprints.check.log"
