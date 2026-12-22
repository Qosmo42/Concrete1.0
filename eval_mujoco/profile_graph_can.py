"""Collect Nsight CUDA/NVTX traces for paired graph modes and the Python TRT baseline."""

import argparse
import ctypes
from contextlib import contextmanager, ExitStack, nullcontext
from functools import wraps
from hashlib import sha256
import json
from pathlib import Path
import sys
from unittest.mock import patch

import h5py
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def profiling():
    cudart = ctypes.CDLL("libcudart.so.12")
    if cudart.cudaProfilerStart() != 0:
        raise RuntimeError("cudaProfilerStart failed")
    try:
        yield
    finally:
        if cudart.cudaProfilerStop() != 0:
            raise RuntimeError("cudaProfilerStop failed")


class Markers:
    def __init__(self):
        self.lib = ctypes.CDLL("libnvToolsExt.so.1")
        self.lib.nvtxRangePushA.argtypes = [ctypes.c_char_p]

    @contextmanager
    def range(self, label):
        self.lib.nvtxRangePushA(label.encode())
        try:
            yield
        finally:
            self.lib.nvtxRangePop()


def annotate(stack, markers, obj, method, name):
    original = getattr(obj, method)

    @wraps(original)
    def measured(*args, **kwargs):
        with markers.range(name):
            return original(*args, **kwargs)

    stack.enter_context(patch.object(obj, method, measured))


def profile(args):
    # The fixture conversion is shared with the engine numerical checks. It has
    # explicit camera channel ordering and runs before the measured range.
    sys.path.insert(0, str(ROOT / "python_export"))
    from validate_can import DdimRuntime, inputs_at

    artifacts = ROOT / "artifacts"
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as data:
        inputs = inputs_at(data, args.row)
        meta = json.loads((artifacts / "can-onnx/runtime_meta.json").read_text())
        scheduler = DdimRuntime(meta, data)

    # Initialize NVTX before cudaProfilerStart so the first annotation is visible.
    markers = Markers()
    with markers.range("setup"):
        pass
    module_hash = None
    with ExitStack() as stack:
        if args.mode == "python-trt":
            import torch
            from benchmark_trt_can import TrtCanPolicy
            from trt_backend import TrtBackend

            engines = stack.enter_context(TrtBackend(artifacts / "can-onnx/trt-fp16"))
            policy = TrtCanPolicy(engines, scheduler)
            obs = {k: torch.from_numpy(v).cuda() for k, v in inputs.items()}
            annotate(stack, markers, engines, "vision", "vision_encoder")
            annotate(stack, markers, engines, "unet", "noise_unet")
            annotate(stack, markers, scheduler, "update", "ddim_update")

            def predict():
                with torch.inference_mode():
                    actions = policy.predict_action(obs)["action"]
                    torch.cuda.synchronize()
                return actions

            def reseed():
                torch.manual_seed(args.seed)
        else:
            sys.path.insert(0, str(args.build_dir.resolve()))
            import can_native

            module_hash = sha256(Path(can_native.__file__).read_bytes()).hexdigest()
            plugin = getattr(args, "plugin_library", None)
            if plugin is not None:
                ctypes.CDLL(str(plugin.resolve()), mode=ctypes.RTLD_GLOBAL)
            rt = can_native.Runtime(
                str(artifacts / "can-stage2/vision_rgb.engine"),
                str(args.unet_engine or artifacts / "can-onnx/trt-fp16/noise_pred_net.engine"),
                str(artifacts / "can-stage2/runtime_meta.json"),
                True,
                cuda_graph=(args.mode == "graph-on"),
            )
            actions = np.empty((8, 7), np.float32)
            buffers = tuple(
                inputs[k]
                for k in (
                    "agentview_image",
                    "robot0_eye_in_hand_image",
                    "robot0_eef_pos",
                    "robot0_eef_quat",
                    "robot0_gripper_qpos",
                )
            )

            def predict():
                rt.predict_into(*buffers, actions)
                return actions

            def reseed():
                rt.reseed(args.seed)

        for _ in range(args.warmup):
            predict()
        reseed()
        with nullcontext() if getattr(args, "full_trace", False) else profiling():
            for _ in range(args.calls):
                with markers.range("predict_action"):
                    output = predict()
        if args.mode == "python-trt":
            output = output.cpu().numpy()
        elif "torch" in sys.modules or "polygraphy" in sys.modules:
            raise RuntimeError("Unexpected dependency in native target")
        if not np.isfinite(output).all():
            raise ValueError("Nonfinite stage-3 profiling output")
        print(
            json.dumps(
                dict(
                    mode=args.mode,
                    gpu_rng_seed=args.seed,
                    golden_row=args.row,
                    warmup_calls=args.warmup,
                    traced_calls=args.calls,
                    native_module_sha256=module_hash,
                    final_action_sha256=sha256(output.tobytes()).hexdigest(),
                )
            ),
            flush=True,
        )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--mode", choices=("python-trt", "graph-off", "graph-on"), required=True)
    cli.add_argument("--unet-engine", type=Path, help="Use this U-Net in the native Graph OFF/ON modes")
    cli.add_argument("--plugin-library", type=Path, help="Load this TensorRT plugin before deserialization")
    cli.add_argument(
        "--full-trace", action="store_true", help="Include initialization in a session-wide Nsight trace"
    )
    cli.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    cli.add_argument("--calls", type=int, default=5)
    cli.add_argument("--warmup", type=int, default=12)
    cli.add_argument("--seed", type=int, default=4300000)
    cli.add_argument("--row", type=int, default=43)
    options = cli.parse_args()
    if (options.unet_engine or options.plugin_library) and options.mode == "python-trt":
        cli.error("--unet-engine and --plugin-library apply to the native runtimes")
    if options.calls < 1 or options.warmup < 1:
        cli.error("expected positive calls and warmup")
    profile(options)
