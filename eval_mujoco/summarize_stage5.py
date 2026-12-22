"""Join Stage 5 measurements and evaluate the predeclared gates."""

import argparse
import csv
from datetime import datetime
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results/can-stage5"
BASE = ROOT / "results/can-stage4-quant/fp8-edges-plus"
ARM3_LOOP = OUT / "closedloop-arm3"
GEMM_LOOP = OUT / "closedloop-arm023"


def read(path):
    return json.loads(path.read_text())


def check_recordings(arm, measurement, loop_dir=OUT / "closedloop"):
    seen = 0
    final = 0
    for seed in range(4300000, 4300050):
        name = f"seed-{seed}"
        folder = loop_dir / arm / name
        result = read(folder / "result.json")
        original = read(BASE / "closedloop" / name / "result.json")
        for field in ("initial_state_sha256", "initial_observation_sha256"):
            if result[field] != original[field]:
                raise ValueError(f"Different initial condition at {folder}")
        with np.load(folder / "actions.npz", allow_pickle=False) as record:
            actions, success, rewards = (record[k] for k in ("env_actions", "task_success", "rewards"))
            if (
                actions.shape != (400, 7)
                or success.shape != (400,)
                or rewards.shape != (400,)
                or not np.isfinite(actions).all()
                or not np.isfinite(rewards).all()
            ):
                raise ValueError(f"Incomplete episode trace at {folder}")
            hits = np.flatnonzero(success)
            if (
                (int(hits[0]) + 1 if hits.size else None) != result["first_success_step"]
                or bool(hits.size) != result["success"]
                or bool(success[-1]) != result["final_success"]
                or rewards.max() != result["max_reward"]
                or rewards[-1] != result["final_reward"]
            ):
                raise ValueError(f"Score differs from trace at {folder}")
            seen += bool(hits.size)
            final += bool(success[-1])
        frames, _ = imageio_ffmpeg.count_frames_and_secs(str(folder / "rollout.mp4"))
        if frames != result["video_frames"] or frames != 401:
            raise ValueError(f"Incomplete episode video at {folder}")
    if seen != measurement["success_count"] or final != measurement["final_success_count"]:
        raise ValueError(f"Success counts disagree for {arm}")


def summarize_original():
    loop = read(OUT / "closedloop/summary.json")
    run = read(OUT / "closedloop/run.json")
    unit = read(OUT / "kernel-tests.json")
    rows = []
    gates = {}
    for arm, measurement in loop["arms"].items():
        check_recordings(arm, measurement)
        reference = arm == "arm0"
        folder = OUT / arm
        trace = read(folder / "profile/trace-summary.json")
        capture = read(folder / "profile/capture.json")
        profile = read(folder / "profile/summary.json")
        kernel = trace["median_of_traced_calls"]["graph"]
        offline = read((BASE if reference else folder) / "offline.json")
        if run["arms"][arm]["unet_sha256"] != profile["sha256"]["unet"]:
            raise ValueError(f"Closed loop and Nsight used different engines for {arm}")
        if profile["sha256"]["unet"] not in offline["input_sha256"].values():
            raise ValueError(f"Offline and closed loop used different engines for {arm}")
        metrics = offline["scores"]["all_400"]
        latency = measurement["policy_latency"]
        assert latency["samples"] == 2500 and len(trace["calls"]) == 5
        split = measurement["seen_vs_unseen"]
        heap = read(folder / "profile/heap-summary.json")
        on = heap["graph-on"]["windows"]["20_cuRAND_calls"]
        row = dict(
            arm=arm,
            mean_ms=latency["mean_ms"],
            p95_ms=latency["p95_ms"],
            p99_ms=latency["p99_ms"],
            peak_mib=measurement["peak_process_bytes"] / 2**20,
            success=measurement["success_count"],
            final_success=measurement["final_success_count"],
            seen=split["seen"]["success_count"],
            unseen=split["unseen"]["success_count"],
            flips=metrics["gripper_sign_flips"],
            position_p99_mm=metrics["position_p99_mm"],
            rotation_p99_deg=metrics["p99_rotation_deg"],
            mean_cosine=metrics["mean_command_cosine"],
            graph_kernels=kernel["all"]["count"],
            fused_nodes=kernel["custom_plugin"]["count"],
            padding_nodes=kernel["padGemmDeconvFilterWeights"]["count"],
            trt_heap_calls_20=on["by_origin_calls"].get("libnvinfer.so.10", 0),
            engine_mb=run["arms"][arm]["engine_bytes"] / 1e6,
        )
        rows.append(row)
        if reference:
            continue
        engine = read(folder / "engine_audit.json")
        timing = loop["comparisons_vs_arm0"][arm]["mean_ms"]
        # A negative candidate-minus-reference CI means lower latency.
        gates[arm] = dict(
            unit_round_aware=unit["passed"],
            unit_original_abs_all_cases=unit["raw_torch_fp32_gate"]["cases_passed"] == unit["logical_cases"],
            plugin_nodes_and_fp8_tactics=engine["passed"],
            offline_golden_and_graph_equivalence=offline["passed"],
            allocation_and_capture=(
                capture["passed"]
                and trace["passed"]
                and profile["passed"]
                and profile["zero_observed_plugin_host_allocations"]
                and row["trt_heap_calls_20"] == 10720
            ),
            graph_kernel_count_at_most_900=row["graph_kernels"] <= 900,
            target_padding_absent=(row["padding_nodes"] == 0) if arm == "arm2" else None,
            paired_mean_faster_with_95ci=timing["ci95"][1] < 0
            and timing["seeds_with_lower_mean_latency"] > 25,
            mean_target_or_faster=row["mean_ms"] <= (11.7 if arm == "arm1" else 11.3),
            p99_below_12=(row["p99_ms"] < 12) if arm == "arm2" else None,
            closedloop_success_and_strata=row["success"] >= 45 and row["seen"] == 8 and row["unseen"] >= 37,
            vram_at_most_690_mib=row["peak_mib"] <= 690,
        )
    if {r["arm"] for r in rows} != {"arm0", "arm1", "arm2"}:
        raise ValueError("Expected all three arms")
    with (OUT / "ablation.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    (OUT / "acceptance.json").write_text(json.dumps(gates, indent=2) + "\n")


def summarize_arm3():
    loop = read(ARM3_LOOP / "summary.json")
    run = read(ARM3_LOOP / "run.json")
    old_run = read(OUT / "closedloop/run.json")
    arm0, arm3 = (loop["arms"][arm] for arm in ("arm0", "arm3"))
    if (
        set(run["arms"]) != {"arm0", "arm3"}
        or run["arms"]["arm0"] != old_run["arms"]["arm0"]
        or any(
            run[key] != old_run[key]
            for key in ("vision_sha256", "meta_sha256", "runtime_sha256", "split_sha256")
        )
        or run["seen_seeds"] != old_run["seen_seeds"]
        or any(files["plugin"] or files["plugin_sha256"] for files in run["arms"].values())
        or loop["episodes_per_arm"] != 50
    ):
        raise ValueError("Inconsistent Arm0/Arm3 or historical run manifest")

    starts = []
    first_counts = {group: {arm: 0 for arm in ("arm0", "arm3")} for group in ("seen", "unseen")}
    for index, seed in enumerate(range(4300000, 4300050)):
        order = ["arm0", "arm3"] if index % 2 == 0 else ["arm3", "arm0"]
        if run["order"][str(seed)] != order:
            raise ValueError(f"Unexpected Arm0/Arm3 order for seed {seed}")
        group = "seen" if seed in run["seen_seeds"] else "unseen"
        first_counts[group][order[0]] += 1
        for arm in order:
            vram = read(ARM3_LOOP / arm / f"seed-{seed}" / "vram.json")
            starts.append(datetime.fromisoformat(vram["started_utc"]))
    if (
        len({start.date() for start in starts}) != 1
        or any(a >= b for a, b in zip(starts, starts[1:]))
        or first_counts != {"seen": {"arm0": 4, "arm3": 4}, "unseen": {"arm0": 21, "arm3": 21}}
    ):
        raise ValueError(
            "Episode start timestamps or stratum counts contradict the same-day counterbalanced schedule"
        )

    profile_dir = OUT / "arm3/profile"
    repeat_dir = ARM3_LOOP / "profile-arm0"
    trace, trace0 = (read(folder / "trace-summary.json") for folder in (profile_dir, repeat_dir))
    profile, profile0 = (read(folder / "summary.json") for folder in (profile_dir, repeat_dir))
    capture = read(profile_dir / "capture.json")
    heap = read(profile_dir / "heap-summary.json")
    heaps = heap["graph-on"]["windows"]
    trt_heap_calls = {
        window: heaps[window]["by_origin_calls"].get("libnvinfer.so.10", 0)
        for window in ("20_fixed_x_T_calls", "20_cuRAND_calls")
    }
    offline = read(OUT / "arm3/offline.json")
    engine = read(OUT / "arm3/engine_audit.json")
    engine_path = "artifacts/can-stage5/arm3/noise_pred_net.engine"
    digest = run["arms"]["arm3"]["unet_sha256"]
    if any(
        value != digest
        for value in (
            profile["sha256"]["unet"],
            offline["input_sha256"][engine_path],
            engine["source_sha256"][engine_path],
        )
    ):
        raise ValueError("Engine fingerprint mismatch across Arm3 measurements")
    if profile0["sha256"]["unet"] != run["arms"]["arm0"]["unet_sha256"]:
        raise ValueError("Same-day Arm0 profiling engine differs from the paired closed-loop run")
    for source in (profile, profile0):
        if any(
            source["sha256"][profile_key] != run[run_key]
            for profile_key, run_key in (("vision", "vision_sha256"), ("runtime_meta", "meta_sha256"))
        ):
            raise ValueError("Profile used different frozen runtime inputs")
    fixture_fields = (
        "mode",
        "gpu_rng_seed",
        "golden_row",
        "warmup_calls",
        "traced_calls",
        "native_module_sha256",
    )
    if (
        any(trace["fixture"][key] != trace0["fixture"][key] for key in fixture_fields)
        or trace["fixture"]["native_module_sha256"] != run["runtime_sha256"]
    ):
        raise ValueError("Arm0/Arm3 Nsight fixtures differ")
    for arm, measurement in (("arm0", arm0), ("arm3", arm3)):
        check_recordings(arm, measurement, ARM3_LOOP)
        if measurement["policy_latency"]["samples"] != 2500:
            raise ValueError(f"Expected 2,500 timed predictions for {arm}")

    kernel, kernel0 = (data["median_of_traced_calls"]["graph"] for data in (trace, trace0))
    graph_ms, graph_ms0 = (data["all"]["summed_ms"] for data in (kernel, kernel0))
    calls = {
        arm: [
            dict(
                call=call["call"],
                **call["graph"]["categories"]["all"],
                padding_kernels=call["graph"]["categories"]["padGemmDeconvFilterWeights"]["count"],
            )
            for call in data["calls"]
        ]
        for arm, data in (("arm0", trace0), ("arm3", trace))
    }
    if any([call["call"] for call in series] != list(range(1, 6)) for series in calls.values()):
        raise ValueError("Expected five numbered steady-state Nsight calls per arm")
    metrics = offline["scores"]["all_400"]
    flips = {
        group: offline["scores"][group]["gripper_sign_flips"]
        for group in ("calibration_320", "holdout_80", "all_400")
    }
    graph_parity = offline["gates"]["bitwise_graph_parity"]
    split = arm3["seen_vs_unseen"]
    if [split[group]["episodes"] for group in ("seen", "unseen")] != [8, 42]:
        raise ValueError("Expected 8 seen and 42 unseen Arm3 seeds")
    seen, unseen = (split[group]["success_count"] for group in ("seen", "unseen"))
    latency = arm3["policy_latency"]
    latency0 = arm0["policy_latency"]
    timing = loop["comparisons_vs_arm0"]["arm3"]["mean_ms"]
    saved_ms = -timing["candidate_minus_arm0"]
    saved_ci = [-bound for bound in reversed(timing["ci95"])]
    lower_seeds = timing["seeds_with_lower_mean_latency"]
    peak_mib = arm3["peak_process_bytes"] / 2**20
    engine_bytes = run["arms"]["arm3"]["engine_bytes"]
    if engine["engine_bytes"]["arm3"] != engine_bytes:
        raise ValueError("Arm3 audit and paired run disagree on engine size")
    engine_checks = dict(
        engine["gates"],
        clean_deserialization=(
            not any(offline["proc_self_maps_project_plugin_paths"].values())
            and offline["plugin_sha256"] is None
        ),
    )
    gates = dict(
        engine_structure=dict(
            passed=all(engine_checks.values()),
            checks=engine_checks,
            plugin_v3_nodes=engine["plugin_count"],
            native_fp8_weighted_ops=engine["weighted_fp8_counts"]["arm3"],
            weighted_ops=49,
            top8_native_fp8=engine["heavy_native_fp8_count"],
            engine_bytes=engine_bytes,
            target_fp8_gemm=engine["target_layers"]["arm3"]["fp8"],
        ),
        graph_trace=dict(
            passed=(
                trace["passed"]
                and trace0["passed"]
                and graph_ms < min(11.68, graph_ms0)
                and all(call["padding_kernels"] == 0 and call["count"] < 1380 for call in calls["arm3"])
            ),
            padding_kernels=kernel["padGemmDeconvFilterWeights"]["count"],
            graph_kernels=kernel["all"]["count"],
            median_graph_summed_ms=graph_ms,
            historical_arm0_reference_ms=11.68,
            below_historical_reference=graph_ms < 11.68,
            faster_than_same_day_arm0=graph_ms < graph_ms0,
            saved_vs_historical_reference_ms=11.68 - graph_ms,
            same_day_arm0_graph_summed_ms=graph_ms0,
            saved_vs_same_day_arm0_ms=graph_ms0 - graph_ms,
            per_call=calls,
        ),
        allocation_and_capture=dict(
            passed=(
                capture["passed"]
                and not capture["disallowed_observed"]
                and profile["gates"]["zero_observed_project_host_allocations"]
                and set(trt_heap_calls.values()) == {10720}
            ),
            capture_disallowed_cuda_apis=capture["disallowed_observed"],
            trt_heap_calls=trt_heap_calls,
        ),
        offline_accuracy=dict(
            passed=(
                not any(flips.values())
                and metrics["position_p99_mm"] <= 7.0
                and metrics["p99_rotation_deg"] <= 2.3
                and metrics["mean_command_cosine"] >= 0.9988
                and graph_parity
            ),
            gripper_sign_flips=flips,
            position_p99_mm=metrics["position_p99_mm"],
            rotation_p99_deg=metrics["p99_rotation_deg"],
            mean_cosine=metrics["mean_command_cosine"],
            graph_on_off_bitwise_parity=graph_parity,
        ),
        paired_latency=dict(
            passed=(saved_ci[0] > 0 and lower_seeds >= 48),
            saved_mean_ms=saved_ms,
            saved_mean_ms_ci95=saved_ci,
            seeds_faster=lower_seeds,
            paired_seeds=50,
            minimum_faster_seeds=48,
            paired_speedup=timing["speedup"],
            paired_speedup_ci95=timing["speedup_ci95"],
            arm3_mean_ms=latency["mean_ms"],
            arm3_p99_ms=latency["p99_ms"],
            same_day_arm0_mean_ms=latency0["mean_ms"],
            same_day_arm0_p99_ms=latency0["p99_ms"],
            descriptive_expectations=dict(
                savings=dict(range_ms=[0.6, 0.9], met=0.6 <= saved_ms <= 0.9),
                mean=dict(range_ms=[11.6, 11.9], met=11.6 <= latency["mean_ms"] <= 11.9),
                p99=dict(range_ms=[12.5, 12.8], met=12.5 <= latency["p99_ms"] <= 12.8),
            ),
        ),
        success_and_vram=dict(
            passed=(arm3["success_count"] >= 45 and seen == 8 and unseen >= 37 and peak_mib <= 686),
            success=arm3["success_count"],
            final_success=arm3["final_success_count"],
            seen=seen,
            unseen=unseen,
            peak_nvml_process_mib=peak_mib,
            maximum_peak_mib=686,
            split=split,
        ),
    )

    with (OUT / "ablation.csv").open(newline="") as stream:
        rows = list(csv.DictReader(stream))
    if [row["arm"] for row in rows] != ["arm0", "arm1", "arm2"]:
        raise ValueError("Expected the historical three-arm ablation table")
    rows[0].update(
        same_day_arm0_mean_ms=latency0["mean_ms"],
        same_day_arm0_p95_ms=latency0["p95_ms"],
        same_day_arm0_p99_ms=latency0["p99_ms"],
        same_day_arm0_peak_mib=arm0["peak_process_bytes"] / 2**20,
        same_day_arm0_success=arm0["success_count"],
        same_day_arm0_final_success=arm0["final_success_count"],
        same_day_arm0_seen=arm0["seen_vs_unseen"]["seen"]["success_count"],
        same_day_arm0_unseen=arm0["seen_vs_unseen"]["unseen"]["success_count"],
        same_day_arm0_graph_kernels=kernel0["all"]["count"],
        same_day_arm0_graph_summed_ms=graph_ms0,
    )
    for row in rows:
        arm = row["arm"]
        audit = engine if arm == "arm0" else read(OUT / arm / "engine_audit.json")
        row["measurement_set"] = "historical_arm0_arm1_arm2"
        row["native_fp8_weighted_ops"] = audit["weighted_fp8_counts"][arm]
        historical_trace = read(OUT / arm / "profile/trace-summary.json")
        row["graph_summed_ms"] = historical_trace["median_of_traced_calls"]["graph"]["all"]["summed_ms"]
    rows.append(
        dict(
            arm="arm3",
            measurement_set="paired_arm0_arm3",
            mean_ms=latency["mean_ms"],
            p95_ms=latency["p95_ms"],
            p99_ms=latency["p99_ms"],
            peak_mib=peak_mib,
            success=arm3["success_count"],
            final_success=arm3["final_success_count"],
            seen=seen,
            unseen=unseen,
            flips=flips["all_400"],
            position_p99_mm=metrics["position_p99_mm"],
            rotation_p99_deg=metrics["p99_rotation_deg"],
            mean_cosine=metrics["mean_command_cosine"],
            graph_kernels=kernel["all"]["count"],
            graph_summed_ms=graph_ms,
            native_fp8_weighted_ops=engine["weighted_fp8_counts"]["arm3"],
            fused_nodes=kernel["custom_plugin"]["count"],
            padding_nodes=kernel["padGemmDeconvFilterWeights"]["count"],
            trt_heap_calls_20=trt_heap_calls["20_cuRAND_calls"],
            engine_mb=engine_bytes / 1e6,
        )
    )
    report = dict(
        passed=all(gate["passed"] for gate in gates.values()),
        gates=gates,
        historical_closed_loop="closedloop/summary.json",
        same_day_paired_closed_loop="closedloop-arm3/summary.json",
        same_day_gpu_uuid=loop["gpu_uuid"],
        first_episode_started_utc=starts[0].isoformat(),
        last_episode_started_utc=starts[-1].isoformat(),
        first_arm_counts=first_counts,
        bootstrap=loop["bootstrap"],
    )
    with TemporaryDirectory(dir=OUT) as tmp:
        table, acceptance = (Path(tmp) / name for name in ("ablation-four-arm.csv", "acceptance-arm3.json"))
        with table.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        acceptance.write_text(json.dumps(report, indent=2) + "\n")
        table.replace(OUT / table.name)
        acceptance.replace(OUT / acceptance.name)


def pooled_metrics(times):
    """Last two axes are complete episodes and the 50 policy calls in each."""
    samples = times.reshape(*times.shape[:-2], -1)
    return np.stack([samples.mean(axis=-1), *np.percentile(samples, [95, 99], axis=-1)], axis=-1)


def summarize_gemm_trio(folder):
    """Check the new matched experiment and compare latency distributions at equal seeds."""
    run = read(folder / "run.json")
    summary = read(folder / "summary.json")
    names = ("arm0", "arm2", "arm3")
    seeds = list(range(4300000, 4300050))
    if set(summary["arms"]) != set(names) or set(run["arms"]) != set(names):
        raise ValueError("Expected the matched Arm 0, 2 and 3 run")
    for arm in names:
        previous = ARM3_LOOP if arm == "arm3" else OUT / "closedloop"
        frozen = read(previous / "run.json")
        for key in ("runtime_sha256", "vision_sha256", "meta_sha256", "split_sha256"):
            if run[key] != frozen[key]:
                raise ValueError(f"Different {key} for {arm}")
        for key in ("unet_sha256", "plugin_sha256"):
            if run["arms"][arm][key] != frozen["arms"][arm][key]:
                raise ValueError(f"Different {arm} {key}")
        check_recordings(arm, summary["arms"][arm], folder)

    by_arm = {arm: [] for arm in names}
    starts = []
    for seed in seeds:
        order = run["order"][str(seed)]
        if sorted(order) != list(names):
            raise ValueError(f"Incomplete arm set for {seed}")
        for arm in order:
            path = folder / arm / f"seed-{seed}"
            starts.append(datetime.fromisoformat(read(path / "vram.json")["started_utc"]))
            with np.load(path / "actions.npz", allow_pickle=False) as record:
                by_arm[arm].append(record["policy_ms"])
    if any(a >= b for a, b in zip(starts, starts[1:])):
        raise ValueError("Timestamps disagree with the recorded arm order")

    metrics = ("mean_ms", "p95_ms", "p99_ms")
    observed = {}
    bootstrap = {}
    # The same row indices for each arm keep all calls for a given seed together.
    draws = np.random.default_rng(20261209).integers(50, size=(10000, 50))
    for arm in names:
        times = np.stack(by_arm[arm])
        if times.shape != (50, 50):
            raise ValueError(f"Expected 2,500 calls in {arm}")
        observed[arm] = pooled_metrics(times)
        stored = summary["arms"][arm]["policy_latency"]
        np.testing.assert_allclose(observed[arm], [stored[key] for key in metrics])
        bootstrap[arm] = np.concatenate(
            [pooled_metrics(times[batch]) for batch in np.array_split(draws, 100)]
        )

    comparisons = {}
    for baseline, candidate in (("arm0", "arm2"), ("arm0", "arm3"), ("arm2", "arm3")):
        savings = observed[baseline] - observed[candidate]
        limits = np.percentile(bootstrap[baseline] - bootstrap[candidate], [2.5, 97.5], axis=0)
        earlier = np.array(
            [
                order.index(baseline) < order.index(candidate)
                for order in (run["order"][str(seed)] for seed in seeds)
            ]
        )
        if earlier.sum() != 25:
            raise ValueError(f"Unbalanced order for {baseline}, {candidate}")
        delta = np.mean(by_arm[baseline], axis=1) - np.mean(by_arm[candidate], axis=1)
        comparisons[f"{candidate}_vs_{baseline}"] = dict(
            saved_ms={
                key: dict(value=float(savings[i]), ci95=limits[:, i].tolist())
                for i, key in enumerate(metrics)
            },
            mean_reduction_pct=float(100 * savings[0] / observed[baseline][0]),
            faster_seeds=int((delta > 0).sum()),
            mean_saved_by_order_ms={
                f"{baseline}_first": float(delta[earlier].mean()),
                f"{candidate}_first": float(delta[~earlier].mean()),
            },
        )
    report = dict(
        first_start=starts[0].isoformat(),
        last_start=starts[-1].isoformat(),
        verified_episodes=len(starts),
        calls_per_arm=2500,
        comparisons=comparisons,
        method="Positive savings = baseline minus candidate. Paired bootstrap of 50 seeds, 10,000 draws. "
        "Mean, P95 and P99 are recomputed on all 2,500 calls per draw.",
    )
    with TemporaryDirectory(dir=folder) as tmp:
        target = Path(tmp) / "paired-metrics.json"
        target.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        target.replace(folder / target.name)
    print(json.dumps(comparisons["arm3_vs_arm2"], indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--arm3", action="store_true", help="Write the four-arm table and six Arm3 gates")
    modes.add_argument(
        "--arm023",
        nargs="?",
        type=Path,
        const=GEMM_LOOP,
        metavar="DIRECTORY",
        help="Verify the matched Arm 0/2/3 run and compute pooled percentile intervals",
    )
    args = parser.parse_args()
    if args.arm023:
        summarize_gemm_trio(args.arm023)
    elif args.arm3:
        summarize_arm3()
    else:
        summarize_original()


if __name__ == "__main__":
    main()
