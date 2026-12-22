"""Small numeric helpers shared by the engine. Pure, no I/O, no randomness."""

from __future__ import annotations

import math
from typing import Any


def is_finite_num(x: Any) -> bool:
    """True for finite int/float values (booleans are not numbers here)."""
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def clamp(x: float, lo: float, hi: float) -> float:
    """Clamp ``x`` to ``[lo, hi]`` (same semantics as ``Math.min(hi, Math.max(lo, x))``)."""
    return min(hi, max(lo, x))


def clamp01(x: float) -> float:
    """Clamp ``x`` to ``[0, 1]``."""
    return clamp(x, 0, 1)


def erf(x: float) -> float:
    """Abramowitz & Stegun 7.1.26 error function (|error| < 1.5e-7)."""
    sign = -1 if x < 0 else 1
    ax = abs(x)
    if ax == 0:
        return 0.0
    t = 1.0 / (1.0 + 0.3275911 * ax)
    poly = (
        ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592)
        * t
    )
    y = 1.0 - poly * math.exp(-ax * ax)
    return sign * y


def normal_cdf(z: float) -> float:
    """Standard normal CDF Phi(z). Non-finite/NaN inputs return 0 or 1, never NaN.

    ``phi`` is exported as an alias of this function.
    """
    if isinstance(z, float) and math.isnan(z):
        return 0.0
    if z == math.inf:
        return 1.0
    if z == -math.inf:
        return 0.0
    return clamp01(0.5 * (1.0 + erf(z / math.sqrt(2.0))))


# Convenience alias used in docs/COPY-DECK ("pMake = Φ(slack/σ)").
phi = normal_cdf


def round_half_up(x: float) -> float:
    """JavaScript ``Math.round`` semantics: nearest integer, ties toward +infinity.

    Python's built-in ``round`` is banker's rounding (round-half-to-even), which
    would make ``round1(10.45) == 10.4``; the frozen engine expects 10.5.
    """
    if isinstance(x, float) and not math.isfinite(x):
        return x
    return float(math.floor(x + 0.5))


def ceil_to(x: float, step: float = 1) -> float:
    """Ceiling to a step (default 1)."""
    return math.ceil(x / step) * step


def round_to(x: float, step: float = 1) -> float:
    """Round half up to a step (default 1)."""
    return round_half_up(x / step) * step


def round1(x: float) -> float:
    """Round half up to one decimal place."""
    return round_half_up(x * 10) / 10


__all__ = [
    "ceil_to",
    "clamp",
    "clamp01",
    "erf",
    "is_finite_num",
    "normal_cdf",
    "phi",
    "round1",
    "round_half_up",
    "round_to",
]
