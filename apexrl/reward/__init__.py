"""Reward definition and computation for APEXRL.

The objective is to **minimise lap time**. The terms are defined in ``config/reward.yaml``
and loaded strictly, so a weight in the file is the weight in the code; see
:mod:`apexrl.reward.config` for why that matters and :mod:`apexrl.reward.reward` for what
each term means and why the shaping is shaped the way it is.
"""

from apexrl.reward.config import (
    BrakingSettings,
    FailureSettings,
    PotentialSettings,
    ProgressSettings,
    RewardConfig,
    RewardConfigError,
    SpeedSettings,
    SmoothnessSettings,
    TerminalSettings,
    TrackSettings,
    load_reward_config,
)
from apexrl.reward.reward import (
    STANDARD_G,
    FailureReason,
    RewardFunction,
    RewardInputs,
    RewardResult,
)

__all__ = [
    "BrakingSettings",
    "FailureReason",
    "FailureSettings",
    "PotentialSettings",
    "ProgressSettings",
    "RewardConfig",
    "RewardConfigError",
    "RewardFunction",
    "RewardInputs",
    "RewardResult",
    "STANDARD_G",
    "SpeedSettings",
    "SmoothnessSettings",
    "TerminalSettings",
    "TrackSettings",
    "load_reward_config",
]
