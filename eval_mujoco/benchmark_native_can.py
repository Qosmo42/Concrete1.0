"""Run the native, graph-disabled Can DDIM-10 pipeline on 50 matched MuJoCo resets."""

import argparse
from collections import deque
from contextlib import closing
import csv
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory
from time import perf_counter_ns

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
os.environ.setdefault("MUJOCO_GL", "egl")
os.environ.setdefault("PYOPENGL_PLATFORM", "egl")
os.environ.setdefault("__EGL_VENDOR_LIBRARY_FILENAMES", str(HERE / "nvidia-egl.json"))
import imageio.v2 as imageio
import imageio_ffmpeg
import numpy as np
import robosuite
from can_scene import _training_visuals

CAMERAS = ("agentview_image", "robot0_eye_in_hand_image")
STATE = {"robot0_eef_pos": 3, "robot0_eef_quat": 4, "robot0_gripper_qpos": 2}
SEEDS = range(4300000, 4300050)
STEPS = 400
CHUNK = 8
BASE = ROOT / "results/can-trt-fp16-ddim10"
SCOPE = (
    "Prepared C-contiguous FP32 host observation through synchronous predict_into to host 8x7 "
    "commands, including pinned staging, H2D, cuRAND, RGB encoder, FP32 state normalization "
    "and fusion, ten U-Net/DDIM updates, action postprocessing and D2H."
)
FORBIDDEN = ("torch", "polygraphy")


def check_modules():
    loaded = [m for m in FORBIDDEN if m in sys.modules]
    if loaded:
        raise RuntimeError(f"Unexpected inference imports: {loaded}")


def file_hash(path):
    h = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 << 20), b""):
            h.update(block)
    return h.hexdigest()


def make_env():
    meta = json.loads((HERE / "can_env_meta.json").read_text())
    meta["env_kwargs"]["controller_configs"]["control_delta"] = False
    env = robosuite.make(meta["env_name"], **meta["env_kwargs"])
    # Mirror EnvRobosuite's observable flags and the seeded soft reset in run_can.
    for key in env.observation_names:
        if "joint_pos" in key or "eef_vel" in key:
            env.modify_observable(observable_name=key, attribute="active", modifier=True)
    env.set_xml_processor(_training_visuals)
    env.hard_reset = True
    env.reset()
    env.hard_reset = False
    return env


def hashes(env, obs):
    state = np.ascontiguousarray(env.sim.get_state().flatten())
    digest = sha256()
    for key in sorted((*CAMERAS, *STATE)):
        value = obs[key]
        if key in CAMERAS:
            value = value[::-1].astype(np.float32).transpose(2, 0, 1) / np.float32(255)
        value = np.ascontiguousarray(value)
        digest.update(json.dumps([key, value.dtype.str, value.shape]).encode())
        digest.update(value.tobytes())
    return sha256(state.tobytes()).hexdigest(), digest.hexdigest()


def camera_pair(obs):
    return np.concatenate([obs[key][::-1] for key in CAMERAS], axis=1)


def pack_into(history, images, states):
    # MuJoCo renders bottom-up HWC. Fuse flip/transpose/cast/scale into each output array.
    for index, obs in enumerate(history):
        for key, dest in zip(CAMERAS, images):
            np.divide(
                obs[key][::-1].transpose(2, 0, 1), np.float32(255), out=dest[0, index], dtype=np.float32
            )
        for key, dest in zip(STATE, states):
            dest[0, index] = obs[key]


def episode(runtime, env, seed, target, warmup, reference):
    random.seed(seed)
    np.random.seed(seed)
    obs = env.reset()
    state_hash, obs_hash = hashes(env, obs)
    if reference is not None and (
        state_hash != reference["initial_state_sha256"] or obs_hash != reference["initial_observation_sha256"]
    ):
        raise ValueError(f"Initial state or five observations differ from the audited baseline for {seed}")
    runtime.reseed(seed)
    history = deque([obs, obs], maxlen=2)
    images = [np.empty((1, 2, 3, 84, 84), np.float32) for _ in CAMERAS]
    states = [np.empty((1, 2, size), np.float32) for size in STATE.values()]
    output = np.empty((CHUNK, 7), np.float32)
    args = (*images, *states, output)
    pack_into(history, images, states)
    for _ in range(warmup):
        runtime.predict_into(*args)
    runtime.reseed(seed)

    chunks = STEPS // CHUNK
    times = np.empty(chunks, np.float64)
    with_pack = np.empty_like(times)
    commands = np.empty((STEPS, 7), np.float32)
    rewards = np.empty(STEPS, np.float64)
    success = np.empty(STEPS, bool)
    writer = imageio.get_writer(
        target / "rollout.mp4", fps=20, codec="libx264", macro_block_size=1, ffmpeg_params=["-threads", "1"]
    )
    with closing(writer) as video:
        video.append_data(camera_pair(obs))
        for i in range(chunks):
            pack_start = perf_counter_ns()
            pack_into(history, images, states)
            start = perf_counter_ns()
            runtime.predict_into(*args)
            end = perf_counter_ns()
            times[i] = (end - start) / 1e6
            with_pack[i] = (end - pack_start) / 1e6
            if not np.isfinite(output).all():
                raise ValueError(f"Nonfinite command: seed={seed}, chunk={i}")
            for j, action in enumerate(output):
                step = CHUNK * i + j
                commands[step] = action
                obs, reward, done, _ = env.step(action)
                if done or not np.isfinite(reward):
                    raise ValueError(f"Unexpected transition: seed={seed}, step={step}")
                history.append(obs)
                rewards[step] = reward
                success[step] = bool(env._check_success())
                video.append_data(camera_pair(obs))
    np.savez_compressed(
        target / "actions.npz",
        env_actions=commands,
        rewards=rewards,
        task_success=success,
        policy_ms=times,
        packed_policy_ms=with_pack,
    )
    reached = np.flatnonzero(success)
    return dict(
        seed=seed,
        task="PickPlaceCan",
        steps=STEPS,
        chunks=chunks,
        control_hz=20,
        video_frames=STEPS + 1,
        max_reward=float(rewards.max()),
        final_reward=float(rewards[-1]),
        first_success_step=int(reached[0] + 1) if reached.size else None,
        success=bool(reached.size),
        final_success=bool(success[-1]),
        warmup_predictions=warmup,
        initial_state_sha256=state_hash,
        initial_observation_sha256=obs_hash,
        initial_state_and_obs_match_baseline=True if reference is not None else None,
    )


def latency(values):
    return dict(
        samples=len(values),
        mean_ms=float(values.mean()),
        p95_ms=float(np.percentile(values, 95)),
        p99_ms=float(np.percentile(values, 99)),
    )


def summarize(out, ids, manifest):
    all_times, all_with_pack, rows = [], [], []
    for seed in ids:
        path = out / f"seed-{seed}"
        result = json.loads((path / "result.json").read_text())
        if (
            result["seed"] != seed
            or not result["initial_state_and_obs_match_baseline"]
            or any(
                result[key] != manifest[key]
                for key in ("runtime_sha256", "vision_sha256", "unet_sha256", "meta_sha256")
            )
        ):
            raise ValueError(f"Inconsistent run at {path}")
        with np.load(path / "actions.npz", allow_pickle=False) as trace:
            times, packed = trace["policy_ms"], trace["packed_policy_ms"]
            success, rewards = trace["task_success"], trace["rewards"]
            if (
                times.shape != (50,)
                or packed.shape != (50,)
                or not np.isfinite(times).all()
                or not np.isfinite(packed).all()
                or np.any(times <= 0)
                or np.any(packed < times)
                or trace["env_actions"].shape != (400, 7)
                or not np.isfinite(trace["env_actions"]).all()
                or success.shape != (400,)
                or rewards.shape != (400,)
                or not np.array_equal(success, rewards == 1)
                or not np.isin(rewards, [0, 1]).all()
            ):
                raise ValueError(f"Invalid trace at {path}")
            hit = np.flatnonzero(success)
            if (
                bool(hit.size) != result["success"]
                or bool(success[-1]) != result["final_success"]
                or float(rewards.max()) != result["max_reward"]
                or (int(hit[0] + 1) if hit.size else None) != result["first_success_step"]
            ):
                raise ValueError(f"Invalid per-episode summary at {path}")
        frames, _ = imageio_ffmpeg.count_frames_and_secs(str(path / "rollout.mp4"))
        if frames != result["video_frames"] or frames != 401:
            raise ValueError(f"Incomplete video at {path}")
        all_times.append(times)
        all_with_pack.append(packed)
        previous = json.loads((BASE / path.name / "result.json").read_text())
        rows.append(
            dict(
                seed=seed,
                success=result["success"],
                final_success=result["final_success"],
                max_reward=result["max_reward"],
                first_success_step=result["first_success_step"],
                stage1_success=previous["success"],
                stage1_first_success_step=previous["first_success_step"],
                warmup=result["warmup_predictions"],
                video=f"{path.name}/rollout.mp4",
                **latency(times),
            )
        )
    stage1 = json.loads((BASE / "summary.json").read_text())
    ms = latency(np.concatenate(all_times))
    with_pack = latency(np.concatenate(all_with_pack))
    summary = dict(
        **manifest,
        episodes=len(rows),
        control_steps=len(rows) * STEPS,
        seed_start=ids[0],
        seed_end=ids[-1],
        success_count=sum(r["success"] for r in rows),
        final_success_count=sum(r["final_success"] for r in rows),
        mean_score=float(np.mean([r["max_reward"] for r in rows])),
        failed_seeds=[r["seed"] for r in rows if not r["success"]],
        final_unsuccessful_seeds=[r["seed"] for r in rows if not r["final_success"]],
        failed_relative_to_stage1=[r["seed"] for r in rows if r["stage1_success"] and not r["success"]],
        recovered_relative_to_stage1=[r["seed"] for r in rows if not r["stage1_success"] and r["success"]],
        initial_state_and_obs_matched=len(rows),
        native_imports_checked=True,
        warmup_excluded=sum(r["warmup"] for r in rows),
        policy_latency=ms,
        latency_including_pack=with_pack,
        stage1_policy_latency=stage1["policy_latency"],
        stage1_mean_minus_native_ms=stage1["policy_latency"]["mean_ms"] - ms["mean_ms"],
    )
    with TemporaryDirectory(dir=out) as temp:
        tmp = Path(temp)
        with (tmp / "seeds.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        (tmp / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
        for filename in ("seeds.csv", "summary.json"):
            (tmp / filename).replace(out / filename)
    print(json.dumps(summary, indent=2), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "results/can-native-ddim10")
    parser.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    args = parser.parse_args()
    out = args.output_dir
    out.mkdir(parents=True, exist_ok=True)
    lock = os.open(out, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(args.build_dir, out)
    finally:
        os.close(lock)


def run(build_dir, out):
    sys.path.insert(0, str(build_dir.resolve()))
    import can_native

    if not can_native.__file__:
        raise RuntimeError("Missing native runtime module path")
    vision = ROOT / "artifacts/can-stage2/vision_rgb.engine"
    unet = ROOT / "artifacts/can-onnx/trt-fp16/noise_pred_net.engine"
    meta = ROOT / "artifacts/can-stage2/runtime_meta.json"
    artifacts = dict(
        vision_sha256=file_hash(vision),
        unet_sha256=file_hash(unet),
        meta_sha256=file_hash(meta),
        runtime_sha256=file_hash(Path(can_native.__file__)),
    )
    manifest = dict(
        **artifacts,
        backend="native TensorRT FP16 RGB/U-Net + external FP32 proprioception",
        cuda_graph=False,
        rng="Native CUDA cuRAND Philox, reseeded per episode; sequence pairing audited separately",
        scope=SCOPE,
        pack_scope="Also includes raw obs history flip, HWC->CHW, FP32 conversion and packing",
    )
    existing = out / "run.json"
    if existing.exists() and json.loads(existing.read_text()) != manifest:
        raise ValueError("Existing results use different native binaries or measurement scope")
    existing.write_text(json.dumps(manifest, indent=2) + "\n")
    runtime = can_native.Runtime(str(vision), str(unet), str(meta), external_proprio=True)
    check_modules()
    warmup = 3
    for seed in SEEDS:
        final = out / f"seed-{seed}"
        if final.exists():
            continue
        random.seed(seed)
        np.random.seed(seed)
        env = make_env()
        try:
            reference = json.loads((BASE / final.name / "result.json").read_text())
            with TemporaryDirectory(dir=out, prefix=".episode-") as temp:
                stage = Path(temp) / "result"
                stage.mkdir()
                result = episode(runtime, env, seed, stage, warmup, reference)
                result.update(artifacts)
                (stage / "result.json").write_text(json.dumps(result, indent=2) + "\n")
                stage.rename(final)
        finally:
            env.close()
        warmup = 0
        print(
            f"Finished seed {seed}, first_success={result['first_success_step']}, successful={result['success']}",
            flush=True,
        )
    check_modules()
    summarize(out, SEEDS, manifest)


if __name__ == "__main__":
    main()
