from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from ..dynamics.model_state import NextStateEstimate


def wrap_angle(angle: float) -> float:
    return (angle + math.pi) % (2.0 * math.pi) - math.pi


@dataclass
class SafetyState:
    position_error_m: np.ndarray
    velocity_error_m_s: np.ndarray
    attitude_error_rad: np.ndarray

    def as_vector(self) -> np.ndarray:
        return np.concatenate(
            [self.position_error_m, self.velocity_error_m_s, self.attitude_error_rad]
        )


def make_safety_state(
    pos_mm,
    vel_world_mm_s,
    roll_deg: float,
    pitch_deg: float,
    vicon_yaw_rad: float,
    ref_pos_mm,
    ref_vel_world_mm_s,
    ref_yaw_rad: float,
) -> SafetyState:
    pos_err = (np.asarray(pos_mm, float) - np.asarray(ref_pos_mm, float)) / 1000.0
    vel_err = (
        np.asarray(vel_world_mm_s, float) - np.asarray(ref_vel_world_mm_s, float)
    ) / 1000.0
    attitude = np.array(
        [
            math.radians(float(roll_deg)),
            math.radians(float(pitch_deg)),
            wrap_angle(float(vicon_yaw_rad) - float(ref_yaw_rad)),
        ]
    )
    return SafetyState(pos_err, vel_err, attitude)


def next_safety_state(
    estimate: NextStateEstimate,
    index: int,
    ref_pos_next_mm,
    ref_vel_world_mm_s,
    yaw_error_rad: float,
) -> SafetyState:
    pos_err = (
        estimate.pos_mm[index] - np.asarray(ref_pos_next_mm, float)
    ) / 1000.0
    vel_err = (
        estimate.vel_world_mm_s[index] - np.asarray(ref_vel_world_mm_s, float)
    ) / 1000.0
    attitude = np.array(
        [
            math.radians(float(estimate.roll_deg[index])),
            math.radians(float(estimate.pitch_deg[index])),
            float(yaw_error_rad),
        ]
    )
    return SafetyState(pos_err, vel_err, attitude)


def sigma_state_from_estimate(
    estimate: NextStateEstimate, index: int, dt_s: float
) -> np.ndarray:
    sigma_vel = estimate.sigma_vel_body_mm_s[index].astype(float) / 1000.0
    sigma = np.zeros(9)
    sigma[0:3] = sigma_vel * dt_s
    sigma[3:6] = sigma_vel
    sigma[6] = math.radians(float(estimate.sigma_roll_deg[index]))
    sigma[7] = math.radians(float(estimate.sigma_pitch_deg[index]))
    return sigma
