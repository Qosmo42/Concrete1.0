import copy
import math
from dataclasses import replace

import numpy as np

from ..testing.controllers.base import CascadeBaseController
from ..testing.dynamics.model_state import ModelState
from ..testing.safety.state import make_safety_state


class QuadrotorTaskEnv:

    def __init__(
        self,
        cfg,
        regressor,
        latent,
        seed=0,
        horizon=300,
        dt=None,
        reward_scale=100.0,
        pos_limit=0.8,
        att_limit=0.6,
        speed_min=0.08,
        speed_max=0.25,
    ):
        self.cfg = cfg
        self.regressor = regressor
        self.latent = np.asarray(latent, dtype=np.float32).reshape(-1)
        self.dt = float(cfg.safety_update_period_s if dt is None else dt)
        self.rng = np.random.default_rng(seed)
        self.horizon = int(horizon)
        self.reward_scale = float(reward_scale)
        self.pos_limit = float(pos_limit)
        self.att_limit = float(att_limit)
        self.speed_min = float(speed_min)
        self.speed_max = float(speed_max)
        self.obs_dim = 9 + self.latent.shape[0]
        self.base_cfg = cfg
        self.base = None
        self.base_cmd = None
        self.model_state = None
        self.pos_mm = None
        self.vel_world_mm_s = None
        self.vel_body_mm_s = None
        self.vicon_rpy_rad = None
        self.imu_rpy_deg = None
        self.estm_az = 0.0
        self.last_x = None
        self.steps = 0

    def _prepare(self):
        self.base_cmd = self.base.step(
            self.pos_mm,
            self.vel_world_mm_s,
            self.vicon_rpy_rad,
            self.imu_rpy_deg,
            self.estm_az,
            self.dt,
        )
        thrust_norm = (
            float(self.base_cmd.thrust_out)
            - float(self.cfg.dynamics.thrust_model_offset)
        ) / float(self.cfg.dynamics.thrust_model_scale)
        self.model_state = replace(self.model_state, thrust_norm=thrust_norm)
        x_state = make_safety_state(
            self.pos_mm,
            self.vel_world_mm_s,
            float(self.imu_rpy_deg[0]),
            float(self.imu_rpy_deg[1]),
            float(self.vicon_rpy_rad[2]),
            self.base_cmd.reference_pos_mm,
            self.base_cmd.reference_vel_world_mm_s,
            0.0,
        )
        self.last_x = x_state.as_vector()
        return np.concatenate([self.last_x, self.latent]).astype(np.float32)

    def reset(self):
        speed = self.rng.uniform(self.speed_min, self.speed_max)
        heading = self.rng.uniform(-math.pi, math.pi)
        self.ref_vel_world_mm_s = (
            np.array(
                [speed * math.cos(heading), speed * math.sin(heading), 0.0]
            )
            * 1000.0
        )
        self.pos_mm = np.array([0.0, 0.0, 1000.0])
        velocity_error = self.rng.uniform(-50.0, 50.0, size=3)
        velocity_error[2] = 0.0
        self.vel_world_mm_s = self.ref_vel_world_mm_s + velocity_error
        self.vel_body_mm_s = self.vel_world_mm_s.copy()
        roll = float(self.rng.uniform(-3.0, 3.0))
        pitch = float(self.rng.uniform(-3.0, 3.0))
        self.vicon_rpy_rad = np.radians([roll, pitch, 0.0])
        self.imu_rpy_deg = np.array([roll, pitch, 180.0])
        self.estm_az = 0.0
        episode_cfg = copy.deepcopy(self.base_cfg)
        episode_cfg.initial_reference_mode = "velocity"
        episode_cfg.initial_reference_velocity_mm_s = tuple(
            self.ref_vel_world_mm_s.tolist()
        )
        self.base = CascadeBaseController(episode_cfg)
        self.base.initialize(self.pos_mm)
        self.model_state = ModelState.from_measurements(
            self.pos_mm,
            0.0,
            float(self.cfg.dynamics.nominal_thrust_norm),
            roll,
            pitch,
            self.vel_body_mm_s,
            pad=self.cfg.dynamics.history_pad,
        )
        self.steps = 0
        return self._prepare()

    def step(self, action):
        residual = np.asarray(action, dtype=float).reshape(2)
        residual = np.clip(
            residual,
            -float(self.cfg.safety.task_residual_limit_deg),
            float(self.cfg.safety.task_residual_limit_deg),
        )
        final_action = np.clip(
            np.array(
                [
                    self.base_cmd.u_roll_deg,
                    self.base_cmd.u_pitch_raw_deg,
                ]
            )
            + residual,
            -float(self.cfg.safety.max_abs_command_deg),
            float(self.cfg.safety.max_abs_command_deg),
        )
        estimate = self.regressor.predict_batch(
            self.model_state, final_action.reshape(1, 2), self.dt
        )
        next_pos = estimate.pos_mm[0].copy()
        next_vel_world = estimate.vel_world_mm_s[0].copy()
        next_vel_body = estimate.vel_body_mm_s[0].copy()
        next_roll = float(estimate.roll_deg[0])
        next_pitch = float(estimate.pitch_deg[0])
        self.pos_mm = next_pos
        self.vel_world_mm_s = next_vel_world
        self.vel_body_mm_s = next_vel_body
        self.vicon_rpy_rad = np.radians([next_roll, next_pitch, 0.0])
        self.imu_rpy_deg = np.array([next_roll, next_pitch, 180.0])
        self.estm_az = 0.0
        self.model_state = replace(
            self.model_state.shift(
                next_roll,
                next_pitch,
                float(next_vel_body[0]),
                float(next_vel_body[1]),
                float(next_vel_body[2]),
            ),
            pos_mm=next_pos,
            yaw_rad=0.0,
        )
        reference_velocity = np.asarray(
            self.base_cmd.reference_vel_world_mm_s, dtype=float
        )
        velocity_error = (
            next_vel_world - reference_velocity
        ) / 1000.0
        reward = -float(np.sum(velocity_error**2)) * self.reward_scale
        obs_next = self._prepare()
        self.steps += 1
        finite = bool(
            np.all(np.isfinite(self.last_x))
            and np.all(np.isfinite(self.pos_mm))
            and np.all(np.isfinite(next_vel_world))
        )
        position_error = float(np.linalg.norm(self.last_x[0:3]))
        attitude_error = float(np.linalg.norm(self.last_x[6:9]))
        done = (
            self.steps >= self.horizon
            or not finite
            or position_error > self.pos_limit
            or attitude_error > self.att_limit
            or self.pos_mm[2] < 200.0
        )
        info = {
            "velocity_error": velocity_error,
            "position_error": position_error,
            "attitude_error": attitude_error,
            "reference_velocity": reference_velocity,
        }
        return obs_next, float(reward), bool(done), info
