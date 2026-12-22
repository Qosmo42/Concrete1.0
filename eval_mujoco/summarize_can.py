"""Verify per-seed Can rollouts and aggregate the selected sampler baseline offline."""

import argparse
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
FIRST_SEED = 4300000
SHA256 = "54cacc92b29b4ef1432e4421869e4020b048b2930e7145cb57757c9149b5b7b7"
EXPECTED = {
    "task": "PickPlaceCan",
    "checkpoint_sha256": SHA256,
    "weights": "ema_model",
    "steps": 400,
    "chunks": 50,
    "control_hz": 20,
    "video_frames": 401,
    "action_chunk_shape": [1, 8, 10],
    "env_action_dim": 7,
    "policy_dtype": "torch.float32",
    "latency_unit": "ms",
    "latency_scope": "synchronized predict_action, GPU inputs and outputs, batch=1",
}


def latency_stats(samples):
    p95, p99 = np.percentile(samples, [95, 99], method="linear")
    return {"mean_ms": float(np.mean(samples)), "p95_ms": float(p95), "p99_ms": float(p99)}


def verified_episode(directory, seed, scheduler="ddpm", steps=100):
    result = json.loads((directory / "result.json").read_text())
    with np.load(directory / "actions.npz", allow_pickle=False) as trace:
        for key, shape in {
            "policy_chunks": (50, 8, 10),
            "env_actions": (400, 7),
            "rewards": (400,),
            "task_success": (400,),
            "policy_ms": (50,),
        }.items():
            array = trace[key]
            if array.shape != shape or not np.isfinite(array).all():
                raise ValueError(f"seed {seed}: invalid {key}, expected {shape}")
        rewards, successes, latencies = trace["rewards"], trace["task_success"], trace["policy_ms"]

    if successes.dtype != np.bool_ or not np.isin(rewards, [0, 1]).all():
        raise ValueError(f"seed {seed}: invalid success flags or non-binary rewards")
    if (latencies <= 0).any():
        raise ValueError(f"seed {seed}: non-positive inference latency")
    success_steps = np.flatnonzero(successes) + 1
    metrics = {
        "seed": seed,
        "max_reward": float(rewards.max()),
        "success": bool(success_steps.size),
        "first_success_step": int(success_steps[0]) if success_steps.size else None,
        "final_success": bool(successes[-1]),
        "final_reward": float(rewards[-1]),
    }
    sampler = {"scheduler": scheduler.upper() + "Scheduler", "denoising_steps": steps}
    if scheduler == "ddim":
        sampler.update(eta=0.0, timesteps=[i * (100 // steps) for i in reversed(range(steps))])
    for key, value in {**EXPECTED, **sampler, **metrics}.items():
        if key not in result or result[key] != value:
            raise ValueError(f"seed {seed}: {key} is {result.get(key)!r}, expected {value!r}")
    frames, _ = imageio_ffmpeg.count_frames_and_secs(str(directory / "rollout.mp4"))
    if frames != result["video_frames"]:
        raise ValueError(f"seed {seed}: decoded {frames} video frames")
    metrics["device"] = result["device"]
    metrics["warmup_predictions"] = result["warmup_predictions"]
    return metrics, latencies


def summarize(results_dir, reference_path, official_only, scheduler="ddpm", steps=100):
    compare_reference = scheduler == "ddpm" and steps == 100 and reference_path is not None
    if official_only and not compare_reference:
        raise ValueError("--official-only requires DDPM-100 and --reference")
    if compare_reference:
        ref = json.loads(reference_path.read_text())
        scores = {int(seed): score for seed, score in ref["max_reward_by_seed"].items()}
        if set(scores) != set(range(FIRST_SEED, FIRST_SEED + 22)) or ref["epoch"] != 350:
            raise ValueError("Expected the 22 published epoch-350 test seeds")
        if np.mean(list(scores.values())) != ref["mean_score"]:
            raise ValueError("Reference per-seed scores disagree with the published mean")

    rows, samples = [], []
    for seed in range(FIRST_SEED, FIRST_SEED + (22 if official_only else 50)):
        row, times = verified_episode(results_dir / f"seed-{seed}", seed, scheduler, steps)
        if compare_reference:
            row["official_max_reward"] = scores.get(seed)
            row["matches_official"] = row["max_reward"] == scores[seed] if seed in scores else None
        row.update(latency_stats(times))
        rows.append(row)
        samples.append(times)
    pooled = np.concatenate(samples)
    if len({row["device"] for row in rows}) != 1:
        raise ValueError("Cannot pool latency measured on different devices")
    summary = {
        "checkpoint_sha256": SHA256,
        "seed_start": rows[0]["seed"],
        "seed_end": rows[-1]["seed"],
        "episodes": len(rows),
        "control_steps": len(rows) * EXPECTED["steps"],
        "mean_score": float(np.mean([row["max_reward"] for row in rows])),
        "success_count": sum(row["success"] for row in rows),
        "final_success_count": sum(row["final_success"] for row in rows),
        "failed_seeds": [row["seed"] for row in rows if not row["success"]],
        "final_unsuccessful_seeds": [row["seed"] for row in rows if not row["final_success"]],
        "policy_latency": {
            "device": rows[0]["device"],
            "dtype": EXPECTED["policy_dtype"],
            "scope": EXPECTED["latency_scope"],
            "excluded_warmup_predictions": sum(row["warmup_predictions"] for row in rows),
            "samples": len(pooled),
            **latency_stats(pooled),
        },
    }
    if compare_reference:
        official = [row for row in rows if row["seed"] in scores]
        summary["official_comparison"] = {
            "source_url": ref["source_url"],
            "epoch": ref["epoch"],
            "published_mean_score": ref["mean_score"],
            "local_mean_score": float(np.mean([row["max_reward"] for row in official])),
            "seeds_compared": len(official),
            "matched": sum(row["matches_official"] for row in official),
            "mismatches": [
                {"seed": row["seed"], "local": row["max_reward"], "official": row["official_max_reward"]}
                for row in official
                if not row["matches_official"]
            ],
        }
    elif scheduler == "ddim":
        summary.update(
            scheduler=scheduler.upper() + "Scheduler",
            denoising_steps=steps,
            eta=0.0,
            timesteps=[i * (100 // steps) for i in reversed(range(steps))],
        )
    else:
        summary.update(scheduler="DDPMScheduler", denoising_steps=steps)
    prefix = "official_22_" if official_only else ""
    with TemporaryDirectory(dir=results_dir) as temp:
        output = Path(temp)
        with (output / "seeds.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        (output / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
        for name in ("seeds.csv", "summary.json"):
            (output / name).replace(results_dir / (prefix + name))
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scheduler", choices=("ddpm", "ddim"), default="ddpm")
    parser.add_argument("--steps", type=int, default=100)
    parser.add_argument("--results-dir", type=Path)
    parser.add_argument("--reference", type=Path, help="Optional published DDPM-100 comparison JSON")
    parser.add_argument(
        "--official-only",
        action="store_true",
        help="Verify and report just the 22 seeds in the published epoch-350 log",
    )
    args = parser.parse_args()
    if not 1 <= args.steps <= 100 or (args.scheduler == "ddpm" and args.steps != 100):
        parser.error("DDPM requires 100 steps; DDIM supports 1–100 steps")
    out = args.results_dir or ROOT / "results" / f"can-{args.scheduler}{args.steps}"
    print(
        json.dumps(summarize(out, args.reference, args.official_only, args.scheduler, args.steps), indent=2)
    )


if __name__ == "__main__":
    main()
