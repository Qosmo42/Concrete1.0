#!/usr/bin/env python3
r"""
landcover_local.py - sample ESA WorldCover (10 m) around every event, fully offline (tiles from download_open_data.py worldcover).
No AppEEARS queue, no point limit, 10 m instead of 500 m, and class COMPOSITION inside a buffer instead of one pixel.

  pip install rasterio
  python landcover_local.py --in data\typology_10y_flagged --sensor VIIRS_FILLED_SP --tiles data\ext\worldcover --out data\landcover_10y

Output columns: lc_name / lc_code (dominant class inside the buffer), lc_dom_share, lc_center_name (class at the centroid pixel),
                wc_frac_<class> (share of each class), wc_n_pix, wc_edge_clipped.
NOTE: WorldCover is a single epoch (2020 or 2021); events span other years (land cover is assumed stable).
"""
import argparse, math, sys
from collections import defaultdict
from pathlib import Path
import numpy as np, pandas as pd
try:
    import rasterio
    from rasterio.windows import Window
except ImportError:
    sys.exit("rasterio is required:  pip install rasterio")

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/typology_10y_flagged")
ap.add_argument("--sensor", default="VIIRS_FILLED_SP")
ap.add_argument("--tiles", default="data/ext/worldcover")
ap.add_argument("--out", default="data/landcover_10y")
ap.add_argument("--year", type=int, default=2021, choices=[2020, 2021])
ap.add_argument("--radius-m", type=float, default=500.0, help="buffer radius around the event centroid")
ap.add_argument("--min-valid", type=int, default=5, help="min valid pixels to accept a buffer")
a = ap.parse_args()

NAMES = {10: "Tree cover", 20: "Shrubland", 30: "Grassland", 40: "Cropland", 50: "Built-up",
         60: "Bare / sparse vegetation", 70: "Snow and ice", 80: "Permanent water bodies",
         90: "Herbaceous wetland", 95: "Mangroves", 100: "Moss and lichen"}
VER = "v200" if a.year == 2021 else "v100"
OUT = Path(a.out); OUT.mkdir(parents=True, exist_ok=True)
TILES = Path(a.tiles)


def hdr(t): print("\n" + "=" * 90 + f"\n{t}\n" + "=" * 90)


def tile_name(lat, lon):
    la, lo = int(math.floor(lat / 3) * 3), int(math.floor(lon / 3) * 3)
    return f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}"


hdr("1) LOADING EVENTS")
ev = pd.read_parquet(Path(a.inp) / f"events_typed_{a.sensor}.parquet").reset_index(drop=True)
print(f"Events: {len(ev)} | buffer radius {a.radius_m:.0f} m | WorldCover {a.year} ({VER})")
ev["_tile"] = [tile_name(la, lo) for la, lo in zip(ev.lat, ev.lon)]
need = ev._tile.value_counts()
print("Tiles needed:", need.to_dict())
miss = [t for t in need.index if not (TILES / f"ESA_WorldCover_10m_{a.year}_{VER}_{t}_Map.tif").exists()]
if miss:
    print(f"WARNING missing tiles {miss}: events there get 'No match'")

hdr("2) SAMPLING")
res = {}
done = 0
for t, idx in ev.groupby("_tile").groups.items():
    f = TILES / f"ESA_WorldCover_10m_{a.year}_{VER}_{t}_Map.tif"
    if not f.exists(): continue
    with rasterio.open(f) as src:
        xres, yres = src.res
        left, top, W, H = src.bounds.left, src.bounds.top, src.width, src.height
        for i in idx:
            lat, lon = float(ev.at[i, "lat"]), float(ev.at[i, "lon"])
            kx = 111320.0 * math.cos(math.radians(lat)); ky = 110574.0
            col, row = (lon - left) / xres, (top - lat) / yres
            hc = int(math.ceil(a.radius_m / kx / xres)); hr = int(math.ceil(a.radius_m / ky / yres))
            c0, r0 = int(math.floor(col)) - hc, int(math.floor(row)) - hr
            c1, r1 = c0 + 2 * hc + 1, r0 + 2 * hr + 1
            cl, rl, ch, rh = max(c0, 0), max(r0, 0), min(c1, W), min(r1, H)
            clipped = (cl != c0) or (rl != r0) or (ch != c1) or (rh != r1)
            if cl >= ch or rl >= rh:
                continue
            arr = src.read(1, window=Window(cl, rl, ch - cl, rh - rl))
            ys = np.arange(rl, rh); xs = np.arange(cl, ch)
            dy = (ys + 0.5 - row) * yres * ky; dx = (xs + 0.5 - col) * xres * kx
            m = (dy[:, None] ** 2 + dx[None, :] ** 2) <= a.radius_m ** 2
            vals = arr[m]; vals = vals[vals > 0]
            ci, cj = int(math.floor(row)) - rl, int(math.floor(col)) - cl
            center = int(arr[ci, cj]) if (0 <= ci < arr.shape[0] and 0 <= cj < arr.shape[1]) else 0
            rec = {"wc_n_pix": int(len(vals)), "wc_edge_clipped": bool(clipped), "lc_center_code": center}
            if len(vals) >= a.min_valid:
                u, n = np.unique(vals, return_counts=True)
                fr = dict(zip(u.tolist(), (n / n.sum()).tolist()))
                dom = max(fr, key=fr.get)
                rec.update(lc_code=int(dom), lc_dom_share=float(fr[dom]), **{f"wc_frac_{NAMES[k]}": v for k, v in fr.items() if k in NAMES})
            res[i] = rec
            done += 1
    print(f"\r  tile {t}: {len(idx)} events | done {done}/{len(ev)}   ", end="", flush=True)
print()

R = pd.DataFrame.from_dict(res, orient="index")
frac_cols = [f"wc_frac_{v}" for v in NAMES.values()]
for c in frac_cols:
    if c not in R.columns: R[c] = 0.0
out = ev.join(R)
out[frac_cols] = out[frac_cols].fillna(0.0)
out["lc_name"] = out["lc_code"].map(NAMES).fillna("No match")
out["lc_center_name"] = out["lc_center_code"].map(NAMES).fillna("No match")
out = out.drop(columns=["_tile"])
out.to_parquet(OUT / f"events_landcover_{a.sensor}.parquet"); out.to_csv(OUT / f"events_landcover_{a.sensor}.csv", index=False)

hdr("3) REPORT")
print(f"Events with land cover: {(out.lc_name != 'No match').mean() * 100:.1f}% of {len(out)}")
print(f"Median dominant-class share in buffer: {out.lc_dom_share.median():.2f} | events with dominant share < 0.5 (mixed): {int((out.lc_dom_share < 0.5).sum())}")
print(f"Buffers clipped at tile edge: {int(out.wc_edge_clipped.fillna(False).sum())}")
vc = out.lc_name.value_counts()
print("\nDominant land cover:"); print(pd.DataFrame({"n": vc, "share_%": (100 * vc / len(out)).round(1)}).to_string())
agree = (out.lc_name == out.lc_center_name).mean() * 100
print(f"\nCentroid pixel agrees with buffer-dominant class: {agree:.1f}% (low agreement = fragmented/mixed surroundings)")
if "type_id" in out.columns:
    print("\nType x land cover (counts):"); print(pd.crosstab(out.type_id, out.lc_name).to_string())
print(f"\nSaved -> {OUT}")
