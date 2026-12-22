#!/usr/bin/env python3
r"""
prepare_10y_input.py - stage the downloaded 10-year FIRMS data in the layout clean_fires.py expects
(<out>/<name>/iran_all.csv) and verify the columns the pipeline needs.

  python prepare_10y_input.py --in data\firms_raw --out data\firms_10y --variant filled      # gap-patched (primary)
  python prepare_10y_input.py --in data\firms_raw --out data\firms_10y --variant snpp        # S-NPP only (sensitivity)
"""
import argparse, shutil, sys
from pathlib import Path
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/firms_raw")
ap.add_argument("--out", default="data/firms_10y")
ap.add_argument("--variant", choices=["filled", "snpp"], default="filled")
a = ap.parse_args()

src = Path(a.inp) / ("VIIRS_filled_all.csv" if a.variant == "filled" else "VIIRS_SNPP_SP_all.csv")
name = "VIIRS_FILLED_SP" if a.variant == "filled" else "VIIRS_SNPP_SP"
dst = Path(a.out) / name / "iran_all.csv"
if not src.exists():
    sys.exit(f"Missing {src}. Run download_firms.py (+ fill_firms_gaps.py for the filled variant) first.")
head = pd.read_csv(src, nrows=5)
need = ["latitude", "longitude", "acq_date", "acq_time", "frp", "daynight", "confidence", "type"]
miss = [c for c in need if c not in head.columns]
print(f"Source: {src}\nColumns: {list(head.columns)}")
if miss:
    sys.exit(f"\nMISSING REQUIRED COLUMNS: {miss}\nclean_fires.py needs them. If only 'type' is missing, tell me the column list above and I will adapt clean_fires.")
d = pd.read_csv(src, usecols=["acq_date"] + (["fill_flag"] if "fill_flag" in head.columns else []))
d["year"] = pd.to_datetime(d.acq_date).dt.year
print(f"\nRows: {len(d):,} | date range: {d.acq_date.min()} .. {d.acq_date.max()}")
print(d.groupby("year").size().to_string())
if "fill_flag" in d.columns:
    print(f"Rows from reference sensor (fill_flag=True): {int(d.fill_flag.sum()):,}")
dst.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(src, dst)
print(f"\nStaged -> {dst}  (sensor name for the next scripts: {name})")
