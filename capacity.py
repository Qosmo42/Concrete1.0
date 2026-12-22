"""Paired charging windows. Rows contain seconds, SOC percent, amperes."""
from math import isfinite
from bisect import bisect_left


def curve(rows):
    if len(rows) < 2:
        raise ValueError("Need at least two samples")
    soc, ah = [], [0.0]
    for i, (t, s, amps) in enumerate(rows):
        if not all(map(isfinite, (t, s, amps))) or not 0 <= s <= 100:
            raise ValueError("Invalid reading")
        if i:
            dt = t - rows[i-1][0]
            if dt <= 0 or s <= soc[-1]:
                raise ValueError("Time and SOC must strictly increase")
            ah.append(ah[-1] + abs(amps) * dt / 3600)
        soc.append(s)
    return soc, ah


def interpolate(x, y, s):
    i = bisect_left(x, s)
    if x[i] == s:
        return y[i]
    w = (s - x[i-1]) / (x[i] - x[i-1])
    return y[i-1] + w * (y[i] - y[i-1])


def compare(early, late):
    a, b = curve(early), curve(late)
    lo, hi = max(a[0][0], b[0][0]), min(a[0][-1], b[0][-1])
    if hi - lo <= 15:
        raise ValueError("Require more than 15 percentage points of overlap")
    qa, qb = [interpolate(x, y, hi) - interpolate(x, y, lo) for x, y in (a, b)]
    if min(qa, qb) <= 0:
        raise ValueError("No measurable charge")
    return lo, hi, qa, qb, qb / qa


if __name__ == "__main__":
    before = [(0, 20, 20), (1800, 40, 20), (3600, 60, 20)]
    after = [(0, 30, 20), (1620, 50, 20), (3240, 70, 20)]
    lo, hi, qa, qb, ratio = compare(before, after)
    print(f"SOC {lo}–{hi}% | {qa:.2f} → {qb:.2f} Ah | relative retention {ratio:.1%}")
