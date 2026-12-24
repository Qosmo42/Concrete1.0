from __future__ import annotations

import torch
import torch.nn as nn


class RegressorNetwork(nn.Module):
    def __init__(self, input_dim: int, output_dim: int):
        super().__init__()
        self.mean = nn.Sequential(
            nn.Linear(input_dim, 64),
            nn.LeakyReLU(),
            nn.Linear(64, 128),
            nn.LeakyReLU(),
            nn.Linear(128, 64),
            nn.LeakyReLU(),
            nn.Linear(64, output_dim),
        )
        self.var = nn.Sequential(
            nn.Linear(input_dim, 64),
            nn.LeakyReLU(),
            nn.Linear(64, 128),
            nn.LeakyReLU(),
            nn.Linear(128, 64),
            nn.LeakyReLU(),
            nn.Linear(64, output_dim),
        )

    def forward(self, x):
        mean = self.mean(x)
        variance = torch.log(1 + torch.exp(self.var(x))) + 0.01
        return mean, variance.clip(0, 10000)


Regressor_Network = RegressorNetwork
