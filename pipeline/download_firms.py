#!/usr/bin/env python3
r"""
download_firms.py - resumable multi-year download of NASA FIRMS active-fire detections for Iran.

  python download_firms.py --start 2016-10-01 --end 2026-09-30 --sources VIIRS_SNPP_SP --out data\firms_raw
  python download_firms.py --sources VIIRS_SNPP_SP,VIIRS_NOAA20_SP,MODIS_SP        # cross-sensor check

MAP_KEY: free at https://firms.modaps.eosdis.nasa.gov/api/map_key/  (env FIRMS_MAP_KEY or prompted, never printed).
Notes: area API allows DAY_RANGE 1..5 per request; limit 5000 transactions / 10 min (script throttles + backs off).
"""
import argparse, getpass, io, json, os, sys, time
from datetime import date, datetime, timedelta
from pathlib import Path
import pandas as pd
import requests

BASE = "https://firms.modaps.eosdis.nasa.gov"
ap = argparse.ArgumentParser()
ap.add_argument("--start", default="2016-10-01")
ap.add_argument("--end", default="2026-09-30")
ap.add_argument("--sources", default="VIIRS_SNPP_SP", help="comma list, e.g. VIIRS_SNPP_SP,VIIRS_NOAA20_SP,MODIS_SP")
ap.add_argument("--bbox", default="44.0,25.0,63.5,40.0", help="W,S,E,N")
ap.add_argument("--out", default="data/firms_raw")
ap.add_argument("--day-range", type=int, default=5, help="days per request (max 5)")
ap.add_argument("--min-interval", type=float, default=1.0, help="seconds between requests")
ap.add_argument("--no-clip", action="store_true", help="do not clip end date to server availability")
a = ap.parse_args()
if not 1 <= a.day_range <= 5:
    sys.exit("--day-range must be 1..5")

OUT = Path(a.out)
OUT.mkdir(parents=True, exist_ok=True)
start = datetime.strptime(a.start, "%Y-%m-%d").date()
end = datetime.strptime(a.end, "%Y-%m-%d").date()
if end < start:
    sys.exit("end < start")
sources = [s.strip() for s in a.sources.split(",") if s.strip()]
KEY = os.environ.get("FIRMS_MAP_KEY") or getpass.getpass("FIRMS MAP_KEY (hidden): ")
S = requests.Session()
last_req = [0.0]


def hdr(t):
    print("\n" + "=" * 90 + f"\n{t}\n" + "=" * 90)


def throttle():
    d = time.time() - last_req[0]
    if d < a.min_interval:
        time.sleep(a.min_interval - d)
    last_req[0] = time.time()


def tx_status():
    try:
        r = S.get(f"{BASE}/mapserver/mapkey_status/?MAP_KEY={KEY}", timeout=30)
        j = r.json()
        return int(j["current_transactions"]), int(j["transaction_limit"])
    except Exception:
        return None


def get_text(url, tries=8):
    for i in range(tries):
        throttle()
        try:
            r = S.get(url, timeout=(30, 180))
            txt = r.text
            if r.status_code == 200 and txt.lstrip().lower().startswith("latitude"):
                return txt
            low = txt.lower()
            if r.status_code == 429 or "limit" in low or "exceed" in low:
                print("\n  rate limit reached; waiting 10 minutes ...")
                time.sleep(610)
            elif r.status_code in (401, 403) or "invalid" in low and "key" in low:
                sys.exit(f"\nMAP_KEY rejected (HTTP {r.status_code}): {txt[:200]}")
            else:
                w = min(120, 3 * 2 ** i)
                print(f"\n  HTTP {r.status_code} / unexpected body ({txt[:80]!r}); retry {i + 1}/{tries} in {w}s")
                time.sleep(w)
        except requests.RequestException as e:
            w = min(120, 3 * 2 ** i)
            print(f"\n  network error ({type(e).__name__}); retry {i + 1}/{tries} in {w}s")
            time.sleep(w)
    sys.exit("Too many failures. Re-run the same command: finished chunks are kept and skipped.")


# ---------------- availability
hdr("1) SERVER AVAILABILITY")
avail = {}
try:
    r = S.get(f"{BASE}/api/data_availability/csv/{KEY}/ALL", timeout=60)
    av = pd.read_csv(io.StringIO(r.text))
    av.columns = [c.strip().lower() for c in av.columns]
    for row in av.itertuples():
        avail[str(row.data_id)] = (str(row.min_date), str(row.max_date))
    print(av.to_string(index=False))
except Exception as e:
    print(f"Availability check failed ({type(e).__name__}); continuing without clipping.")
st = tx_status()
print(f"Transactions used / limit: {st if st else 'unknown'}")

plans = {}
for src in sources:
    s0, e0 = start, end
    if src in avail:
        amin, amax = [datetime.strptime(x, "%Y-%m-%d").date() for x in avail[src]]
        if s0 < amin:
            print(f"[{src}] start {s0} < archive start {amin} -> using {amin}")
            s0 = amin
        if e0 > amax and not a.no_clip:
            print(f"[{src}] end {e0} > latest SP date {amax} -> clipped to {amax} (gap {(e0 - amax).days} days); "
                  f"fill the gap later with NRT or --no-clip")
            e0 = amax
    else:
        print(f"[{src}] not listed in availability table; proceeding with requested range.")
    plans[src] = (s0, e0)
    n = (e0 - s0).days + 1
    print(f"[{src}] range {s0} .. {e0} = {n} days = {-(-n // a.day_range)} requests")

# ---------------- download
hdr("2) DOWNLOAD (resumable, one file per chunk)")
mismatch = 0
for src, (s0, e0) in plans.items():
    cdir = OUT / src / "chunks"
    cdir.mkdir(parents=True, exist_ok=True)
    d = s0
    total = -(-((e0 - s0).days + 1) // a.day_range)
    k = done = skipped = 0
    t0 = time.time()
    while d <= e0:
        k += 1
        n = min(a.day_range, (e0 - d).days + 1)
        f = cdir / f"{d.isoformat()}_{n}.csv"
        if f.exists() and f.stat().st_size > 20:
            skipped += 1
        else:
            url = f"{BASE}/api/area/csv/{KEY}/{src}/{a.bbox}/{n}/{d.isoformat()}"
            txt = get_text(url)
            f.write_text(txt, encoding="utf-8")
            done += 1
            if done % 25 == 0:
                st = tx_status()
                if st and st[0] > st[1] - 400:
                    print(f"\n  near quota ({st[0]}/{st[1]}); pausing 10 min")
                    time.sleep(610)
        el = time.time() - t0
        print(f"\r[{src}] chunk {k}/{total} | {d} | downloaded {done} | cached {skipped} | {int(el // 60)}m{int(el % 60):02d}s   ",
              end="", flush=True)
        d += timedelta(days=n)
    print()

# ---------------- merge + QA
hdr("3) MERGE AND QUALITY REPORT")
for src, (s0, e0) in plans.items():
    parts = []
    for f in sorted((OUT / src / "chunks").glob("*.csv")):
        try:
            df = pd.read_csv(f)
        except pd.errors.EmptyDataError:
            continue
        if len(df):
            df["_chunk"] = f.stem.split("_")[0]
            parts.append(df)
    if not parts:
        print(f"[{src}] no detections returned"); continue
    df = pd.concat(parts, ignore_index=True)
    df["acq_date"] = pd.to_datetime(df["acq_date"])
    before = len(df)
    keys = [c for c in ["latitude", "longitude", "acq_date", "acq_time", "satellite"] if c in df.columns]
    df = df.drop_duplicates(subset=keys)
    off = df[(df.acq_date.dt.date < s0) | (df.acq_date.dt.date > e0)]
    print(f"\n[{src}] rows {before} -> {len(df)} after dedup | outside requested range: {len(off)}")
    df = df[(df.acq_date.dt.date >= s0) & (df.acq_date.dt.date <= e0)].sort_values(["acq_date", "acq_time"])
    df["year"] = df.acq_date.dt.year
    for y, g in df.groupby("year"):
        g.drop(columns=["_chunk", "year"]).to_csv(OUT / f"{src}_{y}.csv", index=False)
    yr = df.groupby("year").agg(rows=("acq_date", "size"), days_with_fire=("acq_date", "nunique"),
                                first=("acq_date", "min"), last=("acq_date", "max"))
    print(yr.to_string())
    exp_days = (e0 - s0).days + 1
    print(f"Days with at least one detection: {df.acq_date.nunique()} of {exp_days} requested")
    if "confidence" in df.columns:
        print("Confidence values:", df["confidence"].astype(str).value_counts().head(6).to_dict())
    if "daynight" in df.columns:
        print("Day/Night:", df["daynight"].value_counts().to_dict())
    miss = [c for c in ["latitude", "longitude", "frp", "acq_date", "acq_time", "daynight"] if c not in df.columns]
    print("Missing standard columns:", miss if miss else "none")
    df.drop(columns=["_chunk", "year"]).to_csv(OUT / f"{src}_all.csv", index=False)
    try:
        df.drop(columns=["_chunk", "year"]).to_parquet(OUT / f"{src}_all.parquet")
    except Exception as e:
        print(f"(parquet not written: {type(e).__name__})")
    print(f"Saved: {OUT}\\{src}_<year>.csv, {src}_all.csv/.parquet")
print("\nDONE. Detections are the raw rectangle (bbox) -> clip to Iran's border polygon before building events.")
