"""Frozen-policy Melbourne evaluation and independent full-rate pose audit."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time

import numpy as np
from numba import njit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from racing.collision_detectors import OccupancyMap


PLAN_PATH = ROOT / "configs/clean_lap_eval_v1.json"
PLAN_SHA256 = "53c4eca9b151b74ff4480cc6f5b8ffb3f5808370f9634d06a0a7ecb0aaf782e4"


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n", encoding="utf-8")


@njit(cache=True)
def projected_arc(poses, centerline, vectors, lengths, cumulative):
    """Independent nearest-segment projection, with no simulator progress inputs."""
    arc = np.empty(len(poses))
    for p in range(len(poses)):
        best = np.inf
        for i in range(len(centerline)):
            x = poses[p, 0] - centerline[i, 0]
            y = poses[p, 1] - centerline[i, 1]
            vx, vy = vectors[i, 0], vectors[i, 1]
            length = lengths[i]
            t = min(1.0, max(0.0, (x * vx + y * vy) / (length * length)))
            d2 = (x - t * vx)**2 + (y - t * vy)**2
            if d2 < best:
                best = d2
                arc[p] = cumulative[i] + t * length
    return arc


@njit(cache=True)
def clipped_intersection(corners, col, row, resolution, polygon, clipped):
    """Clip a rectangle against the occupied cell's four half-planes."""
    polygon[:4] = corners
    count = 4
    for dimension, edge, sign in (
        (0, col, 1), (0, col + 1, -1), (1, row, 1), (1, row + 1, -1),
    ):
        bound = edge * resolution - sign * 1e-12
        out = 0
        previous = polygon[count - 1]
        pv = (previous[dimension] - bound) * sign
        for i in range(count):
            current = polygon[i]
            cv = (current[dimension] - bound) * sign
            if (pv >= 0) != (cv >= 0):
                fraction = pv / (pv - cv)
                clipped[out] = previous + fraction * (current - previous)
                out += 1
            if cv >= 0:
                clipped[out] = current
                out += 1
            previous, pv = current, cv
        if out == 0:
            return False
        polygon, clipped = clipped, polygon
        count = out
    return True


@njit(cache=True)
def first_contact(poses, occupied, resolution, origin, body_length, body_width):
    """Independent polygon-clipping oracle, separate from the simulator's SAT."""
    corners = np.empty((4, 2))
    polygon, clipped = np.empty((12, 2)), np.empty((12, 2))
    co, so = math.cos(origin[2]), math.sin(origin[2])
    rows, cols = occupied.shape
    for index in range(len(poses)):
        x, y, heading = poses[index]
        cy, sy = math.cos(heading), math.sin(heading)
        for corner, (along, across) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
            local_x, local_y = along * body_length / 2, across * body_width / 2
            wx = x + cy * local_x - sy * local_y - origin[0]
            wy = y + sy * local_x + cy * local_y - origin[1]
            corners[corner, 0] = co * wx + so * wy
            corners[corner, 1] = -so * wx + co * wy
        low_x, high_x = corners[:, 0].min() - 1e-12, corners[:, 0].max() + 1e-12
        low_y, high_y = corners[:, 1].min() - 1e-12, corners[:, 1].max() + 1e-12
        if low_x <= 0 or low_y <= 0 or high_x >= cols * resolution or high_y >= rows * resolution:
            return index
        for row in range(int(low_y / resolution), int(high_y / resolution) + 1):
            for col in range(int(low_x / resolution), int(high_x / resolution) + 1):
                if occupied[row, col] and clipped_intersection(
                    corners, col, row, resolution, polygon, clipped,
                ):
                    return index
    return -1


def audit_path(track, occupancy, poses, lap_steps, body_length=.58, body_width=.31):
    """Validate reset and every physics pose using occupancy and independent arc."""
    if (poses.ndim != 2 or poses.shape[1] != 3 or not len(poses)
            or list(lap_steps) != sorted(set(lap_steps))
            or any(step <= 0 or step >= len(poses) for step in lap_steps)):
        raise ValueError("Invalid pose trace or lap markers")
    if not np.isfinite(poses).all():
        raise ValueError("Non-finite physical pose")
    contact = first_contact(poses, occupancy.occupied, occupancy.resolution, occupancy.origin,
                            body_length, body_width)
    length = track.total_length
    arc = projected_arc(poses, track.centerline, track.segment_vectors, track.segment_lengths,
                        track.cumulative_s)
    changes = (np.diff(arc) + length / 2) % length - length / 2
    unwrapped = np.r_[arc[0], arc[0] + np.cumsum(changes)]
    path_length = np.linalg.norm(np.diff(poses[:, :2], axis=0), axis=1)
    # A nearest-segment switch can skip short local arcs in tight corners.
    continuous = bool(np.all(np.abs(changes) <= 2.0) and np.all(path_length <= .025))
    sector = length / 8
    next_gate = math.floor((arc[0] + 1e-9) / sector) + 1
    crossed_gates = []
    for step, current in enumerate(unwrapped[1:], 1):
        if current >= next_gate * sector and current > unwrapped[step - 1]:
            crossed_gates.append((next_gate, step))
            next_gate += 1
    finishes = [step for gate, step in crossed_gates
                if gate % 8 == 0 and unwrapped[step] - arc[0] >= length - .04]
    # The independent nearest-segment projection and native finish can differ at
    # the centimetre scale. Require the final pose at the finish and a forward
    # terminal displacement within two nominal car steps of the mapped finish.
    verified = 0
    for number, step in enumerate(lap_steps, 1):
        s = unwrapped[step]
        near_finish = abs(s - round(s / length) * length) <= .04
        full_distance = s - arc[0] >= number * length - .04
        prior_finishes = [finish for finish in finishes if finish < step - 2]
        ordered = (len(prior_finishes) == number - 1
                   and sum(gate_step <= step for _, gate_step in crossed_gates) >= number * 8 - 1)
        moving_forward = unwrapped[step] > unwrapped[max(0, step - 4)]
        if (not all((near_finish, full_distance, ordered, moving_forward, continuous))
                or (contact >= 0 and contact <= step)):
            break
        verified += 1
    return {
        "first_rectangle_contact_step": None if contact < 0 else int(contact),
        "continuous_physical_route": continuous,
        "ordered_sector_crossings": len(crossed_gates),
        "independent_finish_steps": finishes,
        "verified_lap_count": verified,
        "net_forward_distance_m": float(unwrapped[-1] - arc[0]),
        "actual_path_length_m": float(path_length.sum()),
        "max_arc_jump_m": float(np.max(np.abs(changes), initial=0.)),
    }


def load_plan():
    if sha256(PLAN_PATH) != PLAN_SHA256:
        raise ValueError("Frozen evaluation plan hash changed")
    return json.loads(PLAN_PATH.read_text(encoding="utf-8"))


def cases(plan):
    jobs = []
    for panel, starts in plan["panels"].items():
        for index, values in enumerate(starts):
            jobs.append(dict(**values, panel=panel, case_id=f"{panel}_{index:02d}", target_laps=1))
    jobs.append(dict(**plan["continuous"], panel="continuous", case_id="continuous_00",
                     target_laps=plan["promotion_continuous_laps"]))
    return jobs


def make_pose(track, case):
    start = case["start_index"]
    tangent = track.segment_vectors[start] / track.segment_lengths[start]
    left = np.array([-tangent[1], tangent[0]])
    x, y = track.centerline[start, :2] + case["lateral_m"] * left
    return [x, y, math.atan2(tangent[1], tangent[0]) + math.radians(case["heading_deg"])]


def initialize(checkpoint, output, device, sample_ppo):
    import torch

    global POLICY, OUTPUT, PLAN, TORCH
    OUTPUT, PLAN, TORCH = Path(output), load_plan(), torch
    torch.set_num_threads(1)
    if checkpoint.suffix == ".zip":
        from stable_baselines3 import PPO

        model = PPO.load(checkpoint, device=device)
        POLICY = lambda obs: model.predict(obs, deterministic=not sample_ppo)[0]
    else:
        from racing.clean_lap_policy import load_policy

        if sample_ppo:
            raise ValueError("Sampling applies to the PPO baseline only")
        POLICY = load_policy(checkpoint, device=device)


def run_case(case):
    from racing.clean_lap_env import CleanLapRaceEnv

    TORCH.manual_seed(case["policy_seed"])
    cap = PLAN["episode_cap"] if case["target_laps"] == 1 else PLAN["continuous_cap"]
    env = CleanLapRaceEnv(track_name=PLAN["track"], tracks_dir=str(ROOT / "tracks"),
                  observation_type="O1", action_type="steering_only",
                  fixed_speed=PLAN["fixed_speed_mps"], timestep=PLAN["timestep_s"],
                  max_episode_steps=cap, target_laps=case["target_laps"])
    started = time.monotonic()
    try:
        pose = make_pose(env._track, case)
        obs, info = env.reset(seed=case["environment_seed"], options={"pose": pose})
        scanner = env._adapter._sim.agents[0].scan_simulator
        occupancy = OccupancyMap.from_scanner(scanner)
        rows = [[*info["position"], info["heading"], info["speed"], 0.]]
        lap_steps = []
        if info["collision"]:
            raise ValueError(f"Invalid preregistered reset {case['case_id']}")
        while True:
            action = np.asarray(POLICY(obs), dtype=np.float32)
            if action.shape != (1,) or not np.isfinite(action).all() or abs(action[0]) > 1:
                raise ValueError("Policy returned invalid steering")
            obs, _, term, trunc, info = env.step(action)
            rows.append([*info["position"], info["heading"], info["speed"], float(action[0])])
            if info["lap_count"] > len(lap_steps):
                lap_steps.append(info["step"])
            if info["step"] % 8192 == 0:
                print(json.dumps(dict(event="CLEAN_LAP_CASE_PROGRESS", case_id=case["case_id"],
                                      physical_steps=info["step"])), flush=True)
            if term or trunc:
                break
        params = env._adapter._sim_params
        raw = np.array(rows)
        audit = audit_path(env._track, occupancy, raw[:, :3], lap_steps, params["length"], params["width"])
    finally:
        env.close()
    if len(raw) != info["step"] + 1:
        raise AssertionError("Incomplete full-rate trace")
    trace = OUTPUT / "trajectories" / f"{case['case_id']}.npz"
    np.savez_compressed(trace, poses_speed_action=raw, native_lap_steps=np.asarray(lap_steps, dtype=np.int64))
    clean = (term and not trunc and info["termination_reason"] == "lap_completed"
             and not info["collision"] and not info["off_track"]
             and audit["first_rectangle_contact_step"] is None
             and audit["verified_lap_count"] == case["target_laps"])
    result = dict(**case, **audit, clean=clean, physical_steps=info["step"],
                  sim_time_s=info["sim_time"], native_lap_steps=lap_steps,
                  termination_reason=info["termination_reason"],
                  terminal_wall_contact=info["wall_contact"], terminal_ttc_triggered=info["ttc_triggered"],
                  trajectory_sha256=sha256(trace), wall_time_s=time.monotonic() - started)
    write_json(OUTPUT / "episodes" / f"{case['case_id']}.json", result)
    print(json.dumps(dict(event="CLEAN_LAP_CASE_COMPLETE", **result)), flush=True)
    return result


def summarize(plan, records):
    panels = {
        name: {"cases": len(rows), "clean": sum(row["clean"] for row in rows)}
        for name in plan["panels"]
        if (rows := [row for row in records if row["panel"] == name])
    }
    continuous = next((r for r in records if r["panel"] == "continuous"), None)
    threshold = plan["minimum_clean_per_panel"]
    promotion_threshold = plan["promotion_clean_per_panel"]
    complete = len(panels) == len(plan["panels"]) and all(item["cases"] == 20 for item in panels.values())
    return dict(
        panels=panels,
        g3_minimum_passed=complete and all(item["clean"] >= threshold for item in panels.values()),
        promotion_passed=complete and all(item["clean"] >= promotion_threshold for item in panels.values())
            and continuous is not None and continuous["clean"],
        continuous_verified_laps=None if continuous is None else continuous["verified_lap_count"],
        total_physics_steps=sum(row["physical_steps"] for row in records),
    )


def verify_training_isolation(provenance_path, checkpoint, checkpoint_hash, plan):
    """Bind a student candidate to training and check its exact spawn exclusions."""
    from racing.tracks import TrackRegistry

    provenance = json.loads(provenance_path.read_text(encoding="utf-8"))
    args = provenance["arguments"]
    rounds = provenance["rounds"]
    if not 0 < len(rounds) <= args["rounds"] or args["rounds"] != 4:
        raise ValueError("Evaluation requires development provenance for the four-round training protocol")
    if [row["round"] for row in rounds] != list(range(len(rounds))):
        raise ValueError("Training rounds are missing or reordered")
    development = set(args["preview_starts"])
    if args["preview_starts"] != [4, 381]:
        raise ValueError("Development starts must be the frozen pair [4, 381]")
    selected = None
    for row in rounds:
        previews = row["development_laps"]
        if len(previews) != 2 or {p["start_index"] for p in previews} != development:
            raise ValueError("Incomplete or changed development panel")
        if any(p["seed"] != 8_000_000 + args["seed"] + p["start_index"] for p in previews):
            raise ValueError("Development reset seed differs from the frozen rule")
        if all(p["terminated"] and not p["truncated"] and not p["collision"] and not p["off_track"]
               and p["lap_count"] == 1 and p["termination_reason"] == "lap_completed"
               and p["progress"] >= 1. - 1e-9 for p in previews):
            selected = row
            break
    if (selected is None or selected["checkpoint"] != checkpoint.name
            or selected["checkpoint_sha256"] != checkpoint_hash):
        raise ValueError("Candidate must be the earliest checkpoint attaining 2/2 development laps")
    jobs = cases(plan)
    indices = {case["start_index"] for case in jobs}
    count = len(TrackRegistry(ROOT / "tracks").load(plan["track"]).centerline)
    forbidden = {(index + delta) % count for index in indices for delta in range(-3, 4)}
    if set(args["reserved_starts"]) != indices:
        raise ValueError("Training did not reserve all primary evaluation neighborhoods")
    seeds = {case[key] for case in jobs for key in ("policy_seed", "environment_seed")}
    training_seed = args["seed"]
    collection = [rollout for row in rounds for rollout in row["rollouts"]]
    if (not collection or set(provenance["excluded_reset_indices"]) != forbidden
            or any(len(row["rollouts"]) != args["fragments"] for row in rounds)):
        raise ValueError("Training reset provenance is incomplete")
    if forbidden & (development | {rollout["start_index"] for rollout in collection}):
        raise ValueError("Training or development used a reserved spawn neighborhood")
    preview_seeds = {8_000_000 + training_seed + index for index in development}
    if seeds & (preview_seeds | {training_seed} | {rollout["seed"] for rollout in collection}):
        raise ValueError("Training or development reused a primary seed")
    provenance_hash = sha256(provenance_path)
    receipt_path = provenance_path.with_name("selection_receipt.json")
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    expected = dict(round=selected["round"], checkpoint=checkpoint.name,
                    checkpoint_sha256=checkpoint_hash, provenance_sha256=provenance_hash)
    if any(receipt.get(key) != value for key, value in expected.items()):
        raise ValueError("Frozen selection receipt disagrees with training provenance")
    return dict(provenance_sha256=provenance_hash, selection_receipt_sha256=sha256(receipt_path),
                collection_resets=len(collection),
                development_indices=sorted(development), excluded_spawn_neighborhood=3,
                selected_round=selected["round"], selected_checkpoint=checkpoint.name,
                development_laps=selected["development_laps"],
                earlier_rounds_checked=selected["round"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--workers", type=int, default=min(4, os.cpu_count() or 1))
    parser.add_argument("--sample-ppo", action="store_true")
    parser.add_argument("--training-provenance", type=Path)
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers must be positive")
    plan = load_plan()
    start_sha = sha256(args.checkpoint)
    provenance = None
    if args.checkpoint.suffix != ".zip":
        path = args.training_provenance or args.checkpoint.with_name("training_provenance.json")
        provenance = verify_training_isolation(path, args.checkpoint, start_sha, plan)
    args.output.mkdir(parents=True, exist_ok=False)
    (args.output / "episodes").mkdir()
    (args.output / "trajectories").mkdir()
    init_args = (args.checkpoint.resolve(), args.output.resolve(), args.device, args.sample_ppo)
    jobs = cases(plan)
    if args.workers == 1:
        initialize(*init_args)
        records = list(map(run_case, jobs))
    else:
        with ProcessPoolExecutor(max_workers=args.workers, initializer=initialize, initargs=init_args) as pool:
            records = list(pool.map(run_case, jobs))
    if sha256(args.checkpoint) != start_sha:
        raise AssertionError("Checkpoint changed during evaluation")
    asset_dir = ROOT / "tracks" / plan["track"]
    bound_paths = sorted(asset_dir.glob("*.yaml")) + sorted(asset_dir.glob("*.png"))
    bound_paths += sorted(asset_dir.glob("*_centerline.csv"))
    bound_paths += [ROOT / "racing" / f"{module}.py" for module in
                    ("clean_lap_env", "verified_simulator", "race_env", "simulator_adapter",
                     "lap_validator", "progress", "actions", "observations",
                     "clean_lap_policy", "collision_detectors")]
    bound_paths += sorted((ROOT / "racing/_vendor/f110").glob("*.py"))
    summary = dict(**summarize(plan, records), plan_sha256=PLAN_SHA256, checkpoint_sha256=start_sha,
                   train_isolation=provenance, bound_files={str(p.relative_to(ROOT).as_posix()): sha256(p)
                                                           for p in bound_paths},
                   mode="sampled" if args.sample_ppo else "deterministic", device=args.device,
                   train_steps_added=0, evaluator_sha256=sha256(Path(__file__)))
    write_json(args.output / "summary.json", summary)
    print(json.dumps(dict(event="CLEAN_LAP_EVALUATION_COMPLETE", **summary)), flush=True)


if __name__ == "__main__":
    main()
