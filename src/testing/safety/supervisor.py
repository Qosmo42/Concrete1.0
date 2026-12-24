from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

from ..config import ControlConfig
from ..controllers.base import BaseCommand
from ..dynamics.latent import OnlineLatentUpdater
from ..dynamics.meta_regressor import MetaRegressor
from ..dynamics.model_state import ModelState
from ..policies.backup import load_backup_policy
from ..policies.static_base import static_cascade_action
from ..policies.task import load_task_policy
from .collision import CollisionRiskEvaluator
from .ks import KSMonitor
from .lyapunov import lyapunov_batch, lyapunov_value
from .obstacles import ObstacleMap
from .state import make_safety_state, next_safety_state, wrap_angle


def _offset_grid(values: Sequence[float]) -> np.ndarray:
    offsets = np.asarray(values, dtype=float)
    grid = np.array(np.meshgrid(offsets, offsets, indexing="ij")).reshape(2, -1).T
    if not np.any(np.all(np.isclose(grid, 0.0), axis=1)):
        grid = np.vstack([grid, np.zeros((1, 2))])
    return np.unique(np.round(grid, 12), axis=0)


@dataclass
class SafetyDecision:
    correction: np.ndarray
    executed_action: np.ndarray
    mode: str
    v_current: float
    v_next: float
    ks_statistic: float
    ks_failed: bool
    collision_probability: float
    task_residual: np.ndarray
    latent_updated: bool
    info: Dict[str, Any] = field(default_factory=dict)


class SafetySupervisor:
    def __init__(
        self,
        cfg: ControlConfig,
        regressor: MetaRegressor,
        task_policy=None,
        backup_policy=None,
        obstacle_map: Optional[ObstacleMap] = None,
    ):
        self.cfg = cfg
        self.scfg = cfg.safety
        self.regressor = regressor
        self.dt_s = float(cfg.safety_update_period_s)
        self.latent_dim = len(regressor.latent_vector)
        self.task_policy = (
            task_policy
            if task_policy is not None
            else load_task_policy(self.scfg, self.latent_dim)
        )
        self.backup_policy = (
            backup_policy
            if backup_policy is not None
            else load_backup_policy(self.scfg, regressor, self.dt_s, self.latent_dim)
        )
        self.ks = KSMonitor(
            window=self.scfg.ks_window,
            alpha=self.scfg.ks_alpha,
            min_samples=self.scfg.ks_min_samples,
            n_components=5,
        )
        self.latent_updater = OnlineLatentUpdater(regressor, cfg.dynamics)
        self.filter_offsets = _offset_grid(self.scfg.filter_offsets_deg)
        self.collision: Optional[CollisionRiskEvaluator] = None
        if self.scfg.collision_enabled:
            if obstacle_map is None:
                obstacle_map = ObstacleMap.from_legacy_cm()
            self.collision = CollisionRiskEvaluator(
                regressor,
                obstacle_map,
                self.scfg,
                self.dt_s,
                obstacle_offset_m=self.scfg.collision_obstacle_offset_m,
            )
        self.model_state: Optional[ModelState] = None
        self.pending: Optional[Dict[str, Any]] = None
        self.last_tick_s: Optional[float] = None
        self.ref_yaw_rad: Optional[float] = None
        self.last_decision: Optional[SafetyDecision] = None

    def reset(self) -> None:
        self.ks.reset()
        self.latent_updater.reset_buffers()
        self.model_state = None
        self.pending = None
        self.last_tick_s = None
        self.ref_yaw_rad = None
        self.last_decision = None

    def _clip_action(self, action) -> np.ndarray:
        limit = float(self.scfg.max_abs_command_deg)
        arr = np.asarray(action, dtype=float)
        if arr.ndim == 1:
            arr = arr.reshape(2)
        elif arr.ndim == 2 and arr.shape[1] == 2:
            pass
        else:
            arr = arr.reshape(-1, 2)
        return np.clip(arr, -limit, limit)

    def _observe(
        self,
        pos_mm,
        vel_body_mm_s,
        yaw_ctrl_rad: float,
        thrust_norm: float,
        roll_deg: float,
        pitch_deg: float,
    ) -> None:
        if self.model_state is None:
            self.model_state = ModelState.from_measurements(
                pos_mm,
                yaw_ctrl_rad,
                thrust_norm,
                roll_deg,
                pitch_deg,
                vel_body_mm_s,
                pad=self.cfg.dynamics.history_pad,
            )
            return
        shifted = self.model_state.shift(
            float(roll_deg),
            float(pitch_deg),
            float(vel_body_mm_s[0]),
            float(vel_body_mm_s[1]),
            float(vel_body_mm_s[2]),
        )
        self.model_state = replace(
            shifted,
            pos_mm=np.asarray(pos_mm, dtype=float).copy(),
            yaw_rad=float(yaw_ctrl_rad),
            thrust_norm=float(thrust_norm),
        )

    def _process_pending(self, now_s: float, actual_components: np.ndarray):
        if self.pending is None:
            return 0.0, False, False
        pending = self.pending
        self.pending = None
        elapsed = now_s - float(pending["timestamp"])
        if elapsed < 0.5 * self.dt_s or elapsed > 2.5 * self.dt_s:
            return 0.0, False, False
        means = np.asarray(pending["means"], dtype=float)
        sigmas = np.asarray(pending["sigmas"], dtype=float)
        self.ks.add_residuals(actual_components, means, sigmas)
        stats = self.ks.compute()
        latent_updated = False
        features = pending.get("features")
        if (
            self.cfg.dynamics.online_latent_update
            and features is not None
        ):
            model_targets = np.asarray(actual_components, dtype=float).copy()
            model_targets[2:5] = (
                model_targets[2:5] / float(self.cfg.dynamics.velocity_model_scale)
            )
            targets = dict(
                zip(self.regressor.model.component_names, model_targets)
            )
            self.latent_updater.add_transition(features, targets)
            if self.latent_updater.maybe_update(now_s):

                self.ks.reset()
                self.ks.compute()
                stats = {"statistic": 0.0, "failed": 0.0}
                latent_updated = True
        return (
            float(stats.get("statistic", 0.0)),
            bool(stats.get("failed", 0.0)),
            latent_updated,
        )

    def _next_vectors(
        self,
        estimate,
        ref_pos_next_mm,
        ref_vel_world_mm_s,
        yaw_error_rad: float,
    ) -> np.ndarray:
        n = estimate.batch_size
        vectors = np.empty((n, 9))
        for i in range(n):
            vectors[i] = next_safety_state(
                estimate,
                i,
                ref_pos_next_mm,
                ref_vel_world_mm_s,
                yaw_error_rad,
            ).as_vector()
        return vectors

    def _component_means(self, estimate, index: int = 0) -> np.ndarray:
        return np.array(
            [
                estimate.roll_deg[index],
                estimate.pitch_deg[index],
                estimate.vel_body_mm_s[index, 0],
                estimate.vel_body_mm_s[index, 1],
                estimate.vel_body_mm_s[index, 2],
            ],
            dtype=float,
        )

    def _component_sigmas(self, estimate, index: int = 0) -> np.ndarray:
        return np.array(
            [
                estimate.sigma_roll_deg[index],
                estimate.sigma_pitch_deg[index],
                estimate.sigma_vel_body_mm_s[index, 0],
                estimate.sigma_vel_body_mm_s[index, 1],
                estimate.sigma_vel_body_mm_s[index, 2],
            ],
            dtype=float,
        )

    def _collision_probability(
        self,
        action,
        cache: Dict[Tuple, Tuple[float, dict]],
        action_fn=None,
    ) -> float:
        if self.collision is None:
            return 0.0
        key = tuple(np.round(np.asarray(action, dtype=float).reshape(2), 8))
        if key not in cache:
            cache[key] = self.collision.collision_probability(
                self.model_state,
                np.asarray(action, dtype=float).reshape(2),
                action_fn=action_fn,
            )
        return float(cache[key][0])

    def _collision_backup_action_fn(self, ref_pos_next_mm, ref_vel, yaw_error):
        if self.scfg.collision_action != "backup":
            return None
        if str(self.scfg.backup_policy).lower() != "pid":
            return None

        ref_pos = np.asarray(ref_pos_next_mm, dtype=float)
        ref_vel = np.asarray(ref_vel, dtype=float)

        def action_fn(model_state: ModelState) -> np.ndarray:
            world_vel = model_state.vel_body_mm_s.copy()

            c, s = np.cos(model_state.yaw_rad), np.sin(model_state.yaw_rad)
            vx = world_vel[0] * c - world_vel[1] * s
            vy = world_vel[0] * s + world_vel[1] * c
            pos_err = (model_state.pos_mm - ref_pos) / 1000.0
            vel_err = (np.array([vx, vy, world_vel[2]]) - ref_vel) / 1000.0
            x = np.concatenate(
                [
                    pos_err,
                    vel_err,
                    [
                        np.radians(model_state.roll_deg),
                        np.radians(model_state.pitch_deg),
                        yaw_error,
                    ],
                ]
            )
            return static_cascade_action(x, self.cfg)

        return action_fn

    def step(
        self,
        now_s: float,
        pos_mm,
        vel_world_mm_s,
        vicon_rpy_rad,
        imu_rpy_deg,
        base_command: BaseCommand,
    ) -> SafetyDecision:
        if not self.scfg.enabled:
            zero = np.zeros(2)
            decision = SafetyDecision(
                correction=zero,
                executed_action=np.array(
                    [base_command.u_roll_deg, base_command.u_pitch_raw_deg]
                ),
                mode="disabled",
                v_current=0.0,
                v_next=0.0,
                ks_statistic=0.0,
                ks_failed=False,
                collision_probability=0.0,
                task_residual=zero,
                latent_updated=False,
            )
            self.last_decision = decision
            return decision

        if self.ref_yaw_rad is None or not self.scfg.use_yaw_in_lyapunov:


            self.ref_yaw_rad = float(vicon_rpy_rad[2])
        if self.last_tick_s is None:
            dt = self.dt_s
        else:
            dt = float(now_s - self.last_tick_s)
            if not np.isfinite(dt) or dt <= 1e-4:
                dt = self.dt_s
            dt = float(np.clip(dt, 0.5 * self.dt_s, 2.0 * self.dt_s))
        self.last_tick_s = float(now_s)

        imu_roll, imu_pitch = float(imu_rpy_deg[0]), float(imu_rpy_deg[1])
        vicon_yaw = float(vicon_rpy_rad[2])
        vel_body = np.asarray(base_command.vel_body_mm_s, dtype=float)
        thrust_norm = (
            float(base_command.thrust_out) - float(self.cfg.dynamics.thrust_model_offset)
        ) / float(self.cfg.dynamics.thrust_model_scale)
        self._observe(
            pos_mm,
            vel_body,
            base_command.yaw_ctrl_rad,
            thrust_norm,
            imu_roll,
            imu_pitch,
        )
        actual_components = np.array(
            [imu_roll, imu_pitch, vel_body[0], vel_body[1], vel_body[2]]
        )
        ks_stat, ks_failed, latent_updated = self._process_pending(
            now_s, actual_components
        )

        x_current = make_safety_state(
            pos_mm,
            vel_world_mm_s,
            imu_roll,
            imu_pitch,
            vicon_yaw,
            base_command.reference_pos_mm,
            base_command.reference_vel_world_mm_s,
            self.ref_yaw_rad,
        )
        x_vec = x_current.as_vector()
        v_current = lyapunov_value(x_vec, self.scfg.c1, self.scfg.c2)

        ref_pos_next = (
            np.asarray(base_command.reference_pos_mm, dtype=float)
            + np.asarray(base_command.reference_vel_world_mm_s, dtype=float) * dt
        )
        ref_vel = np.asarray(base_command.reference_vel_world_mm_s, dtype=float)
        yaw_error = wrap_angle(vicon_yaw - self.ref_yaw_rad)

        u_base = np.array(
            [base_command.u_roll_deg, base_command.u_pitch_raw_deg], dtype=float
        )
        latent = self.regressor.latent_vector
        task_residual = np.asarray(
            self.task_policy.act(x_vec, latent), dtype=float
        ).reshape(2)
        task_residual = np.clip(
            task_residual,
            -self.scfg.task_residual_limit_deg,
            self.scfg.task_residual_limit_deg,
        )
        u_task = self._clip_action(u_base + task_residual)

        task_est = self.regressor.predict_batch(self.model_state, u_task, dt)
        v_task = lyapunov_value(
            next_safety_state(
                task_est, 0, ref_pos_next, ref_vel, yaw_error
            ).as_vector(),
            self.scfg.c1,
            self.scfg.c2,
        )

        reasons: List[str] = []
        v_risk = v_current >= float(self.scfg.c_star)
        if v_risk:
            reasons.append("roa")
        ks_risk = bool(
            self.scfg.ks_enabled
            and self.scfg.ks_switch_enabled
            and self.ks.ready
            and ks_failed
        )
        if ks_risk:
            reasons.append("ks")

        selected: Optional[np.ndarray] = None
        mode = "task"
        selected_v = v_task
        collision_cache: Dict[Tuple, Tuple[float, dict]] = {}
        collision_action_fn = self._collision_backup_action_fn(
            ref_pos_next, ref_vel, yaw_error
        )

        if not reasons:
            if self.scfg.filter_enabled:
                candidate = self._clip_action(
                    u_task.reshape(1, 2) + self.filter_offsets
                )

                if not np.any(np.all(np.isclose(candidate, u_base), axis=1)):
                    candidate = np.vstack([candidate, self._clip_action(u_base)])
                candidate_est = self.regressor.predict_batch(
                    self.model_state, candidate, dt
                )
                x_next = self._next_vectors(
                    candidate_est, ref_pos_next, ref_vel, yaw_error
                )
                v_next = lyapunov_batch(x_next, self.scfg.c1, self.scfg.c2)
                feasible = v_next <= float(self.scfg.c_star) - float(
                    self.scfg.filter_margin
                )
                if np.any(feasible):
                    distance = np.linalg.norm(candidate - u_task, axis=1)
                    distance = np.where(feasible, distance, np.inf)
                    best = int(np.argmin(distance))
                    selected = candidate[best].copy()
                    selected_v = float(v_next[best])
                    mode = "task" if np.allclose(selected, u_task) else "filtered"
                else:
                    reasons.append("filter")
            else:
                selected = u_task.copy()
                selected_v = float(v_task)

        if not reasons and self.collision is not None:
            p_coll = self._collision_probability(
                selected, collision_cache, action_fn=collision_action_fn
            )
            if p_coll >= float(self.scfg.collision_risk_threshold):
                reasons.append("collision")

        if reasons:
            backup_action, backup_info = self.backup_policy.act(
                x_vec,
                self.model_state,
                u_base,
                ref_pos_next,
                ref_vel,
                yaw_error,
                latent_vector=latent,
            )
            selected = self._clip_action(backup_action)
            mode = "backup:" + "+".join(reasons)
            if self.collision is not None:
                p_backup = self._collision_probability(
                    selected, collision_cache, action_fn=collision_action_fn
                )
                if (
                    p_backup >= float(self.scfg.collision_risk_threshold)
                    and not np.allclose(selected, u_base)
                ):
                    p_base = self._collision_probability(
                        u_base, collision_cache, action_fn=collision_action_fn
                    )
                    if p_base <= p_backup:
                        selected = self._clip_action(u_base)
                        backup_info = dict(backup_info)
                        backup_info["fallback"] = "base_pid"
            selected_v = float("nan")
        else:
            backup_info = None
            if selected is None:
                selected = u_task.copy()

        final_action = self._clip_action(selected)
        final_est = self.regressor.predict_batch(self.model_state, final_action, dt)
        v_next_final = lyapunov_value(
            next_safety_state(
                final_est, 0, ref_pos_next, ref_vel, yaw_error
            ).as_vector(),
            self.scfg.c1,
            self.scfg.c2,
        )
        final_collision = (
            self._collision_probability(
                final_action, collision_cache, action_fn=collision_action_fn
            )
            if self.collision is not None
            else 0.0
        )

        self.pending = {
            "timestamp": float(now_s),
            "means": self._component_means(final_est, 0),
            "sigmas": self._component_sigmas(final_est, 0),
            "features": final_est.features,
            "action": final_action.copy(),
        }

        decision = SafetyDecision(
            correction=(final_action - u_base).astype(float),
            executed_action=final_action,
            mode=mode,
            v_current=float(v_current),
            v_next=float(v_next_final),
            ks_statistic=float(ks_stat),
            ks_failed=bool(ks_failed),
            collision_probability=float(final_collision),
            task_residual=task_residual,
            latent_updated=bool(latent_updated),
            info={
                "u_base": u_base.tolist(),
                "u_task": u_task.tolist(),
                "v_task": float(v_task),
                "v_selected": float(selected_v) if np.isfinite(selected_v) else None,
                "backup": backup_info,
                "ks_statistic": float(ks_stat),
                "ks_failed": bool(ks_failed),
                "v_current": float(v_current),
                "reference_mode": base_command.mode,
            },
        )
        self.last_decision = decision
        return decision
