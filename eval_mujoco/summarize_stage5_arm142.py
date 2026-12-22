"""Verify the three-arm cohort and derive latency contrasts by paired episode resampling."""

from collections import Counter
import csv
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import numpy as np

from summarize_stage5 import OUT, ROOT, check_recordings, read

RUN = OUT / "closedloop-arm142"
A4 = OUT / "arm4"
ARTIFACTS = ROOT / "artifacts/can-stage5"
ARMS = ("arm1", "arm4", "arm2")
SEEDS = list(range(4300000, 4300050))
METRICS = ("mean_ms", "p50_ms", "p95_ms", "p99_ms")
RNG = 20261209
PAIRS = {"delta1": (0, 1), "delta2": (1, 2), "total": (0, 2)}


def digest(path):
    with path.open("rb") as stream:
        h = sha256()
        for buf in iter(lambda: stream.read(4 << 20), b""):
            h.update(buf)
    return h.hexdigest()


def write(path, data):
    with TemporaryDirectory(dir=path.parent) as tmp:
        staged = Path(tmp) / path.name
        staged.write_text(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n")
        staged.replace(path)


def pooled(times):
    """Last two axes hold complete seeds and their calls. Keep all other axes intact."""
    sample = times.reshape(*times.shape[:-2], -1)
    return np.stack([sample.mean(axis=-1), *np.percentile(sample, [50, 95, 99], axis=-1)], axis=-1)


def contrasts(metrics):
    d = {key: metrics[i] - metrics[j] for key, (i, j) in PAIRS.items()}
    np.testing.assert_allclose(d["total"], d["delta1"] + d["delta2"], rtol=0, atol=1e-11)
    d["delta2_minus_delta1"] = d["delta2"] - d["delta1"]
    return d


def verdict(lo, hi):
    return "positive" if lo > 0 else "negative" if hi < 0 else "inconclusive"


def estimate(times: np.ndarray, draws: int = 10000) -> dict[str, Any]:
    if (
        times.ndim != 3
        or times.shape[0] != 3
        or min(times.shape) < 1
        or not np.isfinite(times).all()
        or np.any(times <= 0)
    ):
        raise ValueError("Expected three matched arrays of positive latency values")
    n = times.shape[1]
    indices = np.random.default_rng(RNG).integers(n, size=(draws, n))
    observed = pooled(times)
    point = contrasts(observed)
    # One draw is shared by all metrics and all arms. Bound temporary memory.
    boot = contrasts(
        np.concatenate([pooled(times[:, indices[k : k + 100]]) for k in range(0, draws, 100)], axis=1)
    )
    seeds = contrasts(times.mean(axis=-1))
    comparisons: dict[str, dict[str, Any]] = {}
    for key, value in point.items():
        limits = np.percentile(boot[key], [2.5, 97.5], axis=0).T
        result: dict[str, Any] = {
            name: dict(value=float(v), ci95=ci.tolist(), decision=verdict(*ci))
            for name, v, ci in zip(METRICS, value, limits)
        }
        result["per_seed_mean_ms"] = seeds[key].tolist()
        result["positive_seeds"] = int(np.count_nonzero(seeds[key] > 0))
        if key in PAIRS:
            i, j = PAIRS[key]
            result.update(
                baseline=ARMS[i], candidate=ARMS[j], mean_reduction_pct=float(100 * value[0] / observed[i, 0])
            )
        comparisons[key] = result
    shares = None
    if comparisons["total"]["mean_ms"]["decision"] == "positive":
        shares = {k: float(100 * point[k][0] / point["total"][0]) for k in ("delta1", "delta2")}
    return dict(
        draws=draws,
        rng_seed=RNG,
        method="Resample whole paired seeds with replacement. "
        "Recompute pooled metrics over all calls in every draw, percentile CI [2.5,97.5]. "
        "delta1=T1-T4, delta2=T4-T2, total=T1-T2, delta2_minus_delta1=2*T4-T1-T2. "
        "Shares require a strictly positive lower CI bound for total mean savings.",
        pooled={a: dict(zip(METRICS, v.tolist())) for a, v in zip(ARMS, observed)},
        identity_verified_for_observations_and_all_draws=True,
        comparisons=comparisons,
        shares_pct=shares,
    )


def cohort(run, summary):
    if (
        tuple(run["arms"]) != ARMS
        or set(summary["arms"]) != set(ARMS)
        or not run["cuda_graph"]
        or not run["external_proprio"]
        or run["warmup_predictions"] != 3
        or run["predictions_per_seed"] != 50
        or summary["episodes_per_arm"] != 50
        or list(map(int, run["order"])) != SEEDS
    ):
        raise ValueError("Incorrect matched run design")
    times = {a: [] for a in ARMS}
    orders, starts, pids = [], [], []
    for seed in SEEDS:
        order = run["order"][str(seed)]
        if Counter(order) != Counter(ARMS):
            raise ValueError(f"Missing or duplicated arms at {seed}")
        orders.append(order)
        for arm in order:
            folder = RUN / arm / f"seed-{seed}"
            v = read(folder / "vram.json")
            if (
                v["gpu_uuid"] != run["expected_gpu_uuid"]
                or v["child_exit_code"]
                or "nsys" in v["command"]
                or not v["complete"]
            ):
                raise ValueError(f"Invalid process or GPU at {folder}")
            starts.append(datetime.fromisoformat(v["started_utc"]))
            pids.append(v["child_pid"])
            with np.load(folder / "actions.npz", allow_pickle=False) as f:
                times[arm].append(f["policy_ms"])
    if any(x >= y for x, y in zip(starts, starts[1:])):
        raise ValueError("Timestamp order differs from the manifest")
    array = np.asarray([times[a] for a in ARMS])
    if array.shape != (3, 50, 50):
        raise ValueError("Expected three arms with 2,500 calls each")
    stats = estimate(array)
    stats.update(
        seeds=SEEDS,
        verified_episodes=len(starts),
        distinct_pids=len(set(pids)),
        first_start=starts[0].isoformat(),
        last_start=starts[-1].isoformat(),
        position_counts={a: [sum(o[i] == a for o in orders) for i in range(3)] for a in ARMS},
    )
    for arm in ARMS:
        report = summary["arms"][arm]
        check_recordings(arm, report, RUN)
        np.testing.assert_allclose(
            list(stats["pooled"][arm].values()), [report["policy_latency"][k] for k in METRICS], rtol=1e-12
        )
    for key, (i, j) in PAIRS.items():
        delta = stats["comparisons"][key]
        first = np.array([order.index(ARMS[i]) < order.index(ARMS[j]) for order in orders])
        if first.sum() != 25:
            raise ValueError("Pair order not balanced")
        values = np.array(delta["per_seed_mean_ms"])
        delta["mean_ms_by_first_arm"] = {
            ARMS[i]: float(values[first].mean()),
            ARMS[j]: float(values[~first].mean()),
        }
    return stats


def evidence(arm, run, audit):
    offline = read((A4 if arm == "arm4" else RUN / arm) / "offline.json")
    profile = RUN / arm / "profile"
    trace = read(profile / "trace-summary.json")
    engine = audit["arms"][arm]
    artifacts = run["arms"][arm]
    hashes = trace["sha256"]
    if (
        trace["gpu_uuid"] != run["expected_gpu_uuid"]
        or not read(profile / "capture.json")["passed"]
        or not trace["passed"]
        or len(trace["calls"]) != 5
        or not all(offline["graph_parity"][k]["equal"] for k in offline["graph_parity"])
        or offline["sample_ids"] != list(range(400))
        or offline["scored_steps"] != 4000
        or offline["timesteps"] != list(range(90, -1, -10))
    ):
        raise ValueError(f"Incomplete validation or trace for {arm}")
    for key, values in {
        "unet": [
            hashes["unet"],
            engine["sha256"]["noise_pred_net.engine"],
            artifacts["unet_sha256"],
            offline["input_sha256"][f"artifacts/can-stage5/{arm}/noise_pred_net.engine"],
        ],
        "plugin": [
            hashes["plugin_library"],
            audit["plugin_sha256"],
            artifacts["plugin_sha256"],
            offline["plugin_sha256"],
        ],
        "runtime": [hashes["runtime"], run["runtime_sha256"], offline["runtime_sha256"]],
        "vision": [
            hashes["vision"],
            run["vision_sha256"],
            offline["input_sha256"]["artifacts/can-stage2/vision_rgb.engine"],
        ],
        "meta": [
            hashes["runtime_meta"],
            run["meta_sha256"],
            offline["input_sha256"]["artifacts/can-stage2/runtime_meta.json"],
        ],
        "golden": [hashes["golden"], offline["input_sha256"]["calibration/can-ddim10/golden.h5"]],
        "split": [
            run["split_sha256"],
            offline["input_sha256"]["artifacts/can-stage4/calibration/split.json"],
        ],
    }.items():
        if len(set(values)) != 1:
            raise ValueError(f"Unmatched {key} inputs for {arm}")
    for name, want in engine["sha256"].items():
        if digest(ARTIFACTS / arm / name) != want:
            raise ValueError(f"Artifact changed since Inspector check: {arm}/{name}")
    log = (RUN / arm / "memcheck.log").read_text()
    [replay] = [json.loads(line) for line in log.splitlines() if line.startswith('{"mode": "graph-on"')]
    if "ERROR SUMMARY: 0 errors" not in log or replay != dict(trace["fixture"], warmup_calls=1):
        raise ValueError(f"Memcheck failed or output differs from the fifth profiled call for {arm}")
    return offline, trace


def verify_files(files):
    for file, expected in files.items():
        if digest(ROOT / file) != expected:
            raise ValueError(f"Fingerprint mismatch at {file}")
    return len(files)


def provenance(run, audit, local):
    manifest = read(ROOT / "calibration/can-ddim10/manifest.json")
    hashes = {
        "data/can/official.ckpt": manifest["official_ckpt_sha256"],
        "data/can/ema_model.pt": manifest["model_file_sha256"],
        "artifacts/can-stage4/calibration/unet_inputs.npz": local["history_sha256"],
        "artifacts/can-stage4/calibration/split.json": run["split_sha256"],
        "build/stage5/libcan_plugins.so": audit["plugin_sha256"],
    }
    for key in ("runtime", "vision", "meta"):
        hashes[str(Path(run[key]).relative_to(ROOT))] = run[f"{key}_sha256"]
    hashes.update(read(A4 / "offline.json")["input_sha256"])
    for arm in ARMS:
        hashes.update(
            {
                f"artifacts/can-stage5/{arm}/{name}": value
                for name, value in audit["arms"][arm]["sha256"].items()
            }
        )
        folder = RUN / arm / "profile"
        hashes.update(
            {
                str((folder / name).relative_to(ROOT)): value
                for name, value in read(folder / "run.json")["raw_sha256"].items()
            }
        )
    verify_files(hashes)
    write(RUN / "sha256.json", hashes)


def main():
    run, summary = (read(RUN / f"{k}.json") for k in ("run", "summary"))
    stats = cohort(run, summary)
    audit = read(A4 / "engine_audit.json")
    local = read(A4 / "local.json")
    rewrite = read(ARTIFACTS / "arm4/rewrite_audit.json")
    historical = {}
    for line in (RUN / "historical.sha256").read_text().splitlines():
        expected, path = line.split("  ", 1)
        historical[path] = expected
    verified = verify_files(historical)
    verify_files(run["input_files"])
    verify_files(read(RUN / "offline-comparison.json")["input_sha256"])
    provenance(run, audit, local)
    validity = dict(
        historical_files_unchanged=verified > 0,
        matched_inputs_and_traces=True,
        all_graph_parity=True,
        paired_bootstrap=True,
        paired_episodes=stats["verified_episodes"] == 150,
        engine_audit=audit["passed"],
        onnx=rewrite["onnx_checker"] and rewrite["exact_model_comparison"],
        local=local["passed"]
        and digest(A4 / "local.npz") == local["npz_sha256"]
        and local["metrics"]["all"]["arm4_64_vs_conv64"]["max_abs"] <= local["checks"]["fp64_atol"],
    )
    rows, quality = [], {}
    with (RUN / "seeds.csv").open() as f:
        episodes = list(csv.DictReader(f))
    for arm in ARMS:
        report = summary["arms"][arm]
        offline, trace = evidence(arm, run, audit)
        median = trace["median_of_traced_calls"]
        graph, target = median["graph"], median["target"]
        splits = report["seen_vs_unseen"]
        score = offline["scores"]["all_400"]
        sensors = {}
        for name in ("gpu_temp_c", "gpu_power_w", "gpu_sm_mhz", "gpu_mem_mhz"):
            for suffix in ("_mean", "_max"):
                field = name + suffix
                values = [float(r[field]) for r in episodes if r["arm"] == arm and r[field]]
                sensors[field] = (
                    (float(np.mean(values)) if suffix == "_mean" else max(values)) if values else None
                )
        row: dict[str, Any] = dict(
            arm=arm,
            **stats["pooled"][arm],
            peak_mib=report["peak_process_bytes"] / 2**20,
            engine_bytes=run["arms"][arm]["engine_bytes"],
            success=report["success_count"],
            final_success=report["final_success_count"],
            seen=splits["seen"]["success_count"],
            unseen=splits["unseen"]["success_count"],
            position_p99_mm=score["position_p99_mm"],
            rotation_p99_deg=score["p99_rotation_deg"],
            mean_cosine=score["mean_command_cosine"],
            gripper_flips=score["gripper_sign_flips"],
            nonfinite=score["nonfinite_outputs"],
            precision=trace["target"]["precision"],
            core_kernels=" | ".join(trace["target"]["core_kernel_names"]),
            graph_gpu_span_ms=median["graph_gpu_span_ms"],
            **sensors,
        )
        for group, values in (("graph", graph), ("target", target)):
            for name, item in values.items():
                for suffix in ("count", "summed_ms"):
                    row[f"{group}_{name}_{suffix}"] = item[suffix]
        rows.append(row)
        checks = dict(
            offline["gates"],
            finite=score["nonfinite_outputs"] == 0,
            memcheck=True,
            success=row["success"] >= 45,
            seen=row["seen"] == 8,
            unseen=row["unseen"] >= 37,
        )
        quality[arm] = dict(checks=checks, passed=all(checks.values()))
    performance = {key: value["mean_ms"] for key, value in stats["comparisons"].items()}
    evaluation = dict(
        experiment_valid=all(validity.values()),
        checks=validity,
        verified_historical_files=verified,
        quality=quality,
        performance=performance,
        shares_pct=stats["shares_pct"],
        memory_check="Compute Sanitizer memcheck per arm on a separate native Graph ON replay, "
        "one warmup and five calls. The last action digest matches Nsight. All 150 closed-loop "
        "processes exited successfully without sanitizer or profiler instrumentation.",
    )
    with TemporaryDirectory(dir=RUN) as tmp:
        table = Path(tmp) / "ablation-arm142.csv"
        with table.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        table.replace(RUN / table.name)
    write(RUN / "paired-metrics.json", stats)
    write(RUN / "acceptance.json", evaluation)
    print(json.dumps(evaluation, indent=2))
    if not evaluation["experiment_valid"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
