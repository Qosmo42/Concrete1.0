"""
Action space definitions and translation.

Supports two action modes:
1. Steering-only: normalized [-1, 1] steering with fixed target speed
2. Full: normalized [-1, 1] steering + normalized [0, 1] speed

Actions are translated to simulator-native steering angle (rad) and
target velocity (m/s).
"""

import gymnasium as gym
import numpy as np
from typing import Tuple


# Simulator steering limits (rad)
STEERING_MIN = -0.4189
STEERING_MAX = 0.4189

# Speed limits (m/s)
SPEED_MIN = 0.5
SPEED_MAX = 10.0


def build_action_space(action_type: str = "steering_only") -> gym.spaces.Box:
    """
    Build the action space for the given action type.

    Args:
        action_type: "steering_only" or "full"

    Returns:
        Gymnasium Box action space
    """
    if action_type == "steering_only":
        return gym.spaces.Box(
            low=np.array([-1.0], dtype=np.float32),
            high=np.array([1.0], dtype=np.float32),
        )
    elif action_type == "full":
        return gym.spaces.Box(
            low=np.array([-1.0, 0.0], dtype=np.float32),
            high=np.array([1.0, 1.0], dtype=np.float32),
        )
    else:
        raise ValueError(
            f"Unknown action type: {action_type}. Use 'steering_only' or 'full'."
        )


def translate_action(
    action: np.ndarray,
    action_type: str = "steering_only",
    fixed_speed: float = 2.0,
) -> Tuple[float, float]:
    """
    Translate normalized policy action to simulator-native values.

    Args:
        action: Normalized action from policy
        action_type: "steering_only" or "full"
        fixed_speed: Target speed when using steering-only mode (m/s)

    Returns:
        Tuple of (steering_angle_rad, target_speed_mps)
    """
    if action_type == "steering_only":
        # Map [-1, 1] -> [STEERING_MIN, STEERING_MAX]
        steering = float(action[0]) * STEERING_MAX
        speed = fixed_speed
    elif action_type == "full":
        steering = float(action[0]) * STEERING_MAX
        # Map [0, 1] -> [SPEED_MIN, SPEED_MAX]
        speed = SPEED_MIN + float(action[1]) * (SPEED_MAX - SPEED_MIN)
    else:
        raise ValueError(f"Unknown action type: {action_type}")

    # Clamp for safety
    steering = np.clip(steering, STEERING_MIN, STEERING_MAX)
    speed = np.clip(speed, SPEED_MIN, SPEED_MAX)

    return steering, speed
