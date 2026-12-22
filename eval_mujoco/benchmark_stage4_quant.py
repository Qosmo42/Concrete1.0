"""Measure a frozen stage-4 U-Net with the original stage-3 native Can runtime."""

import argparse
import csv
import fcntl
import importlib
import json
import os
from pathlib import Path
import random
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from typing import Any, cast

from benchmark_native_can import (
    BASE,
    ROOT,
    SCOPE,
    SEEDS,
    check_modules,
    episode,
    file_hash,
    make_env,
    summarize,
)
import numpy as np


RESULTS = ROOT / "results/can-stage4-quant"
REFERENCE = ROOT / "results/can-graph-ab/closedloop"


def save_json(path, data):
    with TemporaryDirectory(dir=path.parent) as tmp:
        stage = Path(tmp) / path.name
        stage.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
        stage.replace(path)


def model_and_manifest(engine, variant):
    build = ROOT / "build/stage3"
    sys.path.insert(0, str(build))
    can_native = importlib.import_module("can_native")
    if not can_native.__file__ or Path(can_native.__file__).resolve().parent != build.resolve():
        raise RuntimeError("Loaded an unexpected Stage 3 native extension")
    reference = json.loads((REFERENCE / "run.json").read_text())
    vision = ROOT / "artifacts/can-stage2/vision_rgb.engine"
    meta = ROOT / "artifacts/can-stage2/runtime_meta.json"
    files = dict(
        vision_sha256=file_hash(vision),
        unet_sha256=file_hash(engine),
        meta_sha256=file_hash(meta),
        runtime_sha256=file_hash(Path(can_native.__file__)),
    )
    for k in ("vision_sha256", "meta_sha256", "runtime_sha256"):
        if files[k] != reference[k]:
            raise ValueError(f"The locked stage-3 artifact changed: {k}")
    if variant == "fp16" and files["unet_sha256"] != reference["unet_sha256"]:
        raise ValueError("Expected the stage-3 reference U-Net")
    manifest_path = ROOT / "artifacts/can-stage4/calibration/split.json"
    partition = json.loads(manifest_path.read_text())
    seen, held = partition["calibration_seeds"], partition["holdout_seeds"]
    if len(seen) != 8 or len(held) != 2 or len(set(seen + held)) != 10 or not set(seen + held) <= set(SEEDS):
        raise ValueError("Unexpected calibration seed split")
    split_hash = file_hash(manifest_path)
    frozen = json.loads((ROOT / "artifacts/can-stage4/selection_freeze.json").read_text())
    if frozen.get("split_sha256", split_hash) != split_hash:
        raise ValueError("Calibration split changed after candidate selection")
    selected = {row["variant"]: row["engine_sha256"] for row in frozen["training_candidates"]}
    if variant != "fp16" and selected.get(variant) != files["unet_sha256"]:
        raise ValueError("Engine differs from the calibration-only frozen candidate")
    offline_path = RESULTS / variant / "offline.json"
    offline = json.loads(offline_path.read_text())
    if (
        offline["variant"] != variant
        or offline["sample_ids"] != list(range(400))
        or offline["failed_rows"]
        or offline["runtime_sha256"] != files["runtime_sha256"]
        or offline["input_sha256"][str(manifest_path.relative_to(ROOT))] != split_hash
        or offline["input_sha256"][str(engine.relative_to(ROOT))] != files["unet_sha256"]
    ):
        raise ValueError(f"Expected a finite completed 400-row offline result for {variant}")
    manifest = dict(
        **files,
        variant=variant,
        engine=str(engine.resolve()),
        engine_bytes=engine.stat().st_size,
        seen_seeds=seen,
        offline_holdout_seeds=held,
        split_sha256=split_hash,
        cuda_graph=True,
        external_proprio=True,
        backend="native TensorRT",
        scope=SCOPE,
        reference_run="results/can-graph-ab/closedloop/run.json",
        measurement="One process with only the graph-ON instance. Sample process VRAM with sample_vram.py.",
    )
    return can_native, (vision, engine, meta), manifest


def add_strata(out, manifest):
    summary_path = out / "summary.json"
    stats = json.loads(summary_path.read_text())
    seen = set(manifest["seen_seeds"])
    counts: dict[str, dict[str, Any]] = {
        group: dict(
            episodes=0,
            success_count=0,
            final_success_count=0,
            failed_seeds=[],
            stage3_success_count=0,
            new_failures_vs_stage3=[],
            recovered_vs_stage3=[],
        )
        for group in ("seen", "unseen")
    }
    with (out / "seeds.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    reset_retries = {}
    for row in rows:
        seed = int(row["seed"])
        first = json.loads((out / f"seed-{seed}/result.json").read_text())
        ref = json.loads((REFERENCE / f"seed-{seed}/on/result.json").read_text())
        group = "seen" if seed in seen else "unseen"
        attempt = first.get("matched_reset_attempt", 1)
        if attempt > 1:
            reset_retries[str(seed)] = attempt - 1
        row.update(
            calibration_group=group,
            matched_reset_attempt=attempt,
            stage3_fp16_success=ref["success"],
            stage3_fp16_first_success_step=ref["first_success_step"],
        )
        metrics = counts[group]
        metrics["episodes"] += 1
        metrics["success_count"] += int(first["success"])
        metrics["final_success_count"] += int(first["final_success"])
        metrics["stage3_success_count"] += int(ref["success"])
        if not first["success"]:
            metrics["failed_seeds"].append(seed)
            if ref["success"]:
                metrics["new_failures_vs_stage3"].append(seed)
        elif not ref["success"]:
            metrics["recovered_vs_stage3"].append(seed)
    for name, m in counts.items():
        if m["episodes"] != (8 if name == "seen" else 42):
            raise ValueError("Incomplete seen/unseen split")
        m["success_rate"] = m["success_count"] / m["episodes"]
    with TemporaryDirectory(dir=out) as tmp:
        staged = Path(tmp) / "seeds.csv"
        with staged.open("w", newline="") as f:
            writer = csv.DictWriter(f, list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        staged.replace(out / "seeds.csv")
    stats["seen_vs_unseen"] = counts
    stats["reset_retry_counts_before_first_prediction"] = reset_retries
    save_json(summary_path, stats)


def sweep(out, stage3, files, manifest):
    record = out / "run.json"
    if record.exists() and json.loads(record.read_text()) != manifest:
        raise RuntimeError(f"Artifacts or split differ from {record}")
    save_json(record, manifest)
    if not all((out / f"seed-{seed}" / "result.json").is_file() for seed in SEEDS):
        runtime = stage3.Runtime(*(str(f) for f in files), external_proprio=True, cuda_graph=True)
        check_modules()
        warmup = 3
        for seed in SEEDS:
            dest = out / f"seed-{seed}"
            if dest.exists():
                continue
            reference = json.loads((BASE / dest.name / "result.json").read_text())
            for attempt in range(1, 6):
                random.seed(seed)
                np.random.seed(seed)
                env = make_env()
                try:
                    with TemporaryDirectory(dir=out, prefix=".episode-") as tmp:
                        staged = Path(tmp) / "result"
                        staged.mkdir()
                        r = episode(runtime, env, seed, staged, warmup, reference)
                        r.update(
                            {
                                k: manifest[k]
                                for k in ("vision_sha256", "unet_sha256", "meta_sha256", "runtime_sha256")
                            }
                        )
                        r.update(
                            variant=manifest["variant"],
                            cuda_graph=True,
                            external_proprio=True,
                            matched_reset_attempt=attempt,
                        )
                        (staged / "result.json").write_text(json.dumps(r, indent=2) + "\n")
                        staged.rename(dest)
                    break
                except ValueError as err:
                    # The original evaluator checks both hashes before its first
                    # prediction. Only retry a mismatched reset; never a task failure.
                    if (
                        str(err)
                        != f"Initial state or five observations differ from the audited baseline for {seed}"
                        or attempt == 5
                    ):
                        raise
                    print(
                        f"Retrying reset at seed {seed}, attempt {attempt + 1} before inference", flush=True
                    )
                finally:
                    env.close()
            else:
                raise RuntimeError(f"No matched reset for {seed}")
            warmup = 0
            print(
                f"{manifest['variant']} {seed}: first_success={r['first_success_step']}, final={r['final_success']}",
                flush=True,
            )
        del runtime
    check_modules()
    summarize(out, SEEDS, manifest)
    add_strata(out, manifest)


def paired(out, engine, variant):
    import benchmark_graph_can as graph

    try:
        graph.run(out, ROOT / "build/stage3", unet_engine=engine, precision=variant, max_reset_attempts=5)
    except SystemExit as err:
        # The stage-3 runner preserves completed performance data when independently
        # rendered action streams drift. Only that known diagnostic is handled here.
        if str(err) != "One or more closed-loop trajectories differed; see seeds.csv":
            raise
        print(str(err), file=sys.stderr)
    raw = json.loads((out / "summary.json").read_text())
    base = json.loads((REFERENCE / "summary.json").read_text())
    # Compare both switches on the same frames and noise, independent of any
    # rendering differences between separately reset simulator trajectories.
    can_native = importlib.import_module("can_native")
    import h5py
    from validate_native_can import inputs_at

    vision = ROOT / "artifacts/can-stage2/vision_rgb.engine"
    meta = ROOT / "artifacts/can-stage2/runtime_meta.json"
    outputs = np.empty((2, 400, 8, 7), dtype=np.float32)
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as golden:
        noise = cast(h5py.Dataset, golden["inputs/x_T"])
        for arm, mode in enumerate((False, True)):
            runtime = can_native.Runtime(str(vision), str(engine), str(meta), True, mode)
            for row in range(400):
                obs = inputs_at(golden, row)
                runtime.predict_into(*obs.values(), outputs[arm, row], noise[row][None])
            del runtime
    same = bool(np.isfinite(outputs).all() and np.array_equal(outputs[0].view("u4"), outputs[1].view("u4")))

    def latency_blocks(directory, mode):
        values = []
        for seed in SEEDS:
            with np.load(directory / f"seed-{seed}" / mode / "actions.npz") as traces:
                values.append(traces["policy_ms"])
        return np.asarray(values)

    # Resample whole seed pairs within run-order strata. Using matching seed
    # indices across both experiments preserves each method's measured pairing.
    blocks = [latency_blocks(d, m) for d in (out, REFERENCE) for m in ("off", "on")]
    rng = np.random.default_rng(20261207)

    def relative_delta(selected):
        qoff, qon, foff, fon = (a[selected].mean() for a in blocks)
        return 100 * (fon / foff - qon / qoff)

    delta = relative_delta(np.arange(len(SEEDS)))
    ci = []
    for _ in range(2000):
        pick = np.r_[rng.choice(np.arange(0, 50, 2), 25), rng.choice(np.arange(1, 50, 2), 25)]
        ci.append(relative_delta(pick))
    save_json(
        out / "graph-comparison.json",
        dict(
            variant=variant,
            modes=raw["modes"],
            paired_trajectory_identical=raw["paired_trajectory_identical"],
            paired_seed_bootstrap_ci95=raw["paired_seed_bootstrap_ci95"],
            unet_sha256=raw["unet_sha256"],
            base_fp16_speedup=base["mean_speedup"],
            measured_speedup=raw["mean_speedup"],
            speedup_ratio_vs_fp16=raw["mean_speedup"] / base["mean_speedup"],
            relative_mean_saving_pct=100 * (1 - 1 / raw["mean_speedup"]),
            stage3_fp16_relative_mean_saving_pct=100 * (1 - 1 / base["mean_speedup"]),
            relative_saving_difference_pp=delta,
            paired_seed_ci95_pp=np.percentile(ci, [2.5, 97.5]).tolist(),
            contrast_scope="Matched seeds and original run order; the FP16 and 8-bit experiments ran in separate sessions.",
            fixed_input_samples=400,
            fixed_input_bitwise_equal=same,
            fixed_input_max_abs=float(np.max(np.abs(outputs[0] - outputs[1]))),
        ),
    )
    if not same:
        raise SystemExit("Graph OFF/ON outputs differ on fixed inputs")


def profile(out, engine, manifest):
    from analyze_graph_traces import get_events, one_call, timeline
    from statistics import median

    reports = {}
    snapshots = {}
    for mode in ("graph-off", "graph-on"):
        prefix = out / mode
        command = [
            "nsys",
            "profile",
            "--capture-range=cudaProfilerApi",
            "--capture-range-end=stop",
            "--sample=none",
            "--cpuctxsw=none",
            "--trace=cuda,nvtx",
            "--cuda-event-trace=false",
            "--cuda-graph-trace=node",
            "--export=sqlite",
            "-o",
            str(prefix),
            sys.executable,
            str(ROOT / "eval_mujoco/profile_graph_can.py"),
            "--mode",
            mode,
            "--unet-engine",
            str(engine),
        ]
        with prefix.with_suffix(".log").open("w") as log:
            subprocess.run(command, check=True, stdout=log, stderr=subprocess.STDOUT)
        nvtx, api, kernels, copies = get_events(prefix.with_suffix(".sqlite"))
        calls = [one_call(mode, r, nvtx, api, kernels, copies) for r in nvtx if r[3] == "predict_action"]
        if len(calls) != 5:
            raise ValueError(f"Incomplete {mode} trace")
        measurements = [c[0] for c in calls]
        reports[mode] = {
            key: median(c[key] for c in measurements)
            for key, v in measurements[0].items()
            if isinstance(v, (float, int))
        }
        snapshots[mode] = calls[0][1]
    timeline(out, snapshots)
    save_json(
        out / "summary.json", dict(**manifest, median_of_five_traces=reports, measured_without_simulator=True)
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--variant", required=True)
    parser.add_argument("--unet", type=Path)
    parser.add_argument("--mode", choices=("closedloop", "graph-ab", "profile"), default="closedloop")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9_][\w.-]*", args.variant):
        parser.error("Invalid variant directory name")
    engine = (
        args.unet
        or (
            ROOT / "artifacts/can-onnx/trt-fp16/noise_pred_net.engine"
            if args.variant == "fp16"
            else ROOT / f"artifacts/can-stage4/{args.variant}/noise_pred_net.engine"
        )
    ).resolve()
    native, files, manifest = model_and_manifest(engine, args.variant)
    out = RESULTS / args.variant / args.mode
    out.mkdir(exist_ok=True, parents=True)
    lock = os.open(out, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.mode == "closedloop":
            sweep(out, native, files, manifest)
        elif args.mode == "graph-ab":
            paired(out, engine, args.variant)
        else:
            profile(out, engine, manifest)
    finally:
        os.close(lock)


if __name__ == "__main__":
    main()
