"""
Reward function for progress-based racing.

r_t = w_p * clip(delta_s / L, -c, c) - w_t - w_col * I_collision
      - w_off * I_offtrack + w_lap * I_verified_lap

Designed to prevent reward hacking:
- No forward-progress reward for implausible jumps (clamped by ProgressTracker)
- Reverse has nonpositive progress
- Stationary car accumulates negative time cost
- Genuine collision terminates episode
- No duplicate lap reward
"""

import numpy as np
from typing import Dict, Optional


DEFAULT_REWARD_CONFIG = {
    "w_progress": 1.0,
    "w_time": 0.001,
    "w_collision": 10.0,
    "w_offtrack": 5.0,
    "w_lap": 100.0,
    "progress_clip": 0.1,
    "w_steer_smoothness": 0.0,  # Optional: penalize steering oscillation
}


def compute_reward(
    progress_delta: float,
    collision: bool,
    off_track: bool,
    lap_completed: bool,
    steering: float = 0.0,
    last_steering: float = 0.0,
    config: Optional[Dict[str, float]] = None,
    track_length: float = 1.0,
    timestep: float = 0.01,
    invalid_state: bool = False,
) -> float:
    """
    Compute the step reward.

    Args:
        progress_delta: Change in progress as fraction of track length
        collision: Whether collision occurred this step
        off_track: Whether vehicle is off track
        lap_completed: Whether a validated lap was just completed
        steering: Current steering command
        last_steering: Previous step's steering command
        config: Reward weight configuration

    Returns:
        Scalar reward value
    """
    cfg = config if config is not None else DEFAULT_REWARD_CONFIG

    # Opt-in G2 reward. Keep the historical G0/G1 fractional reward unchanged.
    if cfg.get("type") == "metric_progress_v1":
        if not np.isfinite(track_length) or track_length <= 0 or timestep < 0:
            raise ValueError("Metric reward needs positive track length and nonnegative time")
        progress = 0.0 if invalid_state else progress_delta * track_length
        failure = bool(collision or off_track or invalid_state)
        return float(
            cfg.get("w_progress_m", 1.0) * progress
            - cfg.get("w_time_per_s", 0.1) * timestep
            - cfg.get("w_failure", 10.0) * failure
            + cfg.get("w_lap", 20.0) * bool(lap_completed and not failure)
            - cfg.get("w_steer_smoothness", 0.0) * (steering - last_steering) ** 2
        )

    w_progress = cfg.get("w_progress", 1.0)
    w_time = cfg.get("w_time", 0.001)
    w_collision = cfg.get("w_collision", 10.0)
    w_offtrack = cfg.get("w_offtrack", 5.0)
    w_lap = cfg.get("w_lap", 100.0)
    progress_clip = cfg.get("progress_clip", 0.1)
    w_steer = cfg.get("w_steer_smoothness", 0.0)

    # Progress reward (clamped to prevent exploitation)
    progress_reward = w_progress * np.clip(progress_delta, -progress_clip, progress_clip)

    # Time penalty (encourages faster laps, penalizes standing still)
    time_penalty = -w_time

    # Terminal penalties
    collision_penalty = -w_collision if collision else 0.0
    offtrack_penalty = -w_offtrack if off_track else 0.0

    # Lap completion bonus
    lap_bonus = w_lap if lap_completed else 0.0

    # Optional steering smoothness penalty
    steer_penalty = 0.0
    if w_steer > 0:
        steer_penalty = -w_steer * (steering - last_steering) ** 2

    reward = (
        progress_reward
        + time_penalty
        + collision_penalty
        + offtrack_penalty
        + lap_bonus
        + steer_penalty
    )

    return float(reward)
