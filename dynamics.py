"""Two timing channels for Keyprint. The legacy gap-only control lives in fingerprint.py."""

from dataclasses import dataclass
from statistics import mean, median

from fingerprint import (
    ENROLLMENT_COUNT,
    MAX_PACE,
    MIN_PACE,
    Comparison,
    Evidence,
    valid,
)

GAP_WEIGHT = 0.40
LIMIT = 1.40
CAP = 4.0


@dataclass(frozen=True)
class Sample:
    gaps: tuple[float, ...]
    holds: tuple[float, ...]

    def complete(self, width):
        return valid(self.gaps, width) and valid(self.holds, width + 1)


@dataclass(frozen=True)
class Column:
    center: float
    spread: float
    weak: bool = False


@dataclass(frozen=True)
class Template:
    pairs: tuple[Column, ...]
    holds: tuple[Column, ...]


@dataclass(frozen=True)
class Analysis(Comparison):
    holds: tuple[Evidence, ...]
    gap_score: float
    hold_score: float


def column(values, weak=False):
    center = median(values)
    mad = median(abs(value - center) for value in values)
    spread = max(6, min(0.40 * center, max(0.12 * center, mad)))
    return Column(center, spread, weak)


def train(samples, weak):
    if len(samples) != ENROLLMENT_COUNT or not 7 <= len(weak) <= 63 or weak.count(False) < 3:
        raise ValueError("Need eight samples of a phrase with three informative pairs.")
    if any(not s.complete(len(weak)) for s in samples):
        raise ValueError("Missing press or release.")
    gaps = zip(*(s.gaps for s in samples), strict=True)
    holds = zip(*(s.holds for s in samples), strict=True)
    return Template(
        tuple(column(values, flag) for values, flag in zip(gaps, weak, strict=True)),
        tuple(column(values) for values in holds),
    )


def evidence(profile, observed, scale):
    adjusted = observed / scale
    distance = abs(adjusted - profile.center) / profile.spread
    similarity = 100 * (1 - min(CAP, distance) / CAP)
    return Evidence(
        profile.center,
        observed,
        adjusted,
        LIMIT * profile.spread,
        profile.weak,
        distance / LIMIT,
        similarity,
    )


def analyze(template, sample, *, adjust=True):
    """Scale gaps only. A partial trace cannot fall back to a weaker rule."""
    if not sample.complete(len(template.pairs)):
        raise ValueError("Incomplete trace.")
    ratios = [x / c.center for c, x in zip(template.pairs, sample.gaps, strict=True) if not c.weak]
    pace = median(ratios) if adjust and len(ratios) >= 5 else 1.0
    scale = min(MAX_PACE, max(MIN_PACE, pace))
    pairs = tuple(evidence(c, x, scale) for c, x in zip(template.pairs, sample.gaps, strict=True))
    holds = tuple(evidence(c, x, 1.0) for c, x in zip(template.holds, sample.holds, strict=True))
    used = tuple(r for r in pairs if not r.weak)
    outside = sum(r.error > 1 for r in used)
    gap_score = mean(r.similarity for r in used)
    hold_score = mean(r.similarity for r in holds)
    score = GAP_WEIGHT * gap_score + (1 - GAP_WEIGHT) * hold_score

    # Don't let clipping turn an interruption into a plausible match.
    if not MIN_PACE <= pace <= MAX_PACE:
        reason = "pace"
    elif any(abs(r.adjusted - r.baseline) > max(200, 1.25 * r.baseline) for r in used + holds):
        reason = "spike"
    elif score < 100 * (1 - LIMIT / CAP):
        reason = "pattern"
    else:
        reason = "match"
    return Analysis(
        reason == "match", score, pace, outside, reason, pairs, holds, gap_score, hold_score
    )
