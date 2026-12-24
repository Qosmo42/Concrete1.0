import argparse
import math
from pathlib import Path

import numpy as np
import torch

from ..testing.config import default_config
from ..testing.dynamics.meta_regressor import MetaRegressor
from ..testing.policies.static_base import static_cascade_action
from ..testing.policies.task import ResidualActor
from .differentiable import DifferentiableDynamics


def _device(name):
    if name == "auto":
        name = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(name)


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--steps", type=int, default=2000)
    parser.add_argument("--batch-size", type=int, default=512)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--hidden", type=int, default=64)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--p-limit", type=float, default=0.25)
    parser.add_argument("--v-limit", type=float, default=0.25)
    parser.add_argument("--phi-limit", type=float, default=10.0)
    parser.add_argument("--alpha-in", type=float, default=1.0)
    parser.add_argument("--alpha-out", type=float, default=0.5)
    parser.add_argument("--reg", type=float, default=1e-4)
    parser.add_argument("--c-star", type=float, default=None)
    parser.add_argument("--beta", type=float, default=None)
    parser.add_argument("--D", type=float, default=None)
    parser.add_argument("--log-interval", type=int, default=100)
    args = parser.parse_args(argv)

    torch.manual_seed(int(args.seed))
    np.random.seed(int(args.seed))
    cfg = default_config()
    if args.c_star is not None:
        cfg.safety.c_star = float(args.c_star)
    if args.beta is not None:
        cfg.safety.beta = float(args.beta)
    if args.D is not None:
        cfg.safety.D = float(args.D)
    device = _device(args.device)
    regressor = MetaRegressor(
        args.model,
        device=str(device),
        velocity_scale=cfg.dynamics.velocity_model_scale,
    )
    dynamics = DifferentiableDynamics(regressor, cfg)
    latent = torch.as_tensor(
        regressor.latent_vector, dtype=torch.float32, device=device
    )
    latent_dim = latent.shape[0]
    obs_dim = 9 + latent_dim
    actor = ResidualActor(obs_dim, args.hidden, 2).to(device)
    optimizer = torch.optim.Adam(actor.parameters(), lr=args.lr)
    max_correction = float(cfg.safety.backup_correction_limit_deg)
    max_command = float(cfg.safety.max_abs_command_deg)
    c_star = float(cfg.safety.c_star)
    beta = float(cfg.safety.beta)
    residual_bound = float(cfg.safety.D)

    for step in range(int(args.steps)):
        p = (
            torch.rand((args.batch_size, 3), device=device) * 2.0 - 1.0
        ) * float(args.p_limit)
        v = (
            torch.rand((args.batch_size, 3), device=device) * 2.0 - 1.0
        ) * float(args.v_limit)
        phi = (
            torch.rand((args.batch_size, 3), device=device) * 2.0 - 1.0
        ) * math.radians(float(args.phi_limit))
        phi[:, 2] = 0.0
        x = torch.cat([p, v, phi], dim=1)
        base_np = np.vstack(
            [
                static_cascade_action(row.detach().cpu().numpy(), cfg)
                for row in x
            ]
        )
        base_action = torch.as_tensor(
            base_np, dtype=torch.float32, device=device
        )
        latent_batch = latent.unsqueeze(0).expand(x.shape[0], -1)
        residual = actor(torch.cat([x, latent_batch], dim=1)) * max_correction
        action = torch.clamp(
            base_action + residual, -max_command, max_command
        )
        out = dynamics.predict(x, action)
        v_current = out["v_current"]
        v_next = out["v_next"]
        lv = out["lv"]
        bound = lv * beta * out["sigma_v"] + lv * residual_bound
        indicator = v_next - v_current + bound
        weights = torch.where(
            v_current <= c_star,
            torch.full_like(v_current, float(args.alpha_in)),
            torch.full_like(v_current, float(args.alpha_out)),
        )
        loss = (weights * indicator).mean() + float(args.reg) * (
            residual**2
        ).mean()
        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(actor.parameters(), 1.0)
        optimizer.step()
        if args.log_interval and (step + 1) % int(args.log_interval) == 0:
            print(
                "step",
                step + 1,
                "loss",
                round(float(loss.detach().cpu()), 6),
                "v_next",
                round(float(v_next.detach().mean().cpu()), 6),
                "sigma_v",
                round(float(out["sigma_v"].detach().mean().cpu()), 6),
            )

    checkpoint = {
        "state_dict": actor.state_dict(),
        "input_dim": obs_dim,
        "hidden_dim": int(args.hidden),
        "latent_dim": latent_dim,
        "max_correction_deg": max_correction,
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.save(checkpoint, str(output))
    print("saved", args.output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
