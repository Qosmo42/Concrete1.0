from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Optional

import numpy as np


@dataclass
class ModelState:

    pos_mm: np.ndarray
    yaw_rad: float
    thrust_norm: float
    hist_roll_deg: np.ndarray
    hist_pitch_deg: np.ndarray
    hist_vx_mm_s: np.ndarray
    hist_vy_mm_s: np.ndarray
    hist_vz_mm_s: np.ndarray

    @property
    def roll_deg(self) -> float:
        return float(self.hist_roll_deg[0])

    @property
    def pitch_deg(self) -> float:
        return float(self.hist_pitch_deg[0])

    @property
    def vel_body_mm_s(self) -> np.ndarray:
        return np.array(
            [
                self.hist_vx_mm_s[0],
                self.hist_vy_mm_s[0],
                self.hist_vz_mm_s[0],
            ],
            dtype=float,
        )

    @classmethod
    def from_measurements(
        cls,
        pos_mm,
        yaw_rad: float,
        thrust_norm: float,
        roll_deg: float,
        pitch_deg: float,
        vel_body_mm_s,
        pad: str = "current",
    ) -> "ModelState":
        pos_mm = np.asarray(pos_mm, dtype=float)
        vel = np.asarray(vel_body_mm_s, dtype=float)
        if pad == "zero":
            hist_roll = np.zeros(3)
            hist_pitch = np.zeros(3)
            vx0 = vy0 = vz0 = 0.0
        else:
            hist_roll = np.full(3, float(roll_deg))
            hist_pitch = np.full(3, float(pitch_deg))
            vx0, vy0, vz0 = vel
        hist_roll[0] = roll_deg
        hist_pitch[0] = pitch_deg
        hist_vx = np.array([vx0 if pad == "zero" else vel[0], 0.0, 0.0])
        hist_vy = np.array([vy0 if pad == "zero" else vel[1], 0.0, 0.0])
        hist_vz = np.array([vz0 if pad == "zero" else vel[2], 0.0, 0.0])
        if pad != "zero":
            hist_roll[1:] = roll_deg
            hist_pitch[1:] = pitch_deg
            hist_vx[1:] = vel[0]
            hist_vy[1:] = vel[1]
            hist_vz[1:] = vel[2]
        return cls(
            pos_mm=pos_mm,
            yaw_rad=float(yaw_rad),
            thrust_norm=float(thrust_norm),
            hist_roll_deg=hist_roll,
            hist_pitch_deg=hist_pitch,
            hist_vx_mm_s=hist_vx,
            hist_vy_mm_s=hist_vy,
            hist_vz_mm_s=hist_vz,
        )

    def shift(self, roll_deg, pitch_deg, vx, vy, vz) -> "ModelState":
        return replace(
            self,
            hist_roll_deg=np.array([roll_deg, self.hist_roll_deg[0], self.hist_roll_deg[1]]),
            hist_pitch_deg=np.array(
                [pitch_deg, self.hist_pitch_deg[0], self.hist_pitch_deg[1]]
            ),
            hist_vx_mm_s=np.array([vx, self.hist_vx_mm_s[0], self.hist_vx_mm_s[1]]),
            hist_vy_mm_s=np.array([vy, self.hist_vy_mm_s[0], self.hist_vy_mm_s[1]]),
            hist_vz_mm_s=np.array([vz, self.hist_vz_mm_s[0], self.hist_vz_mm_s[1]]),
        )


@dataclass
class NextStateEstimate:

    roll_deg: np.ndarray
    pitch_deg: np.ndarray
    vel_body_mm_s: np.ndarray
    pos_mm: np.ndarray
    vel_world_mm_s: np.ndarray
    yaw_rad: np.ndarray
    sigma_roll_deg: np.ndarray
    sigma_pitch_deg: np.ndarray
    sigma_vel_body_mm_s: np.ndarray


    features: Optional[dict] = None

    @property
    def batch_size(self) -> int:
        return int(np.asarray(self.roll_deg).shape[0])
