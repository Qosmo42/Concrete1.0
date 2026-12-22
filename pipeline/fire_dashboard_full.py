#!/usr/bin/env python3
r"""
fire_dashboard_full.py - ONE-FILE Iran fire-intelligence dashboard (data builder + figure library + Streamlit app).

  streamlit run fire_dashboard_full.py
      First start shows a "Build dashboard data" button (1-3 minutes); afterwards the dashboard opens directly.
  python fire_dashboard_full.py --build [--in data\classified_10y] [--sensor VIIRS_FILLED_SP] [--out data\dashboard]
      Optional command-line build.

Needs (project folder, e.g. E:\maven_escape\fire):
  data\classified_10y\events_classified_<sensor>.parquet   (from event_classes.py)
  data\classified_10y\class_weather_tests.csv               (optional)
  data\geo\IRN_ADM1.geojson                                 (optional, province layer)
  data\external\*incident*.csv  or  data\ext\*incident*.csv   (optional: date,lat,lon,name,source)
  data\firms_raw\*coverage*.csv, gap_days_action.csv        (optional, data-quality tab)
Packages: streamlit plotly pandas numpy scipy scikit-learn  (statsmodels and rasterio are optional)

It describes WHERE and WHEN satellites detected fire events, how they behave, what the seasonal models forecast and which events are
unusual in a user-defined window. It cannot determine the CAUSE of any fire.
"""
import argparse, json, os, platform, re, sys, textwrap, time, types, warnings
from pathlib import Path
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from plotly.subplots import make_subplots

# =====================================================================================================================
# PART 1 - data builder
# =====================================================================================================================
def build_data(inp="data/classified_10y", sensor="VIIRS_FILLED_SP", out="data/dashboard", worldcover="auto", incidents="data/external/war_incidents.csv",
               war_start="2026-02-28", renewed_start="2026-09-01", incident_km=15.0, incident_days=3, grid=0.25, lc_grid=0.1, horizon=12, root=".", progress=None):
    """Precompute everything the dashboard needs (events + war-window baselines + forecasts + risk grid). Nothing here can establish the CAUSE of a fire."""
    warnings.filterwarnings("ignore")
    a = types.SimpleNamespace(inp=inp, sensor=sensor, out=out, worldcover=worldcover, incidents=incidents, war_start=war_start, renewed_start=renewed_start,
                              incident_km=incident_km, incident_days=incident_days, grid=grid, lc_grid=lc_grid, horizon=horizon, root=root)
    IN, OUT = Path(a.inp), Path(a.out); OUT.mkdir(parents=True, exist_ok=True)
    T0 = time.time()
    WAR = pd.Timestamp(a.war_start); RENEW = pd.Timestamp(a.renewed_start)
    LAT0, LON0 = 24.0, 43.0


    def log(*x):
        print(*x, flush=True)
        if progress: progress(" ".join(str(i) for i in x))


    # ------------------------------------------------------------------ load
    src = next((p for p in [IN / f"events_classified_{a.sensor}.parquet", IN / f"events_classified_{a.sensor}.csv"] if p.exists()), None)
    if src is None: raise RuntimeError(f"events_classified_{a.sensor}.parquet/.csv not found in {IN}")
    ev = pd.read_parquet(src) if src.suffix == ".parquet" else pd.read_csv(src)
    for c in ["event_id", "lat", "lon", "start", "event_class", "province"]:
        if c not in ev.columns: raise RuntimeError(f"missing column {c}; have {list(ev.columns)}")
    ev["start"] = pd.to_datetime(ev["start"], errors="coerce")
    ev["province"] = ev["province"].fillna("Unknown"); ev["event_class"] = ev["event_class"].fillna("Other/unmatched")
    if "lc_name" in ev: ev["lc_name"] = ev["lc_name"].fillna("n/a")
    ev = ev.dropna(subset=["start", "lat", "lon"]).reset_index(drop=True)
    if "duration_days" not in ev: ev["duration_days"] = 1
    ev["end"] = pd.to_datetime(ev["end"], errors="coerce") if "end" in ev else pd.NaT
    ev["end"] = ev["end"].fillna(ev["start"] + pd.to_timedelta(ev["duration_days"].fillna(1) - 1, unit="D"))
    ev["fy"] = (ev.start + pd.Timedelta(days=92)).dt.year
    ev["year"] = ev.start.dt.year; ev["month"] = ev.start.dt.month; ev["ym"] = ev.start.dt.to_period("M").astype(str)
    ev["doy"] = ev.start.dt.dayofyear
    for c, d in [("frp_sum", np.nan), ("area_km2", np.nan), ("night_share", np.nan), ("lc_name", "n/a"), ("recurrence", 0), ("type_id", -1)]:
        if c not in ev: ev[c] = d
    g = a.grid
    ev["ci"] = np.floor((ev.lat - LAT0) / g).astype(int); ev["cj"] = np.floor((ev.lon - LON0) / g).astype(int)
    ev["cell_lat"] = LAT0 + (ev.ci + 0.5) * g; ev["cell_lon"] = LON0 + (ev.cj + 0.5) * g
    ev["cell"] = ev.ci.astype(str) + "_" + ev.cj.astype(str)
    last = ev.start.max(); first = ev.start.min()
    log(f"{len(ev)} events | {first.date()} .. {last.date()} | classes: {ev.event_class.nunique()} | provinces: {ev.province.nunique()}")

    # ------------------------------------------------------------------ land use (cropland areas)
    WC = {10: "tree", 20: "shrub", 30: "grass", 40: "crop", 50: "built", 60: "bare", 70: "snow", 80: "water", 90: "wet", 95: "mangrove", 100: "moss"}


    def find_tiles():
        if a.worldcover != "auto":
            return sorted(Path(a.worldcover).rglob("*.tif"))
        root = Path(a.root) / "data"
        rx = re.compile(r"[NS]\d{2}[EW]\d{3}")
        return sorted(p for p in root.rglob("*.tif") if "worldcover" in str(p).lower() or rx.search(p.stem))


    def landuse_from_tiles(tiles, cell):
        try:
            import rasterio
            from rasterio.enums import Resampling
        except Exception as e:
            log(f"  rasterio not available ({e})"); return None
        nlat = int(np.ceil((40.5 - LAT0) / cell)); nlon = int(np.ceil((64.0 - LON0) / cell))
        cnt = {k: np.zeros((nlat, nlon)) for k in WC.values()}; tot = np.zeros((nlat, nlon))
        for i, p in enumerate(tiles):
            try:
                with rasterio.open(p) as ds:
                    b = ds.bounds
                    if b.right < LON0 or b.left > 64 or b.top < LAT0 or b.bottom > 40.5: continue
                    w = int(round((b.right - b.left) / 0.0025)); h = int(round((b.top - b.bottom) / 0.0025))
                    arr = ds.read(1, out_shape=(h, w), resampling=Resampling.nearest)
            except Exception as e:
                log(f"  skip {p.name}: {e}"); continue
            if np.isin(arr, list(WC)).mean() < 0.9:
                log(f"  skip {p.name}: values are not WorldCover classes"); continue
            lon = b.left + (np.arange(w) + 0.5) * (b.right - b.left) / w
            lat = b.top - (np.arange(h) + 0.5) * (b.top - b.bottom) / h
            jj = np.floor((lon - LON0) / cell).astype(int); ii = np.floor((lat - LAT0) / cell).astype(int)
            okj = (jj >= 0) & (jj < nlon); oki = (ii >= 0) & (ii < nlat)
            arr = arr[np.ix_(oki, okj)]; J, I = np.meshgrid(jj[okj], ii[oki])
            flat = I.ravel() * nlon + J.ravel(); vals = arr.ravel()
            tot += np.bincount(flat, minlength=nlat * nlon).reshape(nlat, nlon)
            for code, nm in WC.items():
                m = vals == code
                if m.any(): cnt[nm] += np.bincount(flat[m], minlength=nlat * nlon).reshape(nlat, nlon)
            log(f"  tile {i + 1}/{len(tiles)} {p.name}")
        ii, jj = np.nonzero(tot > 0)
        d = pd.DataFrame({"lat": LAT0 + (ii + 0.5) * cell, "lon": LON0 + (jj + 0.5) * cell, "n": tot[ii, jj]})
        for nm in WC.values(): d[nm] = cnt[nm][ii, jj] / tot[ii, jj]
        return d


    log("\n[1/6] land-use grid (cropland areas)")
    lu = None; lu_src = "none"
    tiles = find_tiles()
    log(f"  WorldCover tiles found: {len(tiles)}")
    if tiles:
        lu = landuse_from_tiles(tiles, a.lc_grid); lu_src = f"ESA WorldCover ({len(tiles)} tiles, {a.lc_grid} deg)" if lu is not None else "none"
    if lu is None or lu.empty:
        cell = 0.25
        d = ev.assign(ii=np.floor((ev.lat - LAT0) / cell), jj=np.floor((ev.lon - LON0) / cell))
        p = d.groupby(["ii", "jj"]).agg(n=("event_id", "size"), crop=("event_class", lambda s: (s == "Cropland burning").mean())).reset_index()
        lu = pd.DataFrame({"lat": LAT0 + (p.ii + 0.5) * cell, "lon": LON0 + (p.jj + 0.5) * cell, "n": p.n, "crop": p.crop})
        lu_src = "PROXY: share of events classified as cropland burning (no WorldCover tiles/rasterio found)"
    lu.round(4).to_csv(OUT / "landuse_grid.csv", index=False)
    log(f"  {len(lu)} cells | source: {lu_src}")

    # ------------------------------------------------------------------ war window baseline
    log("\n[2/6] war-window baseline (same calendar window in earlier years)")
    war_year = WAR.year
    md_s, md_e = (WAR.month, WAR.day), (last.month, last.day)
    has_war = last >= WAR
    ev["war_phase"] = np.where(ev.start >= RENEW, "renewed hostilities", np.where(ev.start >= WAR, "war", "pre-war"))
    base_years = []
    if has_war:
        for y in range(first.year, war_year):
            s, e = pd.Timestamp(y, *md_s), pd.Timestamp(y, *md_e)
            if s >= first and e <= last: base_years.append(y)
    log(f"  war window {WAR.date()} .. {last.date()} | baseline years: {base_years}")


    def win_counts(df, keys, years_all):
        out = {}
        for y in years_all:
            s, e = pd.Timestamp(y, *md_s), pd.Timestamp(y, *md_e)
            w = df[(df.start >= s) & (df.start < e + pd.Timedelta(days=1))]
            out[y] = w.groupby(keys).size()
        return pd.DataFrame(out).fillna(0)


    def anomaly_table(keys, min_events=0):
        if not has_war or len(base_years) < 3: return pd.DataFrame()
        M = win_counts(ev, keys, base_years + [war_year])
        B = M[base_years]; obs = M[war_year]
        t = pd.DataFrame({"obs_war": obs, "base_mean": B.mean(axis=1), "base_sd": B.std(axis=1, ddof=1), "base_max": B.max(axis=1)})
        t["ratio"] = t.obs_war / t.base_mean.replace(0, np.nan)
        t["z"] = (t.obs_war - t.base_mean) / np.maximum(t.base_sd, np.sqrt(np.maximum(t.base_mean, 0.5)))
        t["exceeds_all_baseline_years"] = t.obs_war > t.base_max
        t["flag"] = (t.z >= 3) & (t.obs_war >= 3) & t.exceeds_all_baseline_years
        return t[(t.obs_war + t.base_mean) >= min_events].reset_index()


    pb = anomaly_table(["province"]); pb.to_csv(OUT / "prov_war_baseline.csv", index=False)
    pc = anomaly_table(["province", "event_class"], 4); pc.to_csv(OUT / "prov_class_war.csv", index=False)
    ca = anomaly_table(["cell", "cell_lat", "cell_lon"]); ca.to_csv(OUT / "cell_anomaly.csv", index=False)
    log(f"  provinces flagged: {int(pb.flag.sum()) if len(pb) else 0} | cells flagged: {int(ca.flag.sum()) if len(ca) else 0}")

    # ------------------------------------------------------------------ event-level candidate scoring
    log("\n[3/6] event-level candidate scoring (war window)")
    ev["dist_prewar_km"] = np.nan; ev["frp_pct_class"] = np.nan; ev["offseason"] = False; ev["nonveg_context"] = False
    ev["incident_name"] = ""; ev["incident_km"] = np.nan; ev["cand_score"] = np.nan; ev["cand_tier"] = ""; ev["cand_reasons"] = ""
    inc = None
    ip = Path(a.incidents)
    if ip.exists():
        try:
            inc = pd.read_csv(ip); inc["date"] = pd.to_datetime(inc["date"], errors="coerce")
            inc = inc.dropna(subset=["date", "lat", "lon"]); inc = inc[~inc.name.astype(str).str.upper().str.startswith("EXAMPLE")]
            log(f"  incidents loaded: {len(inc)}")
        except Exception as e:
            log(f"  could not read incidents file: {e}"); inc = None
    if has_war:
        from sklearn.neighbors import BallTree
        pre = ev[ev.start < WAR]; war = ev[ev.start >= WAR]
        if len(pre) and len(war):
            tree = BallTree(np.radians(pre[["lat", "lon"]].values), metric="haversine")
            dist, _ = tree.query(np.radians(war[["lat", "lon"]].values), k=1)
            ev.loc[war.index, "dist_prewar_km"] = dist[:, 0] * 6371.0
            ev.loc[war.index, "novel"] = ev.loc[war.index, "dist_prewar_km"] > 5.0
            for c, grp in war.groupby("event_class"):
                ref = np.sort(pre.loc[pre.event_class == c, "frp_sum"].dropna().values)
                if len(ref) >= 30:
                    ev.loc[grp.index, "frp_pct_class"] = np.searchsorted(ref, grp.frp_sum.values) / len(ref)
                share = pre.loc[pre.event_class == c, "month"].value_counts(normalize=True)
                if (pre.event_class == c).sum() >= 30:
                    ev.loc[grp.index, "offseason"] = grp.month.map(lambda m: share.get(m, 0.0) < 0.5 / 12).values
        ev["novel"] = ev.get("novel", False); ev["novel"] = ev["novel"].fillna(False).astype(bool)
        nv = ev.lc_name.astype(str).str.contains("Built|Bare|Urban|Barren", case=False, regex=True) | ev.event_class.isin(
            ["Suspect non-vegetation thermal source", "Urban-edge fire", "Barren-area event (uncertain)"])
        ev["nonveg_context"] = nv
        if inc is not None and len(inc):
            wi = ev.index[ev.start >= WAR - pd.Timedelta(days=0)]
            R = 6371.0
            for i in wi:
                r = ev.loc[i]
                near = inc[(inc.date >= r.start - pd.Timedelta(days=a.incident_days)) & (inc.date <= r.end + pd.Timedelta(days=a.incident_days))]
                if near.empty: continue
                la1, lo1 = np.radians(r.lat), np.radians(r.lon); la2, lo2 = np.radians(near.lat.values), np.radians(near.lon.values)
                h = np.sin((la2 - la1) / 2) ** 2 + np.cos(la1) * np.cos(la2) * np.sin((lo2 - lo1) / 2) ** 2
                km = 2 * R * np.arcsin(np.sqrt(h)); k = int(np.argmin(km))
                if km[k] <= a.incident_km: ev.loc[i, ["incident_name", "incident_km"]] = [str(near.iloc[k]["name"]), round(float(km[k]), 1)]
        w = ev.start >= WAR
        sc = (ev.novel.astype(int) + (ev.frp_pct_class >= 0.9).fillna(False).astype(int) + ev.offseason.astype(int)
              + ev.nonveg_context.astype(int) + 2 * (ev.incident_name != "").astype(int))
        ev.loc[w, "cand_score"] = sc[w]
        ev.loc[w, "cand_tier"] = pd.cut(sc[w], [-1, 1, 2, 3, 99], labels=["", "C", "B", "A"]).astype(str).replace("nan", "")
        def why(r):
            x = []
            if r.novel: x.append(f"new site (>{5} km from any pre-war event; nearest {r.dist_prewar_km:.0f} km)")
            if r.frp_pct_class >= 0.9: x.append(f"FRP in top {100 * (1 - r.frp_pct_class):.0f}% of its class")
            if r.offseason: x.append("outside the class's usual season")
            if r.nonveg_context: x.append("non-vegetation / built-up context")
            if r.incident_name: x.append(f"within {r.incident_km} km and +-{a.incident_days} d of reported incident: {r.incident_name}")
            return "; ".join(x)
        ev.loc[w, "cand_reasons"] = ev[w].apply(why, axis=1)
        log("  tiers (war window): " + str(ev.loc[w, "cand_tier"].value_counts().to_dict()))
    ev.drop(columns=[c for c in ["novel"] if c in ev], errors="ignore").to_csv(OUT / "events_dash.csv.gz", index=False)

    # ------------------------------------------------------------------ forecasts
    log("\n[4/6] forecasts (rolling-origin backtest picks the method per series)")
    try:
        import statsmodels.api as sm
        from statsmodels.tsa.holtwinters import ExponentialSmoothing
        HAVE_SM = True
    except Exception as e:
        HAVE_SM = False; log(f"  statsmodels not available ({e}); using climatology and seasonal-naive only")
    months = pd.period_range(first.to_period("M"), last.to_period("M"), freq="M")
    ev["_p"] = ev.start.dt.to_period("M")


    def series_of(df): return df.groupby("_p").size().reindex(months, fill_value=0).astype(float)


    def f_clim(tr, idx, k=5):
        out = []
        for p in idx:
            v = tr[[q for q in tr.index if q.month == p.month]]
            out.append(v.iloc[-k:].mean() if len(v) else tr.mean())
        return np.array(out)


    def f_naive(tr, idx):
        d = {q: tr[q] for q in tr.index}
        return np.array([d.get(p - 12, f_clim(tr, [p])[0]) for p in idx])


    def f_glm(tr, idx):
        t = np.arange(len(tr)); X = pd.get_dummies(pd.Series([q.month for q in tr.index]).astype(pd.CategoricalDtype(range(1, 13))), dtype=float).values
        X = np.c_[X, t / 12.0]
        m = sm.GLM(tr.values, X, family=sm.families.Poisson()).fit()
        ti = np.array([(p - tr.index[0]).n for p in idx]) / 12.0
        Xn = np.c_[pd.get_dummies(pd.Series([p.month for p in idx]).astype(pd.CategoricalDtype(range(1, 13))), dtype=float).values, ti]
        return m.predict(Xn)


    def f_ets(tr, idx):
        m = ExponentialSmoothing(np.log1p(tr.values), seasonal_periods=12, trend="add", damped_trend=True, seasonal="add").fit()
        return np.expm1(m.forecast(len(idx)))


    METHODS = {"climatology": f_clim, "seasonal-naive": f_naive}
    if HAVE_SM: METHODS.update({"poisson-glm": f_glm, "ets-log": f_ets})
    rows_bt, rows_sum, rows_fc = [], [], []
    series = {"All events": ("national", series_of(ev))}
    for c, n in ev.event_class.value_counts().items():
        if n >= 60: series[c] = ("class", series_of(ev[ev.event_class == c]))
    for p, n in ev.province.value_counts().head(12).items(): series[p] = ("province", series_of(ev[ev.province == p]))
    fut = pd.period_range(months[-1] + 1, periods=a.horizon, freq="M")
    n_fy = len(months) // 12
    folds = []
    if len(months) >= 12 * 6:
        for k in range(3):
            te_end = len(months) - 12 * k; te = months[te_end - 12:te_end]; folds.append((te[0], te))
    folds = folds[::-1]
    for name, (kind, s) in series.items():
        res = {m: [] for m in METHODS}; dets = []
        for _, te in folds:
            tr = s[s.index < te[0]]
            for mn, fn in METHODS.items():
                try: pr = np.clip(fn(tr, list(te)), 0, None)
                except Exception: pr = np.full(len(te), np.nan)
                res[mn].append(pr)
            dets.append((te, s[te].values))
        best, mae = "climatology", {}
        if folds:
            act = np.concatenate([d[1] for d in dets])
            for mn in METHODS:
                pr = np.concatenate(res[mn]); mae[mn] = float(np.nanmean(np.abs(act - pr))) if not np.isnan(pr).all() else np.nan
            best = min([m for m in mae if not np.isnan(mae[m])], key=lambda m: (mae[m], m != "climatology"))
            for fi, (te, ac) in enumerate(dets):
                for q, m in enumerate(te):
                    rows_bt.append(dict(series=name, month=str(m), actual=ac[q], **{mn: res[mn][fi][q] for mn in METHODS}, chosen=best))
            err = np.log1p(act) - np.log1p(np.concatenate(res[best]))
            q10, q90 = np.nanpercentile(err, [10, 90])
            rows_sum.append(dict(series=name, kind=kind, chosen=best, **{f"mae_{k}": v for k, v in mae.items()},
                                 skill_vs_naive=1 - mae[best] / mae["seasonal-naive"] if mae.get("seasonal-naive") else np.nan, n_test_months=len(act)))
        else:
            q10 = q90 = np.nan
        try: pf = np.clip(METHODS[best](s, list(fut)), 0, None)
        except Exception: pf = np.clip(f_clim(s, list(fut)), 0, None); best = "climatology"
        for i, m in enumerate(fut):
            lo = np.expm1(np.log1p(pf[i]) + q10) if not np.isnan(q10) else np.nan
            hi = np.expm1(np.log1p(pf[i]) + q90) if not np.isnan(q90) else np.nan
            rows_fc.append(dict(series=name, kind=kind, month=str(m), pred=pf[i], lo=lo, hi=hi, method=best))
    pd.DataFrame(rows_fc).round(2).to_csv(OUT / "forecast.csv", index=False)
    pd.DataFrame(rows_bt).round(2).to_csv(OUT / "backtest_detail.csv", index=False)
    pd.DataFrame(rows_sum).round(3).to_csv(OUT / "backtest_summary.csv", index=False)
    log(f"  {len(series)} series | folds: {len(folds)} | national method: " + (pd.DataFrame(rows_sum).query("series=='All events'").chosen.iloc[0] if rows_sum else "climatology"))

    # ------------------------------------------------------------------ risk map
    log("\n[5/6] seasonal occurrence probability per cell x calendar month")
    from scipy.ndimage import uniform_filter
    nlat = int(np.ceil((40.5 - LAT0) / g)); nlon = int(np.ceil((64.0 - LON0) / g))
    groups = ["All events"] + [c for c, n in ev.event_class.value_counts().items() if n >= 200][:4]
    fys = sorted(ev.fy.unique()); full_fys = [f for f in fys if ev[ev.fy == f].start.min() <= pd.Timestamp(f - 1, 11, 30) and ev[ev.fy == f].start.max() >= pd.Timestamp(f, 8, 31)] or fys


    def hits_arr(df, years):
        H = np.zeros((nlat, nlon, 12))
        d = df[df.fy.isin(years)].drop_duplicates(["ci", "cj", "fy", "month"])
        d = d[(d.ci >= 0) & (d.ci < nlat) & (d.cj >= 0) & (d.cj < nlon)]
        np.add.at(H, (d.ci.values, d.cj.values, d.month.values - 1), 1)
        return H


    def prob_from(H, N):
        raw = H / max(N, 1)
        sm_ = np.stack([uniform_filter(raw[:, :, m], size=3, mode="constant") for m in range(12)], axis=2)
        return 0.65 * raw + 0.35 * sm_


    risk_rows, bt_json = [], {}
    from sklearn.metrics import roc_auc_score, average_precision_score
    for gname in groups:
        d = ev if gname == "All events" else ev[ev.event_class == gname]
        P = prob_from(hits_arr(d, full_fys), len(full_fys))
        ii, jj, mm = np.nonzero(P > 0.01)
        risk_rows.append(pd.DataFrame({"group": gname, "lat": LAT0 + (ii + 0.5) * g, "lon": LON0 + (jj + 0.5) * g, "month": mm + 1, "prob": P[ii, jj, mm].round(3)}))
        if len(full_fys) >= 4:
            tr_y, te_y = full_fys[:-1], [full_fys[-1]]
            Pt = prob_from(hits_arr(d, tr_y), len(tr_y)); Ht = hits_arr(d, te_y) > 0
            ever = (hits_arr(d, tr_y).sum(axis=2) > 0)
            mask_all = np.broadcast_to(np.ones((nlat, nlon), bool)[:, :, None], Pt.shape)
            mask_act = np.broadcast_to(ever[:, :, None], Pt.shape)
            out = {}
            for nm, mk in [("all_cells", mask_all), ("ever_active_cells", mask_act)]:
                y = Ht[mk].astype(int); s = Pt[mk]
                if y.sum() > 0 and y.sum() < len(y):
                    top = np.argsort(-s)[: max(1, int(0.1 * len(s)))]
                    out[nm] = dict(auc=round(float(roc_auc_score(y, s)), 3), avg_precision=round(float(average_precision_score(y, s)), 3),
                                   base_rate=round(float(y.mean()), 4), precision_top10pct=round(float(y[top].mean()), 3), test_fy=int(te_y[0]))
            bt_json[gname] = out
    pd.concat(risk_rows).to_csv(OUT / "risk_cell_month.csv", index=False)
    (OUT / "risk_backtest.json").write_text(json.dumps(bt_json, indent=2), encoding="utf-8")
    log("  risk backtest: " + json.dumps({k: v.get("ever_active_cells") for k, v in bt_json.items()}))

    # ------------------------------------------------------------------ meta
    meta = dict(generated=time.strftime("%Y-%m-%d %H:%M"), python=platform.python_version(), source=str(src), sensor=a.sensor,
                n_events=int(len(ev)), first=str(first.date()), last=str(last.date()), war_start=str(WAR.date()), renewed_start=str(RENEW.date()),
                has_war_window=bool(has_war), baseline_years=base_years, landuse_source=lu_src, incidents=int(len(inc)) if inc is not None else 0,
                grid=g, full_fire_years=[int(x) for x in full_fys], runtime_s=round(time.time() - T0, 1))
    (OUT / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    log(f"\n[6/6] done in {time.time() - T0:.0f}s -> {OUT}")
    return meta


# =====================================================================================================================
# PART 2 - figure library (plotly builders, no Streamlit)
# =====================================================================================================================


TEMPLATE = "plotly_dark"
CLASS_COLORS = {"Cropland burning": "#4caf50", "Rangeland/shrub fire": "#cddc39", "Forest/woodland fire": "#00897b",
                "Barren-area event (uncertain)": "#a1887f", "Suspect non-vegetation thermal source": "#f44336",
                "Urban-edge fire": "#b0bec5", "Wetland fire": "#29b6f6", "Other/unmatched": "#9e9e9e"}
TIER_COL = {"A": "#ff1744", "B": "#ff9100", "C": "#ffea00"}
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
FYM = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9]
BASEMAPS = {"Dark (Carto)": "carto-darkmatter", "Light (Carto)": "carto-positron", "OpenStreetMap": "open-street-map", "Satellite (Esri)": "satellite"}
ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"


def col(c): return CLASS_COLORS.get(c, "#9e9e9e")


def lay(fig, title=None, h=480, legend=True):
    fig.update_layout(template=TEMPLATE, title=dict(text=title, x=0.01, font=dict(size=17)) if title else None, height=h,
                      margin=dict(l=10, r=10, t=55 if title else 15, b=10), font=dict(size=13), showlegend=legend,
                      hoverlabel=dict(font_size=13), paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)")
    return fig


def wrap(s, w=26): return "<br>".join(textwrap.wrap(str(s), w)) or str(s)


def order_classes(ev): return list(ev.event_class.value_counts().index)


# ---------------------------------------------------------------- generic charts
def monthly_stack(ev, T):
    d = ev.groupby(["ym", "event_class"]).size().reset_index(name="events")
    fig = px.bar(d, x="ym", y="events", color="event_class", color_discrete_map=CLASS_COLORS,
                 category_orders={"event_class": order_classes(ev)}, labels={"ym": "", "events": T("رویداد در ماه", "events / month"), "event_class": T("کلاس", "class")})
    fig.update_xaxes(rangeslider_visible=True, tickangle=-45)
    return lay(fig, T("رویدادهای هر ماه به تفکیک کلاس", "Events per month by class"), 520)


def class_donut(ev, T):
    c = ev.event_class.value_counts()
    fig = go.Figure(go.Pie(labels=c.index, values=c.values, hole=.55, marker=dict(colors=[col(x) for x in c.index]), textinfo="percent",
                           hovertemplate="%{label}<br>%{value} (%{percent})<extra></extra>", sort=False))
    return lay(fig, T("ترکیب کلاس‌ها", "Class composition"), 420)


def province_bars(ev, T, top=15):
    p = ev.province.value_counts().head(top).index
    d = ev[ev.province.isin(p)].groupby(["province", "event_class"]).size().reset_index(name="n")
    fig = px.bar(d, y="province", x="n", color="event_class", orientation="h", color_discrete_map=CLASS_COLORS,
                 category_orders={"province": list(p[::-1]), "event_class": order_classes(ev)}, labels={"n": T("رویداد", "events"), "province": ""})
    return lay(fig, T(f"{top} استان برتر", f"Top {top} provinces"), 520)


def treemap(ev, T):
    d = ev.groupby(["province", "event_class"]).agg(n=("event_id", "size"), frp=("frp_sum", "sum")).reset_index()
    fig = px.treemap(d, path=[px.Constant(T("ایران", "Iran")), "province", "event_class"], values="n", color="event_class",
                     color_discrete_map={**CLASS_COLORS, "(?)": "#444"})
    fig.update_traces(hovertemplate="%{label}<br>%{value} events<extra></extra>")
    return lay(fig, T("استان ← کلاس (اندازه = تعداد رویداد)", "Province → class (size = events)"), 520, False)


def heat_prov_month(ev, T, metric="events", calendar=True, top=25):
    p = ev.province.value_counts().head(top).index
    d = ev[ev.province.isin(p)].copy()
    d["x"] = d.month if calendar else d.ym
    val = ("size" if metric == "events" else "sum")
    piv = (d.groupby(["province", "x"]).size() if metric == "events" else d.groupby(["province", "x"]).frp_sum.sum()).unstack(fill_value=0).reindex(p)
    if calendar: piv = piv.reindex(columns=FYM, fill_value=0); xs = [MON[m - 1] for m in FYM]
    else: xs = [str(c) for c in piv.columns]
    fig = go.Figure(go.Heatmap(z=piv.values, x=xs, y=list(piv.index), colorscale="YlOrRd", hovertemplate="%{y} %{x}: %{z:.0f}<extra></extra>",
                               colorbar=dict(title=T("رویداد", "events") if metric == "events" else "FRP")))
    fig.update_yaxes(autorange="reversed")
    return lay(fig, T("استان × ماه", "Province × month"), 620, False)


def calendar_heat(ev, T):
    d = ev.copy(); d["d"] = (d.start.dt.normalize() - pd.to_datetime((d.fy - 1).astype(str) + "-10-01")).dt.days.clip(0, 364)
    piv = d.groupby(["fy", "d"]).size().unstack(fill_value=0).reindex(columns=range(365), fill_value=0)
    tv, tt = [], []
    for k, m in enumerate(FYM):
        tv.append(int(round(k * 30.4))); tt.append(MON[m - 1])
    fig = go.Figure(go.Heatmap(z=piv.values, x=list(piv.columns), y=[f"FY{y}" for y in piv.index], colorscale="Inferno",
                               hovertemplate="FY%{y} day %{x}: %{z} events<extra></extra>", colorbar=dict(title=T("رویداد/روز", "events/day"))))
    fig.update_xaxes(tickvals=tv, ticktext=tt)
    return lay(fig, T("تقویم رویدادها (روز × سال آتش، از اکتبر)", "Event calendar (day × fire-year, from October)"), 430, False)


def seasonality(ev, T, classes):
    classes = classes[:6]; n = len(classes)
    if n == 0: return go.Figure()
    nc = 3 if n > 3 else n; nr = int(np.ceil(n / nc))
    fig = make_subplots(rows=nr, cols=nc, subplot_titles=[f"{c} (n={int((ev.event_class == c).sum())})" for c in classes])
    for i, c in enumerate(classes):
        r, k = i // nc + 1, i % nc + 1
        g = ev[ev.event_class == c]
        pm = g.groupby(["fy", "month"]).size().unstack(fill_value=0).reindex(columns=FYM, fill_value=0)
        for y, row in pm.iterrows():
            fig.add_trace(go.Scatter(x=[MON[m - 1] for m in FYM], y=row.values, mode="lines", line=dict(color=col(c), width=1), opacity=.3,
                                     name=f"FY{y}", showlegend=False, hovertemplate=f"FY{y} %{{x}}: %{{y}}<extra></extra>"), row=r, col=k)
        fig.add_trace(go.Scatter(x=[MON[m - 1] for m in FYM], y=pm.mean().values, mode="lines+markers", line=dict(color=col(c), width=4),
                                 name=T("میانگین", "mean"), showlegend=False), row=r, col=k)
    return lay(fig, T("فصلی‌بودن هر کلاس (خطوط نازک = سال‌های آتش؛ ضخیم = میانگین)", "Seasonality per class (thin = fire-years, thick = mean)"), 330 * nr + 60, False)


def box(ev, metric, T, log=True):
    d = ev.dropna(subset=[metric]); o = order_classes(d)
    fig = px.box(d, y="event_class", x=metric, color="event_class", color_discrete_map=CLASS_COLORS, category_orders={"event_class": o[::-1]},
                 points="outliers", log_x=log and (d[metric] > 0).all(), hover_data=["event_id", "province"], labels={"event_class": ""})
    return lay(fig, f"{metric} {T('بر حسب کلاس', 'by class')}", 120 + 70 * len(o), False)


def fy_stability(ev, T, pct=True):
    d = ev.groupby(["fy", "event_class"]).size().reset_index(name="n")
    if pct: d["n"] = 100 * d.n / d.groupby("fy").n.transform("sum")
    fig = px.bar(d, x="fy", y="n", color="event_class", color_discrete_map=CLASS_COLORS, category_orders={"event_class": order_classes(ev)},
                 labels={"fy": T("سال آتش (پایان در سپتامبر)", "fire-year (ends September)"), "n": "%" if pct else T("رویداد", "events")})
    fig.update_xaxes(type="category")
    return lay(fig, T("پایداری ترکیب کلاس بین سال‌ها", "Class mix by fire-year"), 460)


def sankey(ev, T, top=8):
    p = ev.province.value_counts().head(top).index
    d = ev.assign(prov=np.where(ev.province.isin(p), ev.province, T("سایر", "Other")))
    lcs = list(d.lc_name.astype(str).unique()); cls = order_classes(d); prs = list(d.prov.unique())
    nodes = lcs + cls + prs; idx = {k: i for i, k in enumerate(nodes)}
    s, t, v = [], [], []
    for (a, b), n in d.groupby([d.lc_name.astype(str), "event_class"]).size().items(): s.append(idx[a]); t.append(idx[b]); v.append(int(n))
    for (a, b), n in d.groupby(["event_class", "prov"]).size().items(): s.append(idx[a]); t.append(idx[b]); v.append(int(n))
    colors = ["#78909c"] * len(lcs) + [col(c) for c in cls] + ["#455a64"] * len(prs)
    fig = go.Figure(go.Sankey(node=dict(label=nodes, color=colors, pad=14, thickness=16), link=dict(source=s, target=t, value=v)))
    return lay(fig, T("کاربری زمین ← کلاس ← استان", "Land cover → class → province"), 620, False)


def scatter(ev, x, y, T, color="event_class", logx=True, logy=True):
    d = ev.dropna(subset=[x, y])
    fig = px.scatter(d, x=x, y=y, color=color, color_discrete_map=CLASS_COLORS, log_x=logx and (d[x] > 0).all(), log_y=logy and (d[y] > 0).all(),
                     hover_data=["event_id", "province", "start"], opacity=.6, render_mode="webgl")
    return lay(fig, f"{y} vs {x}", 520)


def weather_scatter(ev, w, target, T, bins=12):
    d = ev.dropna(subset=[w, target])
    fig = px.scatter(d, x=w, y=target, color="event_class", color_discrete_map=CLASS_COLORS, opacity=.35, render_mode="webgl",
                     hover_data=["event_id", "province"])
    if len(d) > 100:
        q = pd.qcut(d[w], bins, duplicates="drop"); g = d.groupby(q, observed=True).agg(x=(w, "median"), y=(target, "median"))
        fig.add_trace(go.Scatter(x=g.x, y=g.y, mode="lines+markers", line=dict(color="white", width=4), name=T("میانهٔ بازه‌ای", "binned median")))
    return lay(fig, f"{target} vs {w}", 520)


def corr_heat(ev, T, wcols, tcols, classes):
    rows, labels = [], []
    for c in ["ALL"] + classes:
        g = ev if c == "ALL" else ev[ev.event_class == c]
        if len(g) < 30: continue
        rows.append([g[[w, t]].dropna().corr(method="spearman").iloc[0, 1] if g[[w, t]].dropna().shape[0] > 20 else np.nan for w in wcols for t in tcols])
        labels.append(f"{c} (n={len(g)})")
    xs = [f"{w}<br>{t}" for w in wcols for t in tcols]
    fig = go.Figure(go.Heatmap(z=rows, x=xs, y=labels, zmin=-.5, zmax=.5, colorscale="RdBu_r", text=np.round(rows, 2), texttemplate="%{text}",
                               colorbar=dict(title="ρ")))
    fig.update_yaxes(autorange="reversed")
    return lay(fig, T("همبستگی اسپیرمن هواشناسی ↔ ویژگی رویداد (بدون تعدیل فصل!)", "Spearman rho: weather ↔ event metrics (NOT season-adjusted)"), 120 + 60 * len(rows) + 120, False)


# ---------------------------------------------------------------- forecast
def forecast_chart(fc, bt, hist, series, T):
    f = fc[fc.series == series]; b = bt[bt.series == series] if len(bt) else bt
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=hist.index.astype(str), y=hist.values, mode="lines+markers", name=T("مشاهده", "observed"), line=dict(color="#90caf9")))
    if len(b):
        m = b.chosen.iloc[0]
        fig.add_trace(go.Scatter(x=b.month, y=b[m], mode="lines", name=T(f"پیش‌بینی آزمایشی ({m})", f"backtest ({m})"), line=dict(color="#ffb74d", dash="dot")))
    if f.lo.notna().any():
        fig.add_trace(go.Scatter(x=list(f.month) + list(f.month[::-1]), y=list(f.hi) + list(f.lo[::-1]), fill="toself", fillcolor="rgba(255,82,82,.18)",
                                 line=dict(width=0), name=T("بازهٔ ۸۰٪", "80% interval"), hoverinfo="skip"))
    fig.add_trace(go.Scatter(x=f.month, y=f.pred, mode="lines+markers", name=T(f"پیش‌بینی ({f.method.iloc[0]})", f"forecast ({f.method.iloc[0]})"), line=dict(color="#ff5252", width=3)))
    fig.update_xaxes(rangeslider_visible=True)
    return lay(fig, T(f"پیش‌بینی ماهانه: {series}", f"Monthly forecast: {series}"), 520)


def backtest_bars(sm, T):
    cols = [c for c in sm.columns if c.startswith("mae_")]
    d = sm.melt(id_vars=["series"], value_vars=cols, var_name="method", value_name="MAE"); d["method"] = d.method.str.replace("mae_", "")
    fig = px.bar(d, x="series", y="MAE", color="method", barmode="group")
    return lay(fig, T("خطای پیش‌بینی (MAE) روی ۳ سال آخر — کمتر بهتر", "Backtest MAE on the last 3 years (lower = better)"), 430)


# ---------------------------------------------------------------- war window
def prov_war(pb, T):
    d = pb.sort_values("obs_war", ascending=True).tail(20)
    fig = go.Figure()
    fig.add_trace(go.Bar(y=d.province, x=d.base_mean, orientation="h", name=T("میانگین سال‌های قبل (همان بازهٔ تقویمی)", "mean of earlier years (same calendar window)"),
                         error_x=dict(type="data", array=d.base_sd.fillna(0)), marker_color="#546e7a"))
    fig.add_trace(go.Bar(y=d.province, x=d.obs_war, orientation="h", name=T("از شروع جنگ", "since war start"),
                         marker_color=np.where(d.flag, "#ff1744", "#ffa726"), customdata=np.c_[d.z, d.base_max],
                         hovertemplate="%{y}: %{x} (z=%{customdata[0]:.1f}, max earlier year %{customdata[1]:.0f})<extra></extra>"))
    fig.update_layout(barmode="group")
    return lay(fig, T("استان‌ها: بازهٔ جنگ در برابر سال‌های قبل (قرمز = بیش از هر سال پایه و z≥۳)", "Provinces: war window vs earlier years (red = above every baseline year and z≥3)"), 700)


def war_timeline(ev, war, renew, T, years):
    fig = go.Figure(); doy = np.arange(1, 366); sd = ev.start.dt.dayofyear
    arrs = []
    for y in years:
        s = ev[ev.start.dt.year == y].groupby(sd[ev.start.dt.year == y]).size().reindex(doy, fill_value=0)
        arrs.append(s.rolling(14, center=True, min_periods=1).mean().values)
    if arrs:
        A = np.array(arrs)
        fig.add_trace(go.Scatter(x=list(doy) + list(doy[::-1]), y=list(A.max(0)) + list(A.min(0)[::-1]), fill="toself", fillcolor="rgba(120,144,156,.35)",
                                 line=dict(width=0), name=T("بازهٔ سال‌های قبل (min–max)", "earlier years (min–max)"), hoverinfo="skip"))
        fig.add_trace(go.Scatter(x=doy, y=A.mean(0), line=dict(color="#b0bec5", width=2), name=T("میانگین سال‌های قبل", "earlier-years mean")))
    cur = ev[ev.start.dt.year == war.year]
    s = cur.groupby(sd[cur.index]).size().reindex(doy, fill_value=0).rolling(14, center=True, min_periods=1).mean()
    s = s[s.index <= int(ev.start.max().dayofyear)]
    fig.add_trace(go.Scatter(x=s.index, y=s.values, line=dict(color="#ff5252", width=3), name=str(war.year)))
    for dt, lab in [(war, T("شروع پنجره", "window start")), (renew, T("از سرگیری درگیری", "renewed hostilities"))]:
        xv = int(pd.Timestamp(2001, dt.month, dt.day).dayofyear)
        fig.add_vline(x=xv, line=dict(color="#ffd54f", dash="dash"))
        fig.add_annotation(x=xv, y=1, yref="paper", text=lab, showarrow=False, yanchor="bottom", font=dict(color="#ffd54f"))
    fig.update_xaxes(tickvals=[int(pd.Timestamp(2001, m, 1).dayofyear) for m in range(1, 13)], ticktext=MON)
    return lay(fig, T("رویداد روزانه (میانگین ۱۴روزه): امسال در برابر سال‌های قبل", "Daily events (14-day mean): this year vs earlier years"), 480)


def z_heat(pc, T, top=18):
    if pc is None or pc.empty: return go.Figure()
    p = pc.groupby("province").obs_war.sum().sort_values(ascending=False).head(top).index
    d = pc[pc.province.isin(p)]
    z = d.pivot(index="province", columns="event_class", values="z").reindex(p)
    n = d.pivot(index="province", columns="event_class", values="obs_war").reindex(p)
    fig = go.Figure(go.Heatmap(z=z.values, x=[wrap(c, 16) for c in z.columns], y=list(z.index), zmin=-3, zmax=6, colorscale="RdBu_r", customdata=n.values,
                               hovertemplate="%{y} / %{x}<br>z=%{z:.1f}, events=%{customdata}<extra></extra>", colorbar=dict(title="z")))
    fig.update_yaxes(autorange="reversed")
    return lay(fig, T("z-امتیاز تعداد رویداد (جنگ در برابر سال‌های قبل)", "z-score of event counts (war vs earlier years)"), 560, False)


def gap_chart(cov, T):
    fig = go.Figure(go.Scatter(x=cov.index, y=cov["count"], mode="lines", line=dict(width=1, color="#64b5f6"), name=T("تشخیص در روز", "detections/day")))
    for k, c, n in [("zero", "red", T("روز صفر", "zero day")), ("low", "orange", T("روز کم", "low day"))]:
        if k in cov:
            z = cov[cov[k].astype(bool)]
            fig.add_trace(go.Scatter(x=z.index, y=z["count"], mode="markers", marker=dict(color=c, size=7), name=f"{n} ({len(z)})"))
    return lay(fig, T("تشخیص روزانه و روزهای خلأ", "Daily detections and gap days"), 420)


# ---------------------------------------------------------------- map
def cell_geojson(df, size):
    feats = []; h = size / 2
    for i, (la, lo) in enumerate(zip(df.lat.values, df.lon.values)):
        feats.append({"type": "Feature", "id": i, "properties": {}, "geometry": {"type": "Polygon",
                      "coordinates": [[[lo - h, la - h], [lo + h, la - h], [lo + h, la + h], [lo - h, la + h], [lo - h, la - h]]]}})
    return {"type": "FeatureCollection", "features": feats}


def hover_events(d):
    return ("<b>#" + d.event_id.astype(str) + "</b>  " + d.event_class.astype(str) + "<br>" + d.province.astype(str) + " · " + d.start.dt.strftime("%Y-%m-%d")
            + "<br>FRP " + d.frp_sum.round(0).astype(str) + " MW · " + d.area_km2.round(2).astype(str) + " km² · " + d.duration_days.astype(str) + " d"
            + "<br>" + d.lc_name.astype(str))


def build_map(ev, T, *, color_by="class", size_by="area", style="Dark (Carto)", show_events=True, heat=False, prov=None, crop=None, risk=None,
              cells=None, cand=None, incidents=None, static=None, max_points=9000, height=760, center=None, zoom=4.7):
    fig = go.Figure()
    layers = []
    if prov is not None:
        fig.add_trace(go.Choroplethmap(geojson=prov["gj"], locations=prov["df"].province, z=prov["df"].z, featureidkey=f"properties.{prov['key']}",
                                       colorscale="Magma", marker_opacity=.45, marker_line_width=.6, marker_line_color="#bbb", name=prov["label"],
                                       colorbar=dict(title=prov["label"], x=.0, len=.5, y=.25), hovertemplate="%{location}: %{z:.0f}<extra></extra>"))
    if crop is not None and len(crop):
        fig.add_trace(go.Choroplethmap(geojson=cell_geojson(crop, crop.attrs.get("size", .1)), locations=np.arange(len(crop)), z=(crop.crop * 100).round(0).values,
                                       colorscale=[[0, "rgba(46,125,50,0.0)"], [.2, "#a5d6a7"], [1, "#1b5e20"]], zmin=0, zmax=100,
                                       marker_opacity=crop.attrs.get("opacity", .55), marker_line_width=0, name=T("مناطق کشاورزی", "Cropland areas"), showlegend=True,
                                       colorbar=dict(title=T("٪ کشت", "% cropland"), x=.0, len=.3, y=.8), hovertemplate=T("کشت", "cropland") + " %{z:.0f}%<extra></extra>"))
    if risk is not None and len(risk):
        fig.add_trace(go.Choroplethmap(geojson=cell_geojson(risk, risk.attrs.get("size", .25)), locations=np.arange(len(risk)), z=risk.prob.values, colorscale="YlOrRd",
                                       zmin=0, zmax=max(.3, float(risk.prob.quantile(.98))), marker_opacity=.55, marker_line_width=0, name=T("احتمال آتش (فصلی)", "Seasonal fire probability"),
                                       showlegend=True, colorbar=dict(title=T("احتمال", "prob."), x=1.0, len=.4), hovertemplate="p=%{z:.2f}<extra></extra>"))
    if heat and len(ev):
        fig.add_trace(go.Densitymap(lat=ev.lat, lon=ev.lon, z=np.log1p(ev.frp_sum.fillna(1)), radius=16, colorscale="Inferno", opacity=.75, showscale=False, name=T("چگالی FRP", "FRP density")))
    d = ev
    if show_events and len(d):
        if len(d) > max_points: d = d.sample(max_points, random_state=1)
        sz = {"area": np.clip(np.sqrt(d.area_km2.fillna(1)) * 4 + 4, 5, 26), "frp": np.clip(np.log1p(d.frp_sum.fillna(1)) * 2.4, 4, 26), "const": np.full(len(d), 7)}[size_by]
        hov = hover_events(d)
        if color_by == "class":
            for c in order_classes(d):
                m = (d.event_class == c).values
                fig.add_trace(go.Scattermap(lat=d.lat[m], lon=d.lon[m], mode="markers", marker=dict(size=sz[m], color=col(c), opacity=.8), name=c, text=hov[m],
                                            hoverinfo="text", customdata=d.event_id[m]))
        else:
            val = {"frp": np.log10(d.frp_sum.fillna(1) + 1), "year": d.fy, "month": d.month, "duration": d.duration_days, "night": d.night_share}[color_by]
            fig.add_trace(go.Scattermap(lat=d.lat, lon=d.lon, mode="markers", marker=dict(size=sz, color=val, colorscale="Turbo", opacity=.8, showscale=True,
                                        colorbar=dict(title=color_by, x=1.0, len=.5)), name=T("رویداد", "events"), text=hov, hoverinfo="text", customdata=d.event_id))
    if static is not None and len(static):
        fig.add_trace(go.Scattermap(lat=static.lat, lon=static.lon, mode="markers", marker=dict(size=9, color="#ff80ab", symbol="circle"), name=T("سایت تکرارشونده/ثابت", "recurrent site"),
                                    text="recurrence " + static.recurrence.astype(str), hoverinfo="text"))
    if cells is not None and len(cells):
        fig.add_trace(go.Scattermap(lat=cells.cell_lat, lon=cells.cell_lon, mode="markers", marker=dict(size=np.clip(10 + 3 * cells.z.fillna(0), 12, 40), color="#ff1744", opacity=.35),
                                    name=T("سلول‌های ناهنجار (z≥۳)", "anomalous cells (z≥3)"), text="obs " + cells.obs_war.astype(int).astype(str) + " vs mean " + cells.base_mean.round(1).astype(str) + " (z=" + cells.z.round(1).astype(str) + ")", hoverinfo="text"))
    if cand is not None and len(cand):
        for t in ["C", "B", "A"]:
            g = cand[cand.cand_tier == t]
            if len(g):
                fig.add_trace(go.Scattermap(lat=g.lat, lon=g.lon, mode="markers", marker=dict(size={"A": 17, "B": 13, "C": 10}[t], color=TIER_COL[t], opacity=.9), name=T(f"نامزد بازبینی — رده {t}", f"review candidate — tier {t}"),
                                            text=hover_events(g) + "<br><b>" + T("چرا", "why") + ":</b> " + g.cand_reasons.map(lambda s: "<br>".join(textwrap.wrap(str(s), 60))), hoverinfo="text", customdata=g.event_id))
    if incidents is not None and len(incidents):
        fig.add_trace(go.Scattermap(lat=incidents.lat, lon=incidents.lon, mode="markers", marker=dict(size=14, color="#e040fb", symbol="circle"), name=T("رخدادهای گزارش‌شده (فایل شما)", "reported incidents (your file)"),
                                    text=incidents.name.astype(str) + "<br>" + pd.to_datetime(incidents.date).dt.strftime("%Y-%m-%d"), hoverinfo="text"))
    mp = dict(center=center or dict(lat=32.4, lon=53.7), zoom=zoom)
    st_ = BASEMAPS.get(style, "carto-darkmatter")
    if st_ == "satellite": mp.update(style="white-bg", layers=[dict(sourcetype="raster", source=[ESRI], below="traces")])
    else: mp.update(style=st_)
    fig.update_layout(map=mp, margin=dict(l=0, r=0, t=0, b=0), height=height, template=TEMPLATE, legend=dict(x=.01, y=.99, bgcolor="rgba(20,20,20,.7)", font=dict(size=12)),
                      paper_bgcolor="rgba(0,0,0,0)", clickmode="event+select", uirevision="map")
    return fig


def animation_map(ev, T, style="Dark (Carto)", max_points=6000):
    d = ev.sort_values("start")
    if len(d) > max_points: d = d.sample(max_points, random_state=1).sort_values("start")
    d = d.assign(size=np.clip(np.sqrt(d.area_km2.fillna(1)) * 4 + 4, 5, 22))
    fig = px.scatter_map(d, lat="lat", lon="lon", color="event_class", size="size", animation_frame="ym", color_discrete_map=CLASS_COLORS, zoom=4.5, center=dict(lat=32.4, lon=53.7),
                         hover_data=["event_id", "province"], map_style=BASEMAPS.get(style, "carto-darkmatter") if style != "Satellite (Esri)" else "open-street-map", height=700)
    fig.update_layout(template=TEMPLATE, margin=dict(l=0, r=0, t=0, b=0))
    return fig

_FIG_EXPORT = ['TEMPLATE', 'CLASS_COLORS', 'TIER_COL', 'MON', 'FYM', 'BASEMAPS', 'ESRI', 'col', 'lay', 'wrap', 'order_classes', 'monthly_stack', 'class_donut', 'province_bars', 'treemap', 'heat_prov_month', 'calendar_heat', 'seasonality', 'box', 'fy_stability', 'sankey', 'scatter', 'weather_scatter', 'corr_heat', 'forecast_chart', 'backtest_bars', 'prov_war', 'war_timeline', 'z_heat', 'gap_chart', 'cell_geojson', 'hover_events', 'build_map', 'animation_map']
F = types.SimpleNamespace(**{k: globals()[k] for k in _FIG_EXPORT})

# =====================================================================================================================
# PART 3 - helpers shared by the app
# =====================================================================================================================
OBS = {"crop": "Burning / burn scar on cropland", "grass": "Burning / burn scar on grass or shrub land", "forest": "Burning on forest, woodland, orchard or palm grove",
       "industrial": "Industrial facility, flare, well pad or power plant", "wetland": "Wetland / reed / marsh burning", "built": "Built-up area or waste dump",
       "bare": "Bare ground, no visible vegetation burn", "water": "Water body / offshore platform", "unclear": "Cannot tell (cloud / no recent imagery)"}
COMPAT = {"Cropland burning": {"crop"}, "Rangeland/shrub fire": {"grass"}, "Forest/woodland fire": {"forest"}, "Suspect non-vegetation thermal source": {"industrial", "built"},
          "Barren-area event (uncertain)": {"bare", "grass"}, "Urban-edge fire": {"built"}, "Wetland fire": {"wetland"}, "Other/unmatched": {"water", "industrial"}}
CLASS_GENERAL = ("کلاس‌ها فرضیه‌هایی بر پایهٔ پوشش زمین (ESA WorldCover، ۱۰ متر) و قاعدهٔ تیپ‌اند، نه حقیقت زمینی. «سهم شب» بیشتر نشان می‌دهد کدام گذر ماهواره آتش را دیده، نه اینکه آتش در شب سوخته؛ پس از آن نتیجهٔ «سوزاندن شبانه» نگیرید. تا اعتبارسنجی (تب Validation) انجام نشده، دقت هر کلاس مجهول است.",
                 "Classes are hypotheses built from land cover (ESA WorldCover, 10 m) and a typology rule, not ground truth. 'Night share' mostly reflects which satellite overpass saw the fire, not when it burned, so do not conclude 'night burning' from it. Until validation (Validation tab) is done, each class's precision is unknown.")
CLASS_NOTES = {
    "Cropland burning": ("پوشش «کشت»؛ سازگار با سوزاندن بقایا ولی مشاهدهٔ مستقیم نیست.", "'Cropland' land cover; consistent with residue burning but not directly observed."),
    "Rangeland/shrub fire": ("علفزار/بوته‌زار؛ در زاگرس ممکن است بیشه‌زار کم‌تراکم بلوط هم در این کلاس باشد.", "Grassland/shrubland; in the Zagros this class may also hold open oak woodland."),
    "Forest/woodland fire": ("«پوشش درختی»؛ باغ و نخلستان را هم شامل می‌شود، نه فقط جنگل.", "'Tree cover'; also includes orchards and palm groves, not only forest."),
    "Barren-area event (uncertain)": ("آتش روی زمین بایر/کم‌پوشش؛ ماهیت نامشخص.", "Event on bare/sparse land; nature uncertain."),
    "Suspect non-vegetation thermal source": ("رویداد تکرارشونده/شبانه روی زمین بایر یا ساخته‌شده؛ بیشترِ آن از قاعدهٔ تیپ می‌آید. صنعتی‌بودنش اثبات نشده.", "Recurrent/night-detected event on bare or built-up land, mostly assigned by the typology rule. Not proven to be industrial."),
    "Urban-edge fire": ("پوشش ساخته‌شده؛ تعداد کم، روندش را با احتیاط بخوانید.", "Built-up land cover; small counts, read trends cautiously."),
    "Wetland fire": ("تالاب علفی؛ بیشتر خوزستان.", "Herbaceous wetland; mostly Khuzestan."),
    "Other/unmatched": ("بیشتر پیکسل‌های «آب»؛ ممکن است سکو/منبع ساحلی باشد، نه تالاب.", "Mostly 'water' pixels; may be platforms/near-shore sources rather than wetlands.")}
GUIDE = ("""### راهنما و محدودیت‌ها
- **داده:** تشخیص‌های VIIRS (S-NPP، در روزهای خلأ با NOAA-20 ترمیم‌شده) پس از حذف انواع غیرپوشش‌گیاهی، اطمینان پایین، خارج از ایران و منابع ثابت پایدار؛ سپس خوشه‌بندی به «رویداد».
- **کلاس‌ها** (به ترتیب): ۱) سایت مشکوک تکرارشونده ← «منبع حرارتی مشکوک»؛ ۲) تیپ تکرارشونده + زمین بایر/ساخته‌شده ← همان؛ ۳) جنگل/پوشش درختی؛ ۴) کشت؛ ۵) علفزار/بوته‌زار؛ ۶) تالاب؛ ۷) شهری؛ ۸) بایر.
- **FRP، مساحت، مدت:** از تشخیص‌های رویداد؛ FRP کل جمع توان تابشی (MW)، نه شدت آتش در زمین.
- **پنجرهٔ جنگ:** مقایسهٔ همان بازهٔ تقویمی با سال‌های قبل (z-score و «بیش از همهٔ سال‌های پایه»). «نامزد بازبینی» یعنی غیرعادی، نه منتسب به جنگ؛ هر آتش کشاورزی/صنعتی هم می‌تواند غیرعادی دیده شود.
- **پیش‌بینی:** الگوی فصلی ده‌ساله؛ روش با آزمون غلتان سه ساله انتخاب می‌شود؛ بازهٔ ۸۰٪ از خطاهای همان آزمون است و رژیم‌های جدید را پوشش نمی‌دهد.
- **نقشهٔ احتمال:** احتمال تجربی دیدن دست‌کم یک رویداد در سلول در همان ماه تقویمی؛ «خطر آتش‌سوزی» فیزیکی نیست.
- **هواشناسی:** با هزاران رویداد حتی ρ کوچک «معنادار» می‌شود؛ اندازهٔ اثر و تعدیل فصل را ببینید.
- **اعتبارسنجی:** دقت هر کلاس فقط با برچسب‌گذاری مستقل (حالت کور) و دست‌کم ۳۰ نمونه قابل‌گزارش است.""",
"""### Guide and limits
- **Data:** VIIRS detections (S-NPP, patched with NOAA-20 on gap days) after removing non-vegetation-fire types, low confidence, points outside Iran and persistent static sources; then clustered into events.
- **Classes** (rule order): 1) known recurrent site -> suspect thermal source; 2) recurrent type on bare/built-up land -> same; 3) forest/tree cover; 4) cropland; 5) grass/shrub; 6) wetland; 7) urban; 8) barren.
- **FRP, area, duration:** from the event's detections; total FRP is summed radiative power (MW), not on-ground fire intensity.
- **War window:** same calendar window compared with earlier years (z-score and 'above every baseline year'). A 'review candidate' means unusual, not attributed to war; farm or industrial fires can also look unusual.
- **Forecast:** extends the 10-year seasonal pattern; the method is chosen by a 3-year rolling backtest; the 80% band comes from those errors and does not cover new regimes.
- **Probability map:** empirical probability of at least one event in a cell in that calendar month; not a physical fire-danger index.
- **Weather:** with thousands of events even a tiny rho is 'significant'; judge effect size and season adjustment.
- **Validation:** per-class precision can only be reported from independent (blind) labels, at least 30 per class.""")


def wilson(k, n, z=1.96):
    if n <= 0: return (float("nan"), float("nan"))
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5)
    return ((c - h) / d, (c + h) / d)


def _pick_coverage(dash):
    raw = dash.parent / "firms_raw"
    if not raw.exists(): return None
    files = sorted(raw.glob("*coverage*.csv"))
    pref = [p for p in files if "snpp" in p.name.lower()]
    return (pref or files or [None])[0]


def _load(dash_s, cls_s, geo_s, stamp):
    dash, cls, geo = Path(dash_s), Path(cls_s), Path(geo_s)
    o = {}
    o["ev"] = pd.read_csv(dash / "events_dash.csv.gz", parse_dates=["start", "end"], low_memory=False)
    for k, fn in [("lu", "landuse_grid.csv"), ("pb", "prov_war_baseline.csv"), ("pc", "prov_class_war.csv"), ("ca", "cell_anomaly.csv"), ("fc", "forecast.csv"),
                  ("bt", "backtest_detail.csv"), ("bs", "backtest_summary.csv"), ("risk", "risk_cell_month.csv")]:
        p = dash / fn
        try: o[k] = pd.read_csv(p) if p.exists() else pd.DataFrame()
        except pd.errors.EmptyDataError: o[k] = pd.DataFrame()
    o["meta"] = json.loads((dash / "meta.json").read_text(encoding="utf-8")) if (dash / "meta.json").exists() else {}
    o["rbt"] = json.loads((dash / "risk_backtest.json").read_text(encoding="utf-8")) if (dash / "risk_backtest.json").exists() else {}
    o["wt"] = pd.read_csv(cls / "class_weather_tests.csv") if (cls / "class_weather_tests.csv").exists() else pd.DataFrame()
    o["gj"] = json.loads(geo.read_text(encoding="utf-8")) if geo.exists() else None
    cov = _pick_coverage(dash)
    o["cov"] = pd.read_csv(cov, index_col=0, parse_dates=True) if cov is not None else pd.DataFrame()
    o["cov_name"] = cov.name if cov is not None else "-"
    ga = dash.parent / "firms_raw" / "gap_days_action.csv"
    o["gaps"] = pd.read_csv(ga) if ga.exists() else pd.DataFrame()
    return o


# =====================================================================================================================
# PART 4 - the Streamlit app
# =====================================================================================================================
def run_app(st):
    st.set_page_config(page_title="Iran Fire Intelligence", page_icon="🔥", layout="wide", initial_sidebar_state="expanded")
    ROOT = Path(__file__).resolve().parent
    DASH = Path(os.environ.get("FIRE_DASH_DIR", ROOT / "data" / "dashboard"))
    CLS = Path(os.environ.get("FIRE_CLASS_DIR", ROOT / "data" / "classified_10y"))
    GEO = Path(os.environ.get("FIRE_GEO", ROOT / "data" / "geo" / "IRN_ADM1.geojson"))
    _inc = [p for d in ("external", "ext") for p in sorted((ROOT / "data" / d).glob("*incident*.csv"))] if (ROOT / "data").exists() else []
    INC = _inc[0] if _inc else ROOT / "data" / "external" / "war_incidents.csv"

    # ------------------------------------------------------------------ language + style
    lang = st.sidebar.radio("زبان / Language", ["فارسی", "English"], horizontal=True, key="lang")
    FA = lang == "فارسی"


    def T(fa, en): return fa if FA else en


    st.markdown("""<style>
    .block-container{padding-top:1.2rem;} 
    div[data-testid="stMetric"]{background:linear-gradient(135deg,#1b1f2a,#232a3b);border:1px solid #2f3850;border-radius:12px;padding:10px 14px;}
    div[data-testid="stMetricValue"]{font-size:1.5rem;}
    .caveat{border-left:4px solid #ff9100;background:#2a2113;padding:10px 14px;border-radius:6px;margin:6px 0 12px 0;}
    .hero{background:linear-gradient(90deg,#b71c1c,#ff6f00);padding:14px 20px;border-radius:12px;margin-bottom:10px;color:white;}
    </style>""", unsafe_allow_html=True)
    if FA:
        st.markdown("<style>div[data-testid='stMarkdownContainer'] p, .caveat {direction: rtl; text-align: right;}</style>", unsafe_allow_html=True)

    SENSOR = os.environ.get("FIRE_SENSOR", "VIIRS_FILLED_SP")


    def build_form(where, key):
        with where.form(f"bf_{key}"):
            sn = st.text_input("Sensor  (events_classified_<sensor>.parquet)", SENSOR, key=f"bf_s_{key}")
            ws = st.text_input(T("شروع پنجرهٔ جنگ/درگیری (YYYY-MM-DD)", "Conflict-window start (YYYY-MM-DD)"), "2026-02-28", key=f"bf_w_{key}")
            rs = st.text_input(T("از سرگیری درگیری (YYYY-MM-DD)", "Renewed hostilities (YYYY-MM-DD)"), "2026-09-01", key=f"bf_r_{key}")
            go_ = st.form_submit_button(T("ساخت / بازسازی داده‌های داشبورد", "Build / rebuild dashboard data"))
        if go_:
            holder = st.empty(); lines = []

            def prog(msg):
                lines.append(str(msg)); holder.code("\n".join(lines[-16:]))
            try:
                pd.Timestamp(ws); pd.Timestamp(rs)
                with st.spinner(T("در حال ساخت (۱ تا ۳ دقیقه)...", "Building (1-3 minutes)...")):
                    build_data(inp=str(CLS), sensor=sn, out=str(DASH), war_start=ws, renewed_start=rs, incidents=str(INC), root=str(ROOT), progress=prog)
            except Exception as e:
                st.error(T("ساخت داده ناموفق بود:", "Build failed:") + f" {e}"); st.stop()
            st.cache_data.clear(); st.rerun()


    if not (DASH / "events_dash.csv.gz").exists():
        st.warning(T(f"داده‌های داشبورد هنوز ساخته نشده‌اند. ورودی: {CLS}", f"Dashboard data are not built yet. Input folder: {CLS}"))
        build_form(st, "main"); st.stop()

    # ------------------------------------------------------------------ load
    def _mt(p): return p.stat().st_mtime if p.exists() else 0


    load = st.cache_data(show_spinner=False)(_load)
    D = load(str(DASH), str(CLS), str(GEO), _mt(DASH / "events_dash.csv.gz"))
    ev, meta = D["ev"], D["meta"]
    for c in ["frp_sum", "area_km2", "night_share", "duration_days", "recurrence"]:
        if c not in ev: ev[c] = np.nan
    ev["log_frp"] = np.log10(ev.frp_sum.clip(lower=0) + 1); ev["log_area"] = np.log10(ev.area_km2.clip(lower=0) + 0.1)
    WAR = pd.Timestamp(meta.get("war_start", "2026-02-28")); RENEW = pd.Timestamp(meta.get("renewed_start", "2026-09-01"))
    HAS_WAR = bool(meta.get("has_war_window", False))


    def prov_key(gj, names):
        if not gj: return None
        keys = {}
        for ft in gj["features"][:200]:
            for k, v in ft["properties"].items():
                if isinstance(v, str): keys.setdefault(k, set()).add(v)
        best = max(keys, key=lambda k: len(keys[k] & set(names)), default=None)
        return best if best and len(keys[best] & set(names)) > 0 else None


    PKEY = prov_key(D["gj"], set(ev.province.unique()))

    # ------------------------------------------------------------------ sidebar filters
    st.sidebar.markdown("### " + T("فیلترها", "Filters"))
    dmin, dmax = ev.start.min().date(), ev.start.max().date()
    dr = st.sidebar.date_input(T("بازهٔ زمانی", "Date range"), (dmin, dmax), min_value=dmin, max_value=dmax, key="dr")
    d0, d1 = (dr[0], dr[1]) if isinstance(dr, (tuple, list)) and len(dr) == 2 else (dmin, dmax)
    classes_all = list(ev.event_class.value_counts().index)
    sel_cls = st.sidebar.multiselect(T("کلاس", "Class"), classes_all, default=classes_all, key="cls")
    provs_all = sorted(ev.province.dropna().unique())
    sel_prov = st.sidebar.multiselect(T("استان", "Province"), provs_all, default=provs_all, key="prov")
    frp_hi = float(ev.frp_sum.quantile(.99)) if ev.frp_sum.notna().any() else 100.0
    frp_min = st.sidebar.slider(T("حداقل FRP کل (MW)", "Min total FRP (MW)"), 0.0, max(frp_hi, 1.0), 0.0, key="frp")
    dur_max = int(max(2, np.nan_to_num(ev.duration_days.max(), nan=2)))
    dur_rng = st.sidebar.slider(T("مدت (روز)", "Duration (days)"), 1, dur_max, (1, dur_max), key="dur")
    night_rng = st.sidebar.slider(T("سهم شب", "Night share"), 0.0, 1.0, (0.0, 1.0), key="night")
    phases = st.sidebar.multiselect(T("فاز", "Phase"), ["pre-war", "war", "renewed hostilities"], default=["pre-war", "war", "renewed hostilities"], key="phase")
    excl_gap = st.sidebar.checkbox(T("حذف رویدادهای مجاور خلأ داده", "Exclude events touching data gaps"), False, key="gapx") if "touches_true_gap" in ev else False

    night_ok = ev.night_share.between(*night_rng) | (ev.night_share.isna() & (tuple(night_rng) == (0.0, 1.0)))
    m = ((ev.start.dt.date >= d0) & (ev.start.dt.date <= d1) & ev.event_class.isin(sel_cls) & ev.province.isin(sel_prov) & (ev.frp_sum.fillna(0) >= frp_min)
         & ev.duration_days.between(*dur_rng) & night_ok & ev.war_phase.isin(phases))
    if excl_gap: m &= ~ev.touches_true_gap.fillna(False).astype(bool)
    f = ev[m].copy()
    st.sidebar.caption(T(f"{len(f):,} از {len(ev):,} رویداد", f"{len(f):,} of {len(ev):,} events"))
    st.sidebar.caption(f"data: {meta.get('first','?')} → {meta.get('last','?')}")
    with st.sidebar.expander(T("بازسازی داده‌ها", "Rebuild data")):
        build_form(st, "side")

    st.markdown(f"<div class='hero'><h2 style='margin:0'>🔥 {T('سامانهٔ هوشمند آتش‌سوزی ایران', 'Iran Fire Intelligence')}</h2>"
                f"<div>{T('تحلیل رویدادهای آتش ماهواره‌ای VIIRS · نقشه · پیش‌بینی · پنجرهٔ جنگ', 'VIIRS satellite fire events · map · forecast · war window')}</div></div>", unsafe_allow_html=True)
    st.markdown(f"<div class='caveat'>⚠️ {T('این سامانه فقط محل و زمان تشخیص ماهواره‌ای حرارت را نشان می‌دهد؛ علت آتش (جنگ، کشاورزی، صنعت، ...) را نمی‌تواند تعیین کند. «نامزد بازبینی» یعنی غیرعادی بودن، نه انتساب.', 'This dashboard shows where/when satellites detected heat. It cannot determine the CAUSE of a fire (war, agriculture, industry, ...). A \"review candidate\" means unusual, not attributed.')}</div>", unsafe_allow_html=True)
    if f.empty:
        st.warning(T("هیچ رویدادی با این فیلترها نیست.", "No events match the filters.")); st.stop()


    def links(r):
        la, lo = r.lat, r.lon
        s0 = (pd.Timestamp(r.start) - pd.Timedelta(days=3)).strftime("%Y-%m-%d"); e0 = (pd.Timestamp(r.end) + pd.Timedelta(days=7)).strftime("%Y-%m-%d")
        return (f"[Google Satellite](https://www.google.com/maps/@{la:.5f},{lo:.5f},1500m/data=!3m1!1e3) · "
                f"[EO Browser (Sentinel-2, event dates)](https://apps.sentinel-hub.com/eo-browser/?zoom=14&lat={la:.5f}&lng={lo:.5f}&datasetId=S2L2A&fromTime={s0}T00%3A00%3A00.000Z&toTime={e0}T23%3A59%3A59.999Z) · "
                f"[Copernicus Browser](https://browser.dataspace.copernicus.eu/?zoom=14&lat={la:.5f}&lng={lo:.5f}) · "
                f"[FIRMS (event dates)](https://firms.modaps.eosdis.nasa.gov/map/#d:{s0}..{e0};@{lo:.4f},{la:.4f},12z)")


    def event_card(r):
        st.markdown(f"**#{int(r.event_id)} · {r.event_class}** — {r.province} · {r.start:%Y-%m-%d} → {r.end:%Y-%m-%d}")
        c = st.columns(5)
        c[0].metric("FRP (MW)", f"{r.frp_sum:,.0f}"); c[1].metric("km²", f"{r.area_km2:.2f}"); c[2].metric(T("روز", "days"), f"{int(r.duration_days)}")
        c[3].metric(T("سهم شب", "night"), f"{r.night_share:.2f}" if pd.notna(r.night_share) else "–"); c[4].metric(T("تکرار", "recurrence"), f"{r.recurrence:.0f}" if pd.notna(r.recurrence) else "–")
        st.caption(f"{T('پوشش زمین', 'Land cover')}: {r.lc_name} · {T('تیپ', 'type')} {r.get('type_id', '')}")
        if isinstance(r.get("cand_reasons", ""), str) and r.get("cand_reasons", ""):
            st.markdown(f"**{T('دلیل نامزدی', 'Why flagged')} ({r.cand_tier}):** {r.cand_reasons}")
        st.markdown(links(r))


    def match_incidents(w, inc, km, days):
        names = np.array([""] * len(w), dtype=object); dist = np.full(len(w), np.nan)
        lat = np.radians(w.lat.values); lon = np.radians(w.lon.values)
        st_, en_ = w.start.values, w.end.values
        for r in inc.itertuples():
            la, lo = np.radians(r.lat), np.radians(r.lon)
            h = np.sin((la - lat) / 2) ** 2 + np.cos(la) * np.cos(lat) * np.sin((lo - lon) / 2) ** 2
            d = 2 * 6371 * np.arcsin(np.sqrt(h)); dt = np.datetime64(pd.Timestamp(r.date))
            ok = (d <= km) & (st_ - np.timedelta64(days, "D") <= dt) & (en_ + np.timedelta64(days, "D") >= dt)
            upd = ok & (np.isnan(dist) | (d < dist)); names[upd] = str(r.name); dist[upd] = d[upd]
        return names, dist


    def read_incidents(file=None):
        try:
            d = pd.read_csv(file) if file is not None else (pd.read_csv(INC) if INC.exists() else None)
            if d is None: return None
            d["date"] = pd.to_datetime(d["date"], errors="coerce"); d = d.dropna(subset=["date", "lat", "lon"])
            return d[~d.name.astype(str).str.upper().str.startswith("EXAMPLE")].reset_index(drop=True)
        except Exception as e:
            st.warning(f"incidents file: {e}"); return None


    tabs = st.tabs([T("نمای کلی", "Overview"), T("نقشه", "Map"), T("زمان", "Time"), T("کلاس‌ها", "Classes"), T("هواشناسی", "Weather"), T("پیش‌بینی", "Forecast"),
                    T("پنجرهٔ جنگ", "War window"), T("کیفیت داده", "Data quality"), T("اعتبارسنجی", "Validation"), T("خروجی", "Export"), T("راهنما", "Guide")])

    # ================================================================== 1 overview
    with tabs[0]:
        k = st.columns(6)
        top = f.event_class.value_counts()
        k[0].metric(T("رویداد", "Events"), f"{len(f):,}"); k[1].metric(T("مجموع FRP (GW)", "Total FRP (GW)"), f"{f.frp_sum.sum() / 1000:,.1f}")
        k[2].metric(T("میانهٔ مساحت km²", "Median area km²"), f"{f.area_km2.median():.2f}"); k[3].metric(T("استان", "Provinces"), f"{f.province.nunique()}")
        k[4].metric(T("بزرگ‌ترین کلاس", "Top class"), f"{top.index[0][:18]}", f"{100 * top.iloc[0] / len(f):.0f}%")
        k[5].metric(T("سهم بزرگ‌ترین استان", "Top province"), f"{f.province.value_counts().index[0]}", f"{100 * f.province.value_counts().iloc[0] / len(f):.0f}%")
        st.plotly_chart(F.monthly_stack(f, T), use_container_width=True, key="o_month")
        a, b = st.columns([1, 1.4])
        a.plotly_chart(F.class_donut(f, T), use_container_width=True, key="o_donut"); b.plotly_chart(F.province_bars(f, T), use_container_width=True, key="o_prov")
        st.plotly_chart(F.treemap(f, T), use_container_width=True, key="o_tree")

    # ================================================================== 2 map
    with tabs[1]:
        c = st.columns([1.2, 1, 1, 1])
        style = c[0].selectbox(T("نقشهٔ پایه", "Basemap"), list(F.BASEMAPS), key="m_style")
        color_by = c[1].selectbox(T("رنگ", "Color by"), ["class", "frp", "year", "month", "duration", "night"], key="m_color")
        size_by = c[2].selectbox(T("اندازه", "Size by"), ["area", "frp", "const"], key="m_size")
        maxp = c[3].slider(T("حداکثر نقطه", "Max points"), 1000, 20000, 9000, 1000, key="m_max")
        L = st.columns(4)
        s_ev = L[0].checkbox(T("رویدادها", "Events"), True, key="l_ev"); s_heat = L[0].checkbox(T("چگالی FRP", "FRP density"), False, key="l_heat")
        s_prov = L[1].selectbox(T("لایهٔ استان", "Province layer"), ["–", T("تعداد رویداد", "events"), "FRP"], key="l_prov")
        s_crop = L[2].checkbox(T("مناطق کشاورزی", "Cropland areas"), True, key="l_crop"); crop_min = L[2].slider(T("حداقل ٪ کشت", "min % cropland"), 5, 90, 25, key="l_cmin")
        s_cand = L[3].checkbox(T("نامزدهای بازبینی (پنجرهٔ جنگ)", "Review candidates (war window)"), False, key="l_cand")
        s_cell = L[3].checkbox(T("سلول‌های ناهنجار", "Anomalous cells"), False, key="l_cell")
        R = st.columns(4)
        s_risk = R[0].checkbox(T("احتمال فصلی آتش", "Seasonal fire probability"), False, key="l_risk")
        risk_grp = R[1].selectbox(T("گروه", "Group"), list(D["risk"].group.unique()) if len(D["risk"]) else ["All events"], key="l_rg")
        risk_mon = R[2].selectbox(T("ماه", "Month"), list(range(1, 13)), index=4, key="l_rm")
        s_stat = R[3].checkbox(T("سایت‌های تکرارشونده", "Recurrent sites"), False, key="l_stat")
        up = st.file_uploader(T("فایل رخدادهای گزارش‌شده (CSV: date,lat,lon,name,source) — اختیاری", "Reported incidents CSV (date,lat,lon,name,source) — optional"), type=["csv"], key="m_up")
        inc = read_incidents(up)
        prov = None
        if s_prov != "–" and not (D["gj"] and PKEY): st.caption(T("فایل مرز استان‌ها (data/geo/IRN_ADM1.geojson) پیدا یا با نام استان‌ها منطبق نشد.", "Province boundary file not found / names do not match."))
        if s_prov != "–" and D["gj"] and PKEY:
            g = f.groupby("province").agg(z=("event_id", "size") if s_prov != "FRP" else ("frp_sum", "sum")).reset_index()
            prov = dict(gj=D["gj"], key=PKEY, df=g, label=s_prov)
        crop = None
        if s_crop and len(D["lu"]) and "crop" in D["lu"]:
            crop = D["lu"][D["lu"].crop * 100 >= crop_min].copy()
            crop.attrs["size"] = float(np.round(np.diff(np.sort(D["lu"].lat.unique())).min(), 3)) if D["lu"].lat.nunique() > 1 else .1
        risk = None
        if s_risk and len(D["risk"]):
            risk = D["risk"][(D["risk"].group == risk_grp) & (D["risk"].month == risk_mon)].copy(); risk.attrs["size"] = float(meta.get("grid", .25))
        cand = f[f.cand_tier.isin(["A", "B", "C"])] if (s_cand and "cand_tier" in f) else None
        cells = D["ca"][D["ca"].flag] if (s_cell and len(D["ca"])) else None
        static = f[(f.recurrence >= 3)][["lat", "lon", "recurrence"]].drop_duplicates(["lat", "lon"]) if s_stat else None
        fig = F.build_map(f, T, color_by=color_by, size_by=size_by, style=style, show_events=s_ev, heat=s_heat, prov=prov, crop=crop, risk=risk, cells=cells, cand=cand,
                          incidents=inc, static=static, max_points=maxp)
        pts = []
        try:
            sel = st.plotly_chart(fig, use_container_width=True, on_select="rerun", key="mainmap", selection_mode=("points",))
            pts = sel["selection"]["points"] if sel and sel["selection"] else []
        except Exception:
            st.plotly_chart(fig, use_container_width=True, key="mainmap2")
        if crop is not None:
            st.caption(T("مناطق کشاورزی = سهم پوشش «کشت» در سلول‌ها (" + str(meta.get("landuse_source", "")) + ")؛ همهٔ زمین‌های کشاورزی را نشان می‌دهد، نه فقط جاهای سوخته.",
                         "Cropland areas = share of 'cropland' land cover per cell (" + str(meta.get("landuse_source", "")) + "); shows all farmland, not only burned land."))
        ids = []
        for p in pts:
            cd = p.get("customdata"); cd = cd[0] if isinstance(cd, (list, tuple)) else cd
            if cd is not None: ids.append(int(cd))
        manual = st.text_input(T("بازرسی رویداد با شناسه", "Inspect event by id"), "", key="m_id")
        if manual.strip().isdigit(): ids = [int(manual)]
        if ids:
            for r in ev[ev.event_id.isin(ids[:3])].itertuples(): event_card(pd.Series(r._asdict()))
        else:
            st.caption(T("روی یک نقطه کلیک کنید تا جزئیات و لینک تصاویر ماهواره‌ای نمایش داده شود.", "Click a point to see details and satellite-imagery links."))

    # ================================================================== 3 time
    with tabs[2]:
        a, b = st.columns(2)
        metric = a.radio(T("معیار", "Metric"), ["events", "frp"], horizontal=True, key="t_metric")
        cal = b.radio(T("محور", "Axis"), [T("ماه تقویمی", "calendar month"), T("ماه-سال", "year-month")], horizontal=True, key="t_axis")
        st.plotly_chart(F.heat_prov_month(f, T, metric, cal == T("ماه تقویمی", "calendar month")), use_container_width=True, key="t_heat")
        st.plotly_chart(F.calendar_heat(f, T), use_container_width=True, key="t_cal")
        st.plotly_chart(F.seasonality(f, T, [c for c in F.order_classes(f) if (f.event_class == c).sum() >= 30]), use_container_width=True, key="t_seas")
        if st.checkbox(T("انیمیشن ماهانهٔ نقشه (سنگین)", "Monthly map animation (heavy)"), False, key="t_anim"):
            st.plotly_chart(F.animation_map(f, T), use_container_width=True, key="t_animfig")

    # ================================================================== 4 classes
    with tabs[3]:
        mets = [c for c in ["frp_sum", "area_km2", "duration_days", "night_share", "recurrence"] if f[c].notna().any()]
        a, b = st.columns([1, 3])
        met = a.selectbox(T("معیار", "Metric"), mets, key="c_met")
        b.plotly_chart(F.box(f, met, T, log=met in ("frp_sum", "area_km2", "duration_days")), use_container_width=True, key="c_box")
        prof = f.groupby("event_class").agg(n=("event_id", "size"), median_area=("area_km2", "median"), median_frp=("frp_sum", "median"), median_days=("duration_days", "median"),
                                            night=("night_share", "median"), recurrence=("recurrence", "median"), top_province=("province", lambda s: s.value_counts().index[0])).sort_values("n", ascending=False)
        prof["share_%"] = (100 * prof.n / prof.n.sum()).round(1)
        st.dataframe(prof.round(2).reset_index(), use_container_width=True, hide_index=True)
        with st.expander(T("نحوهٔ خواندن کلاس‌ها (مهم)", "How to read the classes (important)")):
            st.markdown(T(CLASS_GENERAL[0], CLASS_GENERAL[1]))
            for c_ in F.order_classes(f): st.markdown(f"- **{c_}** — " + T(*CLASS_NOTES.get(c_, ("", ""))))
        st.plotly_chart(F.fy_stability(f, T, st.checkbox(T("درصدی", "percent"), True, key="c_pct")), use_container_width=True, key="c_fy")
        st.plotly_chart(F.sankey(f, T), use_container_width=True, key="c_sankey")
        a, b = st.columns(2)
        xs = a.selectbox("x", mets, index=min(1, len(mets) - 1), key="c_x"); ys = b.selectbox("y", mets, index=0, key="c_y")
        st.plotly_chart(F.scatter(f, xs, ys, T), use_container_width=True, key="c_scatter")

    # ================================================================== 5 weather
    with tabs[4]:
        W = [c for c in ["wind_mean", "rh_mean", "tmax_mean", "precip_30d_before"] if c in f and f[c].notna().any()]
        TG = ["log_frp", "log_area", "duration_days"]
        st.markdown(f"<div class='caveat'>{T('همبستگی ≠ علیت. با ده‌ها هزار رویداد حتی ρ≈۰٫۰۵ هم «معنادار» می‌شود؛ اندازهٔ اثر (|ρ|) و تعدیل فصل مهم است.', 'Correlation ≠ causation. With thousands of events even rho≈0.05 is “significant”; judge by effect size (|rho|) and season adjustment.')}</div>", unsafe_allow_html=True)
        if W:
            a, b = st.columns(2)
            w = a.selectbox(T("متغیر هواشناسی", "Weather variable"), W, key="w_var"); tg = b.selectbox(T("هدف", "Target"), TG, key="w_tgt")
            st.plotly_chart(F.weather_scatter(f, w, tg, T), use_container_width=True, key="w_sc")
            st.plotly_chart(F.corr_heat(f, T, W, TG, [c for c in F.order_classes(f) if (f.event_class == c).sum() >= 30]), use_container_width=True, key="w_corr")
        if len(D["wt"]):
            st.subheader(T("آزمون‌های کامل (تعدیل فصل، بدون خوزستان، FDR)", "Full tests (month-adjusted, without Khuzestan, FDR)"))
            only = st.checkbox(T("فقط robust", "robust only"), False, key="w_rob")
            big = st.checkbox(T("فقط اثر معنادار عملی: |ρ|≥۰٫۱۵ و |ρ تعدیل‌شده|≥۰٫۱", "Practically meaningful only: |rho|>=0.15 and |month-adjusted rho|>=0.10"), False, key="w_big")
            t = D["wt"].sort_values("p_bh"); t = t[t.robust] if only and "robust" in t else t
            if big and {"rho", "rho_month_adj"} <= set(t.columns): t = t[(t.rho.abs() >= .15) & (t.rho_month_adj.abs() >= .10)]
            st.dataframe(t.round(4), use_container_width=True, hide_index=True)

    # ================================================================== 6 forecast
    with tabs[5]:
        fc, bt, bs = D["fc"], D["bt"], D["bs"]
        if fc.empty:
            st.info(T("پیش‌بینی ساخته نشده است.", "Forecasts not built."))
        else:
            st.markdown(f"<div class='caveat'>{T('پیش‌بینی بر پایهٔ الگوی فصلی ۱۰ سال گذشته است و فرض می‌کند رژیم تغییر نکرده؛ جنگ، سیاست یا اقلیم غیرعادی آن را بی‌اعتبار می‌کند. بازهٔ ۸۰٪ از خطاهای آزمایشی ۳ سال آخر می‌آید. فقط «ماه بعد» تا یک سال.', 'Forecasts extend the 10-year seasonal pattern and assume no regime change; war, policy or unusual climate can invalidate them. The 80% band comes from the last 3 years of backtest errors.')}</div>", unsafe_allow_html=True)
            st.caption(T(f"آخرین ماه داده: {meta.get('last')}؛ پیش‌بینی از ماه بعد آن شروع می‌شود.", f"Last data month: {meta.get('last')}; the forecast starts the month after.")); sers = list(fc.series.unique()); s = st.selectbox(T("سری", "Series"), sers, key="f_series")
            h = ev if s == "All events" else (ev[ev.event_class == s] if s in classes_all else ev[ev.province == s])
            hist = h.groupby(h.start.dt.to_period("M")).size()
            hist = hist.reindex(pd.period_range(ev.start.min().to_period("M"), ev.start.max().to_period("M"), freq="M"), fill_value=0)
            st.plotly_chart(F.forecast_chart(fc, bt, hist, s, T), use_container_width=True, key="f_chart")
            x = fc[fc.series == s][["month", "pred", "lo", "hi", "method"]].round(1); st.dataframe(x, use_container_width=True, hide_index=True)
            if len(bs):
                st.plotly_chart(F.backtest_bars(bs, T), use_container_width=True, key="f_bt")
                st.dataframe(bs.round(3), use_container_width=True, hide_index=True)
        st.subheader(T("نقشهٔ احتمال فصلی آتش", "Seasonal fire-probability map"))
        if D["rbt"]:
            g = list(D["rbt"].keys())[0]; r = D["rbt"][g].get("ever_active_cells") or {}
            st.caption(T(f"آزمون روی آخرین سال آتش (سلول‌هایی که در سال‌های آموزش رویداد داشتند): AUC={r.get('auc')}, دقت ۱۰٪ بالا={r.get('precision_top10pct')} در برابر نرخ پایه {r.get('base_rate')}", f"Last-fire-year test (cells with events in the training years): AUC={r.get('auc')}, top-10% precision={r.get('precision_top10pct')} vs base rate {r.get('base_rate')}"))
            st.json(D["rbt"], expanded=False)
        st.caption(T("برای دیدن نقشه: تب «نقشه» ← «احتمال فصلی آتش».", "To view the map: tab “Map” → “Seasonal fire probability”."))

    # ================================================================== 7 war window
    with tabs[6]:
        if not HAS_WAR:
            st.info(T("دادهٔ پنجرهٔ جنگ در بازهٔ تحلیل نیست.", "No war window inside the analysed period."))
        else:
            st.markdown(f"<div class='caveat'>{T(f'پنجرهٔ جنگ از {WAR:%Y-%m-%d} (تاریخ تعریف‌شده توسط شما) و از سرگیری درگیری از {RENEW:%Y-%m-%d} است. سامانه رویدادهای «غیرعادی» را علامت می‌زند: مکان جدید، FRP بسیار بالا، خارج از فصل، زمین غیرگیاهی، هم‌زمانی با رخداد گزارش‌شده. این‌ها صف بازبینی‌اند، نه اثبات اینکه آتش ناشی از جنگ است؛ حمله به تأسیسات ثابت ممکن است در فیلتر ایستا حذف شده باشد و آتش کشاورزی/صنعتی هم غیرعادی به‌نظر برسد.', f'War window starts {WAR:%Y-%m-%d} (user-defined date) with renewed hostilities from {RENEW:%Y-%m-%d}. Events are flagged as UNUSUAL (new site, very high FRP, off-season, non-vegetation land, coincidence with a reported incident). This is a review queue, not proof of war causation; strikes on known static facilities may have been removed by the static-source filter, and farm/industrial fires can also look unusual.')}</div>", unsafe_allow_html=True)
            w = ev[ev.start >= WAR]; pb, pc, ca = D["pb"], D["pc"], D["ca"]
            k = st.columns(4)
            k[0].metric(T("رویداد از شروع جنگ", "Events since war start"), f"{len(w):,}")
            base = pb.base_mean.sum() if len(pb) else np.nan
            k[1].metric(T("میانگین سال‌های قبل (همان بازه)", "Earlier-years mean (same window)"), f"{base:,.0f}" if pd.notna(base) else "–", f"{100 * (len(w) / base - 1):+.0f}%" if base else None)
            k[2].metric(T("استان‌های ناهنجار", "Flagged provinces"), int(pb.flag.sum()) if len(pb) else 0)
            k[3].metric(T("نامزد رده A/B", "Tier A / B"), f"{int((w.cand_tier == 'A').sum())} / {int((w.cand_tier == 'B').sum())}")
            st.plotly_chart(F.war_timeline(ev, WAR, RENEW, T, meta.get("baseline_years", [])), use_container_width=True, key="w_tl")
            a, b = st.columns(2)
            if len(pb): a.plotly_chart(F.prov_war(pb, T), use_container_width=True, key="w_pb")
            if len(pc): b.plotly_chart(F.z_heat(pc, T), use_container_width=True, key="w_z")
            st.subheader(T("صف بازبینی (نامزدها)", "Review queue (candidates)"))
            st.caption(T("امتیاز = مکان جدید (+۱) + FRP در ۱۰٪ بالای کلاس (+۱) + خارج از فصل کلاس (+۱) + زمین غیرگیاهی (+۱) + هم‌زمانی با رخداد گزارش‌شده (+۲). رده C=۲، B=۳، A≥۴.", "Score = new site (+1) + FRP in the class top 10% (+1) + off-season for the class (+1) + non-vegetation context (+1) + reported-incident match (+2). Tier C=2, B=3, A>=4."))
            c = st.columns(4)
            tiers = c[0].multiselect(T("رده", "Tier"), ["A", "B", "C"], default=["A", "B"], key="w_tier")
            pv = c[1].multiselect(T("استان", "Province"), sorted(w.province.unique()), default=[], key="w_prov")
            km = c[2].slider(T("شعاع رخداد (km)", "Incident radius (km)"), 1, 50, int(15), key="w_km"); dd = c[3].slider(T("± روز", "± days"), 0, 10, 3, key="w_dd")
            q = w[w.cand_tier.isin(tiers)]
            if pv: q = q[q.province.isin(pv)]
            inc2 = read_incidents(st.file_uploader(T("رخدادهای گزارش‌شده (CSV)", "Reported incidents (CSV)"), type=["csv"], key="w_up"))
            if inc2 is not None and len(inc2) and len(q):
                nm, ds = match_incidents(q, inc2, km, dd); q = q.assign(incident_name=nm, incident_km=np.round(ds, 1))
            cols = [c for c in ["event_id", "cand_tier", "cand_score", "start", "province", "event_class", "frp_sum", "area_km2", "lc_name", "dist_prewar_km", "incident_name", "incident_km", "cand_reasons", "lat", "lon"] if c in q]
            st.dataframe(q.sort_values(["cand_score", "frp_sum"], ascending=False)[cols].round(2), use_container_width=True, hide_index=True)
            st.download_button(T("دانلود صف بازبینی (CSV)", "Download review queue (CSV)"), q[cols].to_csv(index=False).encode("utf-8-sig"), "review_candidates.csv", "text/csv", key="w_dl")
            figc = F.build_map(q, T, show_events=False, cand=q, cells=ca[ca.flag] if len(ca) else None, incidents=inc2, crop=None, style=st.selectbox(T("نقشهٔ پایه", "Basemap"), list(F.BASEMAPS), key="w_style"), height=620)
            st.plotly_chart(figc, use_container_width=True, key="w_map")

    # ================================================================== 8 quality
    with tabs[7]:
        a, b = st.columns(2)
        a.json(meta, expanded=False)
        q = {k: int(ev[k].fillna(False).astype(bool).sum()) for k in ["touches_true_gap", "touches_low_day", "touches_filled_day"] if k in ev}
        b.write({**q, "missing_weather": int(ev.wind_mean.isna().sum()) if "wind_mean" in ev else "n/a", "events": len(ev)})
        if len(D["cov"]):
            st.caption(f"coverage file: {D['cov_name']}")
            st.plotly_chart(F.gap_chart(D["cov"], T), use_container_width=True, key="q_gap")
        if len(D["gaps"]) and "action" in D["gaps"]: st.dataframe(D["gaps"].action.value_counts().rename_axis("action").reset_index(name="days"), hide_index=True)
        st.plotly_chart(F.fy_stability(ev, T, False), use_container_width=True, key="q_fy")

    # ================================================================== 9 validation
    with tabs[8]:
        VP = CLS / "validation_labels.csv"
        st.markdown(T("برای هر کلاس دست‌کم ۳۰ رویداد را با تصویر ماهواره‌ای بررسی کنید. در «حالت کور» کلاس پیش‌بینی‌شده پنهان است تا برچسب‌گذاری سوگیر نشود و پاسخ شما با یک نقشهٔ سازگاری ثابت مقایسه می‌شود. فایل: ",
                      "Check at least 30 events per class in satellite imagery. In blind mode the predicted class is hidden so labelling is not biased; your answer is compared with a fixed compatibility map. File: ") + f"`{VP}`")
        c0 = st.columns(3)
        n_per = c0[0].slider(T("تعداد در هر کلاس", "Per class"), 10, 60, 30, key="v_n")
        seed = c0[1].number_input("seed", 1, 9999, 42, key="v_seed")
        blind = c0[2].checkbox(T("حالت کور", "Blind mode"), True, key="v_blind")
        samp = pd.concat([g.sample(min(n_per, len(g)), random_state=int(seed)) for _, g in ev.groupby("event_class")]).sample(frac=1, random_state=int(seed)).reset_index(drop=True)  # shuffled: consecutive items must not reveal the class
        lab = pd.read_csv(VP) if VP.exists() else pd.DataFrame(columns=["event_id", "event_class", "observed", "verdict", "note"])
        done = set(lab.event_id.astype(int)) if len(lab) else set()
        todo = samp[~samp.event_id.isin(done)]
        st.progress(min(1.0, len(done & set(samp.event_id)) / max(1, len(samp))))
        st.caption(T(f"{len(done & set(samp.event_id))} از {len(samp)} برچسب خورده", f"{len(done & set(samp.event_id))} of {len(samp)} labelled"))
        if todo.empty: st.success(T("همه برچسب خورد.", "All labelled."))
        else:
            r = todo.iloc[0]; eid = int(r.event_id)
            if blind:
                st.markdown(f"**#{eid}** — {r.province} · {r.start:%Y-%m-%d} → {r.end:%Y-%m-%d}")
                cc = st.columns(4)
                cc[0].metric("FRP (MW)", f"{r.frp_sum:,.0f}"); cc[1].metric("km²", f"{r.area_km2:.2f}"); cc[2].metric(T("روز", "days"), f"{int(r.duration_days)}")
                cc[3].metric(T("سهم شب", "night"), f"{r.night_share:.2f}" if pd.notna(r.night_share) else "–")
                st.markdown(links(r))
            else:
                event_card(r)
            fm = go.Figure(go.Scattermap(lat=[r.lat], lon=[r.lon], mode="markers", marker=dict(size=16, color="#ff1744")))
            fm.update_layout(map=dict(style="white-bg", center=dict(lat=r.lat, lon=r.lon), zoom=13, layers=[dict(sourcetype="raster", source=[F.ESRI], below="traces")]), height=420, margin=dict(l=0, r=0, t=0, b=0))
            st.plotly_chart(fm, use_container_width=True, key=f"v_map_{eid}")
            obs_key = ""
            if blind:
                obs_lbl = st.selectbox(T("در تصویر چه می‌بینید؟", "What do you see in the imagery?"), list(OBS.values()), key=f"v_obs_{eid}")
                obs_key = [k for k, v in OBS.items() if v == obs_lbl][0]
                verdict = ("Unclear (cloud / no imagery)" if obs_key == "unclear" else ("Yes - class correct" if obs_key in COMPAT.get(r.event_class, set()) else "No - class wrong"))
            else:
                verdict = st.radio(T("آیا کلاس درست است؟", "Is the class correct?"), ["Yes - class correct", "No - class wrong", "Unclear (cloud / no imagery)"], key=f"v_verdict_{eid}")
            note = st.text_input(T("یادداشت (مثلاً: اثر سوختگی مزرعه / فلر / ساختمان)", "Note (e.g. burn scar in field / flare / building)"), "", key=f"v_note_{eid}")
            if st.button(T("ذخیره و بعدی", "Save & next"), key=f"v_save_{eid}"):
                row = pd.DataFrame([dict(event_id=eid, event_class=r.event_class, observed=obs_key, verdict=verdict, note=note, lat=r.lat, lon=r.lon, start=str(r.start.date()),
                                         mode="blind" if blind else "open", labeled_at=time.strftime("%Y-%m-%d %H:%M"))])
                out = pd.concat([lab[lab.event_id != eid] if len(lab) else lab, row], ignore_index=True); VP.parent.mkdir(parents=True, exist_ok=True); out.to_csv(VP, index=False); st.rerun()
        if len(lab) and "verdict" in lab:
            lab["verdict"] = lab.verdict.fillna("")
            g = lab.groupby("event_class").verdict.agg(labelled="size", yes=lambda s: s.str.startswith("Yes").sum(), no=lambda s: s.str.startswith("No").sum(), unclear=lambda s: s.str.startswith("Unclear").sum())
            n_ = g.yes + g.no
            g["precision_%"] = (100 * g.yes / n_.replace(0, np.nan)).round(1)
            ci = [wilson(int(y), int(n)) for y, n in zip(g.yes, n_)]
            g["ci95_lo_%"] = [round(100 * c[0], 1) if c[0] == c[0] else np.nan for c in ci]; g["ci95_hi_%"] = [round(100 * c[1], 1) if c[1] == c[1] else np.nan for c in ci]
            g["enough_n(>=30)"] = n_ >= 30
            st.dataframe(g.reset_index(), use_container_width=True, hide_index=True)
            if "observed" in lab and lab.observed.fillna("").ne("").any():
                st.caption(T("ماتریس درهم‌ریختگی: کلاس پیش‌بینی‌شده × آنچه در تصویر دیده شد", "Confusion table: predicted class x what was seen"))
                st.dataframe(pd.crosstab(lab.event_class, lab.observed.fillna("")), use_container_width=True)

    # ================================================================== 10 export
    with tabs[9]:
        st.download_button(T("رویدادهای فیلترشده (CSV)", "Filtered events (CSV)"), f.drop(columns=["ci", "cj"], errors="ignore").to_csv(index=False).encode("utf-8-sig"), "events_filtered.csv", "text/csv", key="x_csv")
        gj = {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [r.lon, r.lat]},
              "properties": {"event_id": int(r.event_id), "class": r.event_class, "province": r.province, "start": str(r.start.date()), "frp": float(r.frp_sum) if pd.notna(r.frp_sum) else None}} for r in f.itertuples()]}
        st.download_button("GeoJSON", json.dumps(gj).encode("utf-8"), "events_filtered.geojson", "application/geo+json", key="x_gj")
        st.download_button(T("نقشهٔ فعلی (HTML تعاملی)", "Current map (interactive HTML)"), F.build_map(f, T).to_html(include_plotlyjs="cdn").encode("utf-8"), "map.html", "text/html", key="x_html")

    # ================================================================== 11 guide
    with tabs[10]:
        st.markdown(T(GUIDE[0], GUIDE[1]))


# =====================================================================================================================
# PART 5 - entry point
# =====================================================================================================================
def _cli():
    ap = argparse.ArgumentParser(description="Build the dashboard data folder (same as the Build button).")
    ap.add_argument("--build", action="store_true")
    ap.add_argument("--in", dest="inp", default="data/classified_10y"); ap.add_argument("--sensor", default="VIIRS_FILLED_SP"); ap.add_argument("--out", default="data/dashboard")
    ap.add_argument("--worldcover", default="auto"); ap.add_argument("--incidents", default="data/external/war_incidents.csv")
    ap.add_argument("--war-start", default="2026-02-28"); ap.add_argument("--renewed-start", default="2026-09-01")
    ap.add_argument("--incident-km", type=float, default=15.0); ap.add_argument("--incident-days", type=int, default=3)
    ap.add_argument("--grid", type=float, default=0.25); ap.add_argument("--lc-grid", type=float, default=0.1); ap.add_argument("--horizon", type=int, default=12)
    a = ap.parse_args()
    build_data(inp=a.inp, sensor=a.sensor, out=a.out, worldcover=a.worldcover, incidents=a.incidents, war_start=a.war_start, renewed_start=a.renewed_start,
               incident_km=a.incident_km, incident_days=a.incident_days, grid=a.grid, lc_grid=a.lc_grid, horizon=a.horizon)


if __name__ == "__main__":
    if "--build" in sys.argv:
        _cli()
    else:
        import streamlit as st
        try:
            from streamlit.runtime import exists as _rt_exists
            running = _rt_exists()
        except Exception:
            running = True
        if not running:
            print("Run this file with:  streamlit run fire_dashboard_full.py   (or  python fire_dashboard_full.py --build  to only build the data)")
        else:
            run_app(st)
