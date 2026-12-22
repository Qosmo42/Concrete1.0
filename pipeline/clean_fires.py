#!/usr/bin/env python3
"""
Clean NASA FIRMS (VIIRS) detections for Iran.

Pipeline per sensor:
  raw -> type==0 (vegetation fire) -> confidence != low -> inside Iran (geoBoundaries ADM1)
      -> split persistent "static" 1-km cells (gas flares / industry) -> clean table

Usage (year run):
  python clean_fires.py --src data\\firms_year --out data\\processed_year --fig output_year
Usage (summer run):
  python clean_fires.py --src data\\firms --out data\\processed --fig output
"""
import argparse, json
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd, requests
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ap = argparse.ArgumentParser()
ap.add_argument("--src", default="data/firms_year")
ap.add_argument("--out", default="data/processed_year")
ap.add_argument("--fig", default="output_year")
ap.add_argument("--geo", default="data/geo")
ap.add_argument("--sensors", nargs="+", default=["VIIRS_SNPP_SP", "VIIRS_NOAA20_SP"])
ap.add_argument("--cell", type=float, default=0.01, help="grid size in degrees (~1 km)")
ap.add_argument("--static-frac", type=float, default=0.15, help="static if fire seen on >= this fraction of days")
ap.add_argument("--min-static-days", type=int, default=20, help="lower bound for the static threshold")
ap.add_argument("--keep-low-confidence", action="store_true")
ap.add_argument("--static-window", choices=["all", "fy"], default="all",
                help="all = whole period (old); fy = per Oct-Sep fire-year (recommended for multi-year data)")
args = ap.parse_args()

SRC, OUT, FIG, GEO = Path(args.src), Path(args.out), Path(args.fig), Path(args.geo)
for p in (OUT, FIG, GEO):
    p.mkdir(parents=True, exist_ok=True)


def get_provinces():
    f = GEO / "IRN_ADM1.geojson"
    if not f.exists():
        meta = requests.get("https://www.geoboundaries.org/api/current/gbOpen/IRN/ADM1/", timeout=60).json()
        meta = meta[0] if isinstance(meta, list) else meta
        f.write_bytes(requests.get(meta["gjDownloadURL"], timeout=300).content)
    g = gpd.read_file(f).to_crs(4326)
    col = "shapeName" if "shapeName" in g.columns else [c for c in g.columns if c != "geometry"][0]
    return g[[col, "geometry"]].rename(columns={col: "province"})


def load_sensor(sensor):
    f = SRC / sensor / "iran_all.csv"
    if not f.exists():
        raise FileNotFoundError(f"{f} not found. Run download_iran_fires.py first.")
    df = pd.read_csv(f)
    t = df["acq_time"].astype(int)
    day = pd.to_datetime(df["acq_date"])
    df["time"] = (day + pd.to_timedelta(t // 100, unit="h") + pd.to_timedelta(t % 100, unit="m")).dt.tz_localize("UTC")
    df["date"] = day.dt.normalize()
    return df


def process(sensor, prov):
    rep = {}
    df = load_sensor(sensor)
    rep["raw"] = int(len(df))
    rep["period"] = f"{df.date.min():%Y-%m-%d} .. {df.date.max():%Y-%m-%d}"
    n_days = int((df.date.max() - df.date.min()).days + 1)
    rep["period_days"] = n_days
    rep["type_counts"] = {str(k): int(v) for k, v in df["type"].value_counts().items()}
    rep["confidence_counts"] = {str(k): int(v) for k, v in df["confidence"].astype(str).value_counts().items()}

    df = df[df["type"] == 0]
    rep["after_type0"] = int(len(df))
    if not args.keep_low_confidence:
        df = df[df["confidence"].astype(str).str.lower() != "l"]
    rep["after_confidence"] = int(len(df))

    g = gpd.GeoDataFrame(df, geometry=gpd.points_from_xy(df.longitude, df.latitude), crs=4326)
    j = gpd.sjoin(g, prov, how="inner", predicate="within")
    j = j[~j.index.duplicated()].drop(columns=["index_right"])
    rep["after_inside_iran"] = int(len(j))

    j["cell"] = (np.floor(j.latitude / args.cell).astype(int).astype(str) + "_" +
                 np.floor(j.longitude / args.cell).astype(int).astype(str))
    j["fy"] = (j["date"] + pd.Timedelta(days=92)).dt.year
    if args.static_window == "fy":
        fy_days = j.groupby("fy")["date"].agg(lambda s: int((s.max() - s.min()).days + 1))
        dpc = j.groupby(["cell", "fy"])["date"].nunique().rename("d").reset_index()
        dpc["need"] = dpc["fy"].map(lambda y: max(args.min_static_days, int(args.static_frac * fy_days[y])))
        hit = dpc[dpc["d"] >= dpc["need"]]
        keyset = set(zip(hit["cell"], hit["fy"]))
        j["is_static"] = [k in keyset for k in zip(j["cell"], j["fy"])]
        static_cells = set(hit["cell"])
        min_days = int(dpc["need"].median()) if len(dpc) else args.min_static_days
        rep["static_window"] = "fy"
        rep["static_cell_years"] = int(len(keyset))
    else:
        days_per_cell = j.groupby("cell")["date"].nunique()
        min_days = max(args.min_static_days, int(args.static_frac * n_days))
        static_cells = set(days_per_cell[days_per_cell >= min_days].index)
        j["is_static"] = j["cell"].isin(static_cells)
        rep["static_window"] = "all"
    rep["static_min_days"] = int(min_days)
    rep["static_cells"] = int(len(static_cells))
    rep["static_detections"] = int(j["is_static"].sum())

    all_j = pd.DataFrame(j.drop(columns="geometry"))
    clean = all_j[~all_j["is_static"]].copy()
    rep["clean_final"] = int(len(clean))
    rep["removed_total_pct"] = round(100 * (1 - len(clean) / max(rep["raw"], 1)), 1)

    clean.to_parquet(OUT / f"fires_clean_{sensor}.parquet")
    static_tbl = (all_j[all_j.is_static].groupby("cell")
                  .agg(lat=("latitude", "mean"), lon=("longitude", "mean"),
                       days=("date", "nunique"), n=("frp", "size"), frp_mean=("frp", "mean"))
                  .sort_values("days", ascending=False))
    static_tbl.to_csv(OUT / f"static_cells_{sensor}.csv")

    monthly = clean.groupby(clean["time"].dt.tz_localize(None).dt.to_period("M")).agg(
        detections=("frp", "size"), frp_sum=("frp", "sum"), frp_mean=("frp", "mean"))
    monthly.to_csv(OUT / f"monthly_{sensor}.csv")
    prov_tbl = (clean.groupby("province")
                .agg(detections=("frp", "size"), frp_sum=("frp", "sum"), active_days=("date", "nunique"))
                .sort_values("detections", ascending=False))
    prov_tbl.to_csv(OUT / f"province_{sensor}.csv")
    return clean, all_j, static_tbl, monthly, prov_tbl, rep


def main():
    prov = get_provinces()
    res, report = {}, {}
    for s in args.sensors:
        res[s] = process(s, prov)
        report[s] = res[s][5]
        print(f"\n== {s} ==")
        print(json.dumps(report[s], indent=2, ensure_ascii=False))
    (OUT / "cleaning_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))

    s0 = args.sensors[0]
    clean0, all0, static0, monthly0, prov0, _ = res[s0]
    colors = ["#ff7a45", "#5cc8ff", "#7dffb0"]

    fig, ax = plt.subplots(2, 2, figsize=(16, 11))
    for s, c in zip(args.sensors, colors):
        clean, all_j = res[s][0], res[s][1]
        ax[0, 0].plot(clean.groupby("date").size(), color=c, lw=1, label=f"{s} clean")
        ax[0, 0].plot(all_j[all_j.is_static].groupby("date").size(), "--", color=c, alpha=.5, lw=1,
                      label=f"{s} static")
    ax[0, 0].set_title("Daily detections: clean vs static"); ax[0, 0].legend(fontsize=7)
    ax[0, 1].scatter(clean0.longitude, clean0.latitude, s=0.5, c="#ff7a45", alpha=.3)
    ax[0, 1].scatter(static0.lon, static0.lat, s=8, c="red", marker="x", label="static cells")
    ax[0, 1].set_title(f"{s0}: clean detections + static cells"); ax[0, 1].legend(fontsize=7)
    top = prov0["detections"].head(12)[::-1]
    ax[1, 0].barh(top.index, top.values, color="#ffb070"); ax[1, 0].set_title("Top provinces (clean detections)")
    if len(args.sensors) > 1:
        d = pd.concat({s: res[s][0].groupby("date").size() for s in args.sensors[:2]}, axis=1).fillna(0)
        r = d.corr().iloc[0, 1]
        ax[1, 1].scatter(d.iloc[:, 0], d.iloc[:, 1], s=10)
        ax[1, 1].set_xlabel(d.columns[0]); ax[1, 1].set_ylabel(d.columns[1])
        ax[1, 1].set_title(f"Daily-count agreement between sensors, r = {r:.2f}")
    plt.tight_layout(); plt.savefig(FIG / "eda_overview.png", dpi=130); plt.close()

    fig2, ax2 = plt.subplots(figsize=(12, 4.5))
    for s, c in zip(args.sensors, colors):
        m = res[s][3]
        ax2.plot(m.index.astype(str), m["detections"].values, marker="o", color=c, label=s)
    ax2.set_title("Monthly clean detections"); ax2.legend(); plt.xticks(rotation=45)
    plt.tight_layout(); plt.savefig(FIG / "monthly_counts.png", dpi=130); plt.close()

    print(f"\nSaved -> {OUT}/ (parquet, csv, cleaning_report.json) and {FIG}/ (eda_overview.png, monthly_counts.png)")


if __name__ == "__main__":
    main()