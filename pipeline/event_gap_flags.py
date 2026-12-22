#!/usr/bin/env python3
r"""
event_gap_flags.py - mark events affected by data gaps / patched days (so results can be shown with and without them).

  python event_gap_flags.py --events data\typology_10y --det data\events_10y --gaps data\firms_raw\gap_days_action.csv ^
         --sensor VIIRS_FILLED_SP --out data\typology_10y_flagged

Adds columns:
  touches_true_gap   : [start-1, end+1] contains a day that could NOT be patched (no/too-small reference data)  -> real data hole
  touches_low_day    : window contains a day that was low in BOTH sensors (probably weather/few fires, not an outage)
  touches_filled_day : window contains a day patched from the reference sensor
  fill_share         : share of the event's detections that came from the reference sensor (needs fill_flag)
  n_gap_days         : number of true-gap days in the window
"""
import argparse, sys
from pathlib import Path
import numpy as np, pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--events", default="data/typology_10y")
ap.add_argument("--det", default="data/events_10y", help="folder with detections_with_event_<sensor>.parquet")
ap.add_argument("--gaps", default="data/firms_raw/gap_days_action.csv")
ap.add_argument("--sensor", default="VIIRS_FILLED_SP")
ap.add_argument("--out", default="data/typology_10y_flagged")
ap.add_argument("--treat-filled-as-gap", action="store_true", help="for the S-NPP-only variant: days that WOULD be patched are real holes")
a = ap.parse_args()
OUT = Path(a.out); OUT.mkdir(parents=True, exist_ok=True)

ev = pd.read_parquet(Path(a.events) / f"events_typed_{a.sensor}.parquet")
ev["start"], ev["end"] = pd.to_datetime(ev.start), pd.to_datetime(ev.end)
gp = Path(a.gaps)
if not gp.exists():
    sys.exit(f"Missing {gp}. Run fill_firms_gaps.py first.")
g = pd.read_csv(gp, parse_dates=["date"])
true_gap = set(g[g.action.isin(["unfilled_outside_ref_coverage", "unfilled_ref_too_small"])].date)
low_day = set(g[g.action == "kept_low_in_both_sensors"].date)
filled = set(g[g.action == "filled"].date)
if a.treat_filled_as_gap:
    true_gap |= filled; filled = set()
print(f"Gap table: filled {len(filled)} | true gaps {len(true_gap)} | low in both sensors {len(low_day)}")


def window(r):
    return pd.date_range(r.start - pd.Timedelta(days=1), r.end + pd.Timedelta(days=1), freq="D")


tg, ld, fd, ng = [], [], [], []
for r in ev.itertuples():
    w = set(window(r))
    n_true = len(w & true_gap)
    tg.append(n_true > 0); ng.append(n_true); ld.append(len(w & low_day) > 0); fd.append(len(w & filled) > 0)
ev["touches_true_gap"], ev["n_gap_days"], ev["touches_low_day"], ev["touches_filled_day"] = tg, ng, ld, fd

dp = Path(a.det) / f"detections_with_event_{a.sensor}.parquet"
if dp.exists():
    d = pd.read_parquet(dp)
    if "fill_flag" in d.columns:
        fs = d.groupby("event_id")["fill_flag"].mean().rename("fill_share")
        ev = ev.merge(fs, on="event_id", how="left"); ev["fill_share"] = ev["fill_share"].fillna(0.0)
    else:
        print("No fill_flag in detections (S-NPP-only variant): fill_share set to 0"); ev["fill_share"] = 0.0
else:
    print(f"WARNING {dp} not found: fill_share not computed"); ev["fill_share"] = np.nan

print(f"\nEvents: {len(ev)}")
for c in ["touches_true_gap", "touches_low_day", "touches_filled_day"]:
    print(f"  {c:20s}: {int(ev[c].sum()):5d} ({100 * ev[c].mean():.1f}%)")
print(f"  fill_share > 0      : {int((ev.fill_share > 0).sum()):5d} | mean fill_share = {ev.fill_share.mean():.4f}")
ev.to_parquet(OUT / f"events_typed_{a.sensor}.parquet"); ev.to_csv(OUT / f"events_typed_{a.sensor}.csv", index=False)
print(f"Saved -> {OUT}")
