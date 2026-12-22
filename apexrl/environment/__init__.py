"""Environment-side building blocks: observations, action space, and rewards.

The observation layer is deliberately the only piece of the environment that knows
about the track. Keeping it separate from the action space and reward means a
change to the reward shaping cannot accidentally change what the policy sees.
"""

from __future__ import annotations

from apexrl.environment.config import load_observation_config
from apexrl.environment.observation import (
    DEFAULT_LOOKAHEAD_M,
    ObservationBuilder,
    ObservationConfig,
    ObservationError,
    ObservationSpec,
)

__all__ = [
    "DEFAULT_LOOKAHEAD_M",
    "ObservationBuilder",
    "ObservationConfig",
    "ObservationError",
    "ObservationSpec",
    "load_observation_config",
]
