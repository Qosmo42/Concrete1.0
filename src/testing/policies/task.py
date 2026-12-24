from __future__ import annotations

import os
from typing import Optional

import numpy as np
import torch
import torch.nn as nn

from ..config import SafetyConfig


class ResidualActor(nn.Module):
    def __init__(self, input_dim: int, hidden_dim: int = 64, output_dim: int = 2):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.LeakyReLU(),
            nn.Linear(hidden_dim, hidden_dim),
            nn.LeakyReLU(),
            nn.Linear(hidden_dim, output_dim),
        )

    def forward(self, x):
        return torch.tanh(self.net(x))


class ZeroTaskPolicy:
    def __init__(self, latent_dim: int = 0):
        self.latent_dim = latent_dim

    def reset(self) -> None:
        return None

    def act(self, safety_vector, latent_vector=None) -> np.ndarray:
        return np.zeros(2, dtype=float)


class MLPTaskPolicy:

    def __init__(
        self,
        input_dim: int,
        latent_dim: int,
        hidden_dim: int,
        max_residual_deg: float,
        weights: Optional[dict] = None,
    ):
        self.input_dim = int(input_dim)
        self.latent_dim = int(latent_dim)
        self.max_residual_deg = float(max_residual_deg)
        self.actor = ResidualActor(self.input_dim, hidden_dim, 2)
        if weights is not None:
            self.actor.load_state_dict(weights)
        self.actor.eval()

    def reset(self) -> None:
        return None

    def act(self, safety_vector, latent_vector=None) -> np.ndarray:
        state = np.asarray(safety_vector, dtype=float).reshape(-1)
        if latent_vector is None:
            latent = np.zeros(self.latent_dim)
        else:
            latent = np.asarray(latent_vector, dtype=float).reshape(-1)
        inp = np.concatenate([state, latent]).astype(np.float32)
        if inp.shape[0] != self.input_dim:
            raise ValueError(
                "task policy expected %d inputs, got %d"
                % (self.input_dim, inp.shape[0])
            )
        with torch.no_grad():
            out = self.actor(torch.as_tensor(inp).reshape(1, -1)).cpu().numpy()[0]
        return out.astype(float) * self.max_residual_deg


def _torch_load(path: str):
    try:
        return torch.load(path, map_location="cpu", weights_only=False)
    except TypeError:
        return torch.load(path, map_location="cpu")


def load_task_policy(cfg: SafetyConfig, latent_dim: int):
    mode = str(cfg.task_policy).lower()
    if mode == "zero":
        return ZeroTaskPolicy(latent_dim)
    if mode != "mlp":
        print("[task_policy] unknown mode %r; using zero residual" % (cfg.task_policy,))
        return ZeroTaskPolicy(latent_dim)
    path = cfg.task_policy_weights
    if not path or not os.path.exists(path):
        print(
            "[task_policy] MLP weights not found (%r); using zero residual. "
            "Train with src.training.train_task_policy or provide weights."
            % (path,)
        )
        return ZeroTaskPolicy(latent_dim)
    checkpoint = _torch_load(path)
    if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
        input_dim = int(checkpoint.get("input_dim", 9 + latent_dim))
        hidden_dim = int(checkpoint.get("hidden_dim", cfg.task_policy_hidden))
        max_residual = float(
            checkpoint.get("max_residual_deg", cfg.task_residual_limit_deg)
        )
        checkpoint_latent = int(checkpoint.get("latent_dim", latent_dim))
    else:
        state_dict = checkpoint
        input_dim = 9 + latent_dim
        hidden_dim = cfg.task_policy_hidden
        max_residual = cfg.task_residual_limit_deg
        checkpoint_latent = latent_dim
    if checkpoint_latent != latent_dim or input_dim != 9 + latent_dim:
        print(
            "[task_policy] checkpoint input/latent dimensions do not match "
            "the loaded regressor; using zero residual"
        )
        return ZeroTaskPolicy(latent_dim)
    try:
        policy = MLPTaskPolicy(
            input_dim, latent_dim, hidden_dim, max_residual, weights=state_dict
        )
    except Exception as exc:
        print("[task_policy] cannot load %r (%s); using zero residual" % (path, exc))
        return ZeroTaskPolicy(latent_dim)
    print("[task_policy] loaded %s" % (path,))
    return policy


def save_task_policy(
    policy: MLPTaskPolicy, path: str
) -> None:
    torch.save(
        {
            "state_dict": policy.actor.state_dict(),
            "input_dim": policy.input_dim,
            "hidden_dim": policy.actor.net[0].out_features,
            "latent_dim": policy.latent_dim,
            "max_residual_deg": policy.max_residual_deg,
        },
        path,
    )
