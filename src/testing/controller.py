from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import numpy as np

from .config import ControlConfig
from .controllers.base import BaseCommand, CascadeBaseController
from .dynamics.meta_regressor import MetaRegressor
from .safety.supervisor import SafetyDecision, SafetySupervisor


@dataclass
class FlightControlCommand:
    base: BaseCommand
    decision: Optional[SafetyDecision]
    final_action: np.ndarray
    attitude_rate_cmd: np.ndarray
    thrust_int: int
    safety_updated: bool


class FlightController:
    def __init__(
        self,
        cfg: ControlConfig,
        regressor: MetaRegressor,
        obstacle_map=None,
    ):
        self.cfg = cfg
        self.regressor = regressor
        self.base = CascadeBaseController(cfg)
        self.supervisor: Optional[SafetySupervisor] = None
        if cfg.safety.enabled:
            self.supervisor = SafetySupervisor(
                cfg, regressor, obstacle_map=obstacle_map
            )
        self.last_decision: Optional[SafetyDecision] = None
        self.last_safety_update_s: Optional[float] = None
        self.last_base_update_s: Optional[float] = None

    def initialize(self, initial_pos_mm) -> None:
        self.base.initialize(np.asarray(initial_pos_mm, dtype=float))
        if self.supervisor is not None:
            self.supervisor.reset()
        self.last_decision = None
        self.last_safety_update_s = None
        self.last_base_update_s = None

    def apply_course_command(self, command_id: int, current_pos_mm) -> None:
        self.base.apply_course_command(command_id, np.asarray(current_pos_mm, dtype=float))

    def step(
        self,
        now_s: float,
        pos_mm,
        vel_world_mm_s,
        vicon_rpy_rad,
        imu_rpy_deg,
        estm_az: float,
    ) -> FlightControlCommand:
        if self.last_base_update_s is None:
            base_dt = self.cfg.base_update_period_s
        else:
            base_dt = now_s - self.last_base_update_s
            if not np.isfinite(base_dt) or base_dt <= 1e-5:
                base_dt = self.cfg.base_update_period_s
            base_dt = float(
                np.clip(
                    base_dt,
                    0.5 * self.cfg.base_update_period_s,
                    2.0 * self.cfg.base_update_period_s,
                )
            )
        self.last_base_update_s = float(now_s)
        base_cmd = self.base.step(
            pos_mm,
            vel_world_mm_s,
            vicon_rpy_rad,
            imu_rpy_deg,
            estm_az,
            dt=base_dt,
        )

        safety_updated = False
        if self.supervisor is not None:
            period = float(self.cfg.safety_update_period_s)
            due = (
                self.last_safety_update_s is None
                or now_s - self.last_safety_update_s >= 0.9 * period
            )
            if due:
                self.last_decision = self.supervisor.step(
                    now_s,
                    pos_mm,
                    vel_world_mm_s,
                    vicon_rpy_rad,
                    imu_rpy_deg,
                    base_cmd,
                )
                self.last_safety_update_s = float(now_s)
                safety_updated = True
        correction = (
            self.last_decision.correction
            if self.last_decision is not None
            else np.zeros(2)
        )
        final_action = np.array(
            [
                base_cmd.u_roll_deg + correction[0],
                base_cmd.u_pitch_raw_deg + correction[1],
            ],
            dtype=float,
        )
        if self.supervisor is not None:
            limit = float(self.cfg.safety.max_abs_command_deg)
            final_action = np.clip(final_action, -limit, limit)
        attitude_rate = self.base.attitude_step(
            imu_rpy_deg,
            base_cmd.yaw_des_deg,
            float(final_action[0]),
            float(final_action[1]),
        )
        thrust = self.base.ramp_thrust(base_cmd.thrust_out)
        return FlightControlCommand(
            base=base_cmd,
            decision=self.last_decision,
            final_action=final_action,
            attitude_rate_cmd=attitude_rate,
            thrust_int=int(thrust),
            safety_updated=safety_updated,
        )
