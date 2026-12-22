"""
Observation space definitions for O1 and O2 observation types.

O1 (sensor-driven): downsampled normalized LiDAR + speed + yaw_rate + prev_steering
O2 (map-aware): O1 + short-range curvature/look-ahead relative to vehicle heading

No world x/y, absolute heading, track index, track ID, or global raceline
coordinates are included in the observation. The environment may use
centerline data privately for reward and evaluation.
"""

import gymnasium as gym
import numpy as np
from typing import Optional

from racing.tracks import Track


def build_observation_space(
    obs_type: str = "O1",
    lidar_beams: int = 36,
    preview_points: int = 10,
) -> gym.spaces.Box:
    """
    Build the observation space for the given observation type.

    O1 dimensions: lidar_beams + 3 (speed, yaw_rate, prev_steering)
    O2 dimensions: O1 + preview_points (curvature look-ahead)

    Args:
        obs_type: "O1" or "O2"
        lidar_beams: Number of downsampled LiDAR rays
        preview_points: Number of look-ahead curvature samples (O2 only)

    Returns:
        Gymnasium Box observation space
    """
    # O1: LiDAR + vehicle state
    o1_dim = lidar_beams + 3  # lidar + speed + yaw_rate + prev_steering

    if obs_type == "O1":
        return gym.spaces.Box(
            low=-np.inf,
            high=np.inf,
            shape=(o1_dim,),
            dtype=np.float32,
        )
    elif obs_type == "O2":
        o2_dim = o1_dim + preview_points
        return gym.spaces.Box(
            low=-np.inf,
            high=np.inf,
            shape=(o2_dim,),
            dtype=np.float32,
        )
    else:
        raise ValueError(f"Unknown observation type: {obs_type}. Use 'O1' or 'O2'.")


def compute_observation(
    obs_type: str,
    scan: np.ndarray,
    speed: float,
    yaw_rate: float,
    prev_steering: float,
    lidar_beams: int = 36,
    max_range: float = 30.0,
    track: Optional[Track] = None,
    position: Optional[np.ndarray] = None,
    heading: Optional[float] = None,
    preview_points: int = 10,
    preview_distance: float = 5.0,
) -> np.ndarray:
    """
    Compute the observation vector from raw sensor data.

    Args:
        obs_type: "O1" or "O2"
        scan: Raw LiDAR scan array
        speed: Forward speed (m/s)
        yaw_rate: Angular velocity (rad/s)
        prev_steering: Previous steering command (normalized)
        lidar_beams: Number of beams to downsample to
        max_range: Maximum LiDAR range for normalization
        track: Track object (required for O2)
        position: Vehicle (x, y) position (required for O2)
        heading: Vehicle heading in radians (required for O2)
        preview_points: Number of look-ahead points (O2 only)
        preview_distance: Look-ahead distance in meters (O2 only)

    Returns:
        Observation vector as float32 numpy array
    """
    # Downsample LiDAR
    lidar = _downsample_lidar(scan, lidar_beams)

    # Normalize LiDAR to [0, 1]
    lidar = np.clip(lidar / max_range, 0.0, 1.0)

    # Normalize vehicle state
    speed_norm = speed / 10.0  # Normalize by max expected speed
    yaw_rate_norm = yaw_rate / 3.2  # Normalize by max yaw rate

    # Build O1
    obs = np.concatenate([
        lidar,
        [speed_norm, yaw_rate_norm, prev_steering],
    ]).astype(np.float32)

    # Extend to O2 if requested
    if obs_type == "O2":
        assert track is not None, "Track required for O2 observations"
        assert position is not None, "Position required for O2 observations"
        assert heading is not None, "Heading required for O2 observations"

        curvature = _compute_lookahead_curvature(
            track, position, heading, preview_points, preview_distance
        )
        obs = np.concatenate([obs, curvature]).astype(np.float32)

    return obs


def _downsample_lidar(scan: np.ndarray, target_beams: int) -> np.ndarray:
    """Downsample a LiDAR scan to the target number of beams."""
    if len(scan) == target_beams:
        return scan.copy()

    indices = np.linspace(0, len(scan) - 1, target_beams, dtype=int)
    return scan[indices]


def _compute_lookahead_curvature(
    track: Track,
    position: np.ndarray,
    heading: float,
    n_points: int,
    distance: float,
) -> np.ndarray:
    """
    Compute curvature of the track ahead, relative to vehicle heading.

    Returns curvature samples at evenly spaced distances ahead of the
    vehicle's current position along the centerline.
    """
    # Find nearest centerline point
    dists = np.linalg.norm(track.centerline[:, :2] - position[:2], axis=1)
    nearest_idx = np.argmin(dists)

    n_cl = len(track.centerline)
    curvatures = np.zeros(n_points, dtype=np.float32)

    # Sample points ahead
    for i in range(n_points):
        frac = (i + 1) / n_points
        target_dist = frac * distance

        # Find point at target_dist ahead along centerline
        cumul = 0.0
        target_idx = nearest_idx
        for j in range(1, n_cl):
            idx = (nearest_idx + j) % n_cl
            prev_idx = (idx - 1) % n_cl
            seg_len = np.linalg.norm(
                track.centerline[idx, :2] - track.centerline[prev_idx, :2]
            )
            cumul += seg_len
            if cumul >= target_dist:
                target_idx = idx
                break

        # Compute local curvature using three-point formula
        p0 = track.centerline[(target_idx - 1) % n_cl, :2]
        p1 = track.centerline[target_idx, :2]
        p2 = track.centerline[(target_idx + 1) % n_cl, :2]

        # Menger curvature
        a = np.linalg.norm(p1 - p0)
        b = np.linalg.norm(p2 - p1)
        c = np.linalg.norm(p2 - p0)

        area = abs(np.cross(p1 - p0, p2 - p0)) / 2.0
        denom = a * b * c
        if denom > 1e-8:
            curvatures[i] = 4.0 * area / denom
        else:
            curvatures[i] = 0.0

        # Make relative to vehicle heading (sign indicates left/right turn)
        track_dir = np.arctan2(p2[1] - p0[1], p2[0] - p0[0])
        relative_angle = np.arctan2(
            np.sin(track_dir - heading), np.cos(track_dir - heading)
        )
        if relative_angle < 0:
            curvatures[i] *= -1.0

    return curvatures
