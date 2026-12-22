"""Run isolated, matched Can episodes in counterbalanced arm order."""

import argparse
import csv
import fcntl
import importlib
from itertools import permutations
import json
import os
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace

import numpy as np

from benchmark_stage4_quant import REFERENCE, save_json
from benchmark_native_can import (
    BASE,
    ROOT,
    SEEDS,
    SCOPE,
    check_modules,
    episode,
    file_hash,
    latency,
    make_env,
)
from sample_vram import SENSORS, measure


ARMS = ("arm0", "arm1", "arm2")
ARM3_PAIR = ("arm0", "arm3")
GEMM_TRIO = ("arm0", "arm2", "arm3")
PRECISION_TRIO = ("arm1", "arm4", "arm2")
ALL_ARMS = (*ARMS, "arm3", "arm4")
OUT = ROOT / "results/can-stage5/closedloop"
ARM3_OUT = ROOT / "results/can-stage5/closedloop-arm3"
GEMM_OUT = ROOT / "results/can-stage5/closedloop-arm023"
PRECISION_OUT = ROOT / "results/can-stage5/closedloop-arm142"
SPLIT = ROOT / "artifacts/can-stage4/calibration/split.json"
PLUGIN = ROOT / "build/stage5/libcan_plugins.so"
BUILD = ROOT / "build/stage3"
BASELINE = ROOT / "artifacts/can-stage4/fp8-edges-plus"
BASELINE_RUN = ROOT / "results/can-stage4-quant/fp8-edges-plus/closedloop/run.json"


def read(path):
    return json.loads(path.read_text())


def canonical_arms(arms):
    if set(arms) == set(PRECISION_TRIO):
        return PRECISION_TRIO
    return tuple(arm for arm in ALL_ARMS if arm in arms)


def arm_orders(arms, seen):
    if arms == ARM3_PAIR:
        schedule = {
            str(seed): list(arms if index % 2 == 0 else arms[::-1]) for index, seed in enumerate(SEEDS)
        }
        for group in (set(seen), set(SEEDS) - set(seen)):
            first = sum(schedule[str(seed)][0] == arms[0] for seed in group)
            if abs(2 * first - len(group)) > 1:
                raise ValueError("Alternating Arm0/Arm3 order is unbalanced within a calibration stratum")
        return schedule
    choices = list(permutations(arms))
    # A full permutation block balances every position and pairwise ordering.
    # The two remaining seen seeds use reverse orders to keep pair counts equal.
    choices.remove(arms[::-1])
    choices.insert(1, arms[::-1])
    counters = {False: 0, True: 0}
    schedule = {}
    for seed in SEEDS:
        group = seed in seen
        schedule[str(seed)] = list(choices[counters[group] % len(choices)])
        counters[group] += 1
    return schedule


def manifest(args):
    reference = read(REFERENCE / "run.json")
    baseline_run = read(BASELINE_RUN)
    baseline_audit_path = BASELINE / "engine_audit.json"
    baseline_audit = read(baseline_audit_path)
    frozen = {
        "vision": ROOT / "artifacts/can-stage2/vision_rgb.engine",
        "meta": ROOT / "artifacts/can-stage2/runtime_meta.json",
        "runtime": next(BUILD.glob("can_native.*.so")),
    }
    hashes = {f"{key}_sha256": file_hash(path) for key, path in frozen.items()}
    for key, value in hashes.items():
        if value != reference[key] or value != baseline_run[key]:
            raise ValueError(f"The frozen Stage 3 artifact differs from a reference run: {key}")
    arms = {}
    selected = canonical_arms(args.arms)
    plugin = args.plugin.resolve() if not args.no_plugin and set(selected) & set(PRECISION_TRIO) else None
    plugin_hash = file_hash(plugin) if plugin else None
    for arm in selected:
        engine = (
            BASELINE if arm == "arm0" else ROOT / f"artifacts/can-stage5/{arm}"
        ) / "noise_pred_net.engine"
        engine_hash = file_hash(engine)
        engine_bytes = engine.stat().st_size
        if arm == "arm0" and (
            engine_hash != baseline_run["unet_sha256"]
            or engine_hash != baseline_audit["engine_sha256"]
            or engine_bytes != baseline_run["engine_bytes"]
            or engine_bytes != baseline_audit["bytes"]
            or baseline_run["variant"] != "fp8-edges-plus"
        ):
            raise ValueError("The frozen Stage 4 FP8 edges-plus U-Net differs from its run or engine audit")
        needs_plugin = arm in PRECISION_TRIO
        arms[arm] = dict(
            unet_sha256=engine_hash,
            engine=str(engine),
            engine_bytes=engine_bytes,
            plugin=str(plugin) if needs_plugin and plugin else None,
            plugin_sha256=plugin_hash if needs_plugin else None,
        )
    provenance = {}
    if selected in (GEMM_TRIO, PRECISION_TRIO):
        controls = (
            (("arm2", OUT), ("arm3", ARM3_OUT)) if selected == GEMM_TRIO else (("arm1", OUT), ("arm2", OUT))
        )
        for arm, previous in controls:
            recorded = read(previous / "run.json")["arms"][arm]
            if any(arms[arm][key] != recorded[key] for key in ("unet_sha256", "plugin_sha256")):
                raise ValueError(f"{arm} differs from its frozen Stage 5 experiment")
    if selected == PRECISION_TRIO:
        here = Path(__file__).resolve().parent
        inputs = [
            here / name
            for name in (
                "benchmark_stage5_closedloop.py",
                "benchmark_native_can.py",
                "sample_vram.py",
                "can_scene.py",
                "can_env_meta.json",
            )
        ]
        inputs.extend(BASE / f"seed-{seed}" / "result.json" for seed in SEEDS)
        provenance = dict(
            expected_gpu_uuid=read(OUT / "summary.json")["gpu_uuid"],
            input_files={str(path.relative_to(ROOT)): file_hash(path) for path in inputs},
            telemetry=list(SENSORS),
            predictions_per_seed=50,
            thread_settings={name: os.getenv(name) for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS")},
        )
    split = read(SPLIT)
    seen = split["calibration_seeds"]
    held = split["holdout_seeds"]
    if len(seen) != 8 or len(held) != 2 or len(set(seen + held)) != 10 or not set(seen + held) <= set(SEEDS):
        raise ValueError("Unexpected calibration seed split")
    split_hash = file_hash(SPLIT)
    if split_hash != baseline_run["split_sha256"]:
        raise ValueError("Stage 4 baseline used a different calibration split")
    return dict(
        **hashes,
        **{key: str(path) for key, path in frozen.items()},
        arms=arms,
        **provenance,
        arm0_provenance=dict(
            run=str(BASELINE_RUN),
            run_sha256=file_hash(BASELINE_RUN),
            engine_audit=str(baseline_audit_path),
            audit_sha256=file_hash(baseline_audit_path),
        ),
        seen_seeds=seen,
        offline_holdout_seeds=held,
        split_sha256=split_hash,
        order=arm_orders(selected, seen),
        scope=SCOPE,
        cuda_graph=True,
        external_proprio=True,
        gpu_index=args.gpu,
        sampling_interval_ms=args.interval_ms,
        warmup_predictions=3,
        design="All arms paired by seed; each episode runs and exits in a fresh process before the next arm.",
    )


def child(out, run, arm, seed):
    sys.path.insert(0, str(BUILD))
    can_native = importlib.import_module("can_native")

    if not can_native.__file__ or Path(can_native.__file__).resolve() != Path(run["runtime"]):
        raise ValueError("Loaded native runtime differs from the frozen Stage 3 runtime")
    artifacts = run["arms"][arm]
    if artifacts["plugin"] and not any(
        line.rstrip().endswith(" " + artifacts["plugin"])
        for line in Path("/proc/self/maps").read_text().splitlines()
    ):
        raise RuntimeError(f"Preloaded library was not mapped: {artifacts['plugin']}")
    native = can_native.Runtime(
        run["vision"], artifacts["engine"], run["meta"], external_proprio=True, cuda_graph=True
    )
    check_clean = "arm3" in run["arms"] and not artifacts["plugin"]
    if check_clean and (
        os.environ.get("LD_PRELOAD") or "libcan_plugins.so" in Path("/proc/self/maps").read_text()
    ):
        raise RuntimeError(f"Unexpected preloaded library in {arm}")
    check_modules()
    reference = read(BASE / f"seed-{seed}" / "result.json")
    for attempt in range(1, 6):
        random.seed(seed)
        np.random.seed(seed)
        env = make_env()
        try:
            result = episode(native, env, seed, out, run["warmup_predictions"], reference)
            break
        except ValueError as err:
            if (
                str(err) != f"Initial state or five observations differ from the audited baseline for {seed}"
                or attempt == 5
            ):
                raise
            print(f"Retrying reset at seed {seed}, attempt {attempt + 1} before inference", flush=True)
        finally:
            env.close()
    else:
        raise RuntimeError(f"No matched reset for {seed}")
    check_modules()
    result.update(
        arm=arm,
        matched_reset_attempt=attempt,
        cuda_graph=True,
        external_proprio=True,
        **{key: run[key] for key in ("runtime_sha256", "vision_sha256", "meta_sha256")},
        **{key: artifacts[key] for key in ("unet_sha256", "plugin_sha256")},
    )
    if check_clean:
        result["clean_plugin_environment"] = True
    save_json(out / "result.json", result)


def execute(out, run):
    for seed_str, order in run["order"].items():
        for arm in order:
            dest = out / arm / f"seed-{seed_str}"
            if dest.is_dir():
                continue
            dest.parent.mkdir(exist_ok=True)
            with TemporaryDirectory(dir=dest.parent, prefix=".episode-") as tmp:
                stage = Path(tmp) / dest.name
                stage.mkdir()
                plugin = run["arms"][arm]["plugin"]
                preload = ["env", f"LD_PRELOAD={plugin}"] if plugin else ["env", "-u", "LD_PRELOAD"]
                command = [
                    *preload,
                    sys.executable,
                    str(Path(__file__).resolve()),
                    "--output-dir",
                    str(out),
                    "--episode",
                    arm,
                    seed_str,
                    str(stage),
                ]
                code = measure(
                    SimpleNamespace(
                        command=command,
                        output=stage / "vram.json",
                        telemetry="telemetry" in run,
                        gpu=run["gpu_index"],
                        interval_ms=run["sampling_interval_ms"],
                    )
                )
                if code:
                    raise RuntimeError(f"{arm} seed {seed_str} exited with code {code}")
                result = read(stage / "result.json")
                if "telemetry" in run and read(stage / "vram.json")["gpu_uuid"] != run["expected_gpu_uuid"]:
                    raise RuntimeError("Expected the same GPU UUID as the frozen Stage 5 run")
                stage.rename(dest)
                print(
                    f"{arm} {seed_str}: first_success={result['first_success_step']}, final={result['final_success']}",
                    flush=True,
                )


def paired(arm, base, reference_arm):
    rng = np.random.default_rng(20261209)
    count = len(arm["rows"])
    selected = rng.integers(count, size=(10000, count))
    report = {}
    for key in ("success", "final_success", "mean_ms", "packed_mean_ms", "p95_ms", "p99_ms"):
        a = np.array([row[key] for row in arm["rows"]], float)
        b = np.array([row[key] for row in base["rows"]], float)
        delta = a - b
        report[key] = {
            f"candidate_minus_{reference_arm}": float(delta.mean()),
            "ci95": np.percentile(delta[selected].mean(axis=1), [2.5, 97.5]).tolist(),
        }
        if key == "mean_ms":
            report[key].update(
                speedup=float(b.mean() / a.mean()),
                speedup_ci95=np.percentile(
                    b[selected].mean(axis=1) / a[selected].mean(axis=1), [2.5, 97.5]
                ).tolist(),
                seeds_with_lower_mean_latency=int(np.count_nonzero(a < b)),
            )
    return report


def telemetry_summary(vram):
    telemetry = vram["device_telemetry"]
    samples = telemetry["samples"]
    if telemetry["columns"] != ["elapsed_s", *SENSORS] or not samples or len(samples) != vram["samples"]:
        raise ValueError("Incomplete NVML device telemetry")
    summary = {}
    for index, key in enumerate(SENSORS, 1):
        values = [sample[index] for sample in samples if sample[index] is not None]
        summary[key + "_mean"] = float(np.mean(values)) if values else None
        summary[key + "_max"] = max(values, default=None)
    return summary


def validate_episode(run, result, vram, trace, path):
    actions, rewards, success = trace["env_actions"], trace["rewards"], trace["task_success"]
    hits = np.flatnonzero(success)
    if (
        not result["cuda_graph"]
        or not result["external_proprio"]
        or result["warmup_predictions"] != 3
        or result["chunks"] != 50
        or result["steps"] != 400
        or vram["gpu_uuid"] != run["expected_gpu_uuid"]
        or vram["sampling_interval_ms"] != run["sampling_interval_ms"]
        or vram["child_exit_code"] != 0
        or actions.shape != (400, 7)
        or not np.isfinite(actions).all()
        or rewards.shape != (400,)
        or not np.isin(rewards, [0, 1]).all()
        or not np.array_equal(success, rewards == 1)
        or bool(hits.size) != result["success"]
        or bool(success[-1]) != result["final_success"]
        or float(rewards.max()) != result["max_reward"]
        or float(rewards[-1]) != result["final_reward"]
        or (int(hits[0] + 1) if hits.size else None) != result["first_success_step"]
    ):
        raise ValueError(f"Inconsistent closed-loop trace at {path}")


def summarize(out, run):
    arms = tuple(run["arms"])
    if list(run["order"].items()) != list(arm_orders(arms, run["seen_seeds"]).items()):
        raise ValueError("Episode order differs from the counterbalanced schedule")
    reports = {}
    for arm, files in run["arms"].items():
        rows, all_times, all_packed = [], [], []
        for seed in SEEDS:
            path = out / arm / f"seed-{seed}"
            result, vram = (read(path / name) for name in ("result.json", "vram.json"))
            expected_hashes = {
                key: value
                for key, value in (run | files).items()
                if key.endswith("_sha256") and key != "split_sha256"
            }
            if (
                result["seed"] != seed
                or result["arm"] != arm
                or not result["initial_state_and_obs_match_baseline"]
                or any(result[key] != value for key, value in expected_hashes.items())
                or not vram["complete"]
                or vram["gpu_index"] != run["gpu_index"]
                or vram["peak_process_bytes"] <= 0
            ):
                raise ValueError(f"Inconsistent episode at {path}")
            if "arm3" in arms or arms == PRECISION_TRIO:
                reference = read(BASE / f"seed-{seed}" / "result.json")
                if (not files["plugin"] and not result["clean_plugin_environment"]) or any(
                    result[key] != reference[key]
                    for key in ("initial_state_sha256", "initial_observation_sha256")
                ):
                    raise ValueError(f"Wrong plugin environment or episode fingerprints at {path}")
            extra = {}
            with np.load(path / "actions.npz", allow_pickle=False) as trace:
                times, packed = trace["policy_ms"], trace["packed_policy_ms"]
                if (
                    times.shape != (50,)
                    or packed.shape != times.shape
                    or not np.isfinite(packed).all()
                    or not np.isfinite(times).all()
                    or np.any(times <= 0)
                    or np.any(packed < times)
                ):
                    raise ValueError(f"Invalid latency at {path}")
                if arms == PRECISION_TRIO:
                    validate_episode(run, result, vram, trace, path)
                    extra = dict(p50_ms=float(np.median(times)), **telemetry_summary(vram))
            all_times.append(times)
            all_packed.append(packed)
            rows.append(
                dict(
                    arm=arm,
                    seed=seed,
                    order_position=run["order"][str(seed)].index(arm) + 1,
                    calibration_group="seen" if seed in run["seen_seeds"] else "unseen",
                    **{
                        key: result[key]
                        for key in (
                            "success",
                            "final_success",
                            "first_success_step",
                            "max_reward",
                            "final_reward",
                            "matched_reset_attempt",
                        )
                    },
                    **latency(times),
                    packed_mean_ms=float(packed.mean()),
                    peak_process_bytes=vram["peak_process_bytes"],
                    gpu_uuid=vram["gpu_uuid"],
                    **extra,
                )
            )
        reports[arm] = dict(
            rows=rows,
            policy_latency=latency(np.concatenate(all_times)),
            latency_including_pack=latency(np.concatenate(all_packed)),
            peak_process_bytes=max(row["peak_process_bytes"] for row in rows),
            success_count=sum(row["success"] for row in rows),
            final_success_count=sum(row["final_success"] for row in rows),
            failed_seeds=[row["seed"] for row in rows if not row["success"]],
            final_unsuccessful_seeds=[row["seed"] for row in rows if not row["final_success"]],
        )
        if arms == PRECISION_TRIO:
            reports[arm]["policy_latency"]["p50_ms"] = float(np.median(np.concatenate(all_times)))
            reports[arm]["engine_bytes"] = files["engine_bytes"]
    rows = [row for report in reports.values() for row in report["rows"]]
    if len({row["gpu_uuid"] for row in rows}) != 1:
        raise ValueError("Episodes were sampled on different GPU UUIDs")
    baseline = "arm1" if arms == PRECISION_TRIO else "arm0"
    for arm, report in reports.items():
        base = reports[baseline]["rows"]
        report["seen_vs_unseen"] = {}
        for group in ("seen", "unseen"):
            members = [
                (row, ref) for row, ref in zip(report["rows"], base) if row["calibration_group"] == group
            ]
            report["seen_vs_unseen"][group] = dict(
                episodes=len(members),
                success_count=sum(row["success"] for row, _ in members),
                final_success_count=sum(row["final_success"] for row, _ in members),
                **{
                    f"new_failures_vs_{baseline}": [
                        row["seed"] for row, ref in members if ref["success"] and not row["success"]
                    ],
                    f"recovered_vs_{baseline}": [
                        row["seed"] for row, ref in members if row["success"] and not ref["success"]
                    ],
                },
            )
    comparisons = {
        arm: paired(report, reports[baseline], baseline) for arm, report in reports.items() if arm != baseline
    }
    incremental = (
        paired(reports["arm2"], reports["arm1"], "arm1") if {"arm1", "arm2"} <= reports.keys() else None
    )
    direct = {}
    if arms == GEMM_TRIO:
        direct["comparison_arm3_vs_arm2"] = paired(reports["arm3"], reports["arm2"], "arm2")
    if arms == PRECISION_TRIO:
        direct["comparison_arm2_vs_arm4"] = paired(reports["arm2"], reports["arm4"], "arm4")
    with TemporaryDirectory(dir=out) as tmp:
        staged = Path(tmp) / "seeds.csv"
        with staged.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        staged.replace(out / "seeds.csv")
    for report in reports.values():
        del report["rows"]
    save_json(
        out / "summary.json",
        dict(
            arms=reports,
            **{f"comparisons_vs_{baseline}": comparisons},
            comparison_arm2_vs_arm1=incremental,
            episodes_per_arm=len(SEEDS),
            **direct,
            bootstrap="10,000 paired whole-seed percentile draws. P95/P99 contrasts use "
            "the mean of within-episode percentiles; arm-level percentiles pool all calls.",
            gpu_uuid=rows[0]["gpu_uuid"],
        ),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--arms", choices=ALL_ARMS, nargs="+", default=ARMS)
    parser.add_argument("--plugin", type=Path, default=PLUGIN)
    parser.add_argument("--no-plugin", action="store_true", help="Skip plugin preloading for candidate arms")
    parser.add_argument("--gpu", type=int, default=0)
    parser.add_argument("--interval-ms", type=int, default=20)
    parser.add_argument("--episode", nargs=3, metavar=("ARM", "SEED", "STAGING"), help=argparse.SUPPRESS)
    args = parser.parse_args()
    selected = canonical_arms(args.arms)
    default_out = {ARM3_PAIR: ARM3_OUT, GEMM_TRIO: GEMM_OUT, PRECISION_TRIO: PRECISION_OUT}.get(selected, OUT)
    out = (args.output_dir or default_out).resolve()
    record = out / "run.json"
    if args.episode:
        arm, seed, staging = args.episode
        child(Path(staging), read(record), arm, int(seed))
        return
    if "arm4" in selected and selected != PRECISION_TRIO:
        parser.error("Use --arms arm1 arm4 arm2 for the precision ablation")
    if "arm0" not in args.arms and selected != PRECISION_TRIO:
        parser.error("--arms must include arm0 except for the Arm 1/4/2 comparison")
    if len(selected) != len(args.arms):
        parser.error("Specify each arm only once")
    if "arm3" in selected and selected not in (ARM3_PAIR, GEMM_TRIO):
        parser.error("Use --arms arm0 arm3 or --arms arm0 arm2 arm3")
    if selected in (GEMM_TRIO, PRECISION_TRIO) and args.no_plugin:
        parser.error("Arm2 requires the frozen fusion plugin")
    if (
        out in (OUT.resolve(), ARM3_OUT.resolve(), GEMM_OUT.resolve(), PRECISION_OUT.resolve())
        and out != default_out.resolve()
    ):
        parser.error("Use a distinct output directory for this experimental design")
    out.mkdir(parents=True, exist_ok=True)
    fd = os.open(out, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run = manifest(args)
        if record.exists() and read(record) != run:
            raise ValueError(f"Run configuration changed since {record}; choose a fresh output directory")
        save_json(record, run)
        execute(out, run)
        summarize(out, run)
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
