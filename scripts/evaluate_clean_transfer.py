"""Run frozen policies on preregistered, disjoint F110 circuit panels."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

import evaluate_clean_laps as base
from racing.clean_lap_env import CleanLapRaceEnv
from racing.collision_detectors import OccupancyMap
from racing.tracks import TrackRegistry

PLAN = base.ROOT / "configs/clean_transfer_v1.json"
PLAN_SHA = "d07c501a42233f84d6eb9e0ee5f853efcbf0062d2b7dbdcf14b6188f2df28c8d"
PANELS = {"primary": ("grid", "varied"), "development": ("development",),
          "confirmation": ("confirmation_grid", "confirmation_varied")}


def load_plan():
    if base.sha256(PLAN) != PLAN_SHA:
        raise ValueError("Transfer protocol differs from the preregistration")
    return json.loads(PLAN.read_text(encoding="utf-8"))


def get_cases(plan, tracks, panel):
    """Cycle through tracks instead of scheduling one whole track at a time."""
    groups = [[dict(row, track=name) for group in PANELS[panel]
               for row in plan["tracks"][name]["panels"][group]] for name in tracks]
    return [case for bundle in zip(*groups) for case in bundle]


def verify_reset_separation(plan, name, track_count):
    """Reject accidental overlap across development, zero-shot and confirmation."""
    cases = [row for group in plan["tracks"][name]["panels"].values() for row in group]
    inds = [row["start_index"] for row in cases]
    if any(not 0 <= index < track_count for index in inds):
        raise ValueError(f"Invalid start index on {name}")
    if any(min((a-b) % track_count, (b-a) % track_count) <= 6
           for i, a in enumerate(inds) for b in inds[i+1:]):
        raise ValueError(f"Overlapping start neighborhoods on {name}")


def validate_assets(plan, track_name):
    spec = plan["tracks"][track_name]
    if any(base.sha256(base.ROOT / asset) != digest for asset, digest in spec["asset_sha256"].items()):
        raise ValueError(f"Frozen track assets changed: {track_name}")


def initialize(checkpoint, output):
    base.initialize(checkpoint, output, "cpu", False)
    global TRANSFER
    TRANSFER = load_plan()


def execute(job):
    name = job["track"]
    base.PLAN = dict(track=name, fixed_speed_mps=TRANSFER["fixed_speed_mps"], timestep_s=TRANSFER["timestep_s"],
                     episode_cap=TRANSFER["tracks"][name]["episode_cap"])
    return base.run_case(dict(job, case_id=name + "__" + job["case_id"]))


def verify_record(result, output, track, occ):
    trace = output / "trajectories" / (result["case_id"] + ".npz")
    if base.sha256(trace) != result["trajectory_sha256"]:
        raise ValueError(f"Corrupt trace: {trace.name}")
    with np.load(trace, allow_pickle=False) as data:
        states = data["poses_speed_action"]
        steps = data["native_lap_steps"].tolist()
    if (states.shape != (result["physical_steps"] + 1, 5)
            or not np.isfinite(states).all()
            or np.max(np.abs(states[:, 4])) > 1
            or not np.allclose(states[0, :3], base.make_pose(track, result), atol=1e-10, rtol=0)
            or steps != result["native_lap_steps"]):
        raise ValueError(f"Invalid full-rate trace: {trace.name}")
    verification = base.audit_path(track, occ, states[:, :3], steps)
    for key, expected in verification.items():
        actual = result[key]
        if isinstance(expected, float):
            matches = math.isclose(actual, expected, abs_tol=1e-9, rel_tol=0)
        else:
            matches = actual == expected
        if not matches:
            raise ValueError(f"Independent verification disagrees: {trace.name} {key}")
    hit = verification["first_rectangle_contact_step"]
    if ((hit is not None) != result["terminal_wall_contact"]
            or (hit is not None and hit != result["physical_steps"])):
        raise ValueError(f"Simulator and independent physical contact disagree: {trace.name}")
    clean = (result["termination_reason"] == "lap_completed"
             and not result["terminal_ttc_triggered"]
             and hit is None and verification["verified_lap_count"] == 1)
    if clean != result["clean"]:
        raise ValueError(f"Invalid clean-lap label: {trace.name}")


def open_geometry(name):
    track = TrackRegistry(base.ROOT / "tracks").load(name)
    with Image.open(Path(track.filepath).with_suffix(track.ext)) as image:
        occupancy = np.asarray(image.convert("L"))[::-1] <= 128
    return track, OccupancyMap(occupancy, track.spec.resolution, track.spec.origin)


def stationary(plan, names):
    for name in names:
        validate_assets(plan, name)
        track, occupancy = open_geometry(name)
        verify_reset_separation(plan, name, len(track.centerline))
        env = CleanLapRaceEnv(track_name=name, tracks_dir=str(base.ROOT / "tracks"))
        try:
            for group in plan["tracks"][name]["panels"].values():
                for job in group:
                    pose = base.make_pose(track, job)
                    _, info = env.reset(seed=job["environment_seed"], options={"pose": pose})
                    contact = base.first_contact(np.array([pose]), occupancy.occupied,
                                                 occupancy.resolution, occupancy.origin, .58, .31)
                    if info["collision"] or info["step"] != 0 or contact != -1:
                        raise ValueError(f"Unsafe stationary reset {name}/{job['case_id']}")
        finally:
            env.close()


def summarize(plan, names, panel, records):
    summary = {}
    for name in names:
        track_rows = [row for row in records if row["track"] == name]
        groups = {}
        for group in PANELS[panel]:
            rows = [row for row in track_rows if row["panel"] == group]
            expected = len(plan["tracks"][name]["panels"][group])
            if len(rows) != expected:
                raise ValueError(f"Incomplete panel: {name}/{group}")
            stop_reasons = {}
            for row in rows:
                stop = row["termination_reason"]
                stop_reasons[stop] = stop_reasons.get(stop, 0) + 1
            groups[group] = dict(episodes=len(rows), clean=sum(row["clean"] for row in rows),
                                 physical_contact=sum(row["terminal_wall_contact"] for row in rows),
                                 native_ttc=sum(row["terminal_ttc_triggered"] for row in rows),
                                 stop_reasons=stop_reasons)
        clean = sum(group["clean"] for group in groups.values())
        passed = (clean >= plan["development_clean_required"] if panel == "development"
                  else all(group["clean"] >= plan["minimum_clean_per_primary_panel"] for group in groups.values()))
        summary[name] = dict(panels=groups, clean=clean, episodes=len(track_rows), passed=passed,
                             physics_steps=sum(r["physical_steps"] for r in track_rows))
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--track", action="append")
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--panel", choices=PANELS, default="primary")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--stationary", action="store_true", help="Validate resets without driving")
    args = parser.parse_args()
    plan = load_plan()
    names = args.track or list(plan["tracks"])
    if (len(set(names)) != len(names) or args.workers < 1
            or any(name not in plan["tracks"] for name in names)):
        parser.error("Invalid tracks or worker count")
    if args.stationary:
        stationary(plan, names)
        print("All preregistered stationary resets passed; zero policy inferences.")
        return
    if any(group not in plan["tracks"][name]["panels"] for name in names for group in PANELS[args.panel]):
        parser.error("Track is excluded from the requested panel")
    checkpoint = args.checkpoint.resolve()
    digest = base.sha256(checkpoint)
    if args.panel == "primary" and digest != plan["frozen_checkpoint_sha256"]:
        parser.error("Only the immutable Melbourne checkpoint may drive the zero-shot panel")
    for name in names:
        validate_assets(plan, name)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    (output / "episodes").mkdir()
    (output / "trajectories").mkdir()
    cases = get_cases(plan, names, args.panel)
    with ProcessPoolExecutor(max_workers=min(args.workers, len(cases)), initializer=initialize,
                             initargs=(checkpoint, output)) as pool:
        records = list(pool.map(execute, cases))
    if base.sha256(checkpoint) != digest:
        raise ValueError("Policy archive changed during inference")
    geoms = {name: open_geometry(name) for name in names}
    for row in records:
        verify_record(row, output, *geoms[row["track"]])
    report = dict(protocol=plan["protocol"], plan_sha256=PLAN_SHA, checkpoint_sha256=digest,
                  panel=args.panel, deterministic=True, training_steps_added=0,
                  traces_verified=len(records), tracks=summarize(plan, names, args.panel, records))
    base.write_json(output / "summary.json", report)
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
