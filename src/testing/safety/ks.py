from __future__ import annotations

from collections import deque
from typing import Dict, Optional, Tuple

import numpy as np

try:
    from scipy.stats import kstwo
except Exception:
    kstwo = None


def _normal_cdf(x: np.ndarray) -> np.ndarray:

    from math import erf, sqrt

    return np.array([0.5 * (1.0 + erf(float(v) / sqrt(2.0))) for v in x])


def _ks_statistic(values: np.ndarray) -> float:
    values = np.sort(np.asarray(values, dtype=float))
    n = len(values)
    if n == 0:
        return 0.0
    cdf = _normal_cdf(values)
    i = np.arange(1, n + 1, dtype=float)
    d_plus = np.max(i / n - cdf)
    d_minus = np.max(cdf - (i - 1.0) / n)
    return float(max(d_plus, d_minus))


def _critical_value(n: int, alpha: float) -> float:
    if n <= 0:
        return float("inf")
    if kstwo is not None:
        try:
            return float(kstwo.isf(alpha, n))
        except Exception:
            pass

    return float(np.sqrt(-np.log(alpha / 2.0) / (2.0 * n)))


class KSMonitor:
    def __init__(
        self,
        window: int = 100,
        alpha: float = 0.05,
        min_samples: int = 30,
        n_components: int = 5,
    ):
        self.window = int(window)
        self.alpha = float(alpha)
        self.min_samples = int(min_samples)
        self.n_components = int(n_components)
        self._residuals: deque = deque(maxlen=self.window)
        self.last_statistic = 0.0
        self.last_critical = float("inf")
        self.last_failed = False
        self.last_component_stats: Tuple[float, ...] = ()

    def reset(self) -> None:
        self._residuals.clear()
        self.last_statistic = 0.0
        self.last_critical = float("inf")
        self.last_failed = False
        self.last_component_stats = ()

    def add_residuals(self, actual, predicted, sigma) -> None:
        actual = np.asarray(actual, dtype=float).reshape(-1)
        predicted = np.asarray(predicted, dtype=float).reshape(-1)
        sigma = np.asarray(sigma, dtype=float).reshape(-1)
        if actual.shape[0] != self.n_components:
            raise ValueError("expected %d components" % self.n_components)
        if not np.all(np.isfinite(actual)) or not np.all(np.isfinite(predicted)):
            return
        safe_sigma = np.clip(sigma, 1e-9, None)
        residual = (actual - predicted) / safe_sigma
        if np.all(np.isfinite(residual)):
            self._residuals.append(residual)

    def compute(self) -> Dict[str, float]:
        n = len(self._residuals)
        if n < 2:
            self.last_statistic = 0.0
            self.last_critical = float("inf")
            self.last_failed = False
            self.last_component_stats = ()
            return {
                "n": float(n),
                "statistic": 0.0,
                "critical": float("inf"),
                "failed": 0.0,
            }
        arr = np.asarray(list(self._residuals), dtype=float)
        alpha_component = self.alpha / max(1, self.n_components)
        critical = _critical_value(n, alpha_component)
        stats = tuple(_ks_statistic(arr[:, j]) for j in range(self.n_components))
        max_stat = max(stats)
        failed = n >= self.min_samples and max_stat > critical
        self.last_statistic = float(max_stat)
        self.last_critical = float(critical)
        self.last_failed = bool(failed)
        self.last_component_stats = tuple(float(s) for s in stats)
        return {
            "n": float(n),
            "statistic": float(max_stat),
            "critical": float(critical),
            "failed": float(failed),
        }

    @property
    def failed(self) -> bool:
        return bool(self.last_failed)

    @property
    def ready(self) -> bool:
        return len(self._residuals) >= self.min_samples
