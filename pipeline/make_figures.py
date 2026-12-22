#!/usr/bin/env python3
r"""
make_figures.py - publication-style figures with automatic label/overlap checking (matplotlib only).

  python make_figures.py --in data\classified_10y --sensor VIIRS_FILLED_SP --out figures_10y --geo data\geo\IRN_ADM1.geojson

Every figure is large (readable when pasted into a report), has legends OUTSIDE the plot area, wrapped class names, thinned/rotated tick
labels, and is audited: tick labels that still overlap are reported as [layout] warnings. PNG + JPG are written.
"""
import argparse, json, textwrap
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as MplPolygon, Patch
from matplotlib.lines import Line2D

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/classified_10y")
ap.add_argument("--sensor", default="VIIRS_FILLED_SP")
ap.add_argument("--out", default="figures_10y")
ap.add_argument("--geo", default="data/geo/IRN_ADM1.geojson")
ap.add_argument("--coverage", default="data/firms_raw/VIIRS_SNPP_SP_daily_coverage.csv")
ap.add_argument("--min-n", type=int, default=30)
a = ap.parse_args()
IN, OUT = Path(a.inp), Path(a.out)
OUT.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({"font.size": 11, "axes.titlesize": 14, "axes.titleweight": "bold", "axes.labelsize": 11.5, "xtick.labelsize": 10.5,
                     "ytick.labelsize": 10.5, "legend.fontsize": 10.5, "axes.spines.top": False, "axes.spines.right": False,
                     "figure.facecolor": "white", "axes.grid": False})
COL = {"Cropland burning": "#2ca02c", "Rangeland/shrub fire": "#bcbd22", "Forest/woodland fire": "#006400",
       "Barren-area event (uncertain)": "#8c564b", "Suspect non-vegetation thermal source": "#d62728",
       "Urban-edge fire": "#7f7f7f", "Wetland fire": "#1f77b4", "Other/unmatched": "#aaaaaa"}
MON = ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep"]
MON_NUM = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9]
WARN = []


def wrap(s, w=24): return "\n".join(textwrap.wrap(str(s), w)) or str(s)


def _overlap(b1, b2): return (min(b1.x1, b2.x1) - max(b1.x0, b2.x0) > 1.5) and (min(b1.y1, b2.y1) - max(b1.y0, b2.y0) > 1.5)


def n_overlaps(ax, axis):
    r = ax.figure.canvas.get_renderer()
    labs = ax.get_xticklabels() if axis == "x" else ax.get_yticklabels()
    bx = [l.get_window_extent(r) for l in labs if l.get_visible() and l.get_text().strip()]
    return sum(_overlap(bx[i], bx[j]) for i in range(len(bx)) for j in range(i + 1, len(bx)))


def declutter_x(ax):
    """Rotate, then thin, x tick labels until they do not overlap."""
    fig = ax.figure; fig.canvas.draw()
    if n_overlaps(ax, "x") == 0: return
    for rot in (30, 45, 90):
        plt.setp(ax.get_xticklabels(), rotation=rot, ha="right" if rot < 90 else "center")
        fig.canvas.draw()
        if n_overlaps(ax, "x") == 0: return
    for step in (2, 3, 4, 6, 8, 12):
        for i, l in enumerate(ax.get_xticklabels()): l.set_visible(i % step == 0)
        fig.canvas.draw()
        if n_overlaps(ax, "x") == 0: return


def save(fig, name):
    for ax in fig.axes:
        if ax.get_xticklabels() and ax.get_label() != "<colorbar>": declutter_x(ax)
    fig.canvas.draw(); bad = 0
    for ax in fig.axes:
        for axis in ("x", "y"):
            try: bad += n_overlaps(ax, axis)
            except Exception: pass
    p = OUT / f"{name}.png"
    fig.savefig(p, dpi=150, bbox_inches="tight")
    try:
        from PIL import Image
        Image.open(p).convert("RGB").save(OUT / f"{name}.jpg", quality=92)
    except Exception:
        pass
    plt.close(fig)
    msg = f"[layout] {name}: " + ("OK, no overlapping tick labels" if bad == 0 else f"WARNING {bad} overlapping tick-label pairs")
    print(msg); (WARN.append(msg) if bad else None)


def draw_geo(ax, gj, fc="#f3f3f3", ec="#777777", lw=0.6):
    def ring(c): ax.add_patch(MplPolygon(np.array(c), closed=True, facecolor=fc, edgecolor=ec, linewidth=lw, zorder=1))
    for f in gj.get("features", []):
        g = f["geometry"]
        if g["type"] == "Polygon": ring(g["coordinates"][0])
        elif g["type"] == "MultiPolygon":
            for poly in g["coordinates"]: ring(poly[0])


# ------------------------------------------------------------------ load
f = next((p for p in [IN / f"events_classified_{a.sensor}.parquet", IN / f"events_classified_{a.sensor}.csv"] if p.exists()), None)
if f is None: raise SystemExit(f"events_classified_{a.sensor}.parquet/.csv not found in {IN}")
ev = pd.read_parquet(f) if f.suffix == ".parquet" else pd.read_csv(f)
ev["start"] = pd.to_datetime(ev["start"])
ev["fy"] = (ev.start + pd.Timedelta(days=92)).dt.year
ev["cal_month"] = ev.start.dt.month
ev["ym"] = ev.start.dt.to_period("M")
MULTI = ev.fy.nunique() > 1
order = list(ev.event_class.value_counts().index)
cnt = ev.event_class.value_counts()
print(f"Loaded {len(ev)} events from {f} | {ev.fy.nunique()} fire-year(s) | classes: {order}")
gj = json.loads(Path(a.geo).read_text(encoding="utf-8")) if Path(a.geo).exists() else None

# ------------------------------------------------------------------ 01 national overview
fig = plt.figure(figsize=(17, 11), constrained_layout=True)
gs = fig.add_gridspec(2, 2, height_ratios=[1.05, 1], width_ratios=[1, 1.15])
ax = fig.add_subplot(gs[0, :])
ym = pd.period_range(ev.ym.min(), ev.ym.max(), freq="M")
pv = ev.groupby(["ym", "event_class"]).size().unstack(fill_value=0).reindex(ym, fill_value=0).reindex(columns=order, fill_value=0)
bot = np.zeros(len(pv))
for c in order:
    ax.bar(np.arange(len(pv)), pv[c].values, bottom=bot, color=COL.get(c, "#444"), width=0.85, label=f"{c} ({cnt[c]})"); bot += pv[c].values
step = max(1, len(pv) // 14)
ax.set_xticks(np.arange(0, len(pv), step)); ax.set_xticklabels([str(p) for p in pv.index[::step]])
ax.set_ylabel("events starting per month"); ax.set_title(f"National fire events per month by class (n = {len(ev):,})")
ax.legend(loc="upper left", bbox_to_anchor=(1.005, 1.0), frameon=False, title="Class (events)")
ax = fig.add_subplot(gs[1, 0])
sh = (100 * cnt / len(ev))[::-1]
ax.barh([wrap(c, 26) for c in sh.index], sh.values, color=[COL.get(c, "#444") for c in sh.index])
for y, (c, v) in enumerate(sh.items()): ax.text(v + 0.5, y, f"{v:.1f}%  (n={cnt[c]})", va="center", fontsize=10)
ax.set_xlim(0, sh.max() * 1.35); ax.set_xlabel("share of events (%)"); ax.set_title("Class composition")
ax = fig.add_subplot(gs[1, 1])
tp = ev.province.value_counts().head(15).index[::-1]
pp = ev[ev.province.isin(tp)].groupby(["province", "event_class"]).size().unstack(fill_value=0).reindex(tp)
left = np.zeros(len(tp))
for c in order:
    if c in pp: ax.barh(range(len(tp)), pp[c].values, left=left, color=COL.get(c, "#444")); left += pp[c].values
ax.set_yticks(range(len(tp))); ax.set_yticklabels([wrap(p, 22) for p in tp]); ax.set_xlabel("events"); ax.set_title("Top 15 provinces")
save(fig, "01_national_overview")

# ------------------------------------------------------------------ 02 province x month heatmap
topn = ev.province.value_counts().head(20).index
xcol, xlabels = ("cal_month", MON) if MULTI else ("ym", None)
if MULTI:
    ct = pd.crosstab(ev[ev.province.isin(topn)].province, ev[ev.province.isin(topn)].cal_month).reindex(columns=MON_NUM, fill_value=0)
    xl = MON
else:
    ct = pd.crosstab(ev[ev.province.isin(topn)].province, ev[ev.province.isin(topn)].ym)
    xl = [str(c) for c in ct.columns]
ct = ct.loc[[p for p in topn if p in ct.index]]
fig = plt.figure(figsize=(max(14, 0.9 * ct.shape[1] + 7), 10.5), constrained_layout=True)
gs = fig.add_gridspec(1, 2, width_ratios=[max(4, ct.shape[1] * 0.55), 1.3])
ax = fig.add_subplot(gs[0, 0]); z = np.log10(1 + ct.values)
im = ax.imshow(z, cmap="YlOrRd", aspect="auto")
ax.set_xticks(range(ct.shape[1])); ax.set_xticklabels(xl); ax.set_yticks(range(ct.shape[0])); ax.set_yticklabels([wrap(p, 24) for p in ct.index])
if ct.shape[1] <= 14:
    for i in range(ct.shape[0]):
        for j in range(ct.shape[1]):
            v = ct.values[i, j]
            if v: ax.text(j, i, int(v), ha="center", va="center", fontsize=9, color="white" if z[i, j] > 0.62 * z.max() else "black")
cb = fig.colorbar(im, ax=ax, fraction=0.03, pad=0.02); cb.set_label("log10(1 + events)")
ax.set_title("Events by province and " + ("calendar month (all years, Oct-Sep order)" if MULTI else "month")); ax.spines[:].set_visible(False)
ax = fig.add_subplot(gs[0, 1]); tot = ct.sum(axis=1)
ax.barh(range(len(tot)), tot.values, color="#ff7f50"); ax.set_ylim(len(tot) - 0.5, -0.5); ax.set_yticks([])
for i, v in enumerate(tot.values): ax.text(v, i, f" {v} ({100 * v / len(ev):.0f}%)", va="center", fontsize=9.5)
ax.set_xlim(0, tot.max() * 1.45); ax.set_title("Total events"); ax.set_xlabel("events")
save(fig, "02_province_month_heatmap")

# ------------------------------------------------------------------ 03 map
fig, ax = plt.subplots(figsize=(13, 11), constrained_layout=True)
if gj: draw_geo(ax, gj)
for c in order[::-1]:
    g = ev[ev.event_class == c]
    ax.scatter(g.lon, g.lat, s=np.clip(g.area_km2, 0.5, 60) * 4 + 10, color=COL.get(c, "#444"), alpha=0.7, edgecolor="white", linewidth=0.3, zorder=3)
ax.set_xlim(43.5, 63.8); ax.set_ylim(24.8, 40.2); ax.set_aspect(1 / np.cos(np.radians(32)))
ax.set_xlabel("longitude"); ax.set_ylabel("latitude"); ax.set_title(f"Fire events by class (point size ~ area), n = {len(ev):,}")
ax.legend(handles=[Line2D([0], [0], marker="o", ls="", color=COL.get(c, "#444"), markersize=10, label=f"{c} ({cnt[c]})") for c in order],
          loc="upper left", bbox_to_anchor=(1.01, 1), frameon=False, title="Class")
save(fig, "03_event_map")

# ------------------------------------------------------------------ 04 distributions
big = [c for c in order if cnt[c] >= 5]
mets = [("frp_sum", "total FRP (MW)", True), ("duration_days", "duration (days)", True), ("area_km2", "area (km2)", True)]
if "night_share" in ev: mets.append(("night_share", "night share of detections", False))
fig, axs = plt.subplots(1, len(mets), figsize=(4.4 * len(mets) + 2.8, 0.95 * len(big) + 3.2), constrained_layout=True, sharey=True)
for ax, (m, lab, lg) in zip(np.atleast_1d(axs), mets):
    data = [ev.loc[ev.event_class == c, m].dropna().values for c in big]
    bp = ax.boxplot(data, vert=False, patch_artist=True, widths=0.6, showfliers=True, flierprops=dict(markersize=2.5, alpha=0.4))
    for patch, c in zip(bp["boxes"], big): patch.set_facecolor(COL.get(c, "#444")); patch.set_alpha(0.75)
    for md in bp["medians"]: md.set_color("black")
    if lg: ax.set_xscale("log")
    ax.set_xlabel(lab); ax.set_title(lab.split(" (")[0])
    ax.set_yticks(range(1, len(big) + 1)); ax.set_yticklabels([f"{wrap(c, 24)}\n(n={cnt[c]})" for c in big]); ax.invert_yaxis()
fig.suptitle("Distribution of event metrics by class (box = IQR, line = median)", fontsize=14, fontweight="bold")
save(fig, "04_class_distributions")

# ------------------------------------------------------------------ 05 seasonality per class
cl5 = [c for c in order if cnt[c] >= a.min_n][:6]
nr = 2 if len(cl5) > 3 else 1; nc = int(np.ceil(len(cl5) / nr)) if cl5 else 1
fig, axs = plt.subplots(nr, nc, figsize=(5.6 * nc + 1, 4.4 * nr + 1), constrained_layout=True, squeeze=False)
for ax in axs.ravel(): ax.set_visible(False)
for ax, c in zip(axs.ravel(), cl5):
    ax.set_visible(True); g = ev[ev.event_class == c]
    pm = g.groupby(["fy", "cal_month"]).size().unstack(fill_value=0).reindex(columns=MON_NUM, fill_value=0)
    if MULTI:
        for y, row in pm.iterrows(): ax.plot(range(12), row.values, color=COL.get(c, "#444"), alpha=0.28, lw=1.2)
        ax.plot(range(12), pm.mean().values, color=COL.get(c, "#444"), lw=3.2, label="mean over fire-years")
        ax.set_ylabel("events per month")
    else:
        ax.bar(range(12), pm.sum().values, color=COL.get(c, "#444")); ax.set_ylabel("events")
    ax.set_xticks(range(12)); ax.set_xticklabels(MON); ax.set_title(f"{wrap(c, 30)}  (n={len(g)})", fontsize=12)
fig.suptitle("Seasonality by class (fire-year order Oct-Sep; thin lines = individual fire-years)" if MULTI else "Seasonality by class", fontsize=14, fontweight="bold")
save(fig, "05_seasonality_by_class")

# ------------------------------------------------------------------ 06 weather rho
wt = IN / "class_weather_tests.csv"
if wt.exists():
    T = pd.read_csv(wt)
    piv = T.pivot_table(index="group", columns=["weather", "target"], values="rho")
    rob = T.pivot_table(index="group", columns=["weather", "target"], values="robust", aggfunc="max")
    sig = T.assign(s=(T.p_bh < 0.05)).pivot_table(index="group", columns=["weather", "target"], values="s", aggfunc="max")
    fig, ax = plt.subplots(figsize=(max(12, 1.15 * piv.shape[1] + 5), 0.95 * len(piv) + 4.5), constrained_layout=True)
    im = ax.imshow(piv.values, cmap="RdBu_r", vmin=-0.5, vmax=0.5, aspect="auto")
    ax.set_xticks(range(piv.shape[1])); ax.set_xticklabels([f"{w}\n{t}" for w, t in piv.columns])
    ax.set_yticks(range(len(piv))); ax.set_yticklabels([wrap(g, 26) for g in piv.index])
    for i in range(piv.shape[0]):
        for j in range(piv.shape[1]):
            v = piv.values[i, j]
            if np.isnan(v): continue
            mark = "**" if rob.values[i, j] == True else ("*" if sig.values[i, j] == True else "")
            ax.text(j, i, f"{v:+.2f}{mark}", ha="center", va="center", fontsize=9.5, color="white" if abs(v) > 0.32 else "black")
    cb = fig.colorbar(im, ax=ax, fraction=0.025, pad=0.02); cb.set_label("Spearman rho")
    ax.set_title("Weather vs event metrics (exploratory)   * = FDR<0.05,  ** = robust to all checks"); ax.spines[:].set_visible(False)
    save(fig, "06_weather_rho_heatmap")

# ------------------------------------------------------------------ 07 data gaps
cv = Path(a.coverage)
if cv.exists():
    C = pd.read_csv(cv, index_col=0, parse_dates=True)
    fig, axs = plt.subplots(2, 1, figsize=(16, 9), constrained_layout=True, gridspec_kw={"height_ratios": [3, 1]})
    ax = axs[0]; ax.plot(C.index, C["count"], color="#1f77b4", lw=0.7, label="detections per day")
    if "rolling_median" in C: ax.plot(C.index, C["rolling_median"], color="#555", ls="--", lw=1.2, label="61-day median")
    if "zero" in C: z = C[C["zero"].astype(bool)]; ax.scatter(z.index, z["count"], color="red", s=22, zorder=4, label=f"zero days ({len(z)})")
    if "low" in C: lw_ = C[C["low"].astype(bool)]; ax.scatter(lw_.index, lw_["count"], color="orange", s=16, zorder=4, label=f"low days ({len(lw_)})")
    ax.set_ylabel("detections / day"); ax.set_title("Daily detections in the Iran bounding box and data-gap days")
    ax.legend(loc="upper left", bbox_to_anchor=(1.005, 1), frameon=False)
    ax = axs[1]; pr = pd.DataFrame({"zero": C.get("zero", False), "low": C.get("low", False)}).astype(int)
    pr = pr.groupby(pr.index.year).sum()
    ax.bar(pr.index.astype(str), pr["zero"], color="red", label="zero days"); ax.bar(pr.index.astype(str), pr["low"], bottom=pr["zero"], color="orange", label="low days")
    ax.set_ylabel("problem days"); ax.set_title("Problem days per calendar year"); ax.legend(loc="upper left", bbox_to_anchor=(1.005, 1), frameon=False)
    save(fig, "07_data_gaps")

# ------------------------------------------------------------------ 08 land cover x class / type
if "lc_name" in ev:
    fig, axs = plt.subplots(1, 2, figsize=(19, 7.5), constrained_layout=True)
    for ax, (rowc, ttl) in zip(axs, [("event_class", "Class x land cover (row %)"), ("type_id", "Typology type x land cover (row %)")]):
        if rowc not in ev: ax.set_visible(False); continue
        ct = pd.crosstab(ev[rowc].astype(str), ev.lc_name); pct = 100 * ct.div(ct.sum(axis=1), axis=0)
        ax.imshow(pct.values, cmap="Blues", vmin=0, vmax=100, aspect="auto")
        ax.set_xticks(range(ct.shape[1])); ax.set_xticklabels([wrap(c, 14) for c in ct.columns])
        ax.set_yticks(range(ct.shape[0])); ax.set_yticklabels([wrap(c, 26) + f"\n(n={int(ct.loc[c].sum())})" for c in ct.index], fontsize=10)
        for i in range(ct.shape[0]):
            for j in range(ct.shape[1]):
                v = pct.values[i, j]
                if v >= 1: ax.text(j, i, f"{v:.0f}", ha="center", va="center", fontsize=9.5, color="white" if v > 55 else "black")
        ax.set_title(ttl); ax.spines[:].set_visible(False)
    save(fig, "08_landcover_by_class_and_type")

# ------------------------------------------------------------------ 09 fire-year stability
if MULTI:
    fy = pd.crosstab(ev.fy, ev.event_class).reindex(columns=order, fill_value=0)
    fig, axs = plt.subplots(1, 2, figsize=(18, 7), constrained_layout=True)
    bot = np.zeros(len(fy))
    for c in order: axs[0].bar(fy.index.astype(str), fy[c].values, bottom=bot, color=COL.get(c, "#444"), label=c); bot += fy[c].values
    axs[0].set_title("Events per fire-year (Oct-Sep)"); axs[0].set_ylabel("events"); axs[0].set_xlabel("fire-year (ends in September)")
    sh = 100 * fy.div(fy.sum(axis=1), axis=0); bot = np.zeros(len(fy))
    for c in order: axs[1].bar(fy.index.astype(str), sh[c].values, bottom=bot, color=COL.get(c, "#444")); bot += sh[c].values
    axs[1].set_title("Class share per fire-year (%)"); axs[1].set_ylabel("%"); axs[1].set_xlabel("fire-year")
    axs[1].legend(handles=[Patch(color=COL.get(c, "#444"), label=wrap(c, 32)) for c in order], loc="upper left", bbox_to_anchor=(1.01, 1), frameon=False)
    save(fig, "09_fireyear_stability")

print(f"\nFigures written to {OUT}")
print("Layout audit: " + ("all figures clean" if not WARN else f"{len(WARN)} figure(s) with remaining overlaps (see lines above)"))
