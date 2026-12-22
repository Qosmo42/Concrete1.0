"""Fixed-x_T accuracy of the frozen native Can graph with one replacement U-Net."""

import argparse
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

import h5py
import numpy as np

from validate_native_can import ROOT, FIELDS, check_imports, compare, hash_file, inputs_at


def split_rows(h5):
    manifest = json.loads(h5.attrs["manifest"])
    seeds = np.array([t["seed"] for t in manifest["trajectories"]])
    if len(seeds) != 10 or len(np.unique(seeds)) != 10:
        raise ValueError("Expected ten distinct Golden demonstration seeds")
    row_seed = h5["index/seed"][:]
    cuts = [np.flatnonzero(np.isin(row_seed, s)) for s in (seeds[:8], seeds[8:])]
    if [len(rows) for rows in cuts] != [320, 80] or set(np.unique(row_seed)) != set(seeds):
        raise ValueError("Unexpected trajectory split")
    if any(np.count_nonzero(row_seed == seed) != 40 for seed in seeds):
        raise ValueError("Expected forty observation histories per trajectory")
    return seeds, *cuts


def byte_equal(left, right):
    return left.shape == right.shape and left.dtype == right.dtype and left.tobytes() == right.tobytes()


def scores(arrays, refs, rows, h5, timesteps):
    result = compare(arrays, refs, rows, timesteps)
    seeds, steps, phases = (h5[f"index/{key}"][rows] for key in ("seed", "step", "phase"))
    labels = json.loads(h5.attrs["manifest"])["phases"]
    where = {
        int(row): {
            "row": int(row),
            "seed": int(seed),
            "observation_step": int(step),
            "phase": labels[int(phase)],
        }
        for row, seed, step, phase in zip(rows, seeds, steps, phases)
    }
    for field in FIELDS:
        worst = result["fields"][field]["worst"]
        worst.update(where[worst["sample_id"]])
    result["flips"] = []
    for row, action_index in result["flipped_sample_and_chunk_indices"]:
        ix = int(np.searchsorted(rows, row))
        result["flips"].append(
            dict(
                **where[row],
                action_index=action_index,
                golden=float(refs["env_action"][ix, action_index, 6]),
                measured=float(arrays["env_action"][ix, action_index, 6]),
            )
        )
    result["rows"] = len(rows)
    result["commands"] = 8 * len(rows)
    result["observation_seeds"] = sorted(set(map(int, seeds)))
    result["phase_counts"] = {label: int(np.count_nonzero(phases == i)) for i, label in enumerate(labels)}
    result["nonfinite_outputs"] = 0  # All six arrays were checked before reduction.
    return result


def run(args):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", args.variant):
        raise ValueError("Invalid variant name")
    outputs = ROOT / "results/can-stage4-quant" / args.variant
    outputs.mkdir(exist_ok=True, parents=True)
    stem = "offline_selection" if args.selection_only else "offline"
    golden = ROOT / "calibration/can-ddim10/golden.h5"
    build = ROOT / "build/stage3"
    sys.path.insert(0, str(build))
    import can_native

    check_imports()
    binary = Path(can_native.__file__).resolve()
    s3 = json.loads((ROOT / "results/can-graph-ab/precision/summary.json").read_text())
    binary_hash = hash_file(binary)
    if binary.parent != build.resolve() or binary_hash != s3["binary_sha256"]:
        raise ValueError("The loaded runtime differs from the frozen stage 3 binary")
    vision = ROOT / "artifacts/can-stage2/vision_rgb.engine"
    metadata = ROOT / "artifacts/can-stage2/runtime_meta.json"
    baseline = ROOT / "artifacts/can-onnx/trt-fp16/noise_pred_net.engine"
    split = ROOT / "artifacts/can-stage4/calibration/split.json"
    unet = args.unet or (
        baseline
        if args.variant == "fp16"
        else ROOT / "artifacts/can-stage4" / args.variant / "noise_pred_net.engine"
    )
    hashes = {}
    for p in (vision, metadata, golden, unet):
        key = str(p.resolve().relative_to(ROOT))
        hashes[key] = hash_file(p)
        if p != unet or p == baseline:
            if hashes[key] != s3["files_sha256"][key]:
                raise ValueError(f"Stage 3 fingerprint mismatch for {p}")
    hashes[str(split.relative_to(ROOT))] = hash_file(split)
    target = outputs / (stem + ".json")
    if target.exists() and json.loads(target.read_text())["input_sha256"] != hashes:
        raise ValueError("A different engine was measured in this variant directory")
    report = dict(
        variant=args.variant,
        mode="selection" if args.selection_only else "final",
        graph=True,
        runtime_sha256=binary_hash,
        input_sha256=hashes,
        reference="PyTorch FP32 DDIM-10 Golden",
        timestep_effect="Epsilon and x_prev are measured along the candidate's own ten-step trajectory.",
        acceptance_rule="Every diagnostic field finite and no positive/nonpositive gripper sign changes "
        "on the evaluated set. The 1e-3 field gates are additional diagnostics.",
    )
    start = perf_counter()
    with h5py.File(golden) as h5:
        seeds, train, holdout = split_rows(h5)
        actual_split = json.loads(split.read_text())
        np.testing.assert_array_equal(actual_split["calibration_rows"], train)
        np.testing.assert_array_equal(actual_split["holdout_rows"], holdout)
        np.testing.assert_array_equal(actual_split["calibration_seeds"], seeds[:8])
        np.testing.assert_array_equal(actual_split["holdout_seeds"], seeds[8:])
        if actual_split["golden_sha256"] != hashes[str(golden.relative_to(ROOT))]:
            raise ValueError("Golden has changed since calibration")
        ids = train if args.selection_only else np.arange(len(train) + len(holdout))
        ts = h5["scheduler/timesteps"][:]
        np.testing.assert_array_equal(ts, np.arange(90, -1, -10))
        np.testing.assert_array_equal(actual_split["timesteps"], ts)
        report.update(
            calibration_seeds=seeds[:8].tolist(),
            holdout_seeds=seeds[8:].tolist(),
            sample_ids=ids.tolist(),
            expected_rows=len(ids),
            timesteps=ts.tolist(),
        )
        report["scored_steps"] = len(ids) * len(ts)
        # Slice only evaluated rows from Golden. Selection mode never reads holdout inputs or target values.
        refs = {f: h5["outputs/" + f][ids] for f in FIELDS}
        data = {f: np.full_like(r, np.nan) for f, r in refs.items()}
        comparison_cmd = np.empty((8, 7), dtype=np.float32)
        production_rows = ids[np.linspace(0, len(ids) - 1, 4, dtype=int)]
        failures = []
        try:
            rt = can_native.Runtime(
                str(vision), str(unet), str(metadata), external_proprio=True, cuda_graph=True
            )
        except RuntimeError as exc:
            report.update(runtime_construction_failed=str(exc), passed=False)
            target.write_text(json.dumps(report, indent=2) + "\n")
            raise
        for i, row in enumerate(ids):
            obs = inputs_at(h5, row)
            noise = h5["inputs/x_T"][row][None]
            tensors = [
                data[name][i]
                for name in ("env_action", "global_cond", "eps", "prev_sample", "action_pred", "action")
            ]
            try:
                rt.debug_into(*obs.values(), *tensors, noise)
                if not all(np.isfinite(a).all() for a in tensors):
                    raise ValueError("Nonfinite debug output")
                if row in production_rows:
                    rt.predict_into(*obs.values(), comparison_cmd, noise)
                    if not byte_equal(comparison_cmd, data["env_action"][i]):
                        raise ValueError("Production and debug output differ")
            except (RuntimeError, ValueError) as exc:
                failures.append({"row": int(row), "error": str(exc)})
        del rt
        report.update(failed_rows=failures, production_checks=production_rows.tolist())
        if not failures:
            sets = {"calibration_320": train}
            if not args.selection_only:
                sets.update(holdout_80=holdout, all_400=ids)
            report["scores"] = {}
            for label, rows in sets.items():
                indices = np.searchsorted(ids, rows)
                report["scores"][label] = scores(
                    {k: a[indices] for k, a in data.items()},
                    {k: a[indices] for k, a in refs.items()},
                    rows,
                    h5,
                    ts,
                )
            report["passed"] = (
                report["scores"]["calibration_320" if args.selection_only else "all_400"][
                    "gripper_sign_flips"
                ]
                == 0
            )
        else:
            report["passed"] = False
    check_imports()
    report["wall_seconds"] = perf_counter() - start
    with TemporaryDirectory(dir=outputs) as tmp:
        stage = Path(tmp)
        np.savez_compressed(stage / (stem + ".npz"), sample_ids=ids, **data)
        (stage / target.name).write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        (stage / (stem + ".npz")).replace(outputs / (stem + ".npz"))
        (stage / target.name).replace(target)
    print(f"{target} passed={report['passed']}, failures={len(failures)}")
    for label, measured in report.get("scores", {}).items():
        print(
            label,
            "flips",
            measured["gripper_sign_flips"],
            "max_abs",
            measured["fields"]["env_action"]["max_abs"],
            "P99 position mm / angle deg",
            measured["position_p99_mm"],
            measured["p99_rotation_deg"],
            flush=True,
        )
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("variant")
    parser.add_argument("--unet", type=Path, help="Override the U-Net engine path")
    parser.add_argument(
        "--selection-only", action="store_true", help="Evaluate only the eight calibration trajectories"
    )
    run(parser.parse_args())
