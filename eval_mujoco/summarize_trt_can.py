"""Verify the DDIM-10 deployment sweeps and compare them to the frozen PyTorch baseline."""

import argparse
import csv
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import h5py
import numpy as np

from summarize_can import EXPECTED, FIRST_SEED, ROOT, SHA256, latency_stats, verified_episode


RESULTS = ROOT / "results"
MODELS = ROOT / "artifacts/can-onnx"
PT_RESULTS = RESULTS / "can-ddim10"
PT_RESOURCE = RESULTS / "can-pytorch-ddim10-vram"
PRECISIONS = ("fp32", "fp16")
SEEDS = range(FIRST_SEED, FIRST_SEED + 50)


def read_json(path):
    return json.loads(path.read_text())


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def publish(directory, summary, rows, csv_name):
    directory.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=directory) as tmp:
        stage = Path(tmp)
        with (stage / csv_name).open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=rows[0])
            writer.writeheader()
            writer.writerows(rows)
        (stage / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
        for name in (csv_name, "summary.json"):
            (stage / name).replace(directory / name)


def offline_metrics(precision):
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5", "r") as h5:
        reference = h5["outputs/env_action"][...].astype(np.float64)
    if precision:
        with np.load(RESULTS / f"can-onnx/trt-{precision}.npz", allow_pickle=False) as data:
            np.testing.assert_array_equal(data["sample_ids"], np.arange(400))
            candidate = data["env_action"].astype(np.float64)
    else:
        candidate = reference
    if reference.shape != (400, 8, 7) or candidate.shape != reference.shape:
        raise ValueError("Expected 400 histories with eight seven-dimensional commands")
    delta = np.abs(candidate - reference)
    denominator = np.linalg.norm(candidate, axis=-1) * np.linalg.norm(reference, axis=-1)
    if not np.isfinite(delta).all() or np.any(denominator == 0):
        raise ValueError("Non-finite difference or zero-length action in cosine comparison")
    cos = np.clip((candidate * reference).sum(axis=-1) / denominator, -1, 1)
    metric = {
        "reference": "PyTorch FP32 DDIM-10 Golden" if precision else "PyTorch Golden compared to itself",
        "histories": 400,
        "commands": 3200,
        "max_abs": float(delta.max()),
        "p99_abs": float(np.percentile(delta, 99)),
        "mean_command_cosine": float(cos.mean()),
        "min_command_cosine": float(cos.min()),
        "gripper_sign_flips": int(np.count_nonzero((candidate[..., 6] > 0) != (reference[..., 6] > 0))),
    }
    if precision:
        report = read_json(RESULTS / f"can-onnx/trt-{precision}.json")
        if report["sample_ids"] != list(range(400)) or report["backend"] != f"trt-{precision}":
            raise ValueError("Offline result provenance mismatch")
        for field in ("max_abs", "p99_abs"):
            np.testing.assert_allclose(
                metric[field], report["fields"]["env_action"][field], rtol=0, atol=1e-14
            )
    return metric


def gpu_resource(directory):
    report = read_json(directory / "vram.json")
    if not (
        report["complete"]
        and report["child_exit_code"] == 0
        and report["peak_process_bytes"] > 0
        and report["samples"] >= report["samples_with_pid"] > 0
    ):
        raise ValueError(f"Incomplete VRAM measurement in {directory}")
    np.testing.assert_allclose(report["peak_process_mib"], report["peak_process_bytes"] / 2**20)
    return {k: v for k, v in report.items() if k != "sampled_changes_time_s_bytes"}


def aggregate(precision, reference_rows, reference_summary):
    directory = RESULTS / f"can-trt-{precision}-ddim10"
    backend = f"trt-{precision}"
    mem = gpu_resource(directory)
    engines = {
        name: sha256_file(MODELS / backend / (name + ".engine"))
        for name in ("vision_encoder", "noise_pred_net")
    }
    rows, timings, pairs = [], [], {}
    for seed in SEEDS:
        path = directory / f"seed-{seed}"
        row, ms = verified_episode(path, seed, "ddim", 10)
        meta = read_json(path / "result.json")
        if meta["backend"] != backend or meta["engine_sha256"] != engines or meta["noise_draws"] != 50:
            raise ValueError(f"Unexpected engine or noise provenance at {path}")
        if meta["cuda_rng_start_sha256"] != meta["cuda_rng_before_warmup_sha256"]:
            raise ValueError(f"Warmup did not restore the RNG state in {path}")
        fingerprints = tuple(
            meta[k]
            for k in (
                "initial_state_sha256",
                "initial_observation_sha256",
                "cuda_rng_start_sha256",
                "cuda_rng_end_sha256",
                "noise_sequence_sha256",
            )
        )
        if any(len(bytes.fromhex(value)) != 32 for value in fingerprints):
            raise ValueError(f"Malformed seed fingerprints at {path}")
        pairs[seed] = fingerprints
        compare = reference_rows[seed]
        with (
            np.load(path / "actions.npz") as measured,
            np.load(PT_RESULTS / f"seed-{seed}/actions.npz") as pt,
        ):
            first_chunk_error = float(np.abs(measured["policy_chunks"][0] - pt["policy_chunks"][0]).max())
        row.update(latency_stats(ms))
        row.update(
            first_chunk_max_abs_vs_pytorch=first_chunk_error,
            pytorch_success=compare["success"],
            pytorch_final_success=compare["final_success"],
            pytorch_first_success_step=compare["first_success_step"],
            success_step_delta=(
                row["first_success_step"] - compare["first_success_step"]
                if row["success"] and compare["success"]
                else None
            ),
            new_failure=compare["success"] and not row["success"],
            recovered=not compare["success"] and row["success"],
            initial_state_sha256=fingerprints[0],
            initial_observation_sha256=fingerprints[1],
            noise_sequence_sha256=fingerprints[-1],
            video=f"seed-{seed}/rollout.mp4",
        )
        rows.append(row)
        timings.append(ms)
    if len({pair[0] for pair in pairs.values()}) != len(rows) or len(
        set(p[-1] for p in pairs.values())
    ) != len(rows):
        raise ValueError("Initial states or Gaussian noise sequences repeat between different seeds")
    if [r["warmup_predictions"] for r in rows] != [3] + [0] * 49:
        raise ValueError("Expected three warmup predictions before the first measured episode")
    if len({r["device"] for r in rows}) != 1:
        raise ValueError("Mixed evaluation devices")
    pooled = np.concatenate(timings)
    summary = {
        "backend": backend,
        "engine_sha256": engines,
        "checkpoint_sha256": SHA256,
        "scheduler": "DDIMScheduler",
        "eta": 0.0,
        "denoising_steps": 10,
        "timesteps": list(range(90, -1, -10)),
        "seed_start": SEEDS[0],
        "seed_end": SEEDS[-1],
        "episodes": len(rows),
        "control_steps": len(rows) * EXPECTED["steps"],
        "success_count": sum(r["success"] for r in rows),
        "final_success_count": sum(r["final_success"] for r in rows),
        "mean_score": float(np.mean([r["max_reward"] for r in rows])),
        "failed_seeds": [r["seed"] for r in rows if not r["success"]],
        "final_unsuccessful_seeds": [r["seed"] for r in rows if not r["final_success"]],
        "worst_first_chunk_max_abs_vs_pytorch": max(r["first_chunk_max_abs_vs_pytorch"] for r in rows),
        "new_failures_vs_pytorch": [r["seed"] for r in rows if r["new_failure"]],
        "recovered_vs_pytorch": [r["seed"] for r in rows if r["recovered"]],
        "policy_latency": dict(
            device=rows[0]["device"],
            dtype=EXPECTED["policy_dtype"],
            engine_build_precision=precision,
            scope=EXPECTED["latency_scope"],
            excluded_warmup_predictions=3,
            samples=len(pooled),
            **latency_stats(pooled),
        ),
        "offline_env_action": offline_metrics(precision),
        "vram": mem,
    }
    summary["mean_speedup_vs_pytorch_ddim10"] = (
        reference_summary["policy_latency"]["mean_ms"] / summary["policy_latency"]["mean_ms"]
    )
    if precision == "fp16":
        prof = read_json(RESULTS / "can-onnx/fp16-profile/summary.json")
        if prof["engines_sha256"] != engines:
            raise ValueError("Profiled engine fingerprint differs from closed-loop engine")
        pure = prof["mean_gpu_compute_per_chunk_ms"]
        summary["isolated_engine_gpu_ms"] = pure
        summary["mean_predict_minus_isolated_gpu_ms"] = summary["policy_latency"]["mean_ms"] - pure
        summary["difference_scope"] = (
            "Difference between independent measurements; includes host orchestration, "
            "DDIM, transfers/synchronization and run-to-run effects. "
            "No per-component time attribution."
        )
    publish(directory, summary, rows, "seeds.csv")
    return summary, pairs


def table_row(s):
    off, perf, mem = s["offline_env_action"], s["policy_latency"], s["vram"]
    return dict(
        backend=s["backend"],
        samples=perf["samples"],
        excluded_warmup_predictions=perf["excluded_warmup_predictions"],
        mean_ms=perf["mean_ms"],
        p95_ms=perf["p95_ms"],
        p99_ms=perf["p99_ms"],
        success_count=s["success_count"],
        final_success_count=s["final_success_count"],
        mean_score=s["mean_score"],
        failed_seeds=" ".join(map(str, s["failed_seeds"])),
        new_failures_vs_pytorch=" ".join(map(str, s.get("new_failures_vs_pytorch", []))),
        recovered_vs_pytorch=" ".join(map(str, s.get("recovered_vs_pytorch", []))),
        isolated_engine_gpu_ms=s.get("isolated_engine_gpu_ms"),
        mean_predict_minus_isolated_gpu_ms=s.get("mean_predict_minus_isolated_gpu_ms"),
        peak_process_mib=mem["peak_process_mib"],
        peak_process_mb=mem["peak_process_mb"],
        max_abs=off["max_abs"],
        p99_abs=off["p99_abs"],
        mean_command_cosine=off["mean_command_cosine"],
        min_command_cosine=off["min_command_cosine"],
        gripper_sign_flips=off["gripper_sign_flips"],
        speedup_vs_pt_ddim10=s["mean_speedup_vs_pytorch_ddim10"],
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--precision", choices=PRECISIONS, help="Write just this completed TensorRT sweep")
    args = parser.parse_args()
    reference = read_json(PT_RESULTS / "summary.json")
    reference_rows = {seed: read_json(PT_RESULTS / f"seed-{seed}/result.json") for seed in SEEDS}
    if (
        reference["failed_seeds"] != [s for s, r in reference_rows.items() if not r["success"]]
        or reference["policy_latency"]["samples"] != 2500
    ):
        raise ValueError("Historical PyTorch baseline does not agree with episode records")
    precisions = (args.precision,) if args.precision else PRECISIONS
    summaries, fingerprints = {}, {}
    for precision in precisions:
        summaries[precision], fingerprints[precision] = aggregate(precision, reference_rows, reference)
        print(
            f"{precision}: {summaries[precision]['success_count']}/50, {summaries[precision]['policy_latency']}"
        )
    if args.precision:
        return
    if fingerprints["fp32"] != fingerprints["fp16"]:
        raise ValueError("FP32 and FP16 sweeps disagree on initial states or noise sequences")
    rerun_rows, rerun_timings = [], []
    for seed in SEEDS:
        rerun_dir = PT_RESOURCE / f"seed-{seed}"
        row, ms = verified_episode(rerun_dir, seed, "ddim", 10)
        rerun_rows.append(row)
        rerun_timings.append(ms)
        record = read_json(rerun_dir / "result.json")
        if (
            tuple(
                record[k]
                for k in (
                    "initial_state_sha256",
                    "initial_observation_sha256",
                    "cuda_rng_start_sha256",
                    "cuda_rng_end_sha256",
                )
            )
            != fingerprints["fp32"][seed][:-1]
            or record["cuda_rng_before_warmup_sha256"] != record["cuda_rng_start_sha256"]
        ):
            raise ValueError(f"PyTorch rerun and TRT seed fingerprints differ: {seed}")
    if [r["warmup_predictions"] for r in rerun_rows] != [3] + [0] * 49:
        raise ValueError("PyTorch rerun did not match TensorRT warmup protocol")
    rerun_latency = latency_stats(np.concatenate(rerun_timings))
    contemporaneous = {
        "path": str(PT_RESOURCE.relative_to(ROOT)),
        "episodes": len(rerun_rows),
        "samples": sum(map(len, rerun_timings)),
        "success_count": sum(r["success"] for r in rerun_rows),
        "final_success_count": sum(r["final_success"] for r in rerun_rows),
        "failed_seeds": [r["seed"] for r in rerun_rows if not r["success"]],
        "mean_score": float(np.mean([r["max_reward"] for r in rerun_rows])),
        "policy_latency": rerun_latency,
        "speedups_against_this_rerun": {
            s["backend"]: rerun_latency["mean_ms"] / s["policy_latency"]["mean_ms"]
            for s in summaries.values()
        },
    }
    reference.update(
        backend="pytorch-fp32",
        vram=gpu_resource(PT_RESOURCE),
        mean_speedup_vs_pytorch_ddim10=1.0,
        offline_env_action=offline_metrics(None),
    )
    all_summaries = [reference, *summaries.values()]
    if len({s["vram"]["gpu_uuid"] for s in all_summaries}) != 1:
        raise ValueError("VRAM reports cover different GPUs")
    if len({s["vram"]["sampling_interval_ms"] for s in all_summaries}) != 1:
        raise ValueError("VRAM sampling cadence differs")
    summary = dict(
        scope="Published PyTorch DDIM-10 baseline and measured TensorRT baselines on the same 50 seeds.",
        gpu_seed_pair_check=(
            "For all 50 seeds both TensorRT sweeps matched the measured PyTorch rerun on initial "
            "simulator-state bytes, five initial observations, and CUDA RNG start/end state. "
            "Direct SHA256 of all 50 x_T tensors matched between TensorRT FP32 and FP16."
        ),
        offline_precision_scope=(
            "400 Golden rows x 8 commands x 7 coordinates. P99 is over all absolute element "
            "errors; mean/min cosine use 3200 per-command cosine values; gripper sign is x>0."
        ),
        contemporaneous_pytorch_rerun=contemporaneous,
        baselines=all_summaries,
    )
    publish(
        RESULTS / "can-ddim10-comparison", summary, [table_row(s) for s in all_summaries], "baselines.csv"
    )


if __name__ == "__main__":
    main()
