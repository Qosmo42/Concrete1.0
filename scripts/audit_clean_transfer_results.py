"""Check completed transfer receipts, case coverage, and actual target data costs."""

import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
DESIGN_PATH = ROOT / "configs/clean_transfer_training_v1.json"
PANEL_GROUPS = {
    "primary": ("grid", "varied"),
    "development": ("development",),
    "confirmation": ("confirmation_grid", "confirmation_varied"),
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def audit_evaluation(directory, plan, design):
    summary = read_json(directory / "summary.json")
    require(summary["protocol"] == plan["protocol"] and summary["deterministic"]
            and summary["plan_sha256"] == design["evaluation_plan_sha256"],
            f"Evaluation protocol changed in {directory}")
    panel = summary["panel"]
    if panel == "primary":
        require(summary["checkpoint_sha256"] == design["source_sha256"],
                f"Wrong source checkpoint in {directory}")
    expected_names, totals = set(), {}
    for track, track_summary in summary["tracks"].items():
        groups = {}
        steps, worker_seconds = 0, 0.0
        success_by_case = {}
        for group in PANEL_GROUPS[panel]:
            records = []
            for case in plan["tracks"][track]["panels"][group]:
                stem = f"{track}__{case['case_id']}"
                expected_names.add(stem)
                row = read_json(directory / "episodes" / f"{stem}.json")
                expected = case | {"track": track, "case_id": stem}
                require(all(row.get(key) == value for key, value in expected.items()),
                        f"Changed case settings in {directory}/{stem}")
                require(0 < row["physical_steps"] <= plan["tracks"][track]["episode_cap"]
                        and math.isclose(row["sim_time_s"], row["physical_steps"] * plan["timestep_s"],
                                         rel_tol=0, abs_tol=1e-8), f"Invalid clock in {directory}/{stem}")
                trace = directory / "trajectories" / f"{stem}.npz"
                require(sha256(trace) == row["trajectory_sha256"], f"Changed trace in {directory}/{stem}")
                with np.load(trace, allow_pickle=False) as archive:
                    poses = archive["poses_speed_action"]
                    finish_steps = archive["native_lap_steps"].tolist()
                require(poses.shape == (row["physical_steps"] + 1, 5) and np.isfinite(poses).all()
                        and np.max(np.abs(poses[:, 4])) <= 1.0 and finish_steps == row["native_lap_steps"],
                        f"Incomplete full-rate trace in {directory}/{stem}")
                contact = row["first_rectangle_contact_step"]
                require((contact is not None) == row["terminal_wall_contact"]
                        and (contact is None or contact == row["physical_steps"]),
                        f"Wall contact evidence disagrees in {directory}/{stem}")
                clean = (row["termination_reason"] == "lap_completed" and contact is None
                         and not row["terminal_ttc_triggered"]
                         and row["verified_lap_count"] == case["target_laps"])
                require(clean == row["clean"], f"Clean-lap label disagrees in {directory}/{stem}")
                records.append(row)
                success_by_case[stem] = clean
                steps += row["physical_steps"]
                worker_seconds += row["wall_time_s"]
            groups[group] = {
                "episodes": len(records), "clean": sum(row["clean"] for row in records),
                "physical_contact": sum(row["terminal_wall_contact"] for row in records),
                "native_ttc": sum(row["terminal_ttc_triggered"] for row in records),
                "stop_reasons": dict(Counter(row["termination_reason"] for row in records)),
            }
        clean = sum(group["clean"] for group in groups.values())
        passed = (clean >= plan["development_clean_required"] if panel == "development"
                  else all(group["clean"] >= plan["minimum_clean_per_primary_panel"] for group in groups.values()))
        expected_summary = dict(panels=groups, clean=clean, episodes=len(success_by_case), passed=passed,
                                physics_steps=steps)
        require(all(track_summary.get(key) == value for key, value in expected_summary.items()),
                f"Summary disagrees with receipts in {directory}/{track}")
        totals[track] = expected_summary | {"episode_worker_seconds": worker_seconds,
                                             "success_by_case": success_by_case}
    require(summary["traces_verified"] == len(expected_names)
            and expected_names == {path.stem for path in (directory / "episodes").glob("*.json")}
            and expected_names == {path.stem for path in (directory / "trajectories").glob("*.npz")},
            f"Unexpected or missing episode artifacts in {directory}")
    runtime = directory / "runtime_sha256.json"
    runtime_files = read_json(runtime) if runtime.is_file() else summary.get("bound_files", {})
    runtime_drift = [name for name, digest in runtime_files.items()
                     if not (ROOT / name).is_file() or sha256(ROOT / name) != digest]
    return {"directory": str(directory), "panel": panel, "checkpoint_sha256": summary["checkpoint_sha256"],
            "run_wall_seconds": summary.get("run_wall_s"), "runtime_files_bound": len(runtime_files),
            "runtime_files_differing_from_checkout": sorted(runtime_drift), "tracks": totals}


def audit_training(directory, dataset, design, plan, plan_sha, zero_shot_sha):
    provenance = read_json(directory / "training_provenance.json")
    context = provenance["context"]
    environment = context["environment"]
    track = environment["track_name"]
    require(track in design["adaptation_tracks"] and provenance["source_sha256"] == design["source_sha256"]
            and context["evaluation_plan_sha256"] == plan_sha
            and context["design_sha256"] == sha256(DESIGN_PATH)
            and context["zero_shot_summary_sha256"] == zero_shot_sha,
            f"Unexpected training lineage in {directory}")
    budget = provenance["target_transitions"]
    ladder = design["target_transition_budgets"]
    stages = provenance["collection"]
    require(budget in ladder[1:] and [stage["budget"] for stage in stages] == ladder[1:ladder.index(budget) + 1],
            f"Wrong target prefix in {directory}")
    groups = plan["tracks"][track]["panels"]
    cases = [case for group in groups.values() for case in group]
    reserved = {0} | {case["start_index"] for case in cases}
    held_out_seeds = {case[key] for case in cases for key in ("environment_seed", "policy_seed")}
    centerline_path = next(asset for asset in plan["tracks"][track]["asset_sha256"] if asset.endswith("_centerline.csv"))
    centerline = np.loadtxt(ROOT / centerline_path, delimiter=",", usecols=(0, 1))
    index_count = len(centerline) - int(np.linalg.norm(centerline[0] - centerline[-1]) < 1e-8)
    radius = plan["training_spawn_neighbor_exclusion"]
    blocked = {(index + offset) % index_count for index in reserved for offset in range(-radius, radius + 1)}
    require(reserved == set(context["reserved_starts"]) and blocked == set(context["excluded_reset_indices"]),
            f"Holdout reset guard changed in {directory}")
    observed, attempts, empty_resets = 0, 0, 0
    collection_s = 0.0
    collection_seeds = set()
    for stage in stages:
        data_path, metadata_path = (dataset / stage[key] for key in ("data_file", "metadata_file"))
        require(data_path.parent == dataset and metadata_path.parent == dataset,
                f"Nonlocal collection artifact in {directory}")
        require(sha256(data_path) == stage["data_sha256"]
                and sha256(metadata_path) == stage["metadata_sha256"], f"Target data changed in {directory}")
        metadata = read_json(metadata_path)
        require(metadata["context"] == context and all(metadata[key] == stage[key] for key in (
            "budget", "transitions_added", "collection_wall_s", "data_file", "data_sha256")),
            f"Conflicting collection receipts in {directory}")
        count = stage["transitions_added"]
        require(observed + count == stage["budget"], f"Noncontiguous prefix in {directory}")
        with np.load(data_path, allow_pickle=False) as data:
            x, y = data["observations"], data["steering"]
            require(x.shape == (count, 39) and y.shape == (count, 1) and np.isfinite(x).all()
                    and np.isfinite(y).all() and np.max(np.abs(y)) <= 1.0,
                    f"Invalid labeled transition archive in {directory}")
        for rollout in metadata["rollouts"]:
            stop = rollout["sample_end"]
            index, seed = rollout["start_index"], rollout["seed"]
            require(rollout["sample_begin"] == observed and observed <= stop <= stage["budget"]
                    and 0 <= index < index_count and index not in blocked
                    and seed not in held_out_seeds and seed not in collection_seeds,
                    f"Unexpected collection rollout in {directory}")
            collection_seeds.add(seed)
            attempts += 1
            empty_resets += stop == observed
            observed = stop
        require(observed == stage["budget"], f"Incomplete target rollout accounting in {directory}")
        collection_s += stage["collection_wall_s"]
    updates = design["epochs"] * math.ceil(budget / design["batch_size"])
    require(provenance["optimizer"] == {"name": design["optimizer"], "learning_rate": design["learning_rate"],
                                       "epochs": design["epochs"], "batch_size": design["batch_size"],
                                       "updates_per_arm": updates}, f"Optimizer design changed in {directory}")
    arms = provenance["arms"]
    for name, arm in arms.items():
        require(name in {"pretrained", "scratch"} and arm["checkpoint"] == f"{name}.pt"
                and sha256(directory / arm["checkpoint"]) == arm["checkpoint_sha256"]
                and len(arm["training_mse"]) == design["epochs"]
                and all(math.isfinite(loss) and loss >= 0.0 for loss in arm["training_mse"]),
                f"Unrecognized or changed arm checkpoint in {directory}")
    return {"directory": str(directory), "track": track, "target_transitions": budget,
            "target_simulated_seconds": budget * plan["timestep_s"], "reset_attempts": attempts,
            "zero_transition_resets": empty_resets, "collection_wall_seconds": collection_s,
            "optimizer_updates_per_arm": updates, "arms": arms}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zero-shot", required=True, type=Path)
    parser.add_argument("--evaluation", action="append", type=Path, default=[])
    parser.add_argument("--training", action="append", nargs=2, metavar=("RESULT", "DATASET"), default=[], type=Path)
    args = parser.parse_args()
    design = read_json(DESIGN_PATH)
    plan_path = ROOT / design["evaluation_plan"]
    plan_sha = sha256(plan_path)
    require(plan_sha == design["evaluation_plan_sha256"], "Frozen transfer plan changed")
    require(sha256(ROOT / design["source_checkpoint"]) == design["source_sha256"],
            "Frozen Melbourne checkpoint changed")
    plan = read_json(plan_path)
    for settings in plan["tracks"].values():
        require(all(sha256(ROOT / name) == digest for name, digest in settings["asset_sha256"].items()),
                "Frozen track asset changed")
    zero_shot = audit_evaluation(args.zero_shot, plan, design)
    require(zero_shot["panel"] == "primary" and set(zero_shot["tracks"]) == set(plan["tracks"]),
            "Expected the complete four-track zero-shot primary summary")
    zero_shot_sha = sha256(args.zero_shot / "summary.json")
    result = {"evaluation_plan_sha256": plan_sha, "zero_shot_summary_sha256": zero_shot_sha,
              "evaluations": [zero_shot, *(audit_evaluation(path, plan, design) for path in args.evaluation)],
              "training": [audit_training(path, dataset, design, plan, plan_sha, zero_shot_sha)
                           for path, dataset in args.training]}
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
