from __future__ import annotations

import numpy as np

from ..config import ControlConfig


def static_cascade_action(x, cfg: ControlConfig) -> np.ndarray:
    x = np.asarray(x, dtype=float).reshape(9)
    pos_err_mm = x[0:3] * 1000.0
    vel_err_mm_s = x[3:6] * 1000.0
    pos = cfg.position_pid
    vel = cfg.velocity_pid


    pos_output = pos.p * pos_err_mm + pos.d * vel_err_mm_s * cfg.base_update_period_s
    pos_output = np.clip(pos_output, -pos.out_thresh, pos.out_thresh)
    pos_out = -pos_output
    vel_output = vel.p * (vel_err_mm_s - pos_out)
    vel_output = np.clip(vel_output, -vel.out_thresh, vel.out_thresh)
    vel_output[1] = -vel_output[1]


    return np.array([vel_output[1], vel_output[0]], dtype=float)
