"""Smoke-test both robomimic tasks with offscreen cameras and a moving Panda."""

import argparse
import os
from pathlib import Path

os.environ.setdefault("MUJOCO_GL", "egl")
os.environ.setdefault("PYOPENGL_PLATFORM", "egl")
os.environ.setdefault(
    "__EGL_VENDOR_LIBRARY_FILENAMES",
    str(Path(__file__).resolve().with_name("nvidia-egl.json")),
)

import numpy as np
import torch
from OpenGL import GL
from PIL import Image
from robomimic.envs.env_robosuite import EnvRobosuite
from robomimic.utils.obs_utils import initialize_obs_modality_mapping_from_dict
from robosuite.controllers import load_controller_config
from robosuite.utils.transform_utils import mat2quat, quat2axisangle

CAMERAS = ("agentview", "robot0_eye_in_hand")
IMAGE_KEYS = [f"{name}_image" for name in CAMERAS]
STATE_DIMS = {"robot0_eef_pos": 3, "robot0_eef_quat": 4, "robot0_gripper_qpos": 2}


def check_observation(obs):
    for key in IMAGE_KEYS:
        frame = obs[key]
        if frame.shape != (84, 84, 3) or frame.dtype != np.uint8 or np.ptp(frame) == 0:
            raise ValueError(f"Invalid {key}: {frame.shape}, {frame.dtype}")
    if np.array_equal(obs[IMAGE_KEYS[0]], obs[IMAGE_KEYS[1]]):
        raise ValueError("Camera views are identical")
    for key, dim in STATE_DIMS.items():
        if obs[key].shape != (dim,) or not np.isfinite(obs[key]).all():
            raise ValueError(f"Invalid {key}: {obs[key]}")


def exercise(task, output_dir):
    np.random.seed(42)
    controller = load_controller_config(default_controller="OSC_POSE")
    controller["control_delta"] = False
    env = EnvRobosuite(
        task,
        robots="Panda",
        controller_configs=controller,
        use_image_obs=True,
        postprocess_visual_obs=False,
        camera_names=list(CAMERAS),
        camera_heights=84,
        camera_widths=84,
        control_freq=20,
    )
    try:
        initial = env.reset()
        check_observation(initial)
        renderer = GL.glGetString(GL.GL_RENDERER).decode()
        if "NVIDIA" not in renderer:
            raise RuntimeError(f"Expected NVIDIA EGL rendering, got {renderer}")
        if env.action_dimension != 7:
            raise ValueError(f"Unexpected action dimension: {env.action_dimension}")
        target = initial["robot0_eef_pos"] + np.array([0.04, 0.0, 0.0])
        # OSC controls the grip site. The observed quaternion belongs to the hand body.
        grip_rotation = env.env.robots[0].controller.ee_ori_mat
        action = np.r_[target, quat2axisangle(mat2quat(grip_rotation)), 0.0]
        for _ in range(16):
            obs, reward, done, _ = env.step(action)
            check_observation(obs)
            if done or not np.isfinite(reward):
                raise ValueError(f"Unexpected transition: reward={reward}, done={done}")
        distance = np.linalg.norm(obs["robot0_eef_pos"] - initial["robot0_eef_pos"])
        target_error = np.linalg.norm(target - obs["robot0_eef_pos"])
        if target_error > 0.02:
            raise ValueError(f"End effector missed its target by {target_error:.4f} m")
        if any(np.array_equal(obs[k], initial[k]) for k in IMAGE_KEYS):
            raise ValueError("Expected updated frames from both cameras")
        if output_dir:
            output_dir.mkdir(parents=True, exist_ok=True)
            pair = np.concatenate([obs[k] for k in IMAGE_KEYS], axis=1)
            Image.fromarray(pair).save(output_dir / f"{task}.png")
        print(
            f"PASS {task}: 16 steps, 2 x RGB uint8 84x84, state 3+4+2, "
            f"7-D absolute action, displacement {distance:.4f} m, renderer {renderer}"
        )
    finally:
        env.env.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, help="Save one side-by-side camera pair per task")
    args = parser.parse_args()
    product = torch.ones((16, 16), device="cuda") @ torch.ones((16, 16), device="cuda")
    if not torch.all(product == 16).item():
        raise ValueError("CUDA matrix multiplication failed")
    print(f"PASS CUDA: {torch.cuda.get_device_name()}, torch {torch.__version__}")
    initialize_obs_modality_mapping_from_dict({"rgb": IMAGE_KEYS, "low_dim": list(STATE_DIMS)})
    for task in ("PickPlaceCan", "NutAssemblySquare"):
        exercise(task, args.output_dir)


if __name__ == "__main__":
    main()
