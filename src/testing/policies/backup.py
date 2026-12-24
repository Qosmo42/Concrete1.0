from __future__ import annotations

import os
from typing import Optional, Tuple

import numpy as np
import torch
import torch.nn as nn

from ..config import SafetyConfig
from ..dynamics.meta_regressor import MetaRegressor
from ..dynamics.model_state import ModelState
from ..safety.lyapunov import (
    lyapunov_batch,
    lyapunov_lipschitz_local,
    lyapunov_uncertainty,
)
from ..safety.state import next_safety_state, sigma_state_from_estimate
from .task import ResidualActor, _torch_load


class ZeroBackupPolicy:
    def __init__(self, latent_dim: int = 0):
        self.latent_dim = latent_dim

    def reset(self) -> None:
        return None

    def act(
        self,
        safety_vector,
        model_state,
        base_action,
        ref_pos_next_mm=None,
        ref_vel_world_mm_s=None,
        yaw_error_rad=0.0,
        latent_vector=None,
    ):
        return np.asarray(base_action, dtype=float).reshape(2).copy(), {
            "policy": "pid",
            "v_next": None,
        }


class BackupMLP(nn.Module):
    def __init__(self, input_dim: int, hidden_dim: int = 64):
        super().__init__()
        self.actor = ResidualActor(input_dim, hidden_dim, 2)
        self.max_correction_deg = 15.0

    def forward(self, x):
        return self.actor(x) * self.max_correction_deg


class MLPBackupPolicy:
    def __init__(
        self,
        input_dim: int,
        latent_dim: int,
        hidden_dim: int,
        max_correction_deg: float,
        weights: Optional[dict] = None,
    ):
        self.input_dim = int(input_dim)
        self.latent_dim = int(latent_dim)
        self.max_correction_deg = float(max_correction_deg)
        self.net = ResidualActor(self.input_dim, hidden_dim, 2)
        if weights is not None:
            self.net.load_state_dict(weights)
        self.net.eval()

    def reset(self) -> None:
        return None

    def act(
        self,
        safety_vector,
        model_state,
        base_action,
        ref_pos_next_mm=None,
        ref_vel_world_mm_s=None,
        yaw_error_rad=0.0,
        latent_vector=None,
    ):
        state = np.asarray(safety_vector, dtype=float).reshape(-1)
        latent = (
            np.zeros(self.latent_dim)
            if latent_vector is None
            else np.asarray(latent_vector, dtype=float).reshape(-1)
        )
        inp = np.concatenate([state, latent]).astype(np.float32)
        if inp.shape[0] != self.input_dim:
            raise ValueError("backup policy input dimension mismatch")
        with torch.no_grad():
            residual = (
                self.net(torch.as_tensor(inp).reshape(1, -1)).cpu().numpy()[0]
                * self.max_correction_deg
            )
        action = np.asarray(base_action, dtype=float).reshape(2) + residual
        return action, {"policy": "mlp", "v_next": None}


class SearchBackupPolicy:
    def __init__(
        self,
        regressor: MetaRegressor,
        cfg: SafetyConfig,
        dt_s: float,
        latent_dim: int = 0,
    ):
        self.regressor = regressor
        self.cfg = cfg
        self.dt_s = float(dt_s)
        self.latent_dim = latent_dim
        offsets = np.asarray(cfg.backup_offsets_deg, dtype=float)
        grid = np.array(np.meshgrid(offsets, offsets, indexing="ij")).reshape(2, -1).T

        self.offsets = np.unique(np.round(grid, 12), axis=0)

    def reset(self) -> None:
        return None

    def act(
        self,
        safety_vector,
        model_state: ModelState,
        base_action,
        ref_pos_next_mm,
        ref_vel_world_mm_s,
        yaw_error_rad,
        latent_vector=None,
    ):
        base_action = np.asarray(base_action, dtype=float).reshape(2)
        actions = base_action.reshape(1, 2) + self.offsets
        estimate = self.regressor.predict_batch(model_state, actions, self.dt_s)
        n = actions.shape[0]
        x_next = np.vstack(
            [
                next_safety_state(
                    estimate,
                    i,
                    ref_pos_next_mm,
                    ref_vel_world_mm_s,
                    yaw_error_rad,
                ).as_vector()
                for i in range(n)
            ]
        )
        v_next = lyapunov_batch(x_next, self.cfg.c1, self.cfg.c2)
        if self.cfg.lv is not None:
            lv = float(self.cfg.lv)
        else:
            lv = lyapunov_lipschitz_local(
                np.asarray(safety_vector, float), self.cfg.c1, self.cfg.c2, self.cfg.lipschitz_radius
            )
        if self.cfg.backup_use_uncertainty:
            sigma_v = np.array(
                [
                    lyapunov_uncertainty(
                        x_next[i],
                        sigma_state_from_estimate(estimate, i, self.dt_s),
                        self.cfg.c1,
                        self.cfg.c2,
                    )
                    for i in range(n)
                ]
            )
            score = v_next + lv * self.cfg.beta * sigma_v + lv * self.cfg.D
        else:
            sigma_v = np.zeros(n)
            score = v_next + lv * self.cfg.D
        best = int(np.argmin(score))
        return actions[best].copy(), {
            "policy": "search",
            "v_next": float(v_next[best]),
            "score": float(score[best]),
            "v_current": None,
            "n_candidates": int(n),
            "sigma_v": float(sigma_v[best]),
        }


def load_backup_policy(
    cfg: SafetyConfig,
    regressor: MetaRegressor,
    dt_s: float,
    latent_dim: int,
):
    mode = str(cfg.backup_policy).lower()
    if mode == "pid":
        return ZeroBackupPolicy(latent_dim)
    if mode == "search":
        return SearchBackupPolicy(regressor, cfg, dt_s, latent_dim)
    if mode != "mlp":
        print("[backup] unknown mode %r; using PID backup" % (cfg.backup_policy,))
        return ZeroBackupPolicy(latent_dim)
    path = cfg.backup_policy_weights
    if not path or not os.path.exists(path):
        print(
            "[backup] MLP weights not found (%r); using the cascade PID as the "
            "backup policy. Train with src.training.train_backup_policy or "
            "provide weights." % (path,)
        )
        return ZeroBackupPolicy(latent_dim)
    checkpoint = _torch_load(path)
    if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
        input_dim = int(checkpoint.get("input_dim", 9 + latent_dim))
        hidden_dim = int(checkpoint.get("hidden_dim", cfg.backup_policy_hidden))
        max_correction = float(
            checkpoint.get("max_correction_deg", cfg.backup_correction_limit_deg)
        )
        checkpoint_latent = int(checkpoint.get("latent_dim", latent_dim))
    else:
        state_dict = checkpoint
        input_dim = 9 + latent_dim
        hidden_dim = cfg.backup_policy_hidden
        max_correction = cfg.backup_correction_limit_deg
        checkpoint_latent = latent_dim
    if checkpoint_latent != latent_dim or input_dim != 9 + latent_dim:
        print(
            "[backup] checkpoint input/latent dimensions do not match; "
            "using PID backup"
        )
        return ZeroBackupPolicy(latent_dim)
    try:
        policy = MLPBackupPolicy(
            input_dim, latent_dim, hidden_dim, max_correction, weights=state_dict
        )
    except Exception as exc:
        print("[backup] cannot load %r (%s); using PID backup" % (path, exc))
        return ZeroBackupPolicy(latent_dim)
    print("[backup] loaded %s" % (path,))
    return policy
