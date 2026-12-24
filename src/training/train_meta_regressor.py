import argparse
from itertools import chain
from pathlib import Path

import numpy as np
import torch

from ..testing.dynamics.meta_regressor import MultiCopterDynamicModeler
from .meta_data import append_dataset, load_dataset, save_compact_checkpoint


def _device(name):
    if name == "auto":
        name = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(name)


def _train_learner(
    learner,
    steps,
    batch_size,
    lr,
    num_z_samples,
    kl_weight,
    log_interval,
    seed,
):
    device = learner.device
    envs = []
    for env in range(learner.env_count):
        n = int(learner.data_curr_len[env])
        if n <= 0:
            continue
        raw = learner.dataset[env, :n]
        x = torch.as_tensor(raw[:, : learner.in_dim], dtype=torch.float32, device=device)
        y = torch.as_tensor(raw[:, learner.in_dim :], dtype=torch.float32, device=device)
        envs.append((env, x, y))
    if not envs:
        raise RuntimeError("learner has no data")

    phi_mean = learner.phi_mean.detach().clone().requires_grad_(True)
    phi_logstd = torch.log(
        learner.phi_std.detach().clamp_min(1e-3)
    ).clone().requires_grad_(True)
    networks = learner.p_model.Regressor_list
    params = list(chain(*(net.parameters() for net in networks)))
    params.extend([phi_mean, phi_logstd])
    optimizer = torch.optim.Adam(params, lr=lr)
    generator = torch.Generator(device=device)
    generator.manual_seed(int(seed))
    loss_sum = 0.0
    count = 0

    for step in range(int(steps)):
        env, x_all, y_all = envs[
            int(
                torch.randint(
                    len(envs), (1,), generator=generator, device=device
                ).item()
            )
        ]
        batch = min(int(batch_size), len(x_all))
        indices = torch.randint(0, len(x_all), (batch,), generator=generator, device=device)
        x = x_all[indices]
        y = y_all[indices]
        optimizer.zero_grad()
        nll = torch.zeros((), device=device)
        for _ in range(int(num_z_samples)):
            eps = torch.randn(
                (learner.env_complexity,), generator=generator, device=device
            )
            std = torch.exp(phi_logstd[env])
            z = phi_mean[env] + std * eps
            z_batch = z.expand(batch, -1)
            for net in networks:
                mean, var = net(torch.cat([x, z_batch], dim=1))
                var = var.clamp_min(1e-8)
                nll = nll + 0.5 * torch.mean(
                    torch.sum(torch.log(var) + (y - mean) ** 2 / var, dim=1)
                )
        nll = nll / float(num_z_samples) / float(len(networks))
        std = torch.exp(phi_logstd[env])
        kl = 0.5 * torch.sum(
            phi_mean[env] ** 2 + std**2 - 1.0 - 2.0 * phi_logstd[env]
        )
        loss = nll + float(kl_weight) * kl
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 5.0)
        optimizer.step()
        with torch.no_grad():
            phi_logstd.clamp_(-4.0, 2.0)
        loss_sum += float(loss.detach().cpu())
        count += 1
        if log_interval and (step + 1) % int(log_interval) == 0:
            print(
                "step",
                step + 1,
                "loss",
                round(loss_sum / max(1, count), 6),
            )
            loss_sum = 0.0
            count = 0

    learner.phi_mean = phi_mean.detach().to(device)
    learner.phi_std = torch.exp(phi_logstd).detach().to(device)


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--datasets", nargs="+", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--steps", type=int, default=1000)
    parser.add_argument("--batch-size", type=int, default=256)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--num-z-samples", type=int, default=5)
    parser.add_argument("--kl-weight", type=float, default=0.01)
    parser.add_argument("--env-complexity", type=int, default=2)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--log-interval", type=int, default=100)
    args = parser.parse_args(argv)

    torch.manual_seed(int(args.seed))
    np.random.seed(int(args.seed))
    device = _device(args.device)
    datasets = [load_dataset(path) for path in args.datasets]
    max_rows = max(len(data) for data in datasets)
    mdm = MultiCopterDynamicModeler(
        len(datasets), max_rows, args.env_complexity, device=device
    )
    for env_id, data in enumerate(datasets):
        append_dataset(mdm, env_id, data)
    for learner in mdm.learners:
        _train_learner(
            learner,
            args.steps,
            args.batch_size,
            args.lr,
            args.num_z_samples,
            args.kl_weight,
            args.log_interval,
            args.seed,
        )
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    save_compact_checkpoint(mdm, str(output))
    print("saved", output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
