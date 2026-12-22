"""Deterministic sensor-only steering policy for the fixed-speed lap task."""

import numpy as np
import torch
from torch import nn


class CleanLapPolicy(nn.Module):
    """Map O1 (36 LiDAR rays and three telemetry values) to steering."""

    input_size = 39
    format_version = 1

    def __init__(self):
        super().__init__()
        self.network = nn.Sequential(
            nn.Linear(self.input_size, 192), nn.SiLU(),
            nn.Linear(192, 192), nn.SiLU(),
            nn.Linear(192, 128), nn.SiLU(),
            nn.Linear(128, 1), nn.Tanh(),
        )

    def forward(self, observation):
        # Log scaling preserves sensitivity to near walls while compressing far returns.
        lidar = torch.log1p(observation[..., :36] * 30.0)
        telemetry = observation[..., 36:]
        return self.network(torch.cat((lidar, telemetry), dim=-1))

    @torch.inference_mode()
    def predict(self, observation):
        """Return one normalized steering action for RaceEnv."""
        observation = np.asarray(observation, dtype=np.float32)
        if observation.shape != (self.input_size,):
            raise ValueError(f"Expected O1 shape {(self.input_size,)}, got {observation.shape}")
        device = next(self.parameters()).device
        return self(torch.as_tensor(observation, device=device)).cpu().numpy()


def load_policy(path, device="cpu"):
    """Load a versioned checkpoint and return its observation-to-action callable."""
    checkpoint = torch.load(path, map_location=device, weights_only=True)
    if checkpoint.get("format_version") != CleanLapPolicy.format_version:
        raise ValueError("Unsupported clean-lap checkpoint format")
    policy = CleanLapPolicy().to(device)
    policy.load_state_dict(checkpoint["state_dict"])
    return policy.eval().predict
