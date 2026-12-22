#!/usr/bin/env bash
# Build the default FP16 inference path from a local official Can PH checkpoint.
set -euo pipefail
cd "$(dirname "$0")/.."
source toolchain/activate.sh
if [[ ! -f data/can/official.ckpt ]]; then
    echo "Missing data/can/official.ckpt. Run bash scripts/fetch_can.sh first." >&2
    exit 1
fi
cmake -S . -B build/stage3 -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_CUDA_COMPILER="$CUDA_HOME/bin/nvcc" -DPython_EXECUTABLE="$(command -v python)" \
    -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCHITECTURES:-120}"
cmake --build build/stage3 --target can_native --parallel "${BUILD_JOBS:-2}"
if [[ ! -f data/can/ema_model.pt ]]; then
    python eval_mujoco/extract_can_ema.py
fi
python python_export/export_can.py
if [[ ! -s artifacts/can-onnx/trt-fp16/noise_pred_net.engine || ! -s artifacts/can-onnx/trt-fp16/vision_encoder.engine ]]; then
    bash python_export/build_trt.sh fp16
fi
if [[ ! -s artifacts/can-stage2/vision_rgb.engine || ! -s artifacts/can-stage2/runtime_meta.json ]]; then
    python python_export/build_rgb_stage2.py
fi
echo "Ready. Run env -u DISPLAY python eval_mujoco/run_native.py"
