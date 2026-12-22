"""Rank isolated U-Net Q/DQ perturbations, using only the eight calibration seeds."""

import argparse
from contextlib import contextmanager
import csv
import hashlib
import json
from pathlib import Path
import sys
import time

import h5py
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))
from can_policy import load_policy

CAL = ROOT / "artifacts/can-stage4/calibration"
OUT = ROOT / "results/can-stage4-quant/sensitivity"
MAX_FALLBACKS = 6
FALLBACK_WEIGHT_FRACTION = 0.03


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for buf in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(buf)
    return digest.hexdigest()


def qdq(x, scale, fmt):
    # Match strong-typed FP16 scale binding and RNE casts in the explicit graph.
    z = x.float() / scale
    if fmt == "int8":
        z = z.round().clamp(-128, 127)
    else:
        z = z.clamp(-448, 448).to(torch.float8_e4m3fn).float()
    return (z * scale).half()


def quant_scale(maximum, fmt):
    return (maximum / (127 if fmt == "int8" else 448)).half().clamp_min(2**-24).float()


def load_samples(split):
    available = np.asarray(split["calibration_rows"])
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as h:
        seeds = h["index/seed"][available]
        phases = h["index/phase"][available]
        margin = np.abs(h["outputs/action"][available][:, :, 9]).min(axis=1)
        picked = []
        for seed in split["calibration_seeds"]:
            for phase in range(4):
                choices = np.flatnonzero((seeds == seed) & (phases == phase))
                picked += [
                    available[choices[len(choices) // 2]],
                    available[choices[np.argmin(margin[choices])]],
                ]
        rows = np.asarray(sorted(set(picked)))
        assert set(rows).issubset(available) and not set(rows) & set(split["holdout_rows"])
        data = {
            k: torch.from_numpy(h[key][rows]).cuda()
            for k, key in [
                ("x", "inputs/x_T"),
                ("cond", "outputs/global_cond"),
                ("actions", "outputs/action"),
            ]
        }
    return rows, data


def ddims(model, data, meta):
    eps_seq, action_batches = [], []
    for start in range(0, len(data["x"]), 16):
        x = data["x"][start : start + 16].clone()
        cond = data["cond"][start : start + 16].half()
        outputs = []
        for t, a, prev in zip(meta["timesteps"], meta["alpha_t"], meta["alpha_prev"]):
            eps = model(x.half(), torch.tensor([t], device=x.device), global_cond=cond).float()
            x0 = (x - np.float32(np.sqrt(1 - np.float32(a))) * eps) / np.float32(np.sqrt(np.float32(a)))
            x = (
                np.float32(np.sqrt(np.float32(prev))) * x0.clamp(-1, 1)
                + np.float32(np.sqrt(1 - np.float32(prev))) * eps
            )
            outputs.append(eps)
        eps_seq.append(torch.stack(outputs, dim=1))
        scale, offset = (
            torch.tensor(meta[key], device=x.device) for key in ("action_scale", "action_offset")
        )
        action_batches.append(((x - offset) / scale)[:, 1:9])
    return torch.cat(eps_seq), torch.cat(action_batches)


def summarize_eps_action(eps, action, ref_eps, ref_action):
    de = (eps - ref_eps).abs().cpu().numpy()
    da = (action - ref_action).abs().cpu().numpy()
    flips = ((action[:, :, 9] > 0) != (ref_action[:, :, 9] > 0)).sum().item()
    return dict(
        eps_rmse=float(np.sqrt(np.mean(de**2))),
        eps_p99=float(np.percentile(de, 99)),
        eps_max=float(de.max()),
        action_p99=float(np.percentile(da, 99)),
        action_max=float(da.max()),
        gripper_flips=int(flips),
    )


class Perturber:
    def __init__(self, model, layers, raw, fmt):
        self.modules = {name: model.get_submodule(info["module"]) for name, info in layers.items()}
        self.base = {name: module.weight for name, module in self.modules.items()}
        self.quant, self.scales = {}, {}
        for name, module in self.modules.items():
            info = layers[name]
            axis = 1 if info["op"] == "ConvTranspose" else 0
            weight = raw[name].to("cuda", dtype=torch.float32)
            reduce = tuple(j for j in range(weight.ndim) if j != axis)
            ws = quant_scale(weight.abs().amax(reduce, keepdim=True), fmt)
            self.quant[name] = torch.nn.Parameter(qdq(weight, ws, fmt), requires_grad=False)
            self.scales[name] = {
                k: quant_scale(torch.tensor(info[field], device=weight.device), fmt)
                for k, field in (("max", "max_abs"), ("p9999", "p9999_abs"))
            }
        self.fmt = fmt

    @contextmanager
    def with_layers(self, names, method):
        changed = []
        try:
            for name in names:
                m = self.modules[name]
                scale = self.scales[name][method]

                def hook(module, args, scale=scale):
                    return (qdq(args[0], scale, self.fmt), *args[1:])

                handle = m.register_forward_pre_hook(hook)
                changed.append((name, handle))
                m.weight = self.quant[name]
            yield
        finally:
            for name, handle in changed:
                handle.remove()
                self.modules[name].weight = self.base[name]


def preference(record):
    return (record["gripper_flips"], record["action_p99"], record["action_max"], record["eps_rmse"])


def write_plot(rows, output):
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt
    from matplotlib.patches import Patch

    ordered = sorted(rows, key=lambda r: r["eps_rmse"])
    fig, ax = plt.subplots(figsize=(10, 12), layout="constrained")
    ax.barh(
        [r["module"] for r in ordered],
        [r["eps_rmse"] for r in ordered],
        color=["#275c80" if r["protected"] else "#668f76" for r in ordered],
    )
    ax.legend(
        handles=[
            Patch(color="#275c80", label="Largest weights: required to stay 8-bit"),
            Patch(color="#668f76", label="Remaining layers"),
        ],
        loc="lower right",
    )
    ax.tick_params(axis="y", labelsize=7)
    ax.set_xlabel("Downstream epsilon RMSE vs matched FP16 simulation (10 DDIM calls)")
    ax.set_title(f"{rows[0]['format'].upper()} single-layer Q/DQ sensitivity", loc="left")
    fig.savefig(output, dpi=145)
    plt.close(fig)


def experiment(args):
    start = time.monotonic()
    ranges_path = CAL / "ranges.json"
    stat = json.loads(ranges_path.read_text())
    layers = stat["layers"]
    split = stat["split"]
    rows, data = load_samples(split)
    meta = json.loads((ROOT / "artifacts/can-stage2/runtime_meta.json").read_text())
    hpath = ROOT / "calibration/can-ddim10/golden.h5"
    with h5py.File(hpath) as h:
        gold_eps = torch.from_numpy(h["outputs/eps"][rows]).cuda()
    model = load_policy(ROOT / "data/can/ema_model.pt", device="cpu")[0].model.eval()
    raw = {name: model.get_submodule(info["module"]).weight.detach() for name, info in layers.items()}
    sizes = {name: w.numel() for name, w in raw.items()}
    protected_cutoff = sorted(sizes.values(), reverse=True)[7]
    guarded = {name for name, n in sizes.items() if n >= protected_cutoff}
    candidate_small = [k for k, n in sizes.items() if k not in guarded and n <= 0.015 * sum(sizes.values())]
    model.to(device="cuda", dtype=torch.float16)
    args.output.mkdir(parents=True, exist_ok=True)
    with torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16, cache_enabled=False):
        ref_eps, ref_action = ddims(model, data, meta)
        for fmt in args.formats:
            sim = Perturber(model, layers, raw, fmt)

            def run(names, method):
                with sim.with_layers(names, method):
                    e, a = ddims(model, data, meta)
                return e, a

            def score(names, method):
                e, a = run(names, method)
                return summarize_eps_action(e, a, gold_eps, data["actions"])

            full = {method: score(layers, method) for method in ("max", "p9999")}
            method = min(full, key=lambda m: preference(full[m]))
            scores = []
            for name, info in layers.items():
                e, a = run([name], method)
                row = dict(
                    node=name,
                    module=info["module"],
                    op=info["op"],
                    parameters=sizes[name],
                    protected=name in guarded,
                    format=fmt,
                    calibration=method,
                    **summarize_eps_action(e, a, ref_eps, ref_action),
                )
                scores.append(row)
                print(fmt, len(scores), info["module"], row["eps_rmse"], flush=True)
            scores.sort(key=lambda s: (-s["gripper_flips"], -s["eps_rmse"], -s["action_max"]))
            for rank, s in enumerate(scores, 1):
                s["rank"] = rank
            with (args.output / f"{fmt}_ranking.csv").open("w", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=scores[0].keys())
                writer.writeheader()
                writer.writerows(scores)
            write_plot(scores, args.output / f"{fmt}_sensitivity.png")

            # Score increasing prefixes of the sensitivity ranking under a fixed memory budget.
            mixed = []
            fallback = []
            for r in scores:
                name = r["node"]
                if name not in candidate_small or (
                    sum(sizes[n] for n in fallback) + sizes[name]
                ) > FALLBACK_WEIGHT_FRACTION * sum(sizes.values()):
                    continue
                fallback.append(name)
                metrics = score([k for k in layers if k not in fallback], method)
                mixed.append(dict(fallback_nodes=fallback.copy(), **metrics))
                if len(fallback) >= MAX_FALLBACKS:
                    break
            chosen = min(mixed, key=preference)
            selection = dict(
                format=fmt,
                calibration=method,
                fallback_nodes=chosen["fallback_nodes"],
                fallback_weight_fraction=sum(sizes[n] for n in chosen["fallback_nodes"])
                / sum(sizes.values()),
                protected_weight_nodes=sorted(guarded),
                full_candidates=full,
                mixed_candidates=mixed,
                simulated_reference_fp16_vs_golden=summarize_eps_action(
                    ref_eps, ref_action, gold_eps, data["actions"]
                ),
                selected_metrics=chosen,
                scan_samples=rows.tolist(),
                calibration_seeds=split["calibration_seeds"],
                aggregate="rows are unique calibration-only union of median time index and smallest absolute reference gripper command in each (seed,phase); all ten steps propagated with fixed x_T and Golden FP32 conditioning; per-layer deviations vs PyTorch FP16 reference; full/mixed selection vs PyTorch FP32 Golden",
                method="CUDA FP16 PyTorch single-layer fake weight+input Q/DQ, per-output-channel weights and per-tensor activation scales; proxy not TensorRT kernel or latency; policy output represented as 8 denormalized 10-D commands",
                criterion="Rank single layers by gripper flips, eps RMSE, action max; choose whole-model threshold and mixed fallback by flips, action P99/max, eps RMSE. Protect largest 8 layers including ties, individual eligible layers <=1.5% and total <=3% of scanned weight elements; at most 6 fallback nodes.",
                range_sha256=file_hash(ranges_path),
                elapsed_seconds=time.monotonic() - start,
            )
            path = args.output / ("selection.json" if fmt == "int8" else "fp8_selection.json")
            path.write_text(json.dumps(selection, indent=2, allow_nan=False) + "\n")
            print("LOCKED", fmt, method, chosen["fallback_nodes"], flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--formats", choices=["int8", "fp8"], nargs="+", default=["int8", "fp8"])
    p.add_argument("--output", type=Path, default=OUT)
    args = p.parse_args()
    torch.set_num_threads(1)
    experiment(args)
