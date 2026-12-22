"""Canonical 21-landmark extraction, wrist-to-MCP(9) scaling, mirroring, and FS-A/B/C feature sets.

Shared identically by dataset collection, model training, and live prediction.
"""

from typing import List, Literal, Sequence, Tuple
import numpy as np

FeatureSetId = Literal["FS-A", "FS-B", "FS-C"]


def normalize_landmarks(
    landmarks: Sequence[Tuple[float, float, float]],
    hand_used: str = "right",
) -> Tuple[np.ndarray, bool]:
    """Convert 21 (x, y, z) landmarks into a canonical 63-D array.

    Steps:
      1. Translate so wrist landmark 0 becomes the origin (0, 0, 0).
      2. Mirror left-hand x-coordinates consistently so both hands align.
      3. Scale by Euclidean distance between wrist (0) and middle-finger MCP (9).
      4. Flag and handle degenerate/invalid scale (< 1e-6).

    Returns:
      (features_63, is_degenerate_scale)
    """
    if len(landmarks) != 21:
        raise ValueError(f"Expected 21 hand landmarks, got {len(landmarks)}")

    arr = np.asarray(landmarks, dtype=np.float32)
    if arr.shape != (21, 3) or not np.all(np.isfinite(arr)):
        return np.zeros(63, dtype=np.float32), True

    wrist = arr[0].copy()
    translated = arr - wrist

    if str(hand_used).lower() == "left":
        translated[:, 0] *= -1.0

    # Scale using Euclidean distance between wrist (0) and middle-finger MCP (9)
    palm_scale = float(np.linalg.norm(translated[9]))
    if not np.isfinite(palm_scale) or palm_scale < 1e-6:
        return np.zeros(63, dtype=np.float32), True

    normalized = translated / palm_scale
    return normalized.reshape(63), False


def _joint_angle(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    """Compute joint flexion angle in radians at vertex b."""
    v1 = a - b
    v2 = c - b
    n1 = float(np.linalg.norm(v1))
    n2 = float(np.linalg.norm(v2))
    if n1 < 1e-6 or n2 < 1e-6:
        return 0.0
    cos_theta = float(np.clip(np.dot(v1, v2) / (n1 * n2), -1.0, 1.0))
    return float(np.arccos(cos_theta))


def build_feature_vector(features_63: np.ndarray, feature_set: FeatureSetId = "FS-A") -> np.ndarray:
    """Transform canonical 63-D landmarks into FS-A, FS-B, or FS-C.

    FS-A (63-D): normalized x, y, z coordinates (21 x 3)
    FS-B (42-D): normalized x, y coordinates (21 x 2)
    FS-C (77-D): FS-A + 5 tip-to-wrist distances + 4 adjacent inter-tip distances + 5 flexion angles
    """
    arr = np.asarray(features_63, dtype=np.float32).reshape(21, 3)

    if feature_set == "FS-A":
        return arr.reshape(63)
    if feature_set == "FS-B":
        return arr[:, :2].reshape(42)
    if feature_set == "FS-C":
        wrist = arr[0]
        tip_indices = [4, 8, 12, 16, 20]
        tips = [arr[i] for i in tip_indices]
        tip_to_wrist = [float(np.linalg.norm(t - wrist)) for t in tips]
        inter_tip = [float(np.linalg.norm(tips[i] - tips[i + 1])) for i in range(4)]
        flexion_angles = [
            _joint_angle(arr[1], arr[2], arr[4]),
            _joint_angle(arr[5], arr[6], arr[8]),
            _joint_angle(arr[9], arr[10], arr[12]),
            _joint_angle(arr[13], arr[14], arr[16]),
            _joint_angle(arr[17], arr[18], arr[20]),
        ]
        extras = np.asarray(tip_to_wrist + inter_tip + flexion_angles, dtype=np.float32)
        return np.concatenate([arr.reshape(63), extras])

    raise ValueError(f"Unsupported feature_set: {feature_set}")


def feature_column_names() -> List[str]:
    """Canonical CSV landmark columns matching the CareGesture web app."""
    cols: List[str] = []
    for i in range(21):
        cols.extend([f"lm_{i}_x", f"lm_{i}_y", f"lm_{i}_z"])
    return cols


def estimate_frame_brightness(frame_bgr: np.ndarray) -> float:
    """Return mean perceptual luminance (0-255) for poor lighting warnings."""
    if frame_bgr is None or frame_bgr.size == 0:
        return 0.0
    return float(
        np.mean(
            0.114 * frame_bgr[:, :, 0]
            + 0.587 * frame_bgr[:, :, 1]
            + 0.299 * frame_bgr[:, :, 2]
        )
    )
