"""Population Stability Index against the training reference profile."""
from __future__ import annotations

import math

import numpy as np

EPS = 1e-4


def psi(expected: list[float], actual: list[float]) -> float:
    e = np.clip(np.asarray(expected, float), EPS, None)
    a = np.clip(np.asarray(actual, float), EPS, None)
    return float(np.sum((a - e) * np.log(a / e)))


MIN_N = 300   # PSI on a handful of rows is noise


def feature_psi(ref: dict, values: list) -> float | None:
    if ref["type"] == "cat":
        if len(values) < MIN_N:
            return None
        keys = set(ref["probs"]) | {str(v) for v in values}
        n = len(values)
        counts = {k: 0 for k in keys}
        for v in values:
            counts[str(v)] += 1
        return psi([ref["probs"].get(k, 0.0) for k in keys], [counts[k] / n for k in keys])
    x = np.array([v for v in values if v is not None and not (isinstance(v, float) and math.isnan(v))], float)
    if len(x) < MIN_N:
        return None
    edges = np.asarray(ref["edges"])
    idx = np.digitize(x, edges[1:-1])
    counts = np.bincount(idx, minlength=len(edges) - 1) / len(x)
    return psi(ref["probs"], counts)


def level(v: float | None) -> str:
    if v is None:
        return "insufficient"
    return "stable" if v < 0.1 else ("watch" if v < 0.25 else "drift")
