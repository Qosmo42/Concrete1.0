"""Run the fixed 50-seed Can diffusion-policy baseline, one environment and one GPU policy at a time."""

import argparse
import fcntl
import json
import os
import random
from pathlib import Path
from tempfile import TemporaryDirectory

from run_can import ROOT, make_env, prepare_policy, rollout

import numpy as np
import torch

FIRST_SEED = 4300000
CHECKPOINT_SHA256 = "54cacc92b29b4ef1432e4421869e4020b048b2930e7145cb57757c9149b5b7b7"
WARMUP = 3


def finished(path, seed, scheduler, steps):
    if not path.exists():
        return False
    meta = json.loads((path / "result.json").read_text())
    with np.load(path / "actions.npz") as trace:
        ms = trace["policy_ms"]
        valid_times = ms.shape == (50,) and np.isfinite(ms).all() and (ms > 0).all()
    if not (
        valid_times
        and meta["seed"] == seed
        and meta["steps"] == 400
        and meta["scheduler"] == scheduler
        and meta["denoising_steps"] == steps
        and meta["checkpoint_sha256"] == CHECKPOINT_SHA256
        and (path / "rollout.mp4").is_file()
    ):
        raise ValueError(f"Existing result failed validation: {path}")
    return True


def run(out, scheduler, steps):
    checkpoint = ROOT / "data/can/official.ckpt"
    policy, cfg = prepare_policy(checkpoint, FIRST_SEED, scheduler, steps)
    if policy.num_inference_steps != steps or policy.dtype != torch.float32:
        raise ValueError("Expected the selected step count and a float32 policy")

    warmup = WARMUP
    for seed in range(FIRST_SEED, FIRST_SEED + 50):
        path = out / f"seed-{seed}"
        if finished(path, seed, type(policy.noise_scheduler).__name__, steps):
            continue
        print(f"Starting seed {seed}", flush=True)
        random.seed(seed)
        np.random.seed(seed)
        with TemporaryDirectory(dir=out, prefix=".episode-") as temp:
            stage = Path(temp) / "result"
            stage.mkdir()
            env = make_env(cfg.shape_meta.obs)
            try:
                result = rollout(env, policy, cfg, seed, stage, measure=True, warmup=warmup)
            finally:
                env.env.close()
            result.update(
                checkpoint_sha256=CHECKPOINT_SHA256,
                warmup_predictions=warmup,
                policy_dtype=str(policy.dtype),
                latency_unit="ms",
                latency_scope="synchronized predict_action, GPU inputs and outputs, batch=1",
            )
            (stage / "result.json").write_text(json.dumps(result, indent=2) + "\n")
            stage.rename(path)
        warmup = 0
        print(
            f"Finished seed {seed}, max_reward={result['max_reward']}, "
            f"first_success={result['first_success_step']}, final_success={result['final_success']}",
            flush=True,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scheduler", choices=("ddpm", "ddim"), default="ddpm")
    parser.add_argument("--steps", type=int, default=100)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    out = args.output_dir or ROOT / "results" / f"can-{args.scheduler}{args.steps}"
    out.mkdir(parents=True, exist_ok=True)
    # The lock is released automatically if an interrupted sweep needs to resume.
    fd = os.open(out, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(out, args.scheduler, args.steps)
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
