#!/usr/bin/env python3
r"""
check_firms_gaps.py - find days with no/low detections in the downloaded FIRMS archive (before building events).

  python check_firms_gaps.py --in data\firms_raw --source VIIRS_SNPP_SP --ref VIIRS_NOAA20_SP --out data\firms_raw
"""
import argparse, sys
from pathlib import Path
import numpy as np
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/firms_raw")
ap.add_argument("--source", default="VIIRS_SNPP_SP")
ap.add_argument("--ref", default="VIIRS_NOAA20_SP", help="optional reference sensor to tell sensor outages from download problems")
ap.add_argument("--out", default="data/firms_raw")
ap.add_argument("--low-frac", type=float, default=0.25, help="day is 'low' if count < frac * rolling 61-day median")
a = ap.parse_args()
IN, OUT = Path(a.inp), Path(a.out)


def hdr(t): print("\n" + "=" * 90 + f"\n{t}\n" + "=" * 90)


def daily(src):
    f = IN / f"{src}_all.csv"
    if not f.exists(): return None
    d = pd.read_csv(f, usecols=["acq_date"], parse_dates=["acq_date"])
    return d.acq_date.dt.normalize().value_counts().sort_index()


hdr(f"DAILY COVERAGE: {a.source}")
c = daily(a.source)
if c is None: sys.exit(f"Not found: {IN / (a.source + '_all.csv')}")
idx = pd.date_range(c.index.min(), c.index.max(), freq="D")
c = c.reindex(idx, fill_value=0)
med = c.rolling(61, center=True, min_periods=15).median()
rep = pd.DataFrame({"count": c, "rolling_median": med})
rep["zero"] = rep["count"] == 0
rep["low"] = (rep["count"] < a.low_frac * rep["rolling_median"]) & ~rep["zero"]
print(f"Days {idx[0].date()} .. {idx[-1].date()} = {len(idx)} | median per day = {c.median():.0f} | min = {c.min()} | max = {c.max()}")
print(f"Zero-detection days: {int(rep.zero.sum())} | low-count days (< {a.low_frac:.0%} of 61-day median): {int(rep.low.sum())}")
bad = rep[rep.zero | rep.low].copy()

if len(bad):
    bad["run"] = (bad.index.to_series().diff().dt.days != 1).cumsum()
    runs = bad.groupby("run").apply(lambda g: pd.Series({
        "start": g.index.min().date(), "end": g.index.max().date(), "days": len(g),
        "zero_days": int(g.zero.sum()), "min_count": int(g["count"].min())}), include_groups=False)
    print("\nGap runs (consecutive problem days):")
    print(runs.to_string(index=False))
    print("\nProblem days per year:")
    print(bad.groupby(bad.index.year).size().to_string())
else:
    print("No gaps found.")

ref = daily(a.ref) if a.ref else None
if ref is not None and len(bad):
    ref = ref.reindex(idx, fill_value=0)
    bad["ref_count"] = ref.reindex(bad.index).values
    first_ref = ref[ref > 0].index.min()
    chk = bad[bad.index >= first_ref].copy()
    def cat(r):
        if r.ref_count == 0: return "empty in reference too (check download/server)"
        if r.rolling_median > 0 and r.ref_count >= 0.5 * r.rolling_median: return "normal in reference => primary sensor outage"
        return "also low in reference => likely weather/clouds/few fires, NOT an outage"
    chk["category"] = chk.apply(cat, axis=1)
    chk["primary_type"] = np.where(chk.zero, "zero", "low")
    print(f"\nComparison with {a.ref} (days inside its coverage: {len(chk)}):")
    print(pd.crosstab(chk.category, chk.primary_type, margins=True).to_string())
    print("Only the 'normal in reference' days are true gaps of the primary sensor; patch those. "
          "Days low in BOTH sensors are real low-detection days (do not patch; just flag).")
    chk.to_csv(OUT / f"{a.source}_gap_classification.csv")
elif len(bad):
    print(f"\nReference file {a.ref}_all.csv not found: download it for the problem period to classify gaps, e.g.\n"
          f"  python download_firms.py --sources {a.ref} --start {bad.index.min().date()} --end {bad.index.max().date()} --out {a.inp}")

rep.to_csv(OUT / f"{a.source}_daily_coverage.csv")
print(f"\nSaved {OUT / (a.source + '_daily_coverage.csv')}")
print("\nImplication: events spanning a gap day can be split or shortened (duration/recurrence biased low). "
      "Flag events whose [start-1, end+1] window touches a gap day and report results with and without them.")
