"""Capture Can DDIM-10 calibration histories and validate a PyTorch or candidate implementation."""

import argparse
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch

import h5py
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DIR = ROOT / "calibration/can-ddim10"
DEFAULT_EMA = ROOT / "data/can/ema_model.pt"
FIELDS = ("global_cond", "eps", "prev_sample", "action_pred", "action", "env_action")
PHASES = ("approach", "grasp", "transport", "place")
CAMERAS = ("agentview_image", "robot0_eye_in_hand_image")
STATE = ("robot0_eef_pos", "robot0_eef_quat", "robot0_gripper_qpos")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(8 * 1024**2), b""):
            digest.update(block)
    return digest.hexdigest()


def prepare(checkpoint):
    from run_can import prepare_policy

    policy, cfg = prepare_policy(checkpoint, 0, scheduler="ddim", steps=10)
    if (
        not policy.obs_as_global_cond
        or policy.n_obs_steps != 2
        or set(cfg.shape_meta.obs) != set((*CAMERAS, *STATE))
    ):
        raise ValueError("Expected the two-camera Can policy with two history frames")
    return policy, cfg


def as_tensors(raw, device):
    import torch

    obs = {}
    for key in (*CAMERAS, *STATE):
        arr = raw[key]
        if key in CAMERAS:
            if arr.shape != (2, 84, 84, 3) or arr.dtype != np.uint8:
                raise ValueError(f"Invalid raw RGB tensor for {key}")
            arr = arr.transpose(0, 3, 1, 2).astype(np.float32) / 255
        obs[key] = torch.from_numpy(np.ascontiguousarray(arr, dtype=np.float32))[None].to(device)
    return obs


def numpy(tensor):
    return tensor.detach().cpu().numpy()


def capture_outputs(policy, obs, noise_seed):
    """Tap the upstream predict_action itself so deployment is checked against its actual outputs."""
    import torch
    from run_can import absolute_commands

    noise, cond, predictions, updates = [], [], [], []
    timesteps = []

    def record_unet(_module, args, kwargs, out):
        if not predictions:
            noise.append(args[0].clone())
            cond.append(kwargs["global_cond"])
        timesteps.append(int(args[1]))
        predictions.append(out)

    scheduler = policy.noise_scheduler
    step = scheduler.step

    def record_step(*args, **kwargs):
        result = step(*args, **kwargs)
        updates.append(result.prev_sample.clone())
        return result

    torch.manual_seed(noise_seed)
    with torch.inference_mode(), policy.model.register_forward_hook(record_unet, with_kwargs=True):
        with patch.object(scheduler, "step", record_step):
            result = policy.predict_action(obs)
    if timesteps != list(range(90, -1, -10)) or len(updates) != 10:
        raise ValueError(f"Unexpected DDIM schedule {timesteps}")
    action = numpy(result["action"][0])
    return numpy(noise[0][0]), {
        "global_cond": numpy(cond[0][0]),
        "eps": numpy(torch.stack(predictions)[:, 0]),
        "prev_sample": numpy(torch.stack(updates)[:, 0]),
        "action_pred": numpy(result["action_pred"][0]),
        "action": action,
        "env_action": absolute_commands(action).astype(np.float32),
    }


def from_fixed_noise(policy, obs, x_t):
    """Independent deployment-style execution from stored input tensors, including the exact x_T."""
    import torch
    from run_can import absolute_commands

    with torch.inference_mode():
        normalized = policy.normalizer.normalize(obs)
        frames = {key: value.flatten(0, 1) for key, value in normalized.items()}
        cond = policy.obs_encoder(frames).reshape(1, -1)
        x = torch.from_numpy(x_t)[None].to(policy.device)
        eps, updates = [], []
        scheduler = policy.noise_scheduler
        scheduler.set_timesteps(policy.num_inference_steps)
        for t in scheduler.timesteps:
            e = policy.model(x, t, global_cond=cond)
            x = scheduler.step(e, t, x, eta=0.0).prev_sample
            eps.append(e)
            updates.append(x)
        pred = policy.normalizer["action"].unnormalize(x)
        first = policy.n_obs_steps - 1
        action = numpy(pred[0, first : first + policy.n_action_steps])
        return {
            "global_cond": numpy(cond[0]),
            "eps": numpy(torch.stack(eps)[:, 0]),
            "prev_sample": numpy(torch.stack(updates)[:, 0]),
            "action_pred": numpy(pred[0]),
            "action": action,
            "env_action": absolute_commands(action).astype(np.float32),
        }


def replay(source, shape_meta):
    from run_can import make_env

    result = json.loads((source / "result.json").read_text())
    seed = result["seed"]
    with np.load(source / "actions.npz") as trace:
        actions = trace["env_actions"]
        rewards = trace["rewards"]
        successes = trace["task_success"]
    random.seed(seed)
    np.random.seed(seed)
    env = make_env(shape_meta)
    try:
        env.postprocess_visual_obs = False
        random.seed(seed)
        np.random.seed(seed)
        obs = env.reset()
        task = env.env
        obj = task.objects[task.object_id]
        body_id = task.obj_body_id[obj.name]
        target = task.target_bin_placements[task.object_id].copy()
        frames, xyz, contact, above_bin = [], [], [], []
        first_success = result["first_success_step"]
        stop = min(first_success + 10, len(actions))
        for t in range(len(actions) + 1):
            if t <= stop:
                sample = {k: np.array(obs[k], copy=True) for k in (*CAMERAS, *STATE)}
                if any(sample[k].dtype != np.uint8 for k in CAMERAS):
                    raise ValueError("Expected robomimic raw uint8 RGB")
                frames.append(sample)
                pos = task.sim.data.body_xpos[body_id].copy()
                xyz.append(pos)
                contact.append(task._check_grasp(task.robots[0].gripper, obj))
                above_bin.append(np.all(np.abs(pos[:2] - target[:2]) < task.bin_size[:2] / 4))
            if t == len(actions):
                break
            obs, reward, done, _ = env.step(actions[t])
            if reward != rewards[t] or bool(env.is_success()["task"]) != successes[t] or done:
                raise ValueError(f"Replay diverged for seed {seed} at step {t + 1}")
    finally:
        env.env.close()
    xyz = np.stack(xyz)
    contacts = np.flatnonzero(contact)
    if not contacts.size:
        raise ValueError(f"No bilateral Can contact for seed {seed}")
    near_grasp = max(1, int(contacts[0]) - 5)
    lifted = np.flatnonzero((np.arange(len(xyz)) >= contacts[0]) & (xyz[:, 2] >= xyz[0, 2] + 0.025))
    if not lifted.size:
        raise ValueError(f"No Can lift for seed {seed}")
    over_target = np.flatnonzero(np.asarray(above_bin) & (np.arange(len(xyz)) > lifted[0]))
    if not over_target.size:
        raise ValueError(f"No target entry for seed {seed}")
    bounds = [0, near_grasp, int(lifted[0]), int(over_target[0]), stop + 1]
    if min(np.diff(bounds)) < 1:
        raise ValueError(f"Invalid phase windows {bounds} for seed {seed}")
    return frames, xyz, np.asarray(contact), target, bounds


def evenly_spaced(start, end, n):
    if n < 1 or end - start < n:
        raise ValueError("Insufficient unique samples")
    return np.rint(np.linspace(start, end - 1, n)).astype(int)


def phase_rows(bounds, count):
    # Redistribute a short phase's unused slots, preserving unique frame indices.
    cap = np.diff(bounds)
    if count < 4 or count > cap.sum():
        raise ValueError("Sample count must cover all four phases without duplication")
    counts = np.zeros(4, dtype=int)
    for _ in range(count):
        phase = np.argmin(np.where(counts < cap, counts, count + 1))
        counts[phase] += 1
    return [
        (p, int(t)) for p, n in enumerate(counts) for t in evenly_spaced(bounds[p], bounds[p + 1], int(n))
    ]


def write_row(h5, key, row, total, value):
    arr = np.asarray(value)
    if np.issubdtype(arr.dtype, np.floating) and not np.isfinite(arr).all():
        raise ValueError(f"Nonfinite {key} at row {row}")
    if row == 0:
        options = {"chunks": (1, *arr.shape), "compression": "lzf"} if arr.ndim else {}
        h5.create_dataset(key, shape=(total, *arr.shape), dtype=arr.dtype, **options)
    h5[key][row] = arr


def select_sources(args):
    found = sorted(args.rollouts.glob("seed-*/result.json"))
    if len(found) != 50:
        raise ValueError(f"Expected complete 50-seed sweep, found {len(found)} results")
    results = [json.loads(p.read_text()) for p in found]
    good = [p.parent for p, r in zip(found, results) if r["final_success"]]
    for r in results:
        if (
            r["scheduler"] != "DDIMScheduler"
            or r["denoising_steps"] != 10
            or r["eta"] != 0
            or r["task"] != "PickPlaceCan"
            or r["weights"] != "ema_model"
        ):
            raise ValueError("Source must be the Can EMA DDIM-10 baseline")
    if len({r["checkpoint_sha256"] for r in results}) != 1:
        raise ValueError("Source runs use different checkpoints")
    return [good[i] for i in evenly_spaced(0, len(good), args.trajectories)], results[0]["checkpoint_sha256"]


def record(args):
    if args.frames % args.trajectories:
        raise ValueError("Frame count must be a multiple of the trajectory count")
    sources, ckpt_hash = select_sources(args)
    policy, cfg = prepare(args.checkpoint)
    args.directory.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.directory) as tmp:
        stage = Path(tmp)
        path = stage / "golden.h5"
        manifest = {
            "format_version": 1,
            "source": "seeded successful simulated Can DDIM-10 rollouts",
            "official_ckpt_sha256": ckpt_hash,
            "model_file_sha256": sha256(args.checkpoint),
            "model_file": args.checkpoint.name,
            "dtype": "float32",
            "batch_size": 1,
            "versions": {
                pkg: version(pkg) for pkg in ("torch", "diffusers", "robomimic", "robosuite", "mujoco")
            },
            "scheduler": "DDIMScheduler",
            "timesteps": policy.noise_scheduler.timesteps.tolist(),
            "eta": 0.0,
            "obs_history": "[max(0, step-1), step], step=0 at reset",
            "rgb": "robomimic raw upright RGB uint8 NHWC; transpose HWC to CHW and divide by 255",
            "phases": list(PHASES),
            "phase_boundaries": "reset; 5 steps before first bilateral Can contact; "
            "Can 2.5 cm above initial height after contact; Can XY enters correct bin footprint after lift; "
            "10 steps past first environment success (inclusive)",
            "sampling": "evenly spaced successful seeds; unique evenly spaced observations within each phase; "
            "equal per-phase quota with redistribution for short phases",
            "outputs": {
                "global_cond": "two encoded observation frames, concatenated in time order",
                "eps": "model epsilon prediction, axis 1 indexes the 10 timesteps",
                "prev_sample": "normalized scheduler output after each of the 10 calls",
                "action_pred": "full denormalized 16x10 trajectory",
                "action": "executable eight 10-D actions from trajectory positions 1 through 8",
                "env_action": "eight absolute commands: position, axis-angle, gripper",
            },
            "noise": "independent seeded CUDA normal draw per sample; use stored x_T across runtimes",
            "quick_candidate": "NPZ with sample_ids equal to quick_sample_ids in that order and output "
            "fields named as above. For --full use sample_ids=arange(total_samples).",
            "trajectories": [],
            "total_samples": args.frames,
        }
        row = 0
        phases = []
        with h5py.File(path, "w") as h5:
            scheduler = policy.noise_scheduler
            h5["scheduler/timesteps"] = np.asarray(scheduler.timesteps)
            h5["scheduler/alphas_cumprod"] = numpy(scheduler.alphas_cumprod)
            h5["scheduler/final_alpha_cumprod"] = numpy(scheduler.final_alpha_cumprod)
            for source in sources:
                frames, xyz, contact, target, bounds = replay(source, cfg.shape_meta.obs)
                seed = int(source.name.split("-")[1])
                selected = phase_rows(bounds, args.frames // args.trajectories)
                meta = dict(
                    seed=seed,
                    phase_window_edges=bounds,
                    target_bin_xyz=target.tolist(),
                    trace_sha256=sha256(source / "actions.npz"),
                    source_first_success=json.loads((source / "result.json").read_text())[
                        "first_success_step"
                    ],
                )
                manifest["trajectories"].append(meta)
                for phase, step in selected:
                    prev = max(0, step - 1)
                    raw = {k: np.stack([frames[prev][k], frames[step][k]]) for k in (*CAMERAS, *STATE)}
                    noise_seed = args.noise_seed + row
                    x_t, output = capture_outputs(policy, as_tensors(raw, policy.device), noise_seed)
                    for key, value in {**raw, "x_T": x_t}.items():
                        write_row(h5, f"inputs/{key}", row, args.frames, value)
                    for key, value in output.items():
                        write_row(h5, f"outputs/{key}", row, args.frames, value)
                    index = dict(
                        seed=seed,
                        step=step,
                        history_steps=[prev, step],
                        phase=phase,
                        noise_seed=noise_seed,
                        can_xyz=xyz[step],
                        bilateral_contact=contact[step],
                    )
                    for key, value in index.items():
                        write_row(h5, f"index/{key}", row, args.frames, value)
                    phases.append(phase)
                    row += 1
                print(f"{source.name}: {len(selected)} rows, phase edges {bounds}", flush=True)
            if row != args.frames:
                raise ValueError("Incomplete capture")
            phases = np.array(phases)
            # One row per phase from four positions spread through the selected trajectories.
            quick = []
            for phase in range(4):
                ix = np.flatnonzero(phases == phase)
                quick.append(int(ix[round((len(ix) - 1) * (phase + 0.5) / 4)]))
            manifest["quick_sample_ids"] = quick
            manifest["phase_counts"] = dict(zip(PHASES, np.bincount(phases).tolist()))
            manifest["shapes"] = {
                f"{group}/{k}": list(v.shape)
                for group in ("inputs", "outputs", "index")
                for k, v in h5[group].items()
            }
            manifest["dtypes"] = {key: str(h5[key].dtype) for key in manifest["shapes"]}
            h5.attrs["manifest"] = json.dumps(manifest)
        manifest["file_sha256"] = sha256(path)
        manifest["file_bytes"] = path.stat().st_size
        (stage / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        path.replace(args.directory / path.name)
        (stage / "manifest.json").replace(args.directory / "manifest.json")
    print(json.dumps({k: manifest[k] for k in ("file_bytes", "phase_counts", "quick_sample_ids")}))


def check(args):
    started = perf_counter()
    fields = list(dict.fromkeys(args.fields))
    with h5py.File(args.directory / "golden.h5", "r") as h5:
        meta = json.loads(h5.attrs["manifest"])
        ids = np.arange(meta["total_samples"]) if args.full else np.array(meta["quick_sample_ids"])
        if args.candidate:
            with np.load(args.candidate, allow_pickle=False) as archive:
                if not np.array_equal(archive["sample_ids"], ids):
                    raise ValueError("Candidate sample_ids differ from requested reference rows")
                candidate = {k: archive[k] for k in fields}
        else:
            policy, _ = prepare(args.checkpoint)
            candidate = {k: [] for k in fields}
            for i in ids:
                raw = {k: h5[f"inputs/{k}"][i] for k in (*CAMERAS, *STATE)}
                output = from_fixed_noise(policy, as_tensors(raw, policy.device), h5["inputs/x_T"][i])
                for k in fields:
                    candidate[k].append(output[k])
            candidate = {k: np.stack(v) for k, v in candidate.items()}
        if args.save_candidate:
            np.savez_compressed(args.save_candidate, sample_ids=ids, **candidate)
        report = {"passed": True, "samples": len(ids), "atol": args.atol, "rtol": args.rtol, "fields": {}}
        if min(args.atol, args.rtol) < 0 or not np.isfinite([args.atol, args.rtol]).all():
            raise ValueError("Tolerances must be finite and nonnegative")
        for k in fields:
            ref = np.stack([h5[f"outputs/{k}"][i] for i in ids])
            actual = candidate[k]
            if actual.shape != ref.shape or not np.issubdtype(actual.dtype, np.floating):
                raise ValueError(
                    f"Expected floating {k} with shape {ref.shape}, got {actual.dtype} {actual.shape}"
                )
            diff = np.abs(actual.astype(np.float64) - ref)
            finite = bool(np.isfinite(diff).all())
            matched = finite and bool(np.all(diff <= args.atol + args.rtol * np.abs(ref)))
            report["fields"][k] = {"max_abs": float(diff.max()) if finite else None, "passed": matched}
            report["passed"] &= matched
        report["wall_seconds"] = round(perf_counter() - started, 3)
        summary = json.dumps(report, indent=2, allow_nan=False)
        if args.report:
            args.report.write_text(summary + "\n")
        print(summary)
        if not report["passed"]:
            raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    rec = subs.add_parser("record", help="Replay successful DDIM trajectories and create golden.h5")
    rec.add_argument("--rollouts", type=Path, default=ROOT / "results/can-ddim10")
    rec.add_argument("--trajectories", type=int, default=10)
    rec.add_argument("--frames", type=int, default=400)
    rec.add_argument("--noise-seed", type=int, default=7100000)
    test = subs.add_parser("check", help="Compare fixed-input inference or a candidate NPZ to the reference")
    test.add_argument("--full", action="store_true", help="All rows; default is one fixed row per phase")
    test.add_argument("--candidate", type=Path, help="NPZ with sample_ids and named output arrays")
    test.add_argument("--save-candidate", type=Path)
    test.add_argument("--report", type=Path, help="Write metrics and duration as JSON")
    test.add_argument("--fields", choices=FIELDS, nargs="+", default=FIELDS)
    test.add_argument("--atol", type=float, default=1e-5)
    test.add_argument("--rtol", type=float, default=1e-5)
    for sub in (rec, test):
        sub.add_argument("--checkpoint", type=Path, default=DEFAULT_EMA)
        sub.add_argument("--directory", type=Path, default=DEFAULT_DIR)
    args = parser.parse_args()
    if args.command == "record":
        if args.trajectories < 1 or args.frames < 4 * args.trajectories:
            parser.error("Need at least one trajectory and four frames per trajectory")
        record(args)
    else:
        check(args)


if __name__ == "__main__":
    main()
