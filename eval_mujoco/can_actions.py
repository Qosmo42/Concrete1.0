"""Convert the Can policy’s 10-D absolute actions to OSC_POSE commands."""

import numpy as np
from scipy.spatial.transform import Rotation


def absolute_commands(actions):
    """Invert PyTorch3D's first-two-rows rotation representation for OSC_POSE."""
    if actions.ndim != 2 or actions.shape[1] != 10 or not np.isfinite(actions).all():
        raise ValueError("Expected finite 10-D policy actions")
    a, b = actions[:, 3:6], actions[:, 6:9]

    def unit(v):
        norm = np.linalg.norm(v, axis=1, keepdims=True)
        if np.any(norm < 1e-8):
            raise ValueError("Degenerate 6-D rotation")
        return v / norm

    x = unit(a)
    y = unit(b - (x * b).sum(axis=1, keepdims=True) * x)
    matrix = np.stack((x, y, np.cross(x, y)), axis=1)
    return np.column_stack((actions[:, :3], Rotation.from_matrix(matrix).as_rotvec(), actions[:, 9]))
