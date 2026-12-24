import math

import torch

from ..testing.safety.lyapunov import quadratic_matrix


class DifferentiableDynamics:

    def __init__(self, regressor, cfg):
        self.regressor = regressor
        self.cfg = cfg
        self.device = regressor.device
        self.learners = regressor.model.learners
        self.dt = float(cfg.safety_update_period_s)
        self.matrix = torch.as_tensor(
            quadratic_matrix(cfg.safety.c1, cfg.safety.c2),
            dtype=torch.float32,
            device=self.device,
        )
        self.a = self.matrix.T @ self.matrix
        self.a_norm = torch.linalg.svdvals(self.a).max().detach()
        self.latent = torch.as_tensor(
            regressor.latent_vector, dtype=torch.float32, device=self.device
        )
        for learner in self.learners:
            for net in learner.p_model.Regressor_list:
                net.eval()
                for parameter in net.parameters():
                    parameter.requires_grad_(False)

    def _features(self, x, action):
        n = x.shape[0]
        roll = x[:, 6] * (180.0 / math.pi)
        pitch = x[:, 7] * (180.0 / math.pi)
        vx = x[:, 3] * 100.0
        vy = x[:, 4] * 100.0
        vz = x[:, 5] * 100.0
        thrust = torch.full(
            (n, 1),
            float(self.cfg.dynamics.nominal_thrust_norm),
            dtype=x.dtype,
            device=self.device,
        )
        return {
            "roll": torch.stack([roll, roll, roll, action[:, 0]], dim=1),
            "pitch": torch.stack([pitch, pitch, pitch, action[:, 1]], dim=1),
            "vx": torch.stack(
                [vx, vx, vx, pitch, pitch, pitch, action[:, 1]], dim=1
            ),
            "vy": torch.stack(
                [vy, vy, vy, roll, roll, roll, action[:, 0]], dim=1
            ),
            "vz": torch.stack([vz, vz, vz, thrust[:, 0]], dim=1),
        }

    def _predict_components(self, features):
        means = {}
        variances = {}
        keys = ["roll", "pitch", "vx", "vy", "vz"]
        for learner, key in zip(self.learners, keys):
            z = (
                learner.phi_mean[0]
                .to(self.device)
                .detach()
                .view(1, -1)
                .expand(features[key].shape[0], -1)
            )
            inp = torch.cat([features[key], z], dim=1)
            member_means = []
            member_vars = []
            for net in learner.p_model.Regressor_list:
                mean, var = net(inp)
                member_means.append(mean)
                member_vars.append(var)
            stacked_means = torch.stack(member_means, dim=0)
            mean = torch.mean(stacked_means, dim=0)
            var = torch.mean(
                torch.stack(member_means, dim=0) ** 2
                + torch.stack(member_vars, dim=0),
                dim=0,
            ) - mean**2
            means[key] = mean
            variances[key] = var.clamp_min(1e-8)
        return means, variances

    def predict(self, x, action):
        if action.ndim == 1:
            action = action.reshape(1, -1)
        features = self._features(x, action)
        means, variances = self._predict_components(features)
        roll_next = means["roll"] * (math.pi / 180.0)
        pitch_next = means["pitch"] * (math.pi / 180.0)
        vel_next = torch.cat(
            [means["vx"], means["vy"], means["vz"]], dim=1
        ) / 100.0
        pos_next = x[:, 0:3] + 0.5 * (x[:, 3:6] + vel_next) * self.dt
        x_next = torch.cat(
            [pos_next, vel_next, roll_next, pitch_next, x[:, 8:9]], dim=1
        )
        sigma_roll = torch.sqrt(variances["roll"]) * (math.pi / 180.0)
        sigma_pitch = torch.sqrt(variances["pitch"]) * (math.pi / 180.0)
        sigma_vel = (
            torch.sqrt(
                torch.cat(
                    [variances["vx"], variances["vy"], variances["vz"]], dim=1
                )
            )
            / 100.0
        )
        sigma_pos = sigma_vel * self.dt
        sigma_x = torch.cat(
            [
                sigma_pos,
                sigma_vel,
                sigma_roll,
                sigma_pitch,
                torch.zeros_like(roll_next),
            ],
            dim=1,
        )
        v_current = torch.sum((x @ self.matrix.T) ** 2, dim=1)
        v_next = torch.sum((x_next @ self.matrix.T) ** 2, dim=1)
        grad_next = 2.0 * (x_next @ self.a.T)
        sigma_v = torch.sqrt(torch.sum((grad_next * sigma_x) ** 2, dim=1))
        if self.cfg.safety.lv is not None:
            lv = torch.full_like(v_current, float(self.cfg.safety.lv))
        else:
            grad = 2.0 * (x @ self.a.T)
            lv = torch.linalg.norm(grad, dim=1) + 2.0 * self.a_norm * float(
                self.cfg.safety.lipschitz_radius
            )
        return {
            "x_next": x_next,
            "v_current": v_current,
            "v_next": v_next,
            "lv": lv,
            "sigma_v": sigma_v,
        }
