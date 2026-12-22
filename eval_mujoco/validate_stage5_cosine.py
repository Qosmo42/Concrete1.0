"""Locate raw command cosine outliers and measure their actual SO(3) separation."""

import argparse
import json

import h5py
import numpy as np
from scipy.spatial.transform import Rotation

from validate_native_can import ROOT, hash_file


def compare_commands(actual, golden):
    cosine = (actual * golden).sum(-1) / (np.linalg.norm(actual, axis=-1) * np.linalg.norm(golden, axis=-1))
    actual_rot, golden_rot = actual[..., 3:6], golden[..., 3:6]
    actual_norm, golden_norm = (np.linalg.norm(rot, axis=-1) for rot in (actual_rot, golden_rot))
    opposite = (actual_rot * golden_rot).sum(-1) < 0
    near_pi = (np.abs(actual_norm - np.pi) <= np.deg2rad(10)) & (
        np.abs(golden_norm - np.pi) <= np.deg2rad(10)
    )
    relative = Rotation.from_rotvec(golden_rot.reshape(-1, 3)).inv() * Rotation.from_rotvec(
        actual_rot.reshape(-1, 3)
    )
    degrees = np.rad2deg(relative.magnitude()).reshape(cosine.shape)
    branch = opposite & near_pi & (degrees <= 5)
    return dict(
        cosine=cosine, actual_norm=actual_norm, golden_norm=golden_norm, angles=degrees, branch=branch
    )


def run(arm3=False):
    out = ROOT / "results/can-stage5"
    golden_file = ROOT / "calibration/can-ddim10/golden.h5"
    with h5py.File(golden_file) as h5:
        golden = h5["outputs/env_action"][:].astype(np.float64)
        seeds, steps, phases = (h5[f"index/{key}"][:] for key in ("seed", "step", "phase"))
        phase_labels = json.loads(h5.attrs["manifest"])["phases"]

    archives = {
        "arm0": ROOT / "results/can-stage4-quant/fp8-edges-plus/offline.npz",
    }
    candidates = ("arm3",) if arm3 else ("arm1", "arm2")
    archives.update({name: out / name / "offline.npz" for name in candidates})
    measured = {}
    for arm, path in archives.items():
        with np.load(path, allow_pickle=False) as archive:
            np.testing.assert_array_equal(archive["sample_ids"], np.arange(len(golden)))
            measured[arm] = compare_commands(archive["env_action"].astype(np.float64), golden)

    baseline = measured["arm0"]["cosine"]
    noteworthy = np.logical_or.reduce([x["branch"] | (x["cosine"] < 0.99) for x in measured.values()])
    records = []
    for row, command in np.argwhere(noteworthy):
        measurements = {}
        for arm, result in measured.items():
            measurements[arm] = dict(
                cosine=float(result["cosine"][row, command]),
                candidate_rotvec_norm_deg=float(np.rad2deg(result["actual_norm"][row, command])),
                geodesic_deg=float(result["angles"][row, command]),
                near_pi_branch_crossing=bool(result["branch"][row, command]),
            )
        records.append(
            dict(
                row=int(row),
                command_index=int(command),
                seed=int(seeds[row]),
                observation_step=int(steps[row]),
                phase=phase_labels[int(phases[row])],
                golden_rotvec_norm_deg=float(np.rad2deg(measured["arm0"]["golden_norm"][row, command])),
                arms=measurements,
            )
        )
    summary = {}
    for arm, result in measured.items():
        cosine = result["cosine"]
        branch = result["branch"]
        branch_union = branch | measured["arm0"]["branch"]
        delta = cosine - baseline
        summary[arm] = dict(
            mean_cosine=float(cosine.mean()),
            minimum_cosine=float(cosine.min()),
            commands_below_0_99=int((cosine < 0.99).sum()),
            near_pi_branch_crossings=int(branch.sum()),
            branch_crossing_max_geodesic_deg=float(result["angles"][branch].max()) if branch.any() else None,
            mean_cosine_delta_from_arm0=float(delta.mean()),
            contribution_from_branch_commands=float(delta[branch_union].sum() / cosine.size),
            contribution_from_other_commands=float(delta[~branch_union].sum() / cosine.size),
        )
    report = dict(
        input_sha256={
            str(path.relative_to(ROOT)): hash_file(path) for path in [golden_file, *archives.values()]
        },
        commands=int(baseline.size),
        criterion="Both rotation-vector norms within 10° of pi, vector dot product negative, "
        "and the true SO(3) relative angle at most 5°. Raw cosine uses the full 7-component command.",
        contribution_denominator=int(baseline.size),
        summary=summary,
        noteworthy_commands=records,
    )
    directory = out / "arm3" if arm3 else out
    (directory / "cosine-audit.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm3", action="store_true", help="Compare the plugin-free arm to frozen Arm 0")
    run(parser.parse_args().arm3)
