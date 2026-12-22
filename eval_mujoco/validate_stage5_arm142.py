"""Remeasure all three fixed-noise arms, retaining failed quality gates and per-command evidence."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from typing import cast
import h5py
import numpy as np

from validate_native_can import FIELDS, ROOT, hash_file
from validate_stage5 import run, split_rows, split_scores
from validate_stage5_cosine import compare_commands


ARMS = ("arm1", "arm4", "arm2")
STAGE = ROOT / "results/can-stage5"
OUT = STAGE / "closedloop-arm142"
PLUGIN = ROOT / "build/stage5/libcan_plugins.so"
GOLDEN = ROOT / "calibration/can-ddim10/golden.h5"


def directory(arm):
    return (STAGE if arm == "arm4" else OUT) / arm


def fingerprints():
    """Require the original plugin, runtime, Golden, split, vision and both frozen engines."""
    baseline = json.loads((STAGE / "closedloop/run.json").read_text())
    frozen = json.loads((STAGE / "arm1/offline.json").read_text())
    inputs = {
        path: digest
        for path, digest in frozen["input_sha256"].items()
        if not path.startswith("artifacts/can-stage5/")
    }
    for path, digest in inputs.items():
        if hash_file(ROOT / path) != digest:
            raise ValueError(f"Frozen input changed: {path}")
    plugin = hash_file(PLUGIN)
    binary = hash_file(next((ROOT / "build/stage3").glob("can_native.*.so")))
    if binary != baseline["runtime_sha256"]:
        raise ValueError("Changed Stage 3 runtime")
    config = {}
    for arm in ARMS:
        engine = f"artifacts/can-stage5/{arm}/noise_pred_net.engine"
        digest = hash_file(ROOT / engine)
        if arm != "arm4":
            old = baseline["arms"][arm]
            if digest != old["unet_sha256"] or plugin != old["plugin_sha256"]:
                raise ValueError(f"Changed frozen engine or plugin for {arm}")
        config[arm] = dict(
            arm=arm,
            input_sha256={**inputs, engine: digest},
            runtime_sha256=binary,
            plugin_sha256=plugin,
            row_permutation_seed=4300000,
            timesteps=list(range(90, -1, -10)),
            production_calls_per_mode=400,
            scored_steps=4000,
        )
    return config


def read_outputs(path, expected):
    report = json.loads((path / "offline.json").read_text())
    for key, value in expected.items():
        if report[key] != value:
            raise ValueError(f"Configuration mismatch at {path}: {key}")
    with np.load(path / "offline.npz", allow_pickle=False) as archive:
        np.testing.assert_array_equal(archive["sample_ids"], np.arange(400))
        data = {key: archive[key] for key in FIELDS}
    for key, array in data.items():
        if (
            not np.isfinite(array).all()
            or sha256(array.tobytes()).hexdigest() != report["graph_parity"][key]["sha256"]
        ):
            raise ValueError(f"Invalid or changed output at {path}: {key}")
    return report, data


def diagnostics(h5, outputs):
    golden = h5["outputs/env_action"][:]
    indices = {key: h5["index/" + key][:] for key in ("seed", "step", "phase")}
    phases = json.loads(h5.attrs["manifest"])["phases"]
    measurements = {}
    for arm, data in outputs.items():
        actual = data["env_action"]
        metrics = compare_commands(actual.astype(np.float64), golden.astype(np.float64))
        metrics["position"] = 1000 * np.linalg.norm(actual[..., :3] - golden[..., :3], axis=-1)
        metrics["flip"] = (actual[..., 6] > 0) != (golden[..., 6] > 0)
        measurements[arm] = metrics
    reference = measurements["arm2"]
    results = {}
    for arm, item in measurements.items():
        cosine, branch = item["cosine"], item["branch"]
        position, angle, flip = item["position"], item["angles"], item["flip"]
        noteworthy = branch | (cosine < 0.99) | (position > 7.5) | (angle > 2.5) | flip
        records = []
        for row, action in np.argwhere(noteworthy):
            records.append(
                dict(
                    row=int(row),
                    command_index=int(action),
                    seed=int(indices["seed"][row]),
                    observation_step=int(indices["step"][row]),
                    phase=phases[int(indices["phase"][row])],
                    cosine=float(cosine[row, action]),
                    arm2_cosine=float(reference["cosine"][row, action]),
                    near_pi_branch_crossing=bool(branch[row, action]),
                    gripper_flip=bool(flip[row, action]),
                    position_mm=float(position[row, action]),
                    geodesic_deg=float(angle[row, action]),
                    golden_rotvec_norm_deg=float(np.rad2deg(item["golden_norm"][row, action])),
                    actual_rotvec_norm_deg=float(np.rad2deg(item["actual_norm"][row, action])),
                )
            )
        union = reference["branch"] | branch
        delta = cosine - reference["cosine"]
        results[arm] = dict(
            commands=int(cosine.size),
            branch_count=int(branch.sum()),
            position_above_7_5_mm=int((position > 7.5).sum()),
            rotation_above_2_5_deg=int((angle > 2.5).sum()),
            mean_cosine_delta_from_arm2=float(delta.mean()),
            branch_contribution_to_delta=float(delta[union].sum() / delta.size),
            other_contribution_to_delta=float(delta[~union].sum() / delta.size),
            noteworthy_commands=records,
        )
    return results


def compare(reports, outputs):
    with h5py.File(GOLDEN, "r") as h5:
        _, cal, hold = split_rows(h5)
        subsets = {"calibration_320": cal, "holdout_80": hold, "all_400": np.arange(400)}
        ts = cast(h5py.Dataset, h5["scheduler/timesteps"])[:]
        paired = {
            arm: split_scores(outputs["arm4"], outputs[arm], subsets, h5, ts) for arm in ("arm1", "arm2")
        }
        diagnosis = diagnostics(h5, outputs)
    return dict(
        arm4_vs_golden=reports["arm4"]["scores"],
        arm4_vs_arm1=paired["arm1"],
        arm4_vs_arm2=paired["arm2"],
        gates_vs_golden={arm: report["gates"] for arm, report in reports.items()},
        passed_vs_golden={arm: report["passed"] for arm, report in reports.items()},
        criterion="All 400 frames against Golden determine acceptance. Zero-based rows and action indices. "
        "Per-command flags (position >7.5 mm, SO(3) angle >2.5°, cosine <0.99, flip or branch) "
        "are diagnostics only. Branch: both rotation-vector norms within 10° of pi, negative dot "
        "product and SO(3) angle <=5°. Contribution sums the raw cosine deltas versus Arm 2 over "
        "the union of both arms' branch commands, divided by all 3200 commands.",
        diagnostics_vs_golden=diagnosis,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare-only", action="store_true", help="Require all three measured archives")
    args = parser.parse_args()
    config = fingerprints()
    outputs, reports, digests = {}, {}, {}
    for arm in ARMS:
        path = directory(arm)
        if not (path / "offline.json").exists() and not args.compare_only:
            print(f"Measuring {arm} with Graph OFF and ON", flush=True)
            run(arm, PLUGIN, output_dir=path)
        reports[arm], outputs[arm] = read_outputs(path, config[arm])
        for name in ("offline.json", "offline.npz"):
            digests[str((path / name).relative_to(ROOT))] = hash_file(path / name)
        print(f"{arm}: passed={reports[arm]['passed']}, gates={reports[arm]['gates']}", flush=True)
    comparison = compare(reports, outputs)
    comparison["input_sha256"] = digests
    with TemporaryDirectory(dir=OUT) as tmp:
        target = OUT / "offline-comparison.json"
        stage = Path(tmp) / target.name
        stage.write_text(json.dumps(comparison, indent=2, allow_nan=False) + "\n")
        stage.replace(target)
    print(target)


if __name__ == "__main__":
    main()
