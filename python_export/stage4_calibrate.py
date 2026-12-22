"""Collect weight-layer activation ranges from teacher-forced DDIM-10 calibration histories."""

import argparse
from collections import Counter
from contextlib import ExitStack
from hashlib import sha256
import json
from pathlib import Path
import sys
from time import perf_counter

import h5py
import numpy as np
import onnx
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))
from can_policy import load_policy


def fingerprint(path):
    with path.open("rb") as f:
        digest = sha256()
        for block in iter(lambda: f.read(4 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def extract(golden, out):
    with h5py.File(golden, "r") as h:
        seeds = h["index/seed"][:]
        ordered = list(dict.fromkeys(seeds.tolist()))
        if len(ordered) != 10 or any(np.sum(seeds == seed) != 40 for seed in ordered):
            raise ValueError("Expected ten Golden trajectories of forty rows each")
        fit = np.flatnonzero(np.isin(seeds, ordered[:8]))
        held = np.flatnonzero(np.isin(seeds, ordered[8:]))
        if not np.array_equal(fit, np.arange(320)) or not np.array_equal(held, np.arange(320, 400)):
            raise ValueError("Unexpected trajectory order in Golden archive")
        t = h["scheduler/timesteps"][:]
        if not np.array_equal(t, np.arange(90, -1, -10)):
            raise ValueError("Unexpected DDIM timestep schedule")
        stages = h["index/phase"][fit]
        phase_names = json.loads(h.attrs["manifest"])["phases"]
        coverage = np.zeros((4, len(t)), dtype=np.int64)
        for i in range(4):
            coverage[i] = np.count_nonzero(stages == i)
        if (coverage <= 0).any():
            raise ValueError("Missing calibration phase or timestep")
        # No observation, conditioning, action, or denoising tensor from held-out rows is read.
        chain = np.concatenate((h["inputs/x_T"][fit][:, None], h["outputs/prev_sample"][fit][:, :-1]), axis=1)
        data = dict(
            sample=chain.reshape(-1, 16, 10),
            timestep=np.tile(t, len(fit)),
            global_cond=np.repeat(h["outputs/global_cond"][fit], len(t), axis=0),
            eps=h["outputs/eps"][fit].reshape(-1, 16, 10),
            row=np.repeat(fit, len(t)),
            phase=np.repeat(stages, len(t)),
            seed=np.repeat(seeds[fit], len(t)),
            obs_step=np.repeat(h["index/step"][fit], len(t)),
        )
        split = dict(
            calibration_seeds=ordered[:8],
            holdout_seeds=ordered[8:],
            calibration_rows=fit.tolist(),
            holdout_rows=held.tolist(),
            timesteps=t.tolist(),
            examples=len(data["timestep"]),
            phase_by_timestep={name: coverage[i].tolist() for i, name in enumerate(phase_names)},
            sample_rule="At t=90 use inputs/x_T; at t=80..0 use previous outputs/prev_sample.",
            cond_source="outputs/global_cond PyTorch Golden (identical for all 10 steps of each row)",
            golden_sha256=fingerprint(golden),
        )
    np.savez(out / "unet_inputs.npz", **data)
    (out / "split.json").write_text(json.dumps(split, indent=2) + "\n")
    return data, split


class AbsoluteTail:
    """Exact global linear upper quantiles, retaining only the top 0.1% plus two scalars."""

    def __init__(self, examples):
        self.examples = examples
        self.expected = None
        self.values = None
        self.count = 0

    def add(self, batch):
        x = batch.detach().abs().flatten()
        if self.expected is None:
            self.expected = (batch.numel() // len(batch)) * self.examples
        k = int(np.ceil(self.expected / 1000)) + 2
        # Keep the true maximum and enough of the exact tail across all batches to compute q>=0.999.
        largest = torch.topk(x, min(len(x), k), sorted=False).values
        if self.values is not None:
            largest = torch.cat((self.values, largest))
        self.values = torch.topk(largest, min(len(largest), k), sorted=False).values
        self.count += len(x)

    def finish(self):
        if self.count != self.expected:
            raise ValueError(f"Incomplete activation statistics: {self.count}, expected {self.expected}")
        tail = np.sort(self.values.cpu().numpy().astype(np.float64))
        if not np.isfinite(tail).all():
            raise ValueError("Nonfinite activation")
        base = self.count - len(tail)
        stats = dict(scalar_count=self.count, max_abs=float(tail[-1]))
        for key, q in (("p999_abs", 0.999), ("p9999_abs", 0.9999), ("p99999_abs", 0.99999)):
            pos = q * (self.count - 1) - base
            threshold = float(np.interp(pos, np.arange(len(tail)), tail))
            stats[key] = threshold
            stats[key.replace("_abs", "_clipped")] = int(np.sum(tail > threshold))
        return stats


def calibrate(args):
    start = perf_counter()
    args.output.mkdir(exist_ok=True, parents=True)
    data, split = extract(args.golden, args.output)
    torch.set_num_threads(2)
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cudnn.benchmark = False
    graph = onnx.load(args.onnx, load_external_data=False).graph
    nodes = [n for n in graph.node if n.op_type in ("Conv", "Gemm", "ConvTranspose")]
    policy, _ = load_policy(args.checkpoint, device="cuda")
    unet = policy.model.eval()
    modules = dict(unet.named_modules())
    layers, tails = {}, {}
    expected_types = {
        "Gemm": torch.nn.Linear,
        "Conv": torch.nn.Conv1d,
        "ConvTranspose": torch.nn.ConvTranspose1d,
    }
    n = split["examples"]
    signed_diff = []
    with torch.inference_mode(), ExitStack() as stack:
        for node in nodes:
            weight = node.input[1]
            if not weight.startswith("unet.") or not weight.endswith(".weight"):
                raise ValueError(f"Unexpected initializer at {node.name}: {weight}")
            name = weight[len("unet.") : -len(".weight")]
            module = modules[name]
            if not isinstance(module, expected_types[node.op_type]) or node.name in layers:
                raise ValueError(f"Unexpected module {name} for {node.name}")
            layers[node.name] = dict(module=name, op=node.op_type, weight=weight, input=node.input[0])
            tail = AbsoluteTail(n)
            tails[node.name] = tail

            def hook(_module, inputs, stat=tail):
                stat.add(inputs[0])

            stack.enter_context(module.register_forward_pre_hook(hook))
        sample, ts, cond = [
            torch.from_numpy(data[key]).cuda() for key in ("sample", "timestep", "global_cond")
        ]
        for i in range(0, n, args.batch):
            j = min(i + args.batch, n)
            e = unet(sample[i:j], ts[i:j], global_cond=cond[i:j]).cpu().numpy()
            signed_diff.append(e - data["eps"][i:j])
            if i % (args.batch * 20) == 0:
                print(f"Calibration {j}/{n}", flush=True)
        for key, tail in tails.items():
            layers[key].update(tail.finish())
    error = np.abs(np.concatenate(signed_diff))
    if not np.isfinite(error).all() or error.max() > 1e-3:
        raise ValueError(f"Batch FP32 calibration replay disagrees with saved eps: {error.max()}")
    result = dict(
        format_version=1,
        onnx_sha256=fingerprint(args.onnx),
        ema_sha256=fingerprint(args.checkpoint),
        split=split,
        input_sha256=fingerprint(args.output / "unet_inputs.npz"),
        layer_counts=dict(Counter(n.op_type for n in nodes)),
        layers=layers,
        inference_dtype="float32 (TF32 disabled)",
        calibration_batch=args.batch,
        quantile_method="Exact global linear quantiles of all FP32 absolute input activation scalars. "
        "Top-k merge retained ceil(num_scalars/1000)+2; no random sampling/histogram. "
        "Values are clipping thresholds, not divisors; scale=threshold/127 or /448.",
        batched_eps_vs_golden_max_abs=float(error.max()),
        batched_eps_vs_golden_p99_abs=float(np.percentile(error, 99)),
        wall_seconds=perf_counter() - start,
    )
    temp = args.output / "ranges.tmp.json"
    temp.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    temp.replace(args.output / "ranges.json")
    print(f"Calibrated {len(layers)} layers over {n} calls in {result['wall_seconds']:.2f}s", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--golden", type=Path, default=ROOT / "calibration/can-ddim10/golden.h5")
    cli.add_argument("--onnx", type=Path, default=ROOT / "artifacts/can-onnx/noise_pred_net.onnx")
    cli.add_argument("--checkpoint", type=Path, default=ROOT / "data/can/ema_model.pt")
    cli.add_argument("--output", type=Path, default=ROOT / "artifacts/can-stage4/calibration")
    cli.add_argument("--batch", type=int, default=16)
    args = cli.parse_args()
    if args.batch <= 0:
        cli.error("Batch size must be positive")
    calibrate(args)
