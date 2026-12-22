"""Compare the same frozen 2048 x 4 residual subgraph before and after fusion."""

import argparse
import ctypes
import hashlib
import json
from pathlib import Path

import numpy as np
import tensorrt as trt
import torch


ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plugin", type=Path, default=ROOT / "build/stage5/libcan_plugins.so")
    parser.add_argument(
        "--engine", action="append", type=Path, help="Probe engine paths with unique parent directory names"
    )
    parser.add_argument("--output", type=Path, default=ROOT / "results/can-stage5/probe.json")
    parser.add_argument("--samples", type=Path, help="Save FP16 result samples for cross-process comparisons")
    args = parser.parse_args()
    engines = args.engine or [
        ROOT / "artifacts/can-stage5" / arm / "noise_pred_net.engine"
        for arm in ("probe-original", "probe-fused")
    ]
    arms = tuple(path.parent.name for path in engines)
    if len(set(arms)) != len(arms):
        parser.error("engine parent directory names must be unique")
    torch.manual_seed(510)
    ctypes.CDLL(str(args.plugin.resolve()), mode=ctypes.RTLD_GLOBAL)
    logger = trt.Logger(trt.Logger.WARNING)
    runtime = trt.Runtime(logger)
    stream = torch.cuda.Stream()
    plans, tensors, contexts, graphs, outputs = {}, {}, {}, {}, {}
    times = {arm: [] for arm in arms}
    with torch.cuda.stream(stream):
        for arm, path in zip(arms, engines):
            plans[arm] = engine = runtime.deserialize_cuda_engine(path.read_bytes())
            contexts[arm] = context = engine.create_execution_context()
            names = [engine.get_tensor_name(index) for index in range(engine.num_io_tensors)]
            if args.engine:
                names.sort()
            for name in names:
                shape = tuple(engine.get_tensor_shape(name))
                assert engine.get_tensor_dtype(name) == trt.float16
                if engine.get_tensor_mode(name) == trt.TensorIOMode.INPUT:
                    if name not in tensors:
                        tensors[name] = torch.randn(shape, device="cuda", dtype=torch.float16)
                    buf = tensors[name]
                else:
                    outputs[arm] = buf = torch.empty(shape, device="cuda", dtype=torch.float16)
                assert context.set_tensor_address(name, buf.data_ptr())
            for _ in range(8):
                assert context.execute_async_v3(stream.cuda_stream)
            stream.synchronize()
            graph = torch.cuda.CUDAGraph()
            with torch.cuda.graph(graph, stream=stream):
                assert context.execute_async_v3(stream.cuda_stream)
            graphs[arm] = graph
        for i in range(20):
            for arm in arms if i % 2 == 0 else arms[::-1]:
                begin = torch.cuda.Event(enable_timing=True)
                end = torch.cuda.Event(enable_timing=True)
                begin.record()
                for _ in range(100):
                    graphs[arm].replay()
                end.record()
                end.synchronize()
                times[arm].append(begin.elapsed_time(end) * 10)
        samples = {arm: [] for arm in arms}
        for _ in range(8):
            for tensor in tensors.values():
                tensor.normal_()
            for arm in arms:
                graphs[arm].replay()
            for arm in arms:
                samples[arm].append(outputs[arm].cpu().numpy())
    samples = {arm: np.stack(values) for arm, values in samples.items()}
    assert all(np.isfinite(values).all() for values in samples.values())
    stats = {arm: float(np.median(samples)) for arm, samples in times.items()}
    result = dict(
        input="matched random FP16 tensors, seed 510",
        shape=[1, 2048, 4],
        timings_us=times,
        median_gpu_us=stats,
        timing="CUDA events, alternating engine order, 100 graph replays/block",
        engine_sha256={
            arm: hashlib.sha256(path.read_bytes()).hexdigest() for arm, path in zip(arms, engines)
        },
        plugin_sha256=hashlib.sha256(args.plugin.read_bytes()).hexdigest(),
    )
    if len(arms) == 2:
        errors = np.abs(samples[arms[0]].astype(np.float32) - samples[arms[1]].astype(np.float32))
        result.update(
            error_max=float(errors.max()),
            error_p99=float(np.percentile(errors, 99)),
            paired_median_saving_us=float(np.median(np.subtract(times[arms[0]], times[arms[1]]))),
        )
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    if args.samples:
        np.savez(args.samples, **samples)
    print(json.dumps({k: v for k, v in result.items() if k != "timings_us"}))


if __name__ == "__main__":
    main()
