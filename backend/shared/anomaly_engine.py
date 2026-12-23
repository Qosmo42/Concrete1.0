"""Historical comparisons use only bins stored by the previous successful run."""

import numpy as np
import pandas as pd
from hashlib import sha256


def proportions(values, cuts):
    counts = np.histogram(values, [-np.inf, *cuts, np.inf])[0] + 0.5
    return counts / counts.sum()


def psi(values, base):
    actual = proportions(values, base["cuts"])
    ref = np.asarray(base["shares"])
    return float(np.sum((actual - ref) * np.log(actual / ref)))


def detect(df, prof, prior=None, collect=None):
    events = []
    before = (prior or {}).get("columns", {})

    def add(method, k, threshold, explain, positions=None, count=0, value=None):
        if positions is not None:
            positions = np.flatnonzero(positions) + 1
            count = len(positions)
            if collect is not None:
                collect.update(positions.tolist())
        if count:
            events.append(
                dict(
                    label="Potential Anomaly",
                    method=method,
                    column=k,
                    severity="high" if method in ("PSI", "Row count") else "medium",
                    threshold=threshold,
                    affected_count=int(count),
                    samples=[] if positions is None else positions[:8].tolist(),
                    explanation=explain,
                    value=value,
                )
            )

    if prior and prior["rows"] and (delta := abs(len(df) - prior["rows"]) / prior["rows"]) > 0.2:
        add(
            "Row count",
            "All",
            0.2,
            "Row count changed by more than 20% relative to the last validation.",
            count=abs(len(df) - prior["rows"]),
            value=delta,
        )
    for k, s in df.items():
        col = prof["columns"][k]
        old = before.get(k, {})
        if old and col["null_pct"] - old["null_pct"] > 5:
            add(
                "Null spike",
                k,
                5,
                "Missing values increased by more than five percentage points.",
                s.isna(),
            )
        if old.get("categories"):
            add(
                "Unseen category",
                k,
                0,
                "Value was absent from the previous category set.",
                s.map(
                    lambda v: v is not None
                    and sha256(str(v).encode()).hexdigest() not in old["categories"]
                ),
            )
        if "mean" not in col:
            continue
        raw = pd.to_numeric(s, errors="coerce").to_numpy(dtype=float)
        valid = raw[np.isfinite(raw)]
        if len(valid) < 8:
            continue
        q1, median, q3 = col["q1"], col["median"], col["q3"]
        spread = q3 - q1
        add(
            "IQR",
            k,
            1.5,
            "Outside the 1.5 × interquartile fences.",
            (raw < q1 - 1.5 * spread) | (raw > q3 + 1.5 * spread),
        )
        if col["std"] > 0:
            add(
                "Z-score",
                k,
                3,
                "More than three population standard deviations from the mean.",
                np.abs(raw - col["mean"]) > 3 * col["std"],
            )
        mad = np.median(np.abs(valid - median))
        if mad > 0:
            add(
                "Modified Z-score",
                k,
                3.5,
                "Absolute median-based score exceeds 3.5.",
                0.67448975 * np.abs(raw - median) > 3.5 * mad,
            )
        cuts = np.unique(np.quantile(valid, np.arange(1, 10) / 10)).tolist()
        if len(cuts) == 1:
            cuts = [cuts[0], float(np.nextafter(cuts[0], np.inf))]
        col.update(cuts=cuts, shares=proportions(valid, cuts).tolist())
        if "cuts" in old and (v := psi(valid, old)) > 0.2:
            add(
                "PSI",
                k,
                0.2,
                "Distribution changed against fixed historical bins.",
                count=len(valid),
                value=v,
            )
    return events
