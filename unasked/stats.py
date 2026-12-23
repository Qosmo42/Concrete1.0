"""Stratified (Mantel-Haenszel) pooling of 2x2 tables across trials, plus BH-FDR."""
import math
import numpy as np


def norm_sf(z):
    return 0.5 * math.erfc(z / math.sqrt(2))


def mh(tables):
    """tables: iterable of (a, n1, c, n0) = drug affected, drug at risk, control affected, control at risk.
    Returns dict with MH risk ratio, 95% CI (Greenland-Robins), MH chi-square two-sided p, O-E sign."""
    R = S = P = 0.0
    OE = V = 0.0
    ea = ec = na = nc = 0
    k = 0
    for a, n1, c, n0 in tables:
        N = n1 + n0
        if n1 <= 0 or n0 <= 0 or N < 2:
            continue
        a = min(a, n1); c = min(c, n0)
        m1 = a + c
        if m1 == 0:
            continue
        k += 1
        R += a * n0 / N
        S += c * n1 / N
        P += (n1 * n0 * m1 - a * c * N) / N ** 2
        E = n1 * m1 / N
        OE += a - E
        V += n1 * n0 * m1 * (N - m1) / (N ** 2 * (N - 1))
        ea += a; ec += c; na += n1; nc += n0
    out = {"k": k, "a": ea, "c": ec, "n1": na, "n0": nc}
    if k == 0:
        out.update(rr=None, lo=None, hi=None, p=1.0, z=0.0)
        return out
    z = OE / math.sqrt(V) if V > 0 else 0.0
    out["z"] = z
    out["p"] = 2 * norm_sf(abs(z)) if V > 0 else 1.0
    if R > 0 and S > 0:
        rr = R / S
        se = math.sqrt(max(P, 1e-12) / (R * S))
        out.update(rr=rr, lo=rr * math.exp(-1.96 * se), hi=rr * math.exp(1.96 * se))
    else:
        out.update(rr=(R + 0.5) / (S + 0.5), lo=None, hi=None)
    return out


def bh(pvals):
    p = np.asarray(pvals, float)
    n = len(p)
    if n == 0:
        return p
    order = np.argsort(p)
    ranked = p[order] * n / (np.arange(n) + 1)
    q = np.minimum.accumulate(ranked[::-1])[::-1]
    out = np.empty(n)
    out[order] = np.minimum(q, 1)
    return out
