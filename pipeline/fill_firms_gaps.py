#!/usr/bin/env python3
r"""
fill_firms_gaps.py - patch VIIRS S-NPP gap days (zero/low-count days) with NOAA-20 detections.

Each problem day of the primary sensor is replaced ENTIRELY by the reference sensor's detections for that day
(so a day never mixes two sensors). Every row keeps provenance: column `fill_flag` (True = from reference sensor).

  python check_firms_gaps.py --in data\firms_raw --source VIIRS_SNPP_SP --ref VIIRS_NOAA20_SP     # run first
  python fill_firms_gaps.py  --in data\firms_raw --source VIIRS_SNPP_SP --ref VIIRS_NOAA20_SP --out data\firms_raw
"""
import argparse, sys
from pathlib import Path
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/firms_raw")
ap.add_argument("--source", default="VIIRS_SNPP_SP")
ap.add_argument("--ref", default="VIIRS_NOAA20_SP")
ap.add_argument("--out", default="data/firms_raw")
ap.add_argument("--min-ref-frac", type=float, default=0.5, help="low day is patched if reference has >= frac * primary rolling median")
ap.add_argument("--ratio", type=float, default=3.0, help="low day is also patched if reference has >= ratio * primary count")
a = ap.parse_args()
IN, OUT = Path(a.inp), Path(a.out)


def hdr(t): print("\n" + "=" * 90 + f"\n{t}\n" + "=" * 90)


hdr("1) LOADING")
cov_f = IN / f"{a.source}_daily_coverage.csv"
for f in [cov_f, IN / f"{a.source}_all.csv", IN / f"{a.ref}_all.csv"]:
    if not f.exists(): sys.exit(f"Missing: {f}  (run download_firms.py and check_firms_gaps.py first)")
cov = pd.read_csv(cov_f, index_col=0, parse_dates=True)
cov.index.name = "date"
prim = pd.read_csv(IN / f"{a.source}_all.csv", parse_dates=["acq_date"])
ref = pd.read_csv(IN / f"{a.ref}_all.csv", parse_dates=["acq_date"])
print(f"{a.source}: {len(prim)} rows | {a.ref}: {len(ref)} rows | coverage days: {len(cov)}")
if list(prim.columns) != list(ref.columns):
    common = [c for c in prim.columns if c in ref.columns]
    print(f"WARNING column sets differ; using common columns: {common}")
    prim, ref = prim[common], ref[common]

hdr("2) DECIDING WHICH DAYS TO REPLACE")
prob = cov[cov["zero"] | cov["low"]].copy()
ref_cnt = ref.acq_date.dt.normalize().value_counts()
ref_first, ref_last = ref.acq_date.min().normalize(), ref.acq_date.max().normalize()
rows = []
for d, r in prob.iterrows():
    rc = int(ref_cnt.get(d, 0))
    pc = int(r["count"])
    med = r["rolling_median"] if pd.notna(r["rolling_median"]) else 0
    if d < ref_first or d > ref_last:
        act = "unfilled_outside_ref_coverage"
    elif rc < 50:
        act = "unfilled_ref_too_small"
    elif pc == 0 or rc >= a.min_ref_frac * med or rc >= a.ratio * pc:
        act = "filled"
    else:
        act = "kept_low_in_both_sensors"
    rows.append((d.date(), pc, rc, act))
tab = pd.DataFrame(rows, columns=["date", "primary_count", "ref_count", "action"])
tab.to_csv(OUT / "gap_days_action.csv", index=False)
print(f"Problem days: {len(tab)} (zero: {int(prob.zero.sum())}, low: {int(prob.low.sum())})")
print(tab.action.value_counts().to_string())
fd = set(pd.to_datetime(tab[tab.action == "filled"].date))
if (tab.action != "filled").any():
    print("\nNOT patched (flag events touching them; 'kept_low_in_both_sensors' = probably real low-detection days):")
    print(tab[tab.action != "filled"].to_string(index=False))

hdr("3) BUILDING THE PATCHED DATASET")
dnorm = prim.acq_date.dt.normalize()
removed = int(dnorm.isin(fd).sum())
keep = prim[~dnorm.isin(fd)].copy(); keep["fill_flag"] = False
add = ref[ref.acq_date.dt.normalize().isin(fd)].copy(); add["fill_flag"] = True
out = pd.concat([keep, add], ignore_index=True).sort_values(["acq_date", "acq_time"]).reset_index(drop=True)
print(f"Removed {removed} partial/empty-day rows of {a.source}; added {len(add)} rows from {a.ref}; total {len(out)}")
daily = out.groupby(out.acq_date.dt.normalize()).size().reindex(cov.index, fill_value=0)
print(f"Days still with zero detections after patch: {int((daily == 0).sum())} of {len(daily)}")
yr = out.groupby(out.acq_date.dt.year).agg(rows=("acq_date", "size"), filled_rows=("fill_flag", "sum"),
                                           days=("acq_date", "nunique"))
print(yr.to_string())
out.to_csv(OUT / "VIIRS_filled_all.csv", index=False)
try:
    out.to_parquet(OUT / "VIIRS_filled_all.parquet")
except Exception as e:
    print(f"(parquet not written: {type(e).__name__})")
print(f"\nSaved {OUT / 'VIIRS_filled_all.csv'} (+ .parquet), {OUT / 'gap_days_action.csv'}")
print("Use `fill_flag` to run every analysis with and without patched days (sensitivity).")
