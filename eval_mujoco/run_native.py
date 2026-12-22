"""Run one PickPlaceCan episode with locally built TensorRT engines and save a video."""

import argparse
import ctypes
import json
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory

import numpy as np

from benchmark_native_can import ROOT, SCOPE, check_modules, episode, latency, make_env


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=4300000)
    parser.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    parser.add_argument("--vision-engine", type=Path, default=ROOT / "artifacts/can-stage2/vision_rgb.engine")
    parser.add_argument("--runtime-meta", type=Path, default=ROOT / "artifacts/can-stage2/runtime_meta.json")
    parser.add_argument(
        "--unet-engine", type=Path, default=ROOT / "artifacts/can-onnx/trt-fp16/noise_pred_net.engine"
    )
    parser.add_argument("--plugin", type=Path, help="Load a trusted TensorRT plugin before deserialization")
    parser.add_argument("--no-graph", action="store_true", help="Submit the ten DDIM steps individually")
    parser.add_argument("--output-dir", type=Path, help="New directory (default: results/native-seed-<seed>)")
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error("--seed must be an unsigned 32-bit integer")
    out = args.output_dir or ROOT / "results" / f"native-seed-{args.seed}"
    if out.exists():
        parser.error(f"{out} exists. Choose a new --output-dir.")
    for path in (args.vision_engine, args.runtime_meta, args.unet_engine, args.plugin):
        if path is not None and not path.is_file():
            parser.error(f"Missing file {path}. See the build instructions in Readme.md.")
    if not any(args.build_dir.glob("can_native*.so")):
        parser.error(
            f"Build the can_native extension first or specify --build-dir (checked {args.build_dir})."
        )
    sys.path.insert(0, str(args.build_dir.resolve()))
    import can_native

    if args.plugin:
        ctypes.CDLL(str(args.plugin.resolve()), mode=ctypes.RTLD_GLOBAL)
    runtime = can_native.Runtime(
        str(args.vision_engine),
        str(args.unet_engine),
        str(args.runtime_meta),
        external_proprio=True,
        cuda_graph=not args.no_graph,
    )
    check_modules()
    random.seed(args.seed)
    np.random.seed(args.seed)
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        stage = Path(tmp) / "episode"
        stage.mkdir()
        env = make_env()
        try:
            result = episode(runtime, env, args.seed, stage, warmup=3, reference=None)
        finally:
            env.close()
        check_modules()
        with np.load(stage / "actions.npz", allow_pickle=False) as actions:
            stats = latency(actions["policy_ms"])
        unet = args.unet_engine.resolve()
        report = dict(
            **result,
            policy_latency=stats,
            scope=SCOPE,
            cuda_graph=not args.no_graph,
            unet_engine=str(unet.relative_to(ROOT)) if unet.is_relative_to(ROOT) else unet.name,
        )
        (stage / "result.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        stage.rename(out)
    print(f"Success: {result['success']}, mean policy latency: {stats['mean_ms']:.2f} ms")
    print(f"Saved rollout.mp4, actions.npz and result.json in {out}")


if __name__ == "__main__":
    main()
