#!/usr/bin/env python3
"""
Attach NASA POWER daily weather to fire events.
  python weather_join.py --events data\\events_year --sensor VIIRS_SNPP_SP --out data\\features_year --fig output_year
"""
import argparse, json, time
from pathlib import Path
import numpy as np, pandas as pd, requests
from scipy.stats import spearmanr
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ap = argparse.ArgumentParser()
ap.add_argument("--events", default="data/events_year")
ap.add_argument("--sensor", default="VIIRS_SNPP_SP")
ap.add_argument("--out", default="data/features_year")
ap.add_argument("--wx", default="data/weather")
ap.add_argument("--fig", default="output_year")
ap.add_argument("--start", default="20250901", help="starts earlier than fire period for antecedent rain")
ap.add_argument("--end", default="20260930")
a = ap.parse_args()
OUT, WX, FIG = Path(a.out), Path(a.wx), Path(a.fig)
for p in (OUT, WX, FIG): p.mkdir(parents=True, exist_ok=True)
PARAMS = ["T2M", "T2M_MAX", "RH2M", "WS10M", "WS10M_MAX", "WD10M", "PRECTOTCORR"]
URL = "https://power.larc.nasa.gov/api/temporal/daily/point"

def cell(lat, lon):
    return (np.floor(lat / 0.5) * 0.5 + 0.25, np.floor(lon / 0.5) * 0.5 + 0.25)

def key(clat, clon): return f"{clat:.2f}_{clon:.2f}"

def fetch(clat, clon):
    f = WX / f"{key(clat, clon)}.json"
    if f.exists():
        return json.loads(f.read_text())
    q = dict(parameters=",".join(PARAMS), community="AG", longitude=clon, latitude=clat,
             start=a.start, end=a.end, format="JSON", **{"time-standard": "UTC"})
    for i in range(5):
        try:
            r = requests.get(URL, params=q, timeout=120); r.raise_for_status()
            js = r.json(); f.write_text(json.dumps(js)); return js
        except requests.RequestException as e:
            if i == 4: print(f"\n  failed {key(clat, clon)}: {e}"); return None
            time.sleep(2 ** i)

def to_df(js):
    par = js["properties"]["parameter"]
    df = pd.DataFrame({k: pd.Series(v) for k, v in par.items()})
    df.index = pd.to_datetime(df.index, format="%Y%m%d")
    return df.replace(-999, np.nan)

ev = pd.read_parquet(Path(a.events) / f"events_{a.sensor}.parquet")
dl = pd.read_parquet(Path(a.events) / f"event_daily_{a.sensor}.parquet")
dl["date"] = pd.to_datetime(dl["date"])
for d in (ev, dl):
    c = d.apply(lambda r: cell(r["lat"], r["lon"]), axis=1)
    d["clat"], d["clon"] = [x[0] for x in c], [x[1] for x in c]
    d["cell"] = [key(x, y) for x, y in zip(d.clat, d.clon)]

cells = sorted(set(zip(ev.clat, ev.clon)) | set(zip(dl.clat, dl.clon)))
print(f"Grid cells to fetch: {len(cells)}")
wx = {}
for i, (la, lo) in enumerate(cells, 1):
    js = fetch(la, lo)
    if js: wx[key(la, lo)] = to_df(js)
    print(f"\r{i}/{len(cells)}", end="", flush=True)
print()
missing = [p for p in PARAMS if all(p not in w.columns for w in wx.values())]
if missing: print("WARNING parameters not returned:", missing)

long = pd.concat({k: v for k, v in wx.items()}, names=["cell", "date"]).reset_index()
daily = dl.merge(long, on=["cell", "date"], how="left")
daily.to_parquet(OUT / f"event_daily_weather_{a.sensor}.parquet")

rows = []
for _, e in ev.iterrows():
    w = wx.get(e["cell"])
    if w is None: continue
    s, t = pd.Timestamp(e["start"]), pd.Timestamp(e["end"])
    dur, pre7, pre30 = w.loc[s:t], w.loc[s - pd.Timedelta(days=7):s - pd.Timedelta(days=1)], \
        w.loc[s - pd.Timedelta(days=30):s - pd.Timedelta(days=1)]
    g = lambda col, d: d[col] if col in d.columns else pd.Series(dtype=float)
    rows.append(dict(event_id=e["event_id"],
        wind_mean=g("WS10M", dur).mean(), wind_max=g("WS10M_MAX", dur).max(),
        rh_mean=g("RH2M", dur).mean(), tmax_mean=g("T2M_MAX", dur).mean(),
        wind_dir_start=g("WD10M", dur).iloc[0] if len(g("WD10M", dur)) else np.nan,
        precip_7d_before=g("PRECTOTCORR", pre7).sum(), precip_30d_before=g("PRECTOTCORR", pre30).sum()))
feat = ev.merge(pd.DataFrame(rows), on="event_id", how="left")
feat.to_parquet(OUT / f"event_features_{a.sensor}.parquet"); feat.to_csv(OUT / f"event_features_{a.sensor}.csv", index=False)
print("\nWeather coverage:", feat.wind_mean.notna().mean().round(3))
print(feat[["wind_mean", "rh_mean", "tmax_mean", "precip_30d_before"]].describe().round(2).to_string())

print("\nExploratory Spearman (event-level; confounded by season/region, not causal):")
feat["log_frp"], feat["log_area"] = np.log10(feat.frp_sum + 1), np.log10(feat.area_km2 + 0.1)
for x in ["wind_mean", "rh_mean", "tmax_mean", "precip_30d_before"]:
    for y in ["log_frp", "log_area", "duration_days"]:
        m = feat[[x, y]].dropna()
        if len(m) > 10:
            r, p = spearmanr(m[x], m[y]); print(f"  {x:>18} vs {y:<13} rho={r:+.2f} p={p:.3f} n={len(m)}")

fig, ax = plt.subplots(1, 3, figsize=(17, 5))
for axi, (x, c) in zip(ax, [("wind_mean", "#ff7a45"), ("rh_mean", "#5cc8ff"), ("precip_30d_before", "#7dffb0")]):
    axi.scatter(feat[x], feat.log_frp, s=8, alpha=.5, c=c); axi.set_xlabel(x); axi.set_ylabel("log10 total FRP")
plt.tight_layout(); plt.savefig(FIG / "weather_vs_events.png", dpi=130)
print(f"\nSaved -> {OUT}\\ and {FIG}\\weather_vs_events.png")