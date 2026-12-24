from __future__ import annotations

from typing import Optional

import numpy as np


def quadratic_matrix(c1: float, c2: float) -> np.ndarray:
    if c1 <= 0 or c2 <= 0:
        raise ValueError("c1 and c2 must be positive")
    m = np.zeros((9, 9))
    m[0:3, 0:3] = np.eye(3)
    m[0:3, 3:6] = np.eye(3) / c1
    m[3:6, 3:6] = np.eye(3) * (3.0**0.5 / c1)
    m[6:9, 6:9] = np.eye(3) / c2
    return m


def lyapunov_value(x, c1: float, c2: float) -> float:
    x = np.asarray(x, dtype=float).reshape(9)
    m = quadratic_matrix(c1, c2)
    y = m @ x
    return float(np.dot(y, y))


def lyapunov_batch(xs, c1: float, c2: float) -> np.ndarray:
    xs = np.asarray(xs, dtype=float).reshape(-1, 9)
    m = quadratic_matrix(c1, c2)
    y = xs @ m.T
    return np.sum(y * y, axis=1)


def lyapunov_lipschitz_local(
    x, c1: float, c2: float, radius: float
) -> float:
    x = np.asarray(x, dtype=float).reshape(9)
    m = quadratic_matrix(c1, c2)
    a = m.T @ m
    grad = 2.0 * (a @ x)
    sigma_max = np.linalg.norm(m, 2)
    hessian_bound = 2.0 * sigma_max**2
    return float(np.linalg.norm(grad) + hessian_bound * max(0.0, float(radius)))


def lyapunov_uncertainty(
    x, sigma_x, c1: float, c2: float
) -> float:
    x = np.asarray(x, dtype=float).reshape(9)
    sigma_x = np.asarray(sigma_x, dtype=float).reshape(9)
    m = quadratic_matrix(c1, c2)
    a = m.T @ m
    grad = 2.0 * (a @ x)
    return float(np.sqrt(np.sum((grad * sigma_x) ** 2)))
