from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple

import numpy as np

from ..config import ControlConfig
from .pid import PIDObject


def world_to_body(vec_world: np.ndarray, yaw_rad: float) -> np.ndarray:
    c, s = np.cos(yaw_rad), np.sin(yaw_rad)
    out = np.array(vec_world, dtype=float, copy=True)
    out[0] = vec_world[0] * c + vec_world[1] * s
    out[1] = -vec_world[0] * s + vec_world[1] * c
    return out


def body_to_world(vec_body: np.ndarray, yaw_rad: float) -> np.ndarray:
    c, s = np.cos(yaw_rad), np.sin(yaw_rad)
    out = np.array(vec_body, dtype=float, copy=True)
    out[0] = vec_body[0] * c - vec_body[1] * s
    out[1] = vec_body[0] * s + vec_body[1] * c
    return out


def control_yaw(vicon_rpy_rad: np.ndarray) -> float:
    yaw = float(vicon_rpy_rad[2])
    if np.cos(vicon_rpy_rad[0]) * np.cos(vicon_rpy_rad[1]) < 0.0:
        yaw = -yaw
    return yaw


@dataclass
class BaseCommand:

    u_roll_deg: float
    u_pitch_raw_deg: float
    pitch_des_deg: float
    yaw_des_deg: float
    pos_error_world_mm: np.ndarray
    pos_error_body_mm: np.ndarray
    vel_world_mm_s: np.ndarray
    vel_body_mm_s: np.ndarray
    pos_out_body_mm_s: np.ndarray
    vel_out_deg: np.ndarray
    attitude_rate_cmd: np.ndarray
    thrust_out: int
    yaw_ctrl_rad: float
    target_pos_mm: np.ndarray
    reference_pos_mm: np.ndarray
    reference_vel_world_mm_s: np.ndarray
    mode: str


class ReferenceGenerator:

    POSITION_STEPS = {
        0: np.array([0.0, -100.0, 0.0]),
        1: np.array([100.0, 0.0, 0.0]),
        2: np.array([0.0, 100.0, 0.0]),
        3: np.array([-100.0, 0.0, 0.0]),
        4: np.array([0.0, 0.0, 40.0]),
        5: np.array([0.0, 0.0, -40.0]),
    }

    def __init__(self, cfg: ControlConfig, initial_pos_mm: np.ndarray):
        self.config = cfg
        self.mode = cfg.initial_reference_mode
        self.target_pos_mm = np.array(initial_pos_mm, dtype=float)
        self.reference_pos_mm = np.array(initial_pos_mm, dtype=float)
        self.reference_vel_body_mm_s = np.array(
            cfg.initial_reference_velocity_mm_s, dtype=float
        )
        self.reference_vel_world_mm_s = np.zeros(3)

    def apply_command(self, command_id: int, current_pos_mm: np.ndarray) -> None:
        command_id = int(command_id)
        if command_id in self.POSITION_STEPS:
            self.mode = "position"
            self.target_pos_mm = self.target_pos_mm + self.POSITION_STEPS[command_id]
            self.reference_pos_mm = self.target_pos_mm.copy()
            self.reference_vel_body_mm_s = np.zeros(3)
            self.reference_vel_world_mm_s = np.zeros(3)
        elif command_id == 11:
            self.mode = "velocity"
            self.reference_pos_mm = np.array(current_pos_mm, dtype=float)
            self.reference_vel_body_mm_s = np.array([-200.0, 0.0, 0.0])


    def update(self, current_pos_mm: np.ndarray, yaw_ctrl_rad: float, dt: float) -> None:
        if self.mode == "position":
            self.reference_pos_mm = self.target_pos_mm.copy()
            self.reference_vel_world_mm_s = np.zeros(3)
        elif self.mode == "velocity":
            self.reference_vel_world_mm_s = body_to_world(
                self.reference_vel_body_mm_s, yaw_ctrl_rad
            )


            self.reference_pos_mm = self.reference_pos_mm + (
                self.reference_vel_world_mm_s * dt
            )
        else:
            raise ValueError("unknown reference mode: %r" % (self.mode,))


class CascadeBaseController:
    def __init__(self, cfg: ControlConfig):
        self.cfg = cfg
        self.position_pid = PIDObject.from_gains(cfg.position_pid)
        self.velocity_pid = PIDObject.from_gains(cfg.velocity_pid)
        self.attitude_pid = PIDObject.from_gains(cfg.attitude_pid)
        self.reference: Optional[ReferenceGenerator] = None
        self.counter = 0

    def initialize(self, initial_pos_mm: np.ndarray) -> None:
        self.reference = ReferenceGenerator(self.cfg, initial_pos_mm)
        self.counter = 0

    def apply_course_command(
        self, command_id: int, current_pos_mm: np.ndarray
    ) -> None:
        if self.reference is None:
            raise RuntimeError("call initialize() first")
        self.reference.apply_command(command_id, current_pos_mm)

    def step(
        self,
        pos_mm: np.ndarray,
        vel_world_mm_s: np.ndarray,
        vicon_rpy_rad: np.ndarray,
        imu_rpy_deg: np.ndarray,
        estm_az: float,
        dt: float,
    ) -> BaseCommand:
        if self.reference is None:
            raise RuntimeError("call initialize() first")

        pos_mm = np.asarray(pos_mm, dtype=float)
        vel_world_mm_s = np.asarray(vel_world_mm_s, dtype=float)
        yaw_ctrl = control_yaw(vicon_rpy_rad)
        self.reference.update(pos_mm, yaw_ctrl, dt)

        pos_error_world = pos_mm - self.reference.target_pos_mm
        pos_error_body = world_to_body(pos_error_world, yaw_ctrl)
        vel_body = world_to_body(vel_world_mm_s, yaw_ctrl)


        self.position_pid.update(pos_error_body)
        position_pid_out = -self.position_pid.calc()
        if self.reference.mode == "position":
            pos_out_body = position_pid_out
        else:
            pos_out_body = np.array(self.reference.reference_vel_body_mm_s, float)

        self.velocity_pid.update(vel_body - pos_out_body)
        vel_out = self.velocity_pid.calc()

        vel_out[1] = -vel_out[1]
        u_roll = float(vel_out[1])
        u_pitch_raw = float(vel_out[0])
        pitch_des = -u_pitch_raw
        yaw_des = float(vel_out[2])

        alt = self.cfg.altitude


        dz_mm = float(pos_mm[2] - self.reference.target_pos_mm[2])
        vz_mm_s = float(vel_world_mm_s[2])
        height_raw = (
            alt.proper_thrust
            - int(dz_mm) * alt.kp
            - int(vz_mm_s) * alt.kd
            - int(float(estm_az) * alt.k_accel)
        )
        height_out = int(np.clip(alt.scale * height_raw, alt.out_min, alt.out_max))

        self.counter += 1
        return BaseCommand(
            u_roll_deg=u_roll,
            u_pitch_raw_deg=u_pitch_raw,
            pitch_des_deg=pitch_des,
            yaw_des_deg=yaw_des,
            pos_error_world_mm=pos_error_world,
            pos_error_body_mm=pos_error_body,
            vel_world_mm_s=vel_world_mm_s,
            vel_body_mm_s=vel_body,
            pos_out_body_mm_s=pos_out_body,
            vel_out_deg=vel_out.copy(),


            attitude_rate_cmd=np.zeros(3),
            thrust_out=height_out,
            yaw_ctrl_rad=yaw_ctrl,
            target_pos_mm=self.reference.target_pos_mm.copy(),
            reference_pos_mm=self.reference.reference_pos_mm.copy(),
            reference_vel_world_mm_s=self.reference.reference_vel_world_mm_s.copy(),
            mode=self.reference.mode,
        )

    def attitude_step(
        self,
        imu_rpy_deg: np.ndarray,
        yaw_des_deg: float,
        u_roll_deg: float,
        u_pitch_raw_deg: float,
    ) -> np.ndarray:
        pitch_des = -float(u_pitch_raw_deg)
        error = np.array(
            [
                float(u_roll_deg) - float(imu_rpy_deg[0]),
                pitch_des - float(imu_rpy_deg[1]),
                float(yaw_des_deg) - float(imu_rpy_deg[2]),
            ]
        )
        self.attitude_pid.update(error)
        return self.attitude_pid.calc()

    def ramp_thrust(self, thrust_out: int) -> int:
        ramp = self.counter / float(self.cfg.altitude.ramp_steps)
        if ramp > 1.0:
            ramp = 1.0
        return int(ramp * thrust_out)


def make_imu_rpy(imu_roll_deg: float, imu_pitch_deg: float, imu_yaw_deg: float) -> np.ndarray:
    return np.array([imu_roll_deg, imu_pitch_deg, imu_yaw_deg], dtype=float)
