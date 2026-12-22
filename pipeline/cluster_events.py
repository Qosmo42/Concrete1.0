#!/usr/bin/env python3
"""
Spatio-temporal clustering of cleaned FIRMS detections into fire events.
  python cluster_events.py --sensor VIIRS_SNPP_SP --in data\\processed_year --out data\\events_year --fig output_year
"""
import argparse
from pathlib import Path
import numpy as np, pandas as pd
from sklearn.cluster import DBSCAN
from scipy.spatial import ConvexHull
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ap = argparse.ArgumentParser()
ap.add_argument("--sensor", default="VIIRS_SNPP_SP")
ap.add_argument("--in", dest="inp", default="data/processed_year")
ap.add_argument("--out", default="data/events_year")
ap.add_argument("--fig", default="output_year")
ap.add_argument("--eps-km", type=float, default=1.5)
ap.add_argument("--eps-days", type=float, default=2.0)
ap.add_argument("--min-samples", type=int, default=3)
ap.add_argument("--min-pixels", type=int, default=5, help="min detections to keep an event")
a = ap.parse_args()
OUT, FIG = Path(a.out), Path(a.fig)
OUT.mkdir(parents=True, exist_ok=True); FIG.mkdir(parents=True, exist_ok=True)
PIX_KM2 = 0.375 * 0.375

df = pd.read_parquet(Path(a.inp) / f"fires_clean_{a.sensor}.parquet").reset_index(drop=True)
df["date"] = pd.to_datetime(df["date"])
lat0 = df.latitude.mean()
df["x_km"] = (df.longitude - df.longitude.mean()) * 111.32 * np.cos(np.radians(lat0))
df["y_km"] = (df.latitude - lat0) * 110.57
df["t_day"] = (df.date - df.date.min()).dt.days.astype(float)
scale = a.eps_km / a.eps_days
X = np.c_[df.x_km, df.y_km, df.t_day * scale]
lab = DBSCAN(eps=a.eps_km, min_samples=a.min_samples, algorithm="ball_tree").fit_predict(X)
df["cluster"] = lab
noise = (lab == -1).mean()
print(f"Detections: {len(df):,} | noise (isolated): {noise*100:.1f}% | clusters: {len(set(lab)) - (1 if -1 in lab else 0):,}")

d = df[df.cluster >= 0]
cnt = d.groupby("cluster").size()
keep = cnt[cnt >= a.min_pixels].index
d = d[d.cluster.isin(keep)].copy()
ids = {c: i + 1 for i, c in enumerate(sorted(keep))}
d["event_id"] = d.cluster.map(ids)

def hull_km2(g):
    pts = np.c_[g.x_km, g.y_km]
    if len(pts) < 3: return len(pts) * PIX_KM2
    try: return max(ConvexHull(pts).volume, len(g.drop_duplicates(["latitude", "longitude"])) * PIX_KM2)
    except Exception: return len(g) * PIX_KM2

def agg(g):
    peak = g.groupby("date").frp.sum()
    return pd.Series(dict(
        start=g.date.min(), end=g.date.max(), duration_days=(g.date.max() - g.date.min()).days + 1,
        active_days=g.date.nunique(), n_detections=len(g),
        n_pixels=g.drop_duplicates(["latitude", "longitude"]).shape[0],
        area_km2=hull_km2(g), frp_sum=g.frp.sum(), frp_max=g.frp.max(), frp_mean=g.frp.mean(),
        peak_date=peak.idxmax(), lat=g.latitude.mean(), lon=g.longitude.mean(),
        province=g.province.mode().iat[0], night_share=(g.daynight == "N").mean()))

ev = d.groupby("event_id").apply(agg, include_groups=False).reset_index()
daily = (d.groupby(["event_id", "date"])
         .agg(n_det=("frp", "size"), frp_sum=("frp", "sum"), lat=("latitude", "mean"), lon=("longitude", "mean"))
         .reset_index())
ev.to_parquet(OUT / f"events_{a.sensor}.parquet"); ev.to_csv(OUT / f"events_{a.sensor}.csv", index=False)
daily.to_parquet(OUT / f"event_daily_{a.sensor}.parquet")
d.to_parquet(OUT / f"detections_with_event_{a.sensor}.parquet")

print(f"Events kept (>= {a.min_pixels} detections): {len(ev):,}")
print(ev[["duration_days", "n_pixels", "area_km2", "frp_sum"]].describe().round(2).to_string())
print("\nTop 15 events by total FRP:")
print(ev.sort_values("frp_sum", ascending=False).head(15)[
    ["event_id", "province", "start", "end", "duration_days", "n_pixels", "area_km2", "frp_sum", "lat", "lon"]
].round(2).to_string(index=False))
print("\nEvents per province (top 10):"); print(ev.province.value_counts().head(10).to_string())

fig, ax = plt.subplots(2, 2, figsize=(16, 11))
sc = ax[0, 0].scatter(ev.lon, ev.lat, s=np.clip(ev.area_km2, 2, 400) / 2, c=np.log10(ev.frp_sum + 1),
                      cmap="inferno", alpha=.7)
plt.colorbar(sc, ax=ax[0, 0], label="log10 total FRP"); ax[0, 0].set_title("Fire events (size = area, color = FRP)")
ax[0, 1].hist(ev.duration_days, bins=40, color="#ff7a45"); ax[0, 1].set_yscale("log"); ax[0, 1].set_title("Event duration (days)")
ax[1, 0].hist(np.log10(ev.area_km2 + 0.1), bins=40, color="#5cc8ff"); ax[1, 0].set_title("log10 event area (km²)")
m = ev.groupby(ev.start.dt.to_period("M")).size()
ax[1, 1].bar(m.index.astype(str), m.values, color="#ffb070"); ax[1, 1].set_title("Events starting per month")
plt.setp(ax[1, 1].get_xticklabels(), rotation=45)
plt.tight_layout(); plt.savefig(FIG / "events_overview.png", dpi=130)
print(f"\nSaved -> {OUT}\\ and {FIG}\\events_overview.png")