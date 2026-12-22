"""Paired, counterbalanced Can closed-loop measurements for the native graph switch."""

import argparse
import csv
import fcntl
import json
import os
from pathlib import Path
import random
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

import imageio_ffmpeg
import numpy as np

from benchmark_native_can import (
    BASE,
    CHUNK,
    ROOT,
    SCOPE,
    SEEDS,
    STEPS,
    check_modules,
    episode,
    file_hash,
    latency,
    make_env,
)

MODES = ("off", "on")
TRACE_KEYS = ("env_actions", "rewards", "task_success")
TIMING = "policy_ms"


def percentiles(values):
    out = latency(values)
    out["p50_ms"] = float(np.median(values))
    out["p99_minus_p50_ms"] = out["p99_ms"] - out["p50_ms"]
    return out


def paired_interval(times, repetitions=2000):
    """Resample seed pairs within each run-order stratum; keep 50 consecutive actions together."""
    rng = np.random.default_rng(20261207)
    blocks = {mode: np.stack(times[mode]) for mode in MODES}
    groups = [np.arange(start, len(SEEDS), 2) for start in range(2)]
    differences = []
    for _ in range(repetitions):
        indices = np.concatenate([rng.choice(group, size=len(group), replace=True) for group in groups])
        off, on = (blocks[mode][indices].ravel() for mode in MODES)
        dif = [off.mean() - on.mean()]
        qdiff = np.percentile(off, [50, 95, 99]) - np.percentile(on, [50, 95, 99])
        differences.append([*dif, qdiff[1], qdiff[2], qdiff[2] - qdiff[0]])
    bounds = np.percentile(differences, [2.5, 97.5], axis=0)
    return {
        k: bounds[:, i].tolist() for i, k in enumerate(("mean_ms", "p95_ms", "p99_ms", "p99_minus_p50_ms"))
    }


def verify_arm(path, seed, manifest):
    result = json.loads((path / "result.json").read_text())
    if result["seed"] != seed or result["steps"] != STEPS or result["chunks"] != STEPS // CHUNK:
        raise ValueError(f"Incomplete rollout at {path}")
    if result["graph_mode"] != path.name or result["runtime_sha256"] != manifest["runtime_sha256"]:
        raise ValueError(f"Graph arm or binary mismatch in {path}")
    with np.load(path / "actions.npz", allow_pickle=False) as npz:
        arrays = {k: npz[k] for k in (*TRACE_KEYS, TIMING, "packed_policy_ms")}
    latency_ms = arrays[TIMING]
    total_ms = arrays["packed_policy_ms"]
    commands = arrays["env_actions"]
    rewards = arrays["rewards"]
    flags = arrays["task_success"]
    if (
        latency_ms.shape != (50,)
        or total_ms.shape != (50,)
        or not np.isfinite(latency_ms).all()
        or not np.isfinite(total_ms).all()
        or np.any(latency_ms <= 0)
        or np.any(total_ms < latency_ms)
        or commands.shape != (STEPS, 7)
        or not np.isfinite(commands).all()
        or flags.shape != (STEPS,)
        or flags.dtype != np.bool_
        or rewards.shape != (STEPS,)
        or not np.isin(rewards, [0, 1]).all()
        or not np.array_equal(rewards == 1, flags)
    ):
        raise ValueError(f"Invalid timings, rewards or actions in {path}")
    hits = np.flatnonzero(flags)
    if (
        (int(hits[0] + 1) if hits.size else None) != result["first_success_step"]
        or bool(hits.size) != result["success"]
        or bool(flags[-1]) != result["final_success"]
    ):
        raise ValueError(f"Inconsistent success flags in {path}")
    frames, _ = imageio_ffmpeg.count_frames_and_secs(str(path / "rollout.mp4"))
    if frames != STEPS + 1:
        raise ValueError(f"Incomplete video in {path}")
    return result, arrays


def summarize(out, manifest):
    times = {mode: [] for mode in MODES}
    packed = {mode: [] for mode in MODES}
    rows = []
    warmups = {mode: 0 for mode in MODES}
    for index, seed in enumerate(SEEDS):
        seed_path = out / f"seed-{seed}"
        arms = {mode: verify_arm(seed_path / mode, seed, manifest) for mode in MODES}
        off, on = arms["off"][1], arms["on"][1]
        row = dict(seed=seed, first=("off" if index % 2 == 0 else "on"))
        reference = json.loads((BASE / seed_path.name / "result.json").read_text())
        for mode, (result, arrays) in arms.items():
            if (
                result["order"] != (0 if row["first"] == mode else 1)
                or not result["initial_state_and_obs_match_baseline"]
                or any(
                    result[k] != reference[k] for k in ("initial_state_sha256", "initial_observation_sha256")
                )
            ):
                raise ValueError(f"Pair reset or order mismatch for {seed}")
            times[mode].append(arrays[TIMING])
            packed[mode].append(arrays["packed_policy_ms"])
            warmups[mode] += result["warmup_predictions"]
            for key in ("success", "final_success", "first_success_step"):
                row[f"{mode}_{key}"] = result[key]
            for key, value in percentiles(arrays[TIMING]).items():
                row[f"{mode}_{key}"] = value
        for key in TRACE_KEYS:
            row[f"identical_{key}"] = (
                off[key].dtype == on[key].dtype and off[key].tobytes() == on[key].tobytes()
            )
        row["max_action_abs_diff"] = float(np.max(np.abs(off["env_actions"] - on["env_actions"])))
        for key in ("mean_ms", "p95_ms", "p99_ms", "p99_minus_p50_ms"):
            row["off_minus_on_" + key] = row["off_" + key] - row["on_" + key]
        rows.append(row)

    stats = {}
    for mode in MODES:
        stats[mode] = dict(
            policy=percentiles(np.concatenate(times[mode])),
            including_pack=percentiles(np.concatenate(packed[mode])),
            success=sum(r[mode + "_success"] for r in rows),
            final_success=sum(r[mode + "_final_success"] for r in rows),
            failed_seeds=[r["seed"] for r in rows if not r[mode + "_success"]],
            warmup_excluded=warmups[mode],
        )
    off_ms, on_ms = (stats[m]["policy"] for m in MODES)
    summary = dict(
        **manifest,
        matched_seeds=len(rows),
        control_steps_per_mode=STEPS * len(rows),
        modes=stats,
        paired_trajectory_identical={k: sum(r["identical_" + k] for r in rows) for k in TRACE_KEYS},
        max_action_abs_diff=max(r["max_action_abs_diff"] for r in rows),
        off_minus_on_ms={k: off_ms[k] - on_ms[k] for k in off_ms if k != "samples"},
        mean_speedup=off_ms["mean_ms"] / on_ms["mean_ms"],
        on_mean_faster_seed_count=sum(r["off_minus_on_mean_ms"] > 0 for r in rows),
        order_strata_mean_saving_ms={
            m: float(np.mean([r["off_minus_on_mean_ms"] for r in rows if r["first"] == m])) for m in MODES
        },
        bootstrap="95% percentile intervals on OFF minus ON pooled statistics, 2,000 seed-pair "
        "resamples stratified by first mode. Same GPU, host and run; no cross-machine inference.",
        paired_seed_bootstrap_ci95=paired_interval(times),
    )
    with TemporaryDirectory(dir=out) as tmp:
        stage = Path(tmp)
        with (stage / "seeds.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        (stage / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
        for name in ("seeds.csv", "summary.json"):
            (stage / name).replace(out / name)
    print(json.dumps(summary, indent=2), flush=True)
    if any(n != len(SEEDS) for n in summary["paired_trajectory_identical"].values()):
        raise SystemExit("One or more closed-loop trajectories differed; see seeds.csv")


def run(
    out,
    build_dir,
    unet_engine=None,
    precision="TensorRT FP16 + external FP32 proprioception",
    max_reset_attempts=1,
):
    sys.path.insert(0, str(build_dir.resolve()))
    import can_native

    models = ROOT / "artifacts"
    paths = [
        models / "can-stage2/vision_rgb.engine",
        unet_engine or models / "can-onnx/trt-fp16/noise_pred_net.engine",
        models / "can-stage2/runtime_meta.json",
    ]
    manifest = dict(
        vision_sha256=file_hash(paths[0]),
        unet_sha256=file_hash(paths[1]),
        meta_sha256=file_hash(paths[2]),
        runtime_sha256=file_hash(Path(can_native.__file__)),
        gpu_name_uuid_driver=subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,uuid,driver_version", "--format=csv,noheader"], text=True
        ).strip(),
        seed_start=SEEDS.start,
        seed_end=SEEDS.stop - 1,
        scope=SCOPE,
        design="Paired independent MuJoCo resets per seed, two persistent runtime instances in one "
        "process, same engines and binary. OFF first on even seed indices, ON first on odd. "
        "Serial, no profiler; native cuRAND reseeded before each measured episode.",
        precision=precision,
    )
    record = out / "run.json"
    if record.exists() and json.loads(record.read_text()) != manifest:
        raise ValueError("Cannot resume results with a different binary, engine or measurement scope")
    record.write_text(json.dumps(manifest, indent=2) + "\n")
    if all((out / f"seed-{seed}").is_dir() for seed in SEEDS):
        summarize(out, manifest)
        return
    runtimes = {
        m: can_native.Runtime(*(str(p) for p in paths), external_proprio=True, cuda_graph=(m == "on"))
        for m in MODES
    }
    warmup = 3
    for i, seed in enumerate(SEEDS):
        dest = out / f"seed-{seed}"
        if dest.exists():
            continue
        order = MODES if i % 2 == 0 else MODES[::-1]
        reference = json.loads((BASE / dest.name / "result.json").read_text())
        with TemporaryDirectory(dir=out, prefix=".pair-") as tmp:
            stage = Path(tmp) / "pair"
            for j, mode in enumerate(order):
                arm = stage / mode
                arm.mkdir(parents=True)
                for attempt in range(1, max_reset_attempts + 1):
                    random.seed(seed)
                    np.random.seed(seed)
                    env = make_env()
                    try:
                        start = perf_counter()
                        result = episode(runtimes[mode], env, seed, arm, warmup, reference)
                        break
                    except ValueError as err:
                        if (
                            attempt == max_reset_attempts
                            or str(err)
                            != f"Initial state or five observations differ from the audited baseline for {seed}"
                        ):
                            raise
                        print(
                            f"Retrying initial reset for {mode} seed {seed}, attempt {attempt + 1}",
                            flush=True,
                        )
                    finally:
                        env.close()
                result.update(
                    graph_mode=mode,
                    order=j,
                    runtime_sha256=manifest["runtime_sha256"],
                    episode_wall_s=perf_counter() - start,
                )
                if max_reset_attempts > 1:
                    result["matched_reset_attempt"] = attempt
                (arm / "result.json").write_text(json.dumps(result, indent=2) + "\n")
            stage.rename(dest)
        warmup = 0
        print(f"Finished pair {i + 1}/{len(SEEDS)}, seed {seed}, first {order[0]}", flush=True)
    check_modules()
    summarize(out, manifest)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output-dir", type=Path, default=ROOT / "results/can-graph-ab/closedloop")
    cli.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    args = cli.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    lock = os.open(args.output_dir, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(args.output_dir, args.build_dir)
    finally:
        os.close(lock)


if __name__ == "__main__":
    main()
