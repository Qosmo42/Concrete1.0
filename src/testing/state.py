from __future__ import annotations

import time
from pathlib import Path
from typing import Dict, Optional

import numpy as np


def _value(data, key: str, default: float = 0.0) -> float:
    try:
        return float(data[key])
    except (KeyError, TypeError, ValueError):
        return float(default)


class DataBlocks:

    def __init__(self, proper_thrust: int = 42000, imu_yaw_offset_deg: float = 0.0):
        self.sensor_data = [None, None, None, None, None]
        self.pos_out = np.zeros(3)
        self.vel_out = np.zeros(3)
        self.att_out = np.zeros(3)
        self.rp_old = np.array([0.0, 0.0, 0.0])
        self.rp_int = np.array([0.0, 0.0, 0.0])
        self.pos_old = np.array([0.0, 0.0, 0.0])
        self.height_old = 0
        self.timestamp = 0
        self.proper_thrust = int(proper_thrust)


        self.imu_yaw_offset_deg = float(imu_yaw_offset_deg)
        self.proper_az = 0.005
        self.height_out = 0
        self.record = []
        self.record_discrete = []

        self.safety_extra: Dict[str, float] = {}

    def clear_records(self) -> None:
        self.record = []
        self.record_discrete = []
        self.safety_extra = {}

    def _body(self, pos_error, rigid_pos, rigid_vel, rigid_rpy, target_pos0, extra=None):
        data = self.sensor_data[0] or {}
        data2 = self.sensor_data[1] or {}
        data3 = self.sensor_data[2] or {}
        data4 = self.sensor_data[3] or {}
        data5 = self.sensor_data[4] or {}

        dr = (
            _value(data2, "powerDist.mForce2")
            + _value(data2, "powerDist.mForce3")
            - _value(data2, "powerDist.mForce0")
            - _value(data2, "powerDist.mForce1")
        ) / 4.0
        dp = (
            _value(data2, "powerDist.mForce1")
            + _value(data2, "powerDist.mForce2")
            - _value(data2, "powerDist.mForce0")
            - _value(data2, "powerDist.mForce3")
        ) / 4.0
        du = (
            _value(data2, "powerDist.mForce1")
            + _value(data2, "powerDist.mForce2")
            + _value(data2, "powerDist.mForce0")
            + _value(data2, "powerDist.mForce3")
        ) / 4.0
        dyaw = (
            _value(data2, "powerDist.mForce0")
            - _value(data2, "powerDist.mForce1")
            + _value(data2, "powerDist.mForce2")
            - _value(data2, "powerDist.mForce3")
        ) / 4.0

        record = {
            "timestamp": time.time(),
            "imur": _value(data, "stabilizer.roll"),
            "imup": _value(data, "stabilizer.pitch"),
            "imuy": _value(data, "stabilizer.yaw") + self.imu_yaw_offset_deg,
            "viconr": float(rigid_rpy[0]),
            "viconp": float(rigid_rpy[1]),
            "vicony": float(rigid_rpy[2]),
            "x": float(rigid_pos[0]),
            "y": float(rigid_pos[1]),
            "z": float(rigid_pos[2]),
            "dx": float(pos_error[0]),
            "dy": float(pos_error[1]),
            "dz": float(pos_error[2]),
            "dyaw": dyaw,
            "tar_x": float(target_pos0[0]),
            "tar_y": float(target_pos0[1]),
            "tar_z": float(target_pos0[2]),
            "vx": float(rigid_vel[0]),
            "vy": float(rigid_vel[1]),
            "vz": float(rigid_vel[2]),
            "outvr": float(self.att_out[0]),
            "outvp": float(self.att_out[1]),
            "outr": float(self.vel_out[1]),
            "outp": float(self.vel_out[0]),
            "outvx": float(self.pos_out[0]),
            "outvy": float(self.pos_out[1]),
            "vr": _value(data, "gyro.x"),
            "vp": _value(data, "gyro.y"),
            "dr": dr,
            "dp": dp,
            "du": du,
            "ctrlr": _value(data3, "powerDist.ctrlr"),
            "ctrlp": _value(data3, "powerDist.ctrlp"),
            "ctrly": _value(data3, "powerDist.ctrly"),
            "ctrlt": _value(data3, "powerDist.ctrlt"),
            "estm_vx": _value(data4, "stateEstimate.vx"),
            "estm_vy": _value(data4, "stateEstimate.vy"),
            "estm_az": _value(data4, "stateEstimate.az"),
            "proper_thrust": self.proper_thrust,
            "height_out": float(self.height_out),


            "pid_p": _value(data5, "pid_rate.roll_outP"),
            "pid_i": _value(data5, "pid_rate.roll_outI"),
            "pid_d": _value(data5, "pid_rate.roll_outD"),
            "pid_ff": _value(data5, "pid_rate.roll_outFF"),
            "safety_mode": 0.0,
            "v_lyap": 0.0,
            "ks_stat": 0.0,
            "ks_fail": 0.0,
            "collision_risk": 0.0,
            "u_roll_cmd": 0.0,
            "u_pitch_raw_cmd": 0.0,
            "task_res_roll": 0.0,
            "task_res_pitch": 0.0,
            "ref_x": 0.0,
            "ref_y": 0.0,
            "ref_z": 0.0,
            "ref_vx": 0.0,
            "ref_vy": 0.0,
            "ref_vz": 0.0,
            "ref_mode": 0.0,
        }
        if extra:
            record.update(extra)
        return record

    def append_record(
        self, pos_error, rigid_pos, rigid_vel, rigid_rpy, target_pos0, extra=None
    ) -> None:
        self.record.append(
            self._body(pos_error, rigid_pos, rigid_vel, rigid_rpy, target_pos0, extra)
        )

    def append_record_discrete(
        self, pos_error, rigid_pos, rigid_vel, rigid_rpy, target_pos0, extra=None
    ) -> None:
        self.record_discrete.append(
            self._body(pos_error, rigid_pos, rigid_vel, rigid_rpy, target_pos0, extra)
        )

    def save(self, directory: str = "./records", name: str = "record001") -> None:
        out_dir = Path(directory)
        out_dir.mkdir(parents=True, exist_ok=True)
        np.save(out_dir / (name + ".npy"), self.record)
        if self.record_discrete:
            np.save(
                out_dir / (name + "_discrete.npy"),
                self.record_discrete,
            )

    def save_record(self) -> None:
        self.save()
