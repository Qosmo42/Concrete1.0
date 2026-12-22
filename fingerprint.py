"""Reference implementation for the Keyprint fixed-text experiment.

fit() and compare() operate on intervals only. Account adds the disposable
phrase check for Python callers. The browser owns its own in-memory session.
"""

from dataclasses import dataclass
from hashlib import pbkdf2_hmac
from hmac import compare_digest
from itertools import pairwise
from math import isfinite
from secrets import token_bytes
from statistics import median

ENROLLMENT_COUNT = 8
ROWS = ("1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm")
MIN_PACE, MAX_PACE = 0.72, 1.45
MAX_GAP_MS = 3000


def adjacent(a, b):
    a, b = a.lower(), b.lower()
    return any(a in row and b in row and abs(row.index(a) - row.index(b)) <= 1 for row in ROWS)


def exclusions(phrase):
    return tuple(adjacent(a, b) for a, b in pairwise(phrase))


def valid(times, width):
    return len(times) == width and all(
        type(t) in (int, float) and 0 < t <= MAX_GAP_MS and isfinite(t) for t in times
    )


@dataclass(frozen=True)
class Transition:
    center: float
    tolerance: float
    weak: bool


@dataclass(frozen=True)
class Evidence:
    baseline: float
    observed: float
    adjusted: float
    tolerance: float
    weak: bool
    error: float
    similarity: float


@dataclass(frozen=True)
class Comparison:
    match: bool
    score: float
    pace: float
    outside: int
    reason: str
    rows: tuple[Evidence, ...]


def fit(samples, weak):
    """Build a template from eight repetitions of the same phrase."""
    if len(samples) != ENROLLMENT_COUNT or not 7 <= len(weak) <= 63 or weak.count(False) < 3:
        raise ValueError("Require eight samples and at least three informative positions.")
    if not all(valid(row, len(weak)) for row in samples):
        raise ValueError("Invalid or incomplete timing sample.")

    profile = []
    for values, excluded in zip(zip(*samples, strict=True), weak, strict=True):
        center = median(values)
        mad = median(abs(t - center) for t in values)
        # Preserve the v2.1 tolerance so the experiment isolates pace correction.
        ceiling = max(35, center * 0.30)
        tolerance = min(ceiling, max(25, center * 0.18, 3 * mad))
        profile.append(Transition(center, tolerance, excluded))
    return tuple(profile)


def compare(profile, times, *, adjust=True, guard=True):
    """Pass adjust=False to reproduce v2.1's decision on complete traces."""
    if not valid(times, len(profile)):
        raise ValueError("Invalid intervals.")
    ratios = [t / p.center for p, t in zip(profile, times, strict=True) if not p.weak]
    count = len(ratios)
    if count < 3:
        raise ValueError("Too few informative positions.")

    # With only three or four pairs, fitting a scale consumes too much evidence.
    pace = median(ratios) if adjust and count >= 5 else 1.0
    scale = min(MAX_PACE, max(MIN_PACE, pace))
    rows = []
    for p, observed in zip(profile, times, strict=True):
        adjusted = observed / scale
        error = abs(adjusted - p.center) / p.tolerance
        similarity = max(0.0, 100 * (1 - error / 3))
        rows.append(Evidence(p.center, observed, adjusted, p.tolerance, p.weak, error, similarity))

    used = [r for r in rows if not r.weak]
    outside = sum(r.error > 1 for r in used)
    score = sum(r.similarity for r in used) / count
    if not MIN_PACE <= pace <= MAX_PACE:
        reason = "pace"
    elif any(r.error > 2.5 for r in used):
        reason = "spike"
    elif outside >= max(2, (count + 2) // 3) or score < 75:
        reason = "pattern"
    elif guard and not 0.85 <= pace <= 1.15 and (outside > 1 or score < 82):
        # Large tempo shifts need a tighter residual pattern.
        reason = "uncertain"
    else:
        reason = "match"
    return Comparison(reason == "match", score, pace, outside, reason, tuple(rows))


def digest(phrase, salt):
    return pbkdf2_hmac("sha256", phrase.encode(), salt, 600_000)


@dataclass(frozen=True)
class Result:
    status: str
    password_ok: bool
    reason: str
    score: float | None = None
    rows: tuple[Evidence, ...] = ()
    pace: float | None = None


class Account:
    """One in-memory reference profile. Login attempts never train it."""

    def __init__(self):
        self.salt = token_bytes(16)
        self.hash = None
        self.samples = []
        self.profile = ()

    def enroll(self, password, times, pasted=False):
        if self.profile:
            return False, "Enrollment already complete."
        if not 8 <= len(password) <= 64:
            return False, "Choose a disposable phrase of 8–64 characters."
        if pasted or not valid(times, len(password) - 1):
            return False, "Type the entire phrase manually."
        weak = exclusions(password)
        if weak.count(False) < 3:
            return False, "Use at least three non-adjacent pairs."
        candidate = digest(password, self.salt)
        if self.hash is not None and not compare_digest(candidate, self.hash):
            return False, "Phrase differs from the first sample."
        self.hash = candidate
        self.samples.append(tuple(times))
        if len(self.samples) == ENROLLMENT_COUNT:
            self.profile = fit(self.samples, weak)
            self.samples.clear()
            return True, "Profile ready."
        return True, "Sample saved."

    def authenticate(self, password, times, pasted=False):
        if not self.profile:
            return Result("NOT READY", False, "Complete enrollment first.")
        if len(password) != len(self.profile) + 1 or not compare_digest(
            digest(password, self.salt), self.hash
        ):
            return Result("ACCESS DENIED", False, "Phrase mismatch.")
        if pasted or not valid(times, len(self.profile)):
            return Result("RISKY LOGIN", True, "Missing manual timing. Verify another way.")
        result = compare(self.profile, times)
        status = "LOW RISK" if result.match else "RISKY LOGIN"
        return Result(status, True, result.reason, result.score, result.rows, result.pace)
