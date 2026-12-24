from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
import torch
import torch.optim as optim

from .model_state import ModelState, NextStateEstimate
from .regressor_network import RegressorNetwork


def _resolve_device(device: Optional[str]) -> torch.device:
    if device is None or device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(device)


def _torch_load(path: str, device: torch.device):
    try:
        return torch.load(path, map_location=device, weights_only=False)
    except TypeError:
        return torch.load(path, map_location=device)


class NNResembleRegressor:

    def __init__(
        self,
        in_dim: int = 9,
        out_dim: int = 3,
        net_num: int = 5,
        device: Optional[torch.device] = None,
    ):
        self.device = device or _resolve_device(None)
        self.Regressor_list = [
            RegressorNetwork(in_dim, out_dim).to(self.device) for _ in range(net_num)
        ]
        self.losses = []
        self.in_dim = in_dim
        self.out_dim = out_dim
        self.net_num = net_num

    def predict(self, z, x, net_num: int = -1):
        if isinstance(x, np.ndarray):
            x = torch.as_tensor(x, dtype=torch.float32, device=self.device)
        if isinstance(z, np.ndarray):
            z = torch.as_tensor(z, dtype=torch.float32, device=self.device)
        if net_num == -1:
            inp = torch.cat([x, z], dim=1)
            means = []
            variances = []
            for net in self.Regressor_list:
                mean, var = net(inp)
                means.append(mean)
                variances.append(var)
            means = torch.stack(means, dim=0)
            variances = torch.stack(variances, dim=0)
            combined_mean = torch.mean(means, dim=0)

            combined_var = torch.mean(means**2 + variances, dim=0) - combined_mean**2
            return combined_mean, combined_var
        inp = torch.cat([x, z], dim=1)
        return self.Regressor_list[net_num](inp)

    def log_likelihood(self, z, x, y, net_num: int):
        mean, var = self.predict(z, x, net_num)
        if isinstance(y, np.ndarray):
            y = torch.as_tensor(y, dtype=torch.float32, device=self.device)
        log_p = -0.5 * torch.sum(torch.log(var), 1) - 0.5 * torch.sum(
            (y - mean) ** 2 / var, 1
        )
        return torch.sum(log_p)

    def output_params(self):
        return [model.state_dict() for model in self.Regressor_list]


class MetaLearner:

    def __init__(
        self,
        env_count: int,
        data_max_size: int,
        env_complexity: int,
        in_dim: int = 12,
        out_dim: int = 9,
        lr: float = 0.01,
        device: Optional[torch.device] = None,
    ):
        self.in_dim = in_dim
        self.out_dim = out_dim
        self.env_count = env_count
        self.env_complexity = env_complexity
        self.data_max_size = data_max_size
        self.data_curr_len = np.zeros(env_count, dtype=np.int32)
        self.dataset = np.zeros((env_count, data_max_size, in_dim + out_dim))
        self.device = device or _resolve_device(None)
        self.phi_mean = torch.zeros((env_count, env_complexity), device=self.device)
        self.phi_std = torch.ones((env_count, env_complexity), device=self.device)
        self.p_model = NNResembleRegressor(
            in_dim + env_complexity, out_dim, net_num=5, device=self.device
        )
        self.lr = lr

    def append_data(self, env_id: int, data) -> None:
        data_id = self.data_curr_len[env_id]
        self.dataset[env_id, data_id] = data
        self.data_curr_len[env_id] += 1

    def append_data_bulk(self, env_id: int, data) -> None:
        data_id = self.data_curr_len[env_id]
        length = len(data)
        self.dataset[env_id, data_id : data_id + length] = data
        self.data_curr_len[env_id] += length

    def _log_gaussian_likelihood(self, z, phi_mean, phi_std):
        if isinstance(phi_mean, np.ndarray):
            phi_mean = torch.as_tensor(phi_mean, dtype=torch.float32, device=self.device)
        if isinstance(phi_std, np.ndarray):
            phi_std = torch.as_tensor(phi_std, dtype=torch.float32, device=self.device)
        if isinstance(z, np.ndarray):
            z = torch.as_tensor(z, dtype=torch.float32, device=self.device)
        z = z.reshape((1, -1))
        phi_mean = phi_mean.reshape((1, -1))
        phi_std = phi_std.reshape((1, -1))
        log_p = -0.5 * torch.sum(torch.log(phi_std) * 2, 1) - 0.5 * torch.sum(
            (z - phi_mean) ** 2 / phi_std**2, 1
        )
        return torch.sum(log_p)

    def _expectation(self, env_num: int, sample_size_factor: int = 5, net_num: int = -1):
        zs = torch.randn(
            (sample_size_factor * self.env_complexity, self.env_complexity),
            device=self.device,
        )
        phi_mean = self.phi_mean[env_num].to(self.device)
        phi_std = self.phi_std[env_num].to(self.device)
        zs = zs * torch.abs(phi_std) + phi_mean
        data = self.dataset[env_num]
        if isinstance(data, torch.Tensor):
            data = data.detach().cpu().numpy()
        x = torch.as_tensor(data[:, : self.in_dim], dtype=torch.float32, device=self.device)
        y = torch.as_tensor(data[:, self.in_dim :], dtype=torch.float32, device=self.device)
        total = 0
        for z in zs:
            z_extended = z.expand(len(x), self.env_complexity)
            total = (
                total
                + self.p_model.log_likelihood(z_extended, x, y, net_num)
                + self._log_gaussian_likelihood(
                    z,
                    torch.zeros(self.env_complexity, device=self.device),
                    torch.ones(self.env_complexity, device=self.device),
                )
                - self._log_gaussian_likelihood(z, phi_mean, phi_std)
            )
        return total / len(zs)

    def meta_regression(self, plot: bool = False) -> None:
        opt_ps = [
            optim.Adam(net.parameters(), lr=self.lr) for net in self.p_model.Regressor_list
        ]
        losses = [[] for _ in range(len(opt_ps))]
        schedulers = [optim.lr_scheduler.ExponentialLR(opt, gamma=0.995) for opt in opt_ps]
        for _ in range(100):
            for j in range(len(opt_ps)):
                opt_ps[j].zero_grad()
                loss = torch.tensor(0.0, device=self.device)
                for i in range(self.env_count):
                    loss = loss - self._expectation(i, net_num=j)
                loss.backward()
                opt_ps[j].step()
                schedulers[j].step()
                losses[j].append(float(loss.detach().cpu()))
            print(float(loss.detach().cpu()))
        if plot:
            import matplotlib.pyplot as plt

            for i in range(len(losses)):
                plt.plot(losses[i], label="Network %d" % (i + 1))
            plt.legend()
            plt.show()

    def meta_predict(self, x):
        z = self.phi_mean[0].expand(len(x), self.env_complexity)
        return self.p_model.predict(z, x)

    def output_params(self):
        hyper_param = {
            "env_count": self.env_count,
            "env_complexity": self.env_complexity,
            "in_dim": self.in_dim,
            "out_dim": self.out_dim,
        }
        return [
            hyper_param,
            [
                self.p_model.output_params(),
                self.phi_mean,
                self.phi_std,
                self.dataset,
                self.data_max_size,
                self.data_curr_len,
            ],
        ]

    def load_params(self, param) -> None:
        model_param = param[1]
        p_model_param = model_param[0]
        self.phi_mean = torch.as_tensor(
            model_param[1], dtype=torch.float32, device=self.device
        )
        self.phi_std = torch.as_tensor(
            model_param[2], dtype=torch.float32, device=self.device
        )
        self.dataset = model_param[3]
        self.data_max_size = model_param[4]
        self.data_curr_len = model_param[5]
        for i in range(self.p_model.net_num):
            self.p_model.Regressor_list[i].load_state_dict(p_model_param[i])

    def freeze_backbone(self) -> None:
        for net in self.p_model.Regressor_list:
            for param in net.parameters():
                param.requires_grad_(False)

    def enable_latent_grad(self) -> None:
        self.phi_mean = self.phi_mean.detach().clone().requires_grad_(True)
        self.phi_std = self.phi_std.detach().clone().requires_grad_(True)


class MultiCopterDynamicModeler:

    def __init__(
        self,
        env_count: int,
        data_max_size: int,
        env_complexity: int,
        device: Optional[torch.device] = None,
    ):
        self.device = device or _resolve_device(None)
        self.ml_r = MetaLearner(
            env_count, data_max_size, env_complexity, in_dim=4, out_dim=1, device=self.device
        )
        self.ml_p = MetaLearner(
            env_count, data_max_size, env_complexity, in_dim=4, out_dim=1, device=self.device
        )
        self.ml_vx = MetaLearner(
            env_count, data_max_size, env_complexity, in_dim=7, out_dim=1, device=self.device
        )
        self.ml_vy = MetaLearner(
            env_count, data_max_size, env_complexity, in_dim=7, out_dim=1, device=self.device
        )
        self.ml_vz = MetaLearner(
            env_count,
            data_max_size,
            env_complexity,
            in_dim=4,
            out_dim=1,
            lr=0.001,
            device=self.device,
        )

    @classmethod
    def load_model(cls, path: str, device: Optional[str] = None):
        dev = _resolve_device(device)
        model = _torch_load(path, dev)
        ml_r_param = model[0]
        ml_p_param, ml_vx_param, ml_vy_param, ml_z_param = model[1:5]
        hyper = ml_r_param[0]
        mdm = cls(hyper["env_count"], 1000, hyper["env_complexity"], device=dev)
        mdm.ml_r.load_params(ml_r_param)
        mdm.ml_p.load_params(ml_p_param)
        mdm.ml_vx.load_params(ml_vx_param)
        mdm.ml_vy.load_params(ml_vy_param)
        mdm.ml_vz.load_params(ml_z_param)
        return mdm

    def model_predict(self, xr, xp, xvx, xvy, xvz):
        r, r_var = self.ml_r.meta_predict(xr)
        p, p_var = self.ml_p.meta_predict(xp)
        vx, vx_var = self.ml_vx.meta_predict(xvx)
        vy, vy_var = self.ml_vy.meta_predict(xvy)
        vz, vz_var = self.ml_vz.meta_predict(xvz)
        return r, r_var, p, p_var, vx, vx_var, vy, vy_var, vz, vz_var

    def model_save(self, path: str = "meta_regressor_model.pth") -> None:
        torch.save(
            [
                self.ml_r.output_params(),
                self.ml_p.output_params(),
                self.ml_vx.output_params(),
                self.ml_vy.output_params(),
                self.ml_vz.output_params(),
            ],
            path,
        )

    @property
    def learners(self) -> List[MetaLearner]:
        return [self.ml_r, self.ml_p, self.ml_vx, self.ml_vy, self.ml_vz]

    @property
    def component_names(self) -> List[str]:
        return ["roll", "pitch", "vx", "vy", "vz"]


def _body_to_world(vec: np.ndarray, yaw_rad: float) -> np.ndarray:
    c, s = math.cos(yaw_rad), math.sin(yaw_rad)
    out = np.array(vec, dtype=float, copy=True)
    out[..., 0] = vec[..., 0] * c - vec[..., 1] * s
    out[..., 1] = vec[..., 0] * s + vec[..., 1] * c
    return out


class MetaRegressor:

    def __init__(
        self, model_path: str, device: str = "auto", velocity_scale: float = 10.0
    ):
        self.device = _resolve_device(device)
        self.velocity_scale = float(velocity_scale)
        self.model = MultiCopterDynamicModeler.load_model(
            str(Path(model_path)), device=str(self.device)
        )
        for learner in self.model.learners:
            learner.freeze_backbone()
        self.component_names = self.model.component_names
        self.feature_dims = {"xr": 4, "xp": 4, "xvx": 7, "xvy": 7, "xvz": 4}

    @property
    def latent_vector(self) -> np.ndarray:
        return np.concatenate(
            [
                learner.phi_mean[0].detach().cpu().numpy().reshape(-1)
                for learner in self.model.learners
            ]
        )

    def build_features(
        self, model_state: ModelState, actions: np.ndarray
    ) -> Dict[str, np.ndarray]:
        actions = np.asarray(actions, dtype=float)
        if actions.ndim == 1:
            actions = actions.reshape(1, -1)
        n = actions.shape[0]
        r = np.asarray(model_state.hist_roll_deg, dtype=float).reshape(1, 3)
        p = np.asarray(model_state.hist_pitch_deg, dtype=float).reshape(1, 3)


        vx = (
            np.asarray(model_state.hist_vx_mm_s, dtype=float).reshape(1, 3)
            / self.velocity_scale
        )
        vy = (
            np.asarray(model_state.hist_vy_mm_s, dtype=float).reshape(1, 3)
            / self.velocity_scale
        )
        vz = (
            np.asarray(model_state.hist_vz_mm_s, dtype=float).reshape(1, 3)
            / self.velocity_scale
        )
        u_roll = actions[:, 0:1]
        u_pitch = actions[:, 1:2]
        return {
            "xr": np.concatenate([np.repeat(r, n, 0), u_roll], axis=1),
            "xp": np.concatenate([np.repeat(p, n, 0), u_pitch], axis=1),
            "xvx": np.concatenate(
                [np.repeat(vx, n, 0), np.repeat(p, n, 0), u_pitch], axis=1
            ),
            "xvy": np.concatenate(
                [np.repeat(vy, n, 0), np.repeat(r, n, 0), u_roll], axis=1
            ),
            "xvz": np.concatenate(
                [
                    np.repeat(vz, n, 0),
                    np.full((n, 1), float(model_state.thrust_norm)),
                ],
                axis=1,
            ),
        }

    def predict_from_features(self, features: Dict[str, np.ndarray]):
        outputs = self.model.model_predict(
            features["xr"],
            features["xp"],
            features["xvx"],
            features["xvy"],
            features["xvz"],
        )
        tensors = [out.detach().cpu().numpy() for out in outputs]
        means = {
            name: tensors[2 * i].reshape(-1).astype(float)
            for i, name in enumerate(self.component_names)
        }
        sigmas = {
            name: np.sqrt(np.clip(tensors[2 * i + 1].reshape(-1), 1e-12, None))
            for i, name in enumerate(self.component_names)
        }
        for name in ("vx", "vy", "vz"):
            means[name] = means[name] * self.velocity_scale
            sigmas[name] = sigmas[name] * self.velocity_scale
        return means, sigmas

    def predict_batch(
        self,
        model_state: ModelState,
        actions,
        dt_s: float,
    ) -> NextStateEstimate:
        actions = np.asarray(actions, dtype=float)
        if actions.ndim == 1:
            actions = actions.reshape(1, -1)
        features = self.build_features(model_state, actions)
        means, sigmas = self.predict_from_features(features)

        n = actions.shape[0]
        yaw = float(model_state.yaw_rad)
        current_vel_body = np.asarray(model_state.vel_body_mm_s, dtype=float)
        current_vel_world = _body_to_world(current_vel_body, yaw)

        next_body_vel = np.column_stack(
            [means["vx"], means["vy"], means["vz"]]
        )
        next_world_vel = np.vstack(
            [_body_to_world(next_body_vel[i], yaw) for i in range(n)]
        )
        pos = np.asarray(model_state.pos_mm, dtype=float)
        next_pos = pos.reshape(1, 3) + 0.5 * (
            current_vel_world.reshape(1, 3) + next_world_vel
        ) * dt_s
        return NextStateEstimate(
            roll_deg=means["roll"],
            pitch_deg=means["pitch"],
            vel_body_mm_s=next_body_vel,
            pos_mm=next_pos,
            vel_world_mm_s=next_world_vel,
            yaw_rad=np.full(n, yaw),
            sigma_roll_deg=sigmas["roll"],
            sigma_pitch_deg=sigmas["pitch"],
            sigma_vel_body_mm_s=np.column_stack(
                [sigmas["vx"], sigmas["vy"], sigmas["vz"]]
            ),
            features=features,
        )

    def predict_states(
        self,
        states: Sequence[ModelState],
        actions,
        dt_s: float,
    ) -> NextStateEstimate:
        states = list(states)
        actions = np.asarray(actions, dtype=float)
        if actions.ndim == 1:
            actions = actions.reshape(1, -1)
        if actions.shape[0] != len(states):
            raise ValueError("one action row is required per state")
        if len(states) == 0:
            raise ValueError("predict_states requires at least one state")

        parts = {key: [] for key in self.feature_dims}
        for state, action in zip(states, actions):
            f = self.build_features(state, action.reshape(1, -1))
            for key in parts:
                parts[key].append(f[key])
        features = {key: np.vstack(value) for key, value in parts.items()}
        means, sigmas = self.predict_from_features(features)

        n = len(states)
        yaw = np.array([float(s.yaw_rad) for s in states], dtype=float)
        current_body = np.array([s.vel_body_mm_s for s in states], dtype=float)
        current_world = np.array(
            [_body_to_world(current_body[i], yaw[i]) for i in range(n)]
        )
        next_body = np.column_stack([means["vx"], means["vy"], means["vz"]])
        next_world = np.array(
            [_body_to_world(next_body[i], yaw[i]) for i in range(n)]
        )
        pos = np.array([s.pos_mm for s in states], dtype=float)
        next_pos = pos + 0.5 * (current_world + next_world) * dt_s
        return NextStateEstimate(
            roll_deg=means["roll"],
            pitch_deg=means["pitch"],
            vel_body_mm_s=next_body,
            pos_mm=next_pos,
            vel_world_mm_s=next_world,
            yaw_rad=yaw,
            sigma_roll_deg=sigmas["roll"],
            sigma_pitch_deg=sigmas["pitch"],
            sigma_vel_body_mm_s=np.column_stack(
                [sigmas["vx"], sigmas["vy"], sigmas["vz"]]
            ),
            features=features,
        )

    def current_body_velocity(self, model_state: ModelState) -> np.ndarray:
        return np.asarray(model_state.vel_body_mm_s, dtype=float)

    def current_world_velocity(self, model_state: ModelState) -> np.ndarray:
        return _body_to_world(
            np.asarray(model_state.vel_body_mm_s, dtype=float),
            float(model_state.yaw_rad),
        )

    def shift_state(
        self, model_state: ModelState, estimate: NextStateEstimate, index: int = 0
    ) -> ModelState:
        return model_state.shift(
            float(estimate.roll_deg[index]),
            float(estimate.pitch_deg[index]),
            float(estimate.vel_body_mm_s[index, 0]),
            float(estimate.vel_body_mm_s[index, 1]),
            float(estimate.vel_body_mm_s[index, 2]),
        )

    def features_for_online_update(self, estimate: NextStateEstimate) -> Optional[dict]:
        return estimate.features
