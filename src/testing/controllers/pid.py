from __future__ import annotations

import numpy as np

from ..config import PIDGains


class PIDObject:
    def __init__(
        self,
        p: float,
        i: float,
        d: float,
        i_thresh: float = 1000.0,
        out_thresh: float = 1000.0,
        prt_d: bool = False,
    ):
        self.kp = p
        self.ki = i
        self.kd = d
        self.i_thresh = i_thresh
        self.out_thresh = out_thresh
        self.error = np.zeros(3)
        self.d_error = np.zeros(3)
        self.cumulated_error = np.zeros(3)
        self.prt_d = prt_d

    @classmethod
    def from_gains(cls, gains: PIDGains, axes: int = 3) -> "PIDObject":
        obj = cls(
            gains.p,
            gains.i,
            gains.d,
            i_thresh=gains.i_thresh,
            out_thresh=gains.out_thresh,
            prt_d=gains.print_d,
        )
        obj.error = np.zeros(axes)
        obj.d_error = np.zeros(axes)
        obj.cumulated_error = np.zeros(axes)
        return obj

    def reset(self) -> None:
        self.error = np.zeros_like(self.error)
        self.d_error = np.zeros_like(self.d_error)
        self.cumulated_error = np.zeros_like(self.cumulated_error)

    def update(self, error) -> None:
        self.d_error = error - self.error
        self.error = error
        self.cumulated_error = self.cumulated_error + error
        self.cumulated_error = np.clip(
            self.cumulated_error, -self.i_thresh, self.i_thresh
        )

    def calc(self):
        output = (
            self.kp * self.error
            + self.ki * self.cumulated_error
            + self.kd * self.d_error
        )
        output = np.clip(output, -self.out_thresh, self.out_thresh)
        if self.prt_d:
            print(
                "p ",
                self.kp * self.error,
                " i ",
                self.ki * self.cumulated_error,
                " d ",
                self.kd * self.d_error,
                self.d_error,
            )
        return output
