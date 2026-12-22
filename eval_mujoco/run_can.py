"""Evaluate one official Can PH CNN checkpoint in a single headless environment."""

import argparse
from collections import deque
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import random
from tempfile import TemporaryDirectory
from time import perf_counter_ns

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
os.environ.setdefault("MUJOCO_GL", "egl")
os.environ.setdefault("PYOPENGL_PLATFORM", "egl")
os.environ.setdefault("__EGL_VENDOR_LIBRARY_FILENAMES", str(HERE / "nvidia-egl.json"))

import imageio.v2 as imageio
import numpy as np
import torch
from can_actions import absolute_commands
from robomimic.envs.env_robosuite import EnvRobosuite
from robomimic.utils.obs_utils import initialize_obs_modality_mapping_from_dict
from can_scene import restore_training_scene


CAMERAS = ("agentview_image", "robot0_eye_in_hand_image")


def make_env(shape_meta):
    meta = json.loads((HERE / "can_env_meta.json").read_text())
    kwargs = meta["env_kwargs"]
    # robomimic 0.4 owns these renderer/observation switches.
    for key in ("has_renderer", "has_offscreen_renderer", "use_camera_obs", "camera_depths"):
        kwargs.pop(key, None)
    kwargs["controller_configs"]["control_delta"] = False
    initialize_obs_modality_mapping_from_dict(
        {
            "rgb": list(CAMERAS),
            "low_dim": [key for key in shape_meta if key not in CAMERAS],
        }
    )
    env = EnvRobosuite(meta["env_name"], use_image_obs=True, render_offscreen=True, **kwargs)
    restore_training_scene(env)
    return env


def observation_batch(history, shape_meta, device):
    result = {}
    for key, spec in shape_meta.items():
        array = np.stack([frame[key] for frame in history]).astype(np.float32)
        if array.shape[1:] != tuple(spec.shape) or not np.isfinite(array).all():
            raise ValueError(f"Invalid observation {key}: {array.shape}")
        if key in CAMERAS and (array.min() < 0 or array.max() > 1 or np.ptp(array) == 0):
            raise ValueError(f"Invalid RGB range for {key}")
        result[key] = torch.from_numpy(array[None]).to(device)
    return result


def video_frame(obs):
    pair = np.concatenate([obs[key].transpose(1, 2, 0) for key in CAMERAS], axis=1)
    return np.rint(pair * 255).astype(np.uint8)


def initial_observation_sha256(obs, shape_meta):
    digest = sha256()
    for key in sorted(shape_meta):
        value = np.ascontiguousarray(obs[key])
        digest.update(json.dumps([key, value.dtype.str, value.shape]).encode())
        digest.update(value.tobytes())
    return digest.hexdigest()


def cuda_rng_sha256(device):
    return sha256(torch.cuda.get_rng_state(device).numpy().tobytes()).hexdigest()


def rollout(env, policy, cfg, seed, out, *, measure=False, warmup=0):
    # Match upstream test reset and explicitly seed the diffusion noise on every run.
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    obs = env.reset()
    policy.reset()
    initial_state_sha256 = sha256(np.ascontiguousarray(env.get_state()["states"]).tobytes()).hexdigest()
    initial_obs_sha256 = initial_observation_sha256(obs, cfg.shape_meta.obs)
    rng_before_warmup = cuda_rng_sha256(policy.device)
    steps = 0
    first_success = None
    horizon = int(cfg.task.env_runner.max_steps)
    history = deque([obs] * cfg.n_obs_steps, maxlen=cfg.n_obs_steps)
    chunks, commands, rewards, successes = [], [], [], []
    policy_ms = []
    fps = int(env.env.control_freq)
    writer = imageio.get_writer(
        out / "rollout.mp4", fps=fps, codec="libx264", macro_block_size=1, ffmpeg_params=["-threads", "1"]
    )
    with closing(writer), torch.inference_mode():
        if warmup:
            inputs = observation_batch(history, cfg.shape_meta.obs, policy.device)
            with torch.random.fork_rng(devices=[torch.cuda.current_device()]):
                for _ in range(warmup):
                    policy.predict_action(inputs)
                torch.cuda.synchronize(policy.device)
            policy.reset()
        rng_start = cuda_rng_sha256(policy.device)
        if rng_start != rng_before_warmup:
            raise ValueError("Warmup changed the episode CUDA RNG state")
        writer.append_data(video_frame(obs))
        while steps < horizon:
            inputs = observation_batch(history, cfg.shape_meta.obs, policy.device)
            if measure:
                torch.cuda.synchronize(policy.device)
                start = perf_counter_ns()
            prediction = policy.predict_action(inputs)["action"]
            if measure:
                torch.cuda.synchronize(policy.device)
                policy_ms.append((perf_counter_ns() - start) / 1e6)
            if tuple(prediction.shape) != (1, cfg.n_action_steps, 10):
                raise ValueError(f"Unexpected action chunk: {prediction.shape}")
            chunk = prediction[0].cpu().numpy()
            chunks.append(chunk)
            for command in absolute_commands(chunk):
                obs, reward, done, _ = env.step(command)
                history.append(obs)
                success = bool(env.is_success()["task"])
                steps += 1
                if not np.isfinite(reward):
                    raise ValueError(f"Invalid reward at step {steps}")
                if success and first_success is None:
                    first_success = steps
                commands.append(command)
                rewards.append(float(reward))
                successes.append(success)
                writer.append_data(video_frame(obs))
                if done or steps >= horizon:
                    break
            if len(chunks) == 1 or len(chunks) % 10 == 0:
                print(f"step {steps}/{horizon}, first_success={first_success}", flush=True)
            if done:
                break
    trace = dict(policy_chunks=chunks, env_actions=commands, rewards=rewards, task_success=successes)
    if measure:
        trace["policy_ms"] = policy_ms
    np.savez_compressed(out / "actions.npz", **trace)
    return dict(
        seed=seed,
        task=env.name,
        control_hz=fps,
        steps=steps,
        chunks=len(chunks),
        first_success_step=first_success,
        success=any(successes),
        final_success=successes[-1],
        max_reward=max(rewards),
        final_reward=rewards[-1],
        video_frames=steps + 1,
        observation_shapes={k: list(v.shape) for k, v in inputs.items()},
        action_chunk_shape=list(prediction.shape),
        env_action_dim=env.action_dimension,
        initial_state_sha256=initial_state_sha256,
        initial_observation_sha256=initial_obs_sha256,
        cuda_rng_before_warmup_sha256=rng_before_warmup,
        cuda_rng_start_sha256=rng_start,
        cuda_rng_end_sha256=cuda_rng_sha256(policy.device),
        scheduler=getattr(policy, "scheduler_name", type(policy.noise_scheduler).__name__),
        denoising_steps=policy.num_inference_steps,
        timesteps=policy.noise_scheduler.timesteps.tolist(),
        eta=policy.kwargs.get("eta"),
        weights="ema_model",
        device=torch.cuda.get_device_name(),
    )


def configure_sampler(policy, scheduler, steps):
    """Switch the inference sampler while keeping the learned training noise schedule."""
    trained = policy.noise_scheduler
    if not 1 <= steps <= trained.config.num_train_timesteps:
        raise ValueError("Inference steps must be between 1 and the training horizon")
    if scheduler == "ddim":
        from diffusers import DDIMScheduler

        sampler = DDIMScheduler.from_config(trained.config)
        if not torch.equal(sampler.alphas_cumprod, trained.alphas_cumprod):
            raise ValueError("DDIM training noise schedule differs from the checkpoint")
        policy.noise_scheduler = sampler
        policy.kwargs["eta"] = 0.0
    elif scheduler != "ddpm" or steps != trained.config.num_train_timesteps:
        raise ValueError("The checkpoint DDPM sampler uses all training timesteps")
    policy.num_inference_steps = steps
    policy.noise_scheduler.set_timesteps(steps)


def prepare_policy(checkpoint, seed, scheduler="ddpm", steps=100):
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.use_deterministic_algorithms(True)
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    from can_policy import load_policy

    policy, cfg = load_policy(checkpoint, device="cuda")
    if cfg.task_name != "can_image" or not cfg.task.abs_action or not cfg.training.use_ema:
        raise ValueError("Expected a Can image absolute-action checkpoint with EMA")
    configure_sampler(policy, scheduler, steps)
    return policy, cfg


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, default=ROOT / "data/can/official.ckpt")
    parser.add_argument("--seed", type=int, default=100000)
    parser.add_argument("--scheduler", choices=("ddpm", "ddim"), default="ddpm")
    parser.add_argument("--steps", type=int, default=100)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    name = "can" if args.scheduler == "ddpm" else f"can-{args.scheduler}{args.steps}"
    out = args.output_dir or ROOT / "results" / f"{name}-seed-{args.seed}"
    out.mkdir(parents=True, exist_ok=True)
    policy, cfg = prepare_policy(args.checkpoint, args.seed, args.scheduler, args.steps)
    with TemporaryDirectory(dir=out) as temp_dir:
        stage = Path(temp_dir)
        env = make_env(cfg.shape_meta.obs)
        try:
            result = rollout(env, policy, cfg, args.seed, stage)
        finally:
            env.env.close()
        digest = sha256()
        with args.checkpoint.open("rb") as checkpoint:
            for block in iter(lambda: checkpoint.read(8 * 1024**2), b""):
                digest.update(block)
        result["checkpoint_sha256"] = digest.hexdigest()
        summary = json.dumps(result, indent=2)
        (stage / "result.json").write_text(summary + "\n")
        for name in ("rollout.mp4", "actions.npz", "result.json"):
            (stage / name).replace(out / name)
    print(summary)


if __name__ == "__main__":
    main()
