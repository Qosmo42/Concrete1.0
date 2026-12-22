"""VaR backtests: Kupiec POF and Christoffersen independence (original), plus the joint
conditional-coverage test (NEW, reported separately and not used in the original pass rule)."""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd
from scipy import stats

from .. import config


@dataclass(frozen=True)
class TestResult:
    name: str
    null_hypothesis: str
    statistic: float
    df: int
    p_value: float
    significance: float
    passed: bool  # True when the null is NOT rejected (p > significance)

    def to_dict(self) -> dict:
        return asdict(self)


def kupiec(breach: pd.Series, p: float, significance: float = config.TEST_SIGNIFICANCE) -> TestResult:
    """Proportion-of-failures likelihood ratio, chi-squared with 1 df."""
    T, x = len(breach), int(breach.sum())
    pi = x / T
    ll0 = (T - x) * math.log(1 - p) + x * math.log(p)
    ll1 = ((T - x) * math.log(1 - pi) if pi < 1 else 0) + (x * math.log(pi) if x > 0 else 0)
    lr = -2 * (ll0 - ll1)
    pv = float(1 - stats.chi2.cdf(lr, 1))
    return TestResult("Kupiec POF", f"breach probability = {p:g}", float(lr), 1, pv, significance,
                      pv > significance)


def transition_counts(breach: pd.Series) -> tuple[int, int, int, int]:
    b = breach.astype(int).to_numpy()
    prev, cur = b[:-1], b[1:]
    return (int(((prev == 0) & (cur == 0)).sum()), int(((prev == 0) & (cur == 1)).sum()),
            int(((prev == 1) & (cur == 0)).sum()), int(((prev == 1) & (cur == 1)).sum()))


def _ll(p: float, zeros: int, ones: int) -> float:
    out = 0.0
    if zeros:
        out += zeros * math.log(1 - p) if p < 1 else -np.inf
    if ones:
        out += ones * math.log(p) if p > 0 else -np.inf
    return out


def christoffersen_independence(breach: pd.Series,
                                significance: float = config.TEST_SIGNIFICANCE) -> TestResult:
    """First-order Markov independence likelihood ratio, chi-squared with 1 df."""
    n00, n01, n10, n11 = transition_counts(breach)
    pi0 = n01 / (n00 + n01) if (n00 + n01) else 0
    pi1 = n11 / (n10 + n11) if (n10 + n11) else 0
    pi = (n01 + n11) / (n00 + n01 + n10 + n11)
    lr = -2 * (_ll(pi, n00 + n10, n01 + n11) - (_ll(pi0, n00, n01) + _ll(pi1, n10, n11)))
    pv = float(1 - stats.chi2.cdf(lr, 1))
    return TestResult("Christoffersen independence", "breaches are serially independent", float(lr), 1,
                      pv, significance, pv > significance)


def conditional_coverage(breach: pd.Series, p: float,
                         significance: float = config.TEST_SIGNIFICANCE) -> TestResult:
    """NEW: LR_cc = LR_pof + LR_ind, chi-squared with 2 df. Shown for reference only."""
    lr = kupiec(breach, p).statistic + christoffersen_independence(breach).statistic
    pv = float(1 - stats.chi2.cdf(lr, 2))
    return TestResult("Christoffersen conditional coverage", f"correct coverage ({p:g}) and independence",
                      float(lr), 2, pv, significance, pv > significance)
