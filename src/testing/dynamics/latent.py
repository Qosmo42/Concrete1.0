from __future__ import annotations

from collections import deque
from typing import Deque, Dict, Optional

import numpy as np
import torch

from ..config import DynamicsConfig
from .meta_regressor import MetaLearner, MetaRegressor


class OnlineLatentUpdater:
    def __init__(self, regressor: MetaRegressor, cfg: DynamicsConfig):
        self.regressor = regressor
        self.cfg = cfg
        self.enabled = bool(cfg.online_latent_update)
        self.learners = regressor.model.learners
        self.names = regressor.model.component_names
        self.feature_keys = ["xr", "xp", "xvx", "xvy", "xvz"]
        self.buffers: Dict[str, Deque] = {
            name: deque(maxlen=cfg.latent_buffer_size) for name in self.names
        }
        self._last_update = 0.0

    @property
    def sample_count(self) -> int:
        return min(len(buf) for buf in self.buffers.values())

    def add_transition(
        self, features: Dict[str, np.ndarray], targets: Dict[str, float]
    ) -> None:
        if features is None:
            return
        for name, key in zip(self.names, self.feature_keys):
            x = np.asarray(features[key][0], dtype=np.float32)
            self.buffers[name].append((x, float(targets[name])))

    def _update_one(
        self, learner: MetaLearner, buffer: Deque, now: float
    ) -> bool:
        if len(buffer) < self.cfg.latent_min_samples:
            return False
        xs = np.stack([item[0] for item in buffer], axis=0)
        ys = np.array([item[1] for item in buffer], dtype=np.float32).reshape(-1, 1)
        device = learner.device
        x = torch.as_tensor(xs, dtype=torch.float32, device=device)
        y = torch.as_tensor(ys, dtype=torch.float32, device=device)

        phi_mean = learner.phi_mean.detach().clone().requires_grad_(True)
        phi_std = learner.phi_std.detach().clone().requires_grad_(True)
        optimizer = torch.optim.Adam([phi_mean, phi_std], lr=self.cfg.latent_learning_rate)
        prior_mean = torch.zeros_like(phi_mean)
        prior_std = torch.ones_like(phi_std)
        n_batch = len(buffer)
        n_samples = 5

        for _ in range(self.cfg.latent_update_steps):
            optimizer.zero_grad()
            loss = torch.tensor(0.0, device=device)
            for _sample in range(n_samples):
                eps = torch.randn_like(phi_mean)
                z = phi_mean + torch.abs(phi_std) * eps
                z_expanded = z.expand(n_batch, -1)
                log_lik = learner.p_model.log_likelihood(
                    z_expanded, x, y, net_num=-1
                ) / n_batch
                log_q = learner._log_gaussian_likelihood(z, phi_mean, torch.abs(phi_std))
                log_p = learner._log_gaussian_likelihood(z, prior_mean, prior_std)
                loss = loss - (log_lik + log_p - log_q)
            loss = loss / n_samples
            if not torch.isfinite(loss):
                return False
            loss.backward()
            optimizer.step()
            with torch.no_grad():
                phi_std.clamp_(self.cfg.latent_std_min, self.cfg.latent_std_max)
                phi_mean.clamp_(-self.cfg.latent_mean_clip, self.cfg.latent_mean_clip)

        with torch.no_grad():
            learner.phi_mean = phi_mean.detach().to(learner.device)
            learner.phi_std = phi_std.detach().to(learner.device)
        return True

    def maybe_update(self, now_s: float, force: bool = False) -> bool:
        if not self.enabled and not force:
            return False
        if self.sample_count < self.cfg.latent_min_samples:
            return False
        if (
            not force
            and now_s - self._last_update < self.cfg.latent_update_period_s
        ):
            return False
        updated = False
        for name, learner in zip(self.names, self.learners):
            updated = self._update_one(learner, self.buffers[name], now_s) or updated
        if updated:
            self._last_update = now_s
        return updated

    def reset_buffers(self) -> None:
        for buf in self.buffers.values():
            buf.clear()
        self._last_update = 0.0
