import argparse
import math
from pathlib import Path

import numpy as np
import torch

from ..testing.config import default_config
from ..testing.dynamics.meta_regressor import MetaRegressor
from ..testing.policies.task import ResidualActor
from .quadrotor_task_env import QuadrotorTaskEnv


class ValueNet(torch.nn.Module):

    def __init__(self, input_dim, hidden_dim):
        super().__init__()
        self.net = torch.nn.Sequential(
            torch.nn.Linear(input_dim, hidden_dim),
            torch.nn.LeakyReLU(),
            torch.nn.Linear(hidden_dim, hidden_dim),
            torch.nn.LeakyReLU(),
            torch.nn.Linear(hidden_dim, 1),
        )

    def forward(self, x):
        return self.net(x).squeeze(-1)


def _device(name):
    if name == "auto":
        name = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(name)


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--iterations", type=int, default=50)
    parser.add_argument("--rollout-steps", type=int, default=512)
    parser.add_argument("--ppo-epochs", type=int, default=5)
    parser.add_argument("--minibatch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--gamma", type=float, default=0.99)
    parser.add_argument("--gae-lambda", type=float, default=0.95)
    parser.add_argument("--clip", type=float, default=0.2)
    parser.add_argument("--value-coef", type=float, default=0.5)
    parser.add_argument("--entropy-coef", type=float, default=0.0)
    parser.add_argument("--action-std", type=float, default=0.5)
    parser.add_argument("--hidden", type=int, default=64)
    parser.add_argument("--horizon", type=int, default=300)
    parser.add_argument("--reward-scale", type=float, default=100.0)
    args = parser.parse_args(argv)

    torch.manual_seed(int(args.seed))
    np.random.seed(int(args.seed))
    device = _device(args.device)
    cfg = default_config()
    regressor = MetaRegressor(
        args.model,
        device=str(device),
        velocity_scale=cfg.dynamics.velocity_model_scale,
    )
    latent = np.asarray(regressor.latent_vector, dtype=np.float32)
    latent_dim = int(latent.shape[0])
    obs_dim = 9 + latent_dim
    env = QuadrotorTaskEnv(
        cfg,
        regressor,
        latent,
        seed=args.seed,
        horizon=args.horizon,
        reward_scale=args.reward_scale,
    )
    actor = ResidualActor(obs_dim, args.hidden, 2).to(device)
    log_std = torch.nn.Parameter(
        torch.full((2,), math.log(float(args.action_std)), device=device)
    )
    critic = ValueNet(obs_dim, args.hidden).to(device)
    optimizer = torch.optim.Adam(
        list(actor.parameters()) + [log_std] + list(critic.parameters()),
        lr=args.lr,
    )
    max_residual = float(cfg.safety.task_residual_limit_deg)

    for iteration in range(int(args.iterations)):
        obs = env.reset()
        obs_buf = []
        action_buf = []
        logp_buf = []
        reward_buf = []
        done_buf = []
        value_buf = []
        for _ in range(int(args.rollout_steps)):
            obs_t = torch.as_tensor(obs, dtype=torch.float32, device=device)
            with torch.no_grad():
                mean = actor(obs_t.unsqueeze(0)) * max_residual
                std = torch.exp(log_std)
                dist = torch.distributions.Normal(mean, std)
                action = dist.sample()
                logp = dist.log_prob(action).sum(-1)
                value = critic(obs_t.unsqueeze(0)).squeeze(0)
            action_np = action.cpu().numpy()[0]
            obs_next, reward, done, _info = env.step(action_np)
            obs_buf.append(obs)
            action_buf.append(action.cpu().numpy()[0])
            logp_buf.append(float(logp.cpu().numpy()[0]))
            reward_buf.append(float(reward))
            done_buf.append(float(done))
            value_buf.append(float(value.cpu().numpy()))
            obs = env.reset() if done else obs_next

        with torch.no_grad():
            next_value = float(
                critic(
                    torch.as_tensor(obs, dtype=torch.float32, device=device)
                ).cpu().numpy()
            )
        advantages = np.zeros(len(reward_buf), dtype=np.float32)
        last_gae = 0.0
        for t in reversed(range(len(reward_buf))):
            nonterminal = 1.0 - done_buf[t]
            delta = (
                reward_buf[t]
                + float(args.gamma) * next_value * nonterminal
                - value_buf[t]
            )
            last_gae = delta + float(args.gamma) * float(args.gae_lambda) * nonterminal * last_gae
            advantages[t] = last_gae
            next_value = value_buf[t]
        returns = advantages + np.asarray(value_buf, dtype=np.float32)
        obs_tensor = torch.as_tensor(
            np.asarray(obs_buf), dtype=torch.float32, device=device
        )
        action_tensor = torch.as_tensor(
            np.asarray(action_buf), dtype=torch.float32, device=device
        )
        old_logp_tensor = torch.as_tensor(
            np.asarray(logp_buf), dtype=torch.float32, device=device
        )
        return_tensor = torch.as_tensor(
            returns, dtype=torch.float32, device=device
        )
        advantage_tensor = torch.as_tensor(
            advantages, dtype=torch.float32, device=device
        )
        advantage_tensor = (
            advantage_tensor - advantage_tensor.mean()
        ) / (advantage_tensor.std() + 1e-8)

        for _epoch in range(int(args.ppo_epochs)):
            permutation = torch.randperm(obs_tensor.shape[0], device=device)
            for start in range(
                0, obs_tensor.shape[0], int(args.minibatch_size)
            ):
                indices = permutation[start : start + int(args.minibatch_size)]
                batch_obs = obs_tensor[indices]
                batch_action = action_tensor[indices]
                batch_logp = old_logp_tensor[indices]
                batch_return = return_tensor[indices]
                batch_advantage = advantage_tensor[indices]
                mean = actor(batch_obs) * max_residual
                std = torch.exp(log_std)
                dist = torch.distributions.Normal(mean, std)
                new_logp = dist.log_prob(batch_action).sum(-1)
                ratio = torch.exp(new_logp - batch_logp)
                surrogate1 = ratio * batch_advantage
                surrogate2 = (
                    torch.clamp(
                        ratio,
                        1.0 - float(args.clip),
                        1.0 + float(args.clip),
                    )
                    * batch_advantage
                )
                actor_loss = -torch.min(surrogate1, surrogate2).mean()
                value_loss = torch.nn.functional.mse_loss(
                    critic(batch_obs), batch_return
                )
                entropy = dist.entropy().sum(-1).mean()
                loss = (
                    actor_loss
                    + float(args.value_coef) * value_loss
                    - float(args.entropy_coef) * entropy
                )
                optimizer.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(
                    list(actor.parameters())
                    + [log_std]
                    + list(critic.parameters()),
                    1.0,
                )
                optimizer.step()
                with torch.no_grad():
                    log_std.clamp_(-5.0, 1.0)
        print(
            "iteration",
            iteration + 1,
            "reward",
            round(float(np.mean(reward_buf)), 5),
            "sigma",
            round(float(torch.exp(log_std).mean().detach().cpu()), 5),
        )

    checkpoint = {
        "state_dict": actor.state_dict(),
        "input_dim": obs_dim,
        "hidden_dim": int(args.hidden),
        "latent_dim": latent_dim,
        "max_residual_deg": max_residual,
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.save(checkpoint, str(output))
    print("saved", args.output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
