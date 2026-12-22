#!/usr/bin/env python3
"""
Unsupervised typology + recurrence flags for fire events.
  python event_typology.py --in data\\features_year --sensor VIIRS_SNPP_SP --out data\\typology_year --fig output_year
"""
import argparse
from pathlib import Path
import numpy as np, pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.neighbors import BallTree
from sklearn.preprocessing import StandardScaler
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/features_year")
ap.add_argument("--sensor", default="VIIRS_SNPP_SP")
ap.add_argument("--out", default="data/typology_year")
ap.add_argument("--fig", default="output_year")
ap.add_argument("--recur-km", type=float, default=3.0)
ap.add_argument("--recur-gap-days", type=int, default=30)
ap.add_argument("--kmin", type=int, default=3)
ap.add_argument("--kmax", type=int, default=7)
ap.add_argument("--recur-scope", choices=["all", "fy"], default="all",
                help="all = count neighbours over the whole period (old); fy = only inside the same Oct-Sep fire-year")
a = ap.parse_args()
OUT, FIG = Path(a.out), Path(a.fig)
OUT.mkdir(parents=True, exist_ok=True); FIG.mkdir(parents=True, exist_ok=True)

ev = pd.read_parquet(Path(a.inp) / f"event_features_{a.sensor}.parquet").reset_index(drop=True)
ev["start"], ev["end"] = pd.to_datetime(ev.start), pd.to_datetime(ev.end)

xy = np.radians(ev[["lat", "lon"]].values)
tree = BallTree(xy, metric="haversine")
nbrs = tree.query_radius(xy, r=a.recur_km / 6371.0)
ev["fy"] = (ev.start + pd.Timedelta(days=92)).dt.year
fy_arr = ev.fy.values
rec, yrs = [], []
for i, idx in enumerate(nbrs):
    gaps = np.abs((ev.start.values[idx] - ev.start.values[i]) / np.timedelta64(1, "D"))
    ok = gaps > a.recur_gap_days
    if a.recur_scope == "fy":
        ok = ok & (fy_arr[idx] == fy_arr[i])
    rec.append(int(ok.sum()))
    yrs.append(int(len(set(fy_arr[idx]))))
ev["recurrence"] = rec
ev["years_active"] = yrs
print(f"recurrence scope = {a.recur_scope} | median recurrence = {np.median(rec):.1f} | events with recurrence>=2: {int((np.array(rec) >= 2).sum())} | "
      f"median years_active within {a.recur_km} km = {np.median(yrs):.0f}")

ev["frp_per_pixel"] = ev.frp_sum / ev.n_pixels
ev["log_area"] = np.log10(ev.area_km2 + 0.1)
ev["log_frp"] = np.log10(ev.frp_sum + 1)
ev["log_dur"] = np.log10(ev.duration_days)
ev["log_fpp"] = np.log10(ev.frp_per_pixel + 1)
F = ["log_area", "log_frp", "log_dur", "log_fpp", "night_share", "recurrence"]
Z = StandardScaler().fit_transform(ev[F].assign(recurrence=np.log1p(ev.recurrence)))

best, scores = None, {}
for k in range(a.kmin, a.kmax + 1):
    km = KMeans(n_clusters=k, n_init=20, random_state=0).fit(Z)
    scores[k] = silhouette_score(Z, km.labels_)
    if best is None or scores[k] > scores[best[0]]: best = (k, km)
print("Silhouette by k:", {k: round(v, 3) for k, v in scores.items()})
k, km = best
ev["type_id"] = km.labels_
print(f"Chosen k = {k}")

p75 = ev.frp_per_pixel.quantile(.75)
ev["recurrent_site"] = ev.recurrence >= 2
ev["suspect_site_flag"] = ev.recurrent_site & (ev.duration_days <= 2) & (ev.frp_per_pixel >= p75)
ev["month"] = ev.start.dt.month

prof = ev.groupby("type_id").agg(
    n=("event_id", "size"), area_km2=("area_km2", "median"), frp_sum=("frp_sum", "median"),
    duration=("duration_days", "median"), frp_per_pixel=("frp_per_pixel", "median"),
    night_share=("night_share", "mean"), recurrence=("recurrence", "median"),
    suspect_share=("suspect_site_flag", "mean"), years_active=("years_active", "median"),
    top_province=("province", lambda s: s.value_counts().index[0]),
    top_province_share=("province", lambda s: s.value_counts(normalize=True).iloc[0]),
    peak_month=("month", lambda s: s.value_counts().index[0]))
print("\nType profiles:"); print(prof.round(2).to_string())
print("\nFlags: recurrent_site =", int(ev.recurrent_site.sum()), "| suspect_site_flag =", int(ev.suspect_site_flag.sum()))
print("\nProvince x type (top 8 provinces):")
top8 = ev.province.value_counts().head(8).index
print(pd.crosstab(ev[ev.province.isin(top8)].province, ev.type_id).to_string())

ev.to_parquet(OUT / f"events_typed_{a.sensor}.parquet"); ev.to_csv(OUT / f"events_typed_{a.sensor}.csv", index=False)
prof.to_csv(OUT / f"type_profiles_{a.sensor}.csv")

fig, ax = plt.subplots(1, 3, figsize=(20, 6))
sc = ax[0].scatter(ev.lon, ev.lat, c=ev.type_id, cmap="tab10", s=np.clip(ev.area_km2, 1, 200) * 2 + 4, alpha=.7)
ax[0].scatter(ev[ev.suspect_site_flag].lon, ev[ev.suspect_site_flag].lat, s=60, facecolors="none", edgecolors="red")
ax[0].set_title("Event types (red ring = suspect recurrent site)")
for t in range(k):
    m = ev[ev.type_id == t]; ax[1].scatter(m.log_dur, m.log_area, s=8, alpha=.6, label=f"type {t}")
ax[1].set_xlabel("log10 duration"); ax[1].set_ylabel("log10 area"); ax[1].legend(fontsize=7)
mt = pd.crosstab(ev.month, ev.type_id); mt.plot(kind="bar", stacked=True, ax=ax[2], colormap="tab10", legend=False)
ax[2].set_title("Event starts by month and type")
plt.tight_layout(); plt.savefig(FIG / "event_types.png", dpi=130)
print(f"\nSaved -> {OUT}\\ and {FIG}\\event_types.png")