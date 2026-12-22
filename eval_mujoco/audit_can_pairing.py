"""Audit the initial states, CUDA noise streams and original reference for paired Can sweeps."""

from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import torch


ROOT = Path(__file__).resolve().parents[1] / "results"
TRT_DIRS = [ROOT / f"can-trt-{precision}-ddim10" for precision in ("fp32", "fp16")]
TORCH_DIR = ROOT / "can-pytorch-ddim10-vram"
REFERENCE_DIR = ROOT / "can-ddim10"


def rng_hash():
    return sha256(torch.cuda.get_rng_state().numpy().tobytes()).hexdigest()


def expected_noise(seed):
    torch.manual_seed(seed)
    start = rng_hash()
    digest = sha256()
    for _ in range(50):
        # Same draw shape/dtype and same default CUDA generator as conditional_sample.
        x_t = torch.randn((1, 16, 10), dtype=torch.float32, device="cuda")
        digest.update(x_t.cpu().numpy().tobytes())
    return start, rng_hash(), digest.hexdigest()


def main():
    rows = []
    first_chunk_errors = []
    historical_drifts = []
    for seed in range(4300000, 4300050):
        subdir = Path(f"seed-{seed}")
        records = [
            json.loads((directory / subdir / "result.json").read_text())
            for directory in [TORCH_DIR, *TRT_DIRS]
        ]
        start, end, noise = expected_noise(seed)
        checks = {
            "same_initial_physics": len({r["initial_state_sha256"] for r in records}) == 1,
            "same_five_initial_observations": len({r["initial_observation_sha256"] for r in records}) == 1,
            "rng_start_matches": all(
                r["cuda_rng_before_warmup_sha256"] == r["cuda_rng_start_sha256"] == start for r in records
            ),
            "rng_end_matches": all(r["cuda_rng_end_sha256"] == end for r in records),
            "trt_actual_noise_matches_torch_sequence": all(
                r["noise_draws"] == 50 and r["noise_sequence_sha256"] == noise for r in records[1:]
            ),
        }
        trace = subdir / "actions.npz"
        with np.load(TORCH_DIR / trace) as measured, np.load(REFERENCE_DIR / trace) as original:
            drift = {"seed": seed}
            for key in ("policy_chunks", "env_actions", "rewards", "task_success"):
                actual, base = measured[key], original[key]
                identical = np.array_equal(actual, base)
                checks[f"torch_repeat_matches_archived_{key}"] = identical
                if not identical:
                    different = (actual != base).reshape(len(base), -1).any(axis=1)
                    drift[key] = dict(
                        first_different_zero_based_index=int(np.flatnonzero(different)[0]),
                        different_time_indices=int(different.sum()),
                        max_abs=float(np.abs(actual.astype("float64") - base).max()),
                    )
            drift["first_policy_chunk_identical"] = bool(
                np.array_equal(measured["policy_chunks"][0], original["policy_chunks"][0])
            )
            if len(drift) > 2:
                historical_drifts.append(drift)
            with np.load(TRT_DIRS[0] / trace) as fp32:
                first_chunk_errors.append(
                    float(np.abs(fp32["policy_chunks"][0] - original["policy_chunks"][0]).max())
                )
        rows.append(
            dict(
                seed=seed,
                initial_state_sha256=records[0]["initial_state_sha256"],
                initial_observation_sha256=records[0]["initial_observation_sha256"],
                noise_sequence_sha256=noise,
                **checks,
            )
        )

    summary = {key: sum(bool(r[key]) for r in rows) for key in checks}
    pairing_pass = all(
        value == len(rows)
        for key, value in summary.items()
        if not key.startswith("torch_repeat_matches_archived_")
    )
    report = dict(
        pairing_pass=pairing_pass,
        historical_drifts=historical_drifts,
        archived_episodes_bitwise_identical=len(rows) - len(historical_drifts),
        seeds=len(rows),
        chunks_per_seed=50,
        passing_seed_counts=summary,
        max_fp32_vs_archived_first_chunk_abs=max(first_chunk_errors),
        methodology="Independent post-run CUDA replay of 50 default-generator torch.randn draws per seed. "
        "Checks both TRT backends' saved actual noise hashes, pre/post RNG states of all three "
        "processes, physical state, all five initial observations, and Torch vs archived traces.",
        rows=rows,
    )
    dest = ROOT / "can-trt-pairing.json"
    dest.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k: v for k, v in report.items() if k != "rows"}, indent=2))
    if not pairing_pass:
        raise SystemExit("Initial-state or noise pairing mismatch; see per-seed diagnostics")


if __name__ == "__main__":
    main()
