from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable, Optional, Sequence

import numpy as np
import torch

from ..config import SafetyConfig
from ..dynamics.meta_regressor import MetaRegressor
from ..dynamics.model_state import ModelState
from .lyapunov import (
    lyapunov_batch,
    lyapunov_lipschitz_local,
    lyapunov_uncertainty,
    lyapunov_value,
)
from .state import next_safety_state, sigma_state_from_estimate


def _sequential_lipschitz(module) -> float:
    bound = 1.0
    for layer in module:
        if isinstance(layer, torch.nn.Linear):
            bound *= float(torch.linalg.svdvals(layer.weight.detach().cpu())[0])
        elif isinstance(layer, (torch.nn.LeakyReLU, torch.nn.ReLU)):

            bound *= 1.0
    return bound


def estimate_transition_lipschitz(regressor: MetaRegressor) -> float:
    multiplicities = {"roll": 3, "pitch": 3, "vx": 6, "vy": 6, "vz": 3}
    max_bound = 0.0
    for learner, name in zip(regressor.model.learners, regressor.model.component_names):
        per_learner = max(
            _sequential_lipschitz(net.mean) for net in learner.p_model.Regressor_list
        )
        max_bound = max(max_bound, per_learner * multiplicities[name])
    return float(max_bound)


def _world_to_body(vec: np.ndarray, yaw_rad: float) -> np.ndarray:
    c, s = np.cos(yaw_rad), np.sin(yaw_rad)
    out = np.array(vec, dtype=float, copy=True)
    out[0] = vec[0] * c + vec[1] * s
    out[1] = -vec[0] * s + vec[1] * c
    return out


def model_state_from_error_state(
    x, pad: str = "current", thrust_norm: float = 0.0
) -> ModelState:
    x = np.asarray(x, dtype=float).reshape(9)
    pos_mm = x[0:3] * 1000.0
    vel_world = x[3:6] * 1000.0
    yaw = float(x[8])
    body_vel = _world_to_body(vel_world, yaw)
    roll_deg = float(np.degrees(x[6]))
    pitch_deg = float(np.degrees(x[7]))
    return ModelState.from_measurements(
        pos_mm,
        yaw,
        float(thrust_norm),
        roll_deg,
        pitch_deg,
        body_vel,
        pad=pad,
    )


@dataclass
class ROAResult:
    c_star: float
    num_samples: int
    num_safe: int
    num_unsafe: int
    lv: float
    lf: float
    lpi: float
    beta: float
    D: float
    max_v_sampled: float
    min_v_unsafe: Optional[float]

    def to_dict(self):
        return asdict(self)

    def save(self, path: str) -> None:
        Path(path).write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")


def sample_states(
    n: int,
    p_lim: float = 0.25,
    v_lim: float = 0.25,
    phi_lim_deg: float = 10.0,
    seed: int = 0,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    p = rng.uniform(-p_lim, p_lim, size=(n, 3))
    v = rng.uniform(-v_lim, v_lim, size=(n, 3))
    phi = np.radians(rng.uniform(-phi_lim_deg, phi_lim_deg, size=(n, 3)))
    return np.concatenate([p, v, phi], axis=1)


class ROACertifier:
    def __init__(
        self,
        regressor: MetaRegressor,
        cfg: SafetyConfig,
        dt_s: float,
        base_action_fn: Optional[Callable[[np.ndarray], np.ndarray]] = None,
        backup_residual_fn: Optional[Callable[[np.ndarray, ModelState], np.ndarray]] = None,
        lf: Optional[float] = None,
        thrust_norm: float = 0.0,
    ):
        self.regressor = regressor
        self.cfg = cfg
        self.dt_s = float(dt_s)
        self.base_action_fn = base_action_fn or (lambda x: np.zeros(2))
        self.backup_residual_fn = backup_residual_fn
        self.thrust_norm = float(thrust_norm)
        self.lf = float(cfg.lf) if cfg.lf is not None else (
            float(lf) if lf is not None else estimate_transition_lipschitz(regressor)
        )

    def certify(
        self,
        states: Sequence,
        base_action_fn: Optional[Callable[[np.ndarray], np.ndarray]] = None,
    ) -> ROAResult:
        states = np.asarray(states, dtype=float).reshape(-1, 9)
        action_fn = base_action_fn or self.base_action_fn
        v_vals = np.empty(len(states))
        safe = np.empty(len(states), dtype=bool)
        taus = np.empty(len(states))
        lv_vals = np.empty(len(states))
        for i, x in enumerate(states):
            model_state = model_state_from_error_state(
                x, thrust_norm=self.thrust_norm
            )
            action = np.asarray(action_fn(x), dtype=float).reshape(2)
            if self.backup_residual_fn is not None:
                action = action + np.asarray(
                    self.backup_residual_fn(x, model_state), dtype=float
                ).reshape(2)
            estimate = self.regressor.predict_batch(model_state, action, self.dt_s)
            x_next = next_safety_state(
                estimate, 0, np.zeros(3), np.zeros(3), float(x[8])
            ).as_vector()
            v = lyapunov_value(x, self.cfg.c1, self.cfg.c2)
            v_next = lyapunov_value(x_next, self.cfg.c1, self.cfg.c2)
            v_vals[i] = v
            lv = (
                float(self.cfg.lv)
                if self.cfg.lv is not None
                else lyapunov_lipschitz_local(
                    x, self.cfg.c1, self.cfg.c2, self.cfg.lipschitz_radius
                )
            )
            lv_vals[i] = lv
            sigma_x = sigma_state_from_estimate(estimate, 0, self.dt_s)
            sigma_v = lyapunov_uncertainty(
                x_next, sigma_x, self.cfg.c1, self.cfg.c2
            )
            l_delta = lv + lv * self.lf * (self.cfg.lpi + 1.0)
            slack = v - v_next
            bound = lv * self.cfg.beta * sigma_v + lv * self.cfg.D
            tau = max(0.0, (slack - bound) / l_delta) if l_delta > 0 else 0.0
            taus[i] = tau
            safe[i] = (tau > 0.0) and (v_next + bound <= v)
        if not len(v_vals):
            min_unsafe = None
            c_star = 0.0
        elif np.any(~safe) and np.any(safe):
            min_unsafe = float(np.min(v_vals[~safe]))


            if np.any(v_vals[safe] < min_unsafe):
                c_star = min_unsafe
            else:
                c_star = 0.0
        elif np.any(~safe):
            min_unsafe = float(np.min(v_vals[~safe]))
            c_star = 0.0
        else:
            min_unsafe = None
            c_star = float(np.max(v_vals))
        return ROAResult(
            c_star=float(c_star),
            num_samples=int(len(states)),
            num_safe=int(np.sum(safe)),
            num_unsafe=int(np.sum(~safe)),
            lv=float(np.max(lv_vals)) if len(lv_vals) else float("nan"),
            lf=float(self.lf),
            lpi=float(self.cfg.lpi),
            beta=float(self.cfg.beta),
            D=float(self.cfg.D),
            max_v_sampled=float(np.max(v_vals)) if len(v_vals) else 0.0,
            min_v_unsafe=min_unsafe,
        )


def load_roa_c_star(path: str) -> Optional[float]:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return float(data["c_star"])
    except Exception as exc:
        print("[roa] cannot read %s: %s" % (path, exc))
        return None
