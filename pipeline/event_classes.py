#!/usr/bin/env python3
r"""
event_classes.py  (v3, audit-grade, single- or multi-year)
Rule-based event classes from land cover + typology, with data QA, sensitivity analysis,
uncertainty (Wilson / bootstrap CIs), multiple-testing control and robustness checks.

  python event_classes.py --in data\landcover_year --sensor VIIRS_SNPP_SP --out data\classified_year --fig output_year
"""
import argparse, hashlib, json, platform, sys, time, warnings
from itertools import combinations
from pathlib import Path
import numpy as np
import pandas as pd
import scipy
from scipy import stats
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

warnings.filterwarnings("ignore", category=RuntimeWarning)
T0 = time.time()

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", default="data/landcover_year")
ap.add_argument("--sensor", default="VIIRS_SNPP_SP")
ap.add_argument("--out", default="data/classified_year")
ap.add_argument("--fig", default="output_year")
ap.add_argument("--min-n", type=int, default=30, help="min events per class for inferential tests")
ap.add_argument("--boot", type=int, default=1000, help="bootstrap resamples for rho CI")
ap.add_argument("--seed", type=int, default=42)
ap.add_argument("--suspect-type", default="auto", help="type_id treated as recurrent/industrial type: auto (highest median recurrence, needs >=2), a number, or none")
ap.add_argument("--drop-flagged", action="store_true", help="drop events that touch an unpatched data gap (touches_true_gap) before all analyses")
a = ap.parse_args()

OUT, FIG = Path(a.out), Path(a.fig)
OUT.mkdir(parents=True, exist_ok=True)
FIG.mkdir(parents=True, exist_ok=True)


class Tee:
    def __init__(self, *s): self.s = s
    def write(self, x):
        for f in self.s: f.write(x)
    def flush(self):
        for f in self.s: f.flush()


try:
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass
LOG = open(OUT / "analysis_log.txt", "w", encoding="utf-8")
sys.stdout = Tee(sys.__stdout__, LOG)
pd.set_option("display.width", 260)
pd.set_option("display.max_columns", 60)
pd.set_option("display.max_rows", 500)
rng = np.random.default_rng(a.seed)


def hdr(t):
    print("\n" + "=" * 100 + f"\n{t}\n" + "=" * 100)


def wilson(k, n, z=1.96):
    if n == 0: return (np.nan, np.nan)
    p = k / n; d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


def holm(p):
    p = np.asarray(p, float); m = len(p); o = np.argsort(p)
    adj = np.empty(m); run = 0.0
    for i, idx in enumerate(o):
        run = max(run, (m - i) * p[idx]); adj[idx] = min(1.0, run)
    return adj


def bh(p):
    p = np.asarray(p, float); m = len(p); o = np.argsort(p)
    adj = np.empty(m); run = 1.0
    for i in range(m - 1, -1, -1):
        idx = o[i]; run = min(run, p[idx] * m / (i + 1)); adj[idx] = run
    return adj


def cramers_v(ct):
    chi2, p, dof, exp = stats.chi2_contingency(ct)
    n = ct.values.sum(); r, k = ct.shape
    phi2 = chi2 / n
    phi2c = max(0.0, phi2 - (k - 1) * (r - 1) / (n - 1))
    rc = r - (r - 1) ** 2 / (n - 1); kc = k - (k - 1) ** 2 / (n - 1)
    v = np.sqrt(phi2c / max(1e-12, min(kc - 1, rc - 1)))
    return chi2, p, dof, v, float((exp < 5).mean())


def boot_ci(x, y, B, groups=None):
    """Bootstrap CI of Spearman rho. With `groups` (e.g. weather cell) whole clusters are resampled, because events that share
    a 0.5-degree weather cell share the same weather values (pseudo-replication)."""
    n = len(x); rs = np.full(B, np.nan)
    if groups is not None:
        codes, uniq = pd.factorize(groups)
        idx_by = [np.where(codes == k)[0] for k in range(len(uniq))]
    for i in range(B):
        if groups is None:
            idx = rng.integers(0, n, n)
        else:
            pick = rng.integers(0, len(idx_by), len(idx_by)); idx = np.concatenate([idx_by[k] for k in pick])
        xs, ys = x[idx], y[idx]
        if np.ptp(xs) == 0 or np.ptp(ys) == 0: continue
        rs[i] = np.corrcoef(stats.rankdata(xs), stats.rankdata(ys))[0, 1]
    if np.isnan(rs).all(): return np.nan, np.nan
    return tuple(np.nanpercentile(rs, [2.5, 97.5]))


ADJ_KEYS = ["month"]


def month_adjusted_rho(d, x, y):
    """Spearman-type association after removing group means of the ranks (calendar month and fire-year when multi-year)."""
    keys = [k for k in ADJ_KEYS if k in d.columns]
    d = d[[x, y] + keys].dropna()
    if len(d) < 10 or not keys: return np.nan, np.nan
    rx, ry = d[x].rank(), d[y].rank()
    npar = 0
    for k in keys:
        if d[k].nunique() < 2: continue
        rx = rx - rx.groupby(d[k]).transform("mean"); ry = ry - ry.groupby(d[k]).transform("mean")
        npar += d[k].nunique() - 1
    if rx.std() == 0 or ry.std() == 0: return np.nan, np.nan
    r = float(np.corrcoef(rx, ry)[0, 1]); dof = len(d) - npar - 2
    if dof < 3: return r, np.nan
    t = r * np.sqrt(dof / max(1e-12, 1 - r * r))
    return r, float(2 * stats.t.sf(abs(t), dof))


# ------------------------------------------------------------------ 0) environment
hdr("0) RUN INFORMATION")
src = Path(a.inp) / f"events_landcover_{a.sensor}.parquet"
print(f"Python {platform.python_version()} | pandas {pd.__version__} | numpy {np.__version__} | scipy {scipy.__version__}")
print(f"Input : {src}")
print(f"Output: {OUT}  | Figures: {FIG}")
print(f"Params: min_n={a.min_n} boot={a.boot} seed={a.seed}")
if not src.exists():
    sys.exit(f"Input file not found: {src}")
sha = hashlib.sha256(src.read_bytes()).hexdigest()
print(f"Input SHA-256: {sha}")

# ------------------------------------------------------------------ 1) load + QA
hdr("1) DATA LOADING AND QUALITY CHECKS")
ev = pd.read_parquet(src)
REQ = ["event_id", "lat", "lon", "province", "start", "area_km2", "frp_sum", "duration_days",
       "type_id", "suspect_site_flag", "lc_name", "lc_code"]
OPT = ["night_share", "recurrence", "wind_mean", "rh_mean", "tmax_mean", "precip_30d_before"]
miss = [c for c in REQ if c not in ev.columns]
if miss:
    sys.exit(f"Required columns missing: {miss}\nAvailable: {list(ev.columns)}")
miss_opt = [c for c in OPT if c not in ev.columns]
if miss_opt:
    print(f"WARNING optional columns missing (related analyses skipped): {miss_opt}")
OPT = [c for c in OPT if c in ev.columns]

ev["start"] = pd.to_datetime(ev["start"], errors="coerce")
ev["suspect_site_flag"] = ev["suspect_site_flag"].fillna(False).astype(bool)
print(f"Rows: {len(ev)} | unique event_id: {ev.event_id.nunique()} | duplicated event_id: {int(ev.event_id.duplicated().sum())}")
print(f"Start date range: {ev.start.min()}  ->  {ev.start.max()} | unparseable dates: {int(ev.start.isna().sum())}")
print(f"Latitude  range: {ev.lat.min():.3f} .. {ev.lat.max():.3f} | Longitude range: {ev.lon.min():.3f} .. {ev.lon.max():.3f}")
out_box = ((ev.lat < 24) | (ev.lat > 40) | (ev.lon < 43.5) | (ev.lon > 63.5)).sum()
print(f"Events outside Iran bounding box (lat 24-40, lon 43.5-63.5): {int(out_box)}")
for c in ["area_km2", "frp_sum", "duration_days"]:
    print(f"  {c:14s} min={ev[c].min():.3f} median={ev[c].median():.3f} max={ev[c].max():.3f} | negative values: {int((ev[c] < 0).sum())}")
nulls = ev[REQ + OPT].isna().sum()
print("\nMissing values per analysis column:")
print(nulls[nulls > 0].to_string() if (nulls > 0).any() else "  none")
bad_lc = ev.lc_name.isin(["No match", "Unknown/fill"]).sum()
print(f"\nLand-cover missing/fill events: {int(bad_lc)} ({100 * bad_lc / len(ev):.1f}%)")
print("Land-cover distribution:")
lcd = ev.lc_name.value_counts()
print(pd.DataFrame({"n": lcd, "share_%": (100 * lcd / len(ev)).round(1)}).to_string())
qa = pd.DataFrame({"check": ["rows", "unique_event_id", "outside_iran_bbox", "lc_missing_or_fill"],
                   "value": [len(ev), ev.event_id.nunique(), int(out_box), int(bad_lc)]})
qa.to_csv(OUT / "data_quality.csv", index=False)

# ------------------------------------------------------------------ 2) classification
hdr("2) EVENT CLASSIFICATION (RULE-BASED, TRANSPARENT)")
FOREST = {"Evergreen needleleaf forest", "Evergreen broadleaf forest", "Deciduous needleleaf forest",
          "Deciduous broadleaf forest", "Mixed forest", "Woody savannas", "Tree cover", "Mangroves"}
RANGE = {"Grasslands", "Open shrublands", "Closed shrublands", "Savannas", "Grassland", "Shrubland"}
CROP = {"Croplands", "Cropland/natural mosaic", "Cropland"}
WET = {"Permanent wetlands", "Herbaceous wetland"}
URBAN = {"Urban and built-up", "Built-up"}
BARREN = {"Barren", "Bare / sparse vegetation"}
SUSP = "Suspect non-vegetation thermal source"
CLS_COLOR = {"Cropland burning": "#2ca02c", "Rangeland/shrub fire": "#bcbd22", "Forest/woodland fire": "#006400",
             "Barren-area event (uncertain)": "#8c564b", SUSP: "#d62728", "Urban-edge fire": "#7f7f7f", "Wetland fire": "#1f77b4", "Other/unmatched": "#aaaaaa"}

ev["fy"] = (ev.start + pd.Timedelta(days=92)).dt.year          # Oct-Sep fire-year
ev["cal_month"] = ev.start.dt.month
ev["month"] = ev.start.dt.to_period("M").astype(str)
MULTI = (ev.start.max() - ev.start.min()).days > 500
SEAS = "cal_month" if MULTI else "month"
ADJ_KEYS = ["cal_month", "fy"] if MULTI else ["month"]
print(f"Mode: {'MULTI-YEAR' if MULTI else 'single-year'} | seasonal axis = {SEAS} | adjustment keys = {ADJ_KEYS}")
if "fy" in ev: print("Events per fire-year (Oct-Sep):", ev.fy.value_counts().sort_index().to_dict())

if a.drop_flagged and "touches_true_gap" in ev.columns:
    nb = int(ev.touches_true_gap.sum()); ev = ev[~ev.touches_true_gap].reset_index(drop=True)
    print(f"--drop-flagged: removed {nb} events touching an unpatched data gap; {len(ev)} remain")

aggs = {"n": ("event_id", "size")}
for col, nm, fn in [("recurrence", "median_recurrence", "median"), ("night_share", "mean_night_share", "mean"),
                    ("duration_days", "median_duration", "median"), ("years_active", "median_years_active", "median")]:
    if col in ev.columns: aggs[nm] = (col, fn)
tt = ev.groupby("type_id").agg(**aggs)
print("\nTypology summary (verify which type_id is the recurrent/night 'suspect' type):")
print(tt.round(2).to_string())
SUSP_TYPE = None
sa = str(a.suspect_type).lower()
if sa == "auto":
    if "median_recurrence" in tt.columns and tt.median_recurrence.max() >= 2: SUSP_TYPE = int(tt.median_recurrence.idxmax())
elif sa not in ("none", "off"):
    SUSP_TYPE = int(sa)
print(f"Suspect-type rule uses type_id = {SUSP_TYPE}  (auto = type with highest median recurrence, only if >= 2)\n")


def classify(r, use_flag=True, use_type3=True):
    lc = r.lc_name
    if use_flag and r.suspect_site_flag: return SUSP
    if use_type3 and SUSP_TYPE is not None and r.type_id == SUSP_TYPE and lc in (BARREN | URBAN): return SUSP
    if lc in FOREST: return "Forest/woodland fire"
    if lc in CROP: return "Cropland burning"
    if lc in RANGE: return "Rangeland/shrub fire"
    if lc in WET: return "Wetland fire"
    if lc in URBAN: return "Urban-edge fire"
    if lc in BARREN: return "Barren-area event (uncertain)"
    return "Other/unmatched"


print("Rules (in order):")
print(f"  1. suspect_site_flag == True                                  -> {SUSP}")
print(f"  2. type_id == {SUSP_TYPE} AND land cover Barren/Bare or Urban/Built-up  -> {SUSP}")
print("  3. forest / tree cover / woody savannas / mangroves           -> Forest/woodland fire")
print("  4. cropland (or cropland mosaic)                              -> Cropland burning")
print("  5. grassland / shrubland / savannas                           -> Rangeland/shrub fire")
print("  6. wetlands                                                   -> Wetland fire")
print("  7. urban / built-up                                           -> Urban-edge fire")
print("  8. barren / bare-sparse vegetation                            -> Barren-area event (uncertain)")
print("NOTE: classes are land-cover-based HYPOTHESES about fire type, not verified ground truth.")

ev["event_class"] = ev.apply(classify, axis=1)
ev["log_frp"] = np.log10(ev.frp_sum.clip(lower=0) + 1)
ev["log_area"] = np.log10(ev.area_km2.clip(lower=0) + 0.1)

cnt = ev.event_class.value_counts()
rows = []
for c, k in cnt.items():
    lo, hi = wilson(k, len(ev))
    rows.append((c, k, round(100 * k / len(ev), 1), f"{100 * lo:.1f}-{100 * hi:.1f}"))
print("\nClass sizes (share with 95% Wilson CI):")
print(pd.DataFrame(rows, columns=["event_class", "n", "share_%", "CI95_%"]).to_string(index=False))
small = [c for c, k in cnt.items() if k < a.min_n]
print(f"\nClasses with n < {a.min_n} (descriptive only, NO inferential tests): {small if small else 'none'}")

hdr("2b) SENSITIVITY OF CLASS DEFINITION")
variants = {"primary": (True, True), "no_type_rule": (True, False), "no_suspect_flag": (False, True),
            "land_cover_only": (False, False)}
sens = {}
for name, (uf, ut) in variants.items():
    sens[name] = ev.apply(lambda r: classify(r, uf, ut), axis=1)
sens_df = pd.DataFrame({k: v.value_counts() for k, v in sens.items()}).fillna(0).astype(int)
print("Class counts under alternative rule sets:")
print(sens_df.to_string())
for name in list(variants)[1:]:
    ch = int((sens[name] != sens["primary"]).sum())
    print(f"  {name:16s}: {ch} events change class vs primary ({100 * ch / len(ev):.1f}%)")
sens_df.to_csv(OUT / "class_sensitivity.csv")
print("Reading: conclusions that hold in ALL variants are robust to the rule choice.")

# ------------------------------------------------------------------ 3) profiles
hdr("2c) DATA-GAP / PATCHED-DAY SENSITIVITY")
FL = [c for c in ["touches_true_gap", "touches_low_day", "touches_filled_day"] if c in ev.columns]
if not FL:
    print("No gap flags in the input (run event_gap_flags.py to add them): skipped.")
else:
    for c in FL:
        print(f"{c:20s}: {int(ev[c].sum()):5d} events ({100 * ev[c].mean():.1f}%)")
    if "fill_share" in ev.columns:
        print(f"events with fill_share > 0: {int((ev.fill_share > 0).sum())} | mean fill_share {ev.fill_share.mean():.4f}")
    if "touches_true_gap" in ev.columns:
        comp = pd.DataFrame({"all": cnt, "without_true_gap": ev[~ev.touches_true_gap].event_class.value_counts()}).fillna(0).astype(int)
        comp["share_all_%"] = (100 * comp["all"] / comp["all"].sum()).round(1)
        comp["share_without_%"] = (100 * comp["without_true_gap"] / max(1, comp["without_true_gap"].sum())).round(1)
        print("\nClass composition with / without events touching an unpatched gap:"); print(comp.to_string())
        comp.to_csv(OUT / "class_gap_sensitivity.csv")
        print("Reading: nearly equal shares => class composition is not sensitive to data gaps.")

hdr("3) CLASS PROFILES (median [IQR])")
metrics = [m for m in ["area_km2", "frp_sum", "duration_days", "night_share", "recurrence"] if m in ev.columns]
prof = []
for c, g in ev.groupby("event_class"):
    row = {"class": c, "n": len(g)}
    for m in metrics:
        q = g[m].quantile([.25, .5, .75])
        row[m] = f"{q[.5]:.2f} [{q[.25]:.2f}-{q[.75]:.2f}]"
    vc = g.province.value_counts()
    row["top_province"] = f"{vc.index[0]} ({100 * vc.iloc[0] / len(g):.0f}%)"
    mc = g[SEAS].value_counts()
    row["peak_month"] = f"{mc.index[0]} ({100 * mc.iloc[0] / len(g):.0f}%)"
    prof.append(row)
prof = pd.DataFrame(prof).sort_values("n", ascending=False)
print(prof.to_string(index=False))
prof.to_csv(OUT / "class_profiles.csv", index=False)

hdr("3b) DO CLASSES DIFFER? (Kruskal-Wallis + pairwise Mann-Whitney, Holm-adjusted)")
big = [c for c in cnt.index if cnt[c] >= a.min_n]
print(f"Classes included (n >= {a.min_n}): {big}")
kw_rows, pw_rows = [], []
for m in [x for x in ["log_frp", "log_area", "duration_days", "night_share", "recurrence"] if x in ev.columns]:
    groups = [ev.loc[ev.event_class == c, m].dropna().values for c in big]
    if len(big) < 2 or any(len(g) < 3 for g in groups): continue
    H, p = stats.kruskal(*groups)
    N = sum(len(g) for g in groups)
    eps2 = H * (N + 1) / (N * N - 1)
    kw_rows.append((m, round(H, 2), p, round(eps2, 3), N))
    for c1, c2 in combinations(range(len(big)), 2):
        u, pp = stats.mannwhitneyu(groups[c1], groups[c2], alternative="two-sided")
        rbc = 1 - 2 * u / (len(groups[c1]) * len(groups[c2]))
        pw_rows.append((m, big[c1], big[c2], rbc, pp))
kw = pd.DataFrame(kw_rows, columns=["metric", "H", "p", "epsilon2", "N"])
if len(kw):
    kw["p_holm"] = holm(kw.p.values)
    print("Kruskal-Wallis across classes (epsilon2: ~0.01 small, ~0.06 medium, ~0.14 large):")
    print(kw.to_string(index=False, float_format=lambda v: f"{v:.4g}"))
    kw.to_csv(OUT / "class_kruskal.csv", index=False)
if pw_rows:
    pw = pd.DataFrame(pw_rows, columns=["metric", "class_a", "class_b", "rank_biserial", "p"])
    pw["p_holm"] = holm(pw.p.values)
    pw.to_csv(OUT / "class_pairwise.csv", index=False)
    sig = pw[pw.p_holm < 0.05].sort_values("p_holm")
    print(f"\nPairwise tests: {len(pw)} performed; {len(sig)} significant after Holm (rank_biserial = effect size, -1..1):")
    print(sig.to_string(index=False, float_format=lambda v: f"{v:.4g}") if len(sig) else "  none")

# ------------------------------------------------------------------ 4) seasonality
hdr("4) SEASONALITY BY CLASS")
cm = pd.crosstab(ev[SEAS], ev.event_class)
pd.crosstab(ev.month, ev.event_class).to_csv(OUT / "class_by_yearmonth.csv")
print(cm.to_string())
cm.to_csv(OUT / "class_by_month.csv")
first, last = ev.start.min(), ev.start.max()
print(f"\nCoverage: first event {first.date()}, last event {last.date()} -> {ev.month.nunique()} year-months, "
      f"{ev.fy.nunique()} fire-years; seasonal axis = {SEAS}.")
print("\nPeak-month concentration per class (share with 95% Wilson CI; uniform expectation = 1/n_months):")
sr = []
n_m = ev[SEAS].nunique()
for c in big:
    g = ev[ev.event_class == c]; mc = g[SEAS].value_counts()
    k1 = int(mc.iloc[0]); k2 = int(mc.iloc[:2].sum()); lo, hi = wilson(k1, len(g))
    sr.append((c, len(g), mc.index[0], round(100 * k1 / len(g), 1), f"{100 * lo:.1f}-{100 * hi:.1f}",
               round(100 * k2 / len(g), 1), round(100 / n_m, 1)))
print(pd.DataFrame(sr, columns=["class", "n", "peak_month", "peak_%", "CI95_%", "top2_months_%", "uniform_%"]).to_string(index=False))
ct = cm[big].loc[cm[big].sum(axis=1) > 0]
ct = ct.loc[:, ct.sum(axis=0) > 0]
if ct.shape[0] > 1 and ct.shape[1] > 1:
    chi2, p, dof, v, low = cramers_v(ct)
    print(f"\nClass x month independence: chi2={chi2:.1f}, dof={dof}, p={p:.3g}, Cramer's V (bias-corrected)={v:.2f}; "
          f"{100 * low:.0f}% of cells have expected count < 5 (chi2 p-value approximate if high).")

# ------------------------------------------------------------------ 4b) fire-year stability
if MULTI and ev.fy.nunique() >= 3:
    hdr("4b) STABILITY ACROSS FIRE-YEARS (Oct-Sep)")
    fyc = pd.crosstab(ev.fy, ev.event_class)
    print("Events per fire-year and class:"); print(fyc.to_string()); fyc.to_csv(OUT / "class_by_fireyear.csv")
    print("\nClass share within each fire-year (%):")
    print((100 * fyc.div(fyc.sum(axis=1), axis=0)).round(1).to_string())
    rows = []
    for c in big:
        g = ev[ev.event_class == c]
        pm = int(g.cal_month.value_counts().index[0]); sh, match, used = [], 0, 0
        for y, gy in g.groupby("fy"):
            if len(gy) < 5: continue
            used += 1; sh.append((gy.cal_month == pm).mean())
            match += int(gy.cal_month.value_counts().index[0] == pm)
        rows.append((c, len(g), pm, used, match, round(100 * float(np.mean(sh)), 1) if sh else np.nan,
                     f"{100 * min(sh):.0f}-{100 * max(sh):.0f}" if sh else ""))
    print("\nIs the overall peak calendar month also the peak in each fire-year? (years with >= 5 events only)")
    print(pd.DataFrame(rows, columns=["class", "n", "peak_cal_month", "years_used", "years_peak_matches",
                                      "mean_share_in_peak_%", "range_%"]).to_string(index=False))
    print("Reading: a peak that matches in most fire-years is a stable seasonal feature, not a one-year artefact.")
    yrs = sorted(ev.fy.unique()); trows = []
    for c in big:
        yv = fyc[c].reindex(yrs, fill_value=0).values.astype(float); xv = np.array(yrs, float)
        rho, p = stats.spearmanr(xv, yv); sl, ic, lo, hi = stats.theilslopes(yv, xv)
        trows.append((c, int(yv.sum()), round(float(rho), 2), round(float(p), 3), round(float(sl), 1), f"{lo:.1f}..{hi:.1f}"))
    print("\nTrend of annual event counts (Spearman vs fire-year; Theil-Sen slope = events/year, 95% CI):")
    print(pd.DataFrame(trows, columns=["class", "total", "rho", "p", "slope_per_year", "slope_CI95"]).to_string(index=False))
    print("Descriptive only (n = number of fire-years). Counts can change because of sensor/overpass drift, gap patching or clustering; "
          "do not read them as a climate or policy trend without checking.")

# ------------------------------------------------------------------ 5) provinces
hdr("5) GEOGRAPHY BY CLASS")
top = ev.province.value_counts().head(10).index
cp = pd.crosstab(ev[ev.province.isin(top)].province, ev[ev.province.isin(top)].event_class)
print("Class x province (10 largest provinces):")
print(cp.to_string())
pd.crosstab(ev.province, ev.event_class).to_csv(OUT / "class_by_province.csv")
print(f"\nProvinces with events: {ev.province.nunique()} | top-province share of all events:")
vc = ev.province.value_counts()
for pv in vc.index[:3]:
    lo, hi = wilson(int(vc[pv]), len(ev))
    print(f"  {pv:25s} {vc[pv]:4d} ({100 * vc[pv] / len(ev):.1f}%, CI95 {100 * lo:.1f}-{100 * hi:.1f}%)")
ctp = pd.crosstab(ev.province, ev.event_class)[big]
ctp = ctp.loc[ctp.sum(axis=1) > 0]
if ctp.shape[0] > 1 and ctp.shape[1] > 1:
    chi2, p, dof, v, low = cramers_v(ctp)
    print(f"Class x province independence: chi2={chi2:.1f}, dof={dof}, p={p:.3g}, Cramer's V={v:.2f}; "
          f"{100 * low:.0f}% cells expected < 5 (approximate).")
if "Khuzestan" in ev.province.values:
    print("\nKhuzestan share per class (spatial concentration warning if high):")
    for c in cnt.index:
        g = ev[ev.event_class == c]; k = int((g.province == "Khuzestan").sum()); lo, hi = wilson(k, len(g))
        print(f"  {c:40s} {k:4d}/{len(g):4d} = {100 * k / len(g):5.1f}% (CI95 {100 * lo:.1f}-{100 * hi:.1f}%)")

# ------------------------------------------------------------------ 6) weather
hdr("6) WEATHER ASSOCIATIONS (EXPLORATORY, NOT CAUSAL)")
WEATHER = [w for w in ["wind_mean", "rh_mean", "tmax_mean", "precip_30d_before"] if w in ev.columns]
TARGETS = ["log_frp", "log_area", "duration_days"]
print(f"Weather variables: {WEATHER} | Targets: {TARGETS}")
print("Per test: Spearman rho + bootstrap CI; month-adjusted rho (removes seasonal confounding);")
print("rho without Khuzestan (removes spatial dominance). Multiplicity: Bonferroni and Benjamini-Hochberg over ALL tests.")
print("CI = cluster bootstrap over weather cells when a `cell` column exists (events in one 0.5-degree cell share the same weather);")
print("raw p-values still assume independent events and are therefore optimistic. ROBUST also requires the cluster CI to exclude 0.")
res = []
groups = [("ALL events", ev)] + [(c, ev[ev.event_class == c]) for c in big]
for gname, g in groups:
    for w in WEATHER:
        for t in TARGETS:
            d = g[[w, t]].dropna()
            if len(d) < a.min_n or d[w].nunique() <= 3 or d[t].nunique() <= 3: continue
            r, p = stats.spearmanr(d[w], d[t])
            grp = g.loc[d.index, "cell"].values if "cell" in g.columns else None
            lo, hi = boot_ci(d[w].values, d[t].values, a.boot, grp)
            ra, pa = month_adjusted_rho(g, w, t)
            gk = g[g.province != "Khuzestan"][[w, t]].dropna()
            if len(gk) >= a.min_n and gk[w].nunique() > 3:
                rk, pk = stats.spearmanr(gk[w], gk[t])
            else:
                rk, pk = np.nan, np.nan
            res.append(dict(group=gname, weather=w, target=t, n=len(d), n_cells=(int(pd.Series(grp).nunique()) if grp is not None else np.nan), rho=r, ci_lo=lo, ci_hi=hi, p=p,
                            rho_month_adj=ra, p_month_adj=pa, rho_no_khuzestan=rk, p_no_khuzestan=pk))
R = pd.DataFrame(res)
if len(R):
    R["p_bonf"] = np.minimum(1, R.p * len(R))
    R["p_bh"] = bh(R.p.values)
    same = lambda x, y: np.sign(x) == np.sign(y)
    R["robust"] = ((R.p_bh < 0.05) & same(R.rho, R.rho_month_adj) & (R.p_month_adj < 0.05) &
                   (R.rho_no_khuzestan.isna() | same(R.rho, R.rho_no_khuzestan)) & ((R.ci_lo > 0) | (R.ci_hi < 0)))
    R.to_csv(OUT / "class_weather_tests.csv", index=False)
    print(f"\nTests performed: {len(R)} | expected false positives at p<0.05 by chance: ~{0.05 * len(R):.1f}")
    print(f"Significant raw p<0.05: {int((R.p < 0.05).sum())} | BH-FDR<0.05: {int((R.p_bh < 0.05).sum())} | "
          f"Bonferroni<0.05: {int((R.p_bonf < 0.05).sum())} | ROBUST (BH + month-adjusted + sign holds w/o Khuzestan + cluster CI excludes 0): {int(R.robust.sum())}")
    show = R.sort_values("p").head(20).copy()
    show["rho_CI95"] = show.apply(lambda r: f"{r.ci_lo:.2f}..{r.ci_hi:.2f}", axis=1)
    cols = ["group", "weather", "target", "n", "rho", "rho_CI95", "p", "p_bh", "rho_month_adj", "p_month_adj",
            "rho_no_khuzestan", "robust"]
    print("\n20 smallest p-values:")
    print(show[cols].to_string(index=False, float_format=lambda v: f"{v:.3g}"))
    if R.robust.any():
        print("\nROBUST associations:")
        print(R[R.robust][cols[:1] + cols[1:3] + ["n", "rho", "p_bh", "rho_month_adj", "rho_no_khuzestan"]]
              .to_string(index=False, float_format=lambda v: f"{v:.3g}"))
    else:
        print("\nNo association is robust to all checks: weather does not explain event intensity/size/duration at event level here.")
else:
    print("No weather test had enough data.")

# ------------------------------------------------------------------ 7) outputs
hdr("7) SAVING OUTPUTS AND FIGURES")
ev.to_parquet(OUT / f"events_classified_{a.sensor}.parquet")
ev.to_csv(OUT / f"events_classified_{a.sensor}.csv", index=False)

order = [c for c in cnt.index]
fig, ax = plt.subplots(2, 2, figsize=(19, 12))
for c in order:
    g = ev[ev.event_class == c]
    ax[0, 0].scatter(g.lon, g.lat, s=np.clip(g.area_km2, 1, 100) * 2 + 5, alpha=.6, color=CLS_COLOR.get(c, "#444"), label=f"{c} ({len(g)})")
ax[0, 0].legend(fontsize=7); ax[0, 0].set_title("Event classes (point size ~ area)")
ax[0, 0].set_xlabel("lon"); ax[0, 0].set_ylabel("lat")
cm.plot(kind="bar", stacked=True, ax=ax[0, 1], color=[CLS_COLOR.get(c, "#444") for c in cm.columns], legend=True)
ax[0, 1].legend(fontsize=6, loc="upper right", framealpha=0.8)
ax[0, 1].set_title("Events starting per month by class"); ax[0, 1].set_xlabel("")
ax[1, 0].boxplot([ev[ev.event_class == c].log_frp.dropna() for c in order])
ax[1, 0].set_xticklabels([f"{c[:22]}\n(n={cnt[c]})" for c in order], rotation=35, ha="right", fontsize=7)
ax[1, 0].set_title("log10(total FRP + 1) by class")
ax[1, 1].boxplot([ev[ev.event_class == c].duration_days.dropna() for c in order])
ax[1, 1].set_xticklabels([f"{c[:22]}\n(n={cnt[c]})" for c in order], rotation=35, ha="right", fontsize=7)
ax[1, 1].set_yscale("log"); ax[1, 1].set_title("Duration (days) by class")
plt.tight_layout(); plt.savefig(FIG / "event_classes.png", dpi=130); plt.close(fig)

if len(R):
    piv = R.pivot_table(index="group", columns=["weather", "target"], values="rho")
    rob = R.pivot_table(index="group", columns=["weather", "target"], values="robust", aggfunc="max")
    fig, ax2 = plt.subplots(figsize=(max(10, 1.1 * piv.shape[1]), 0.8 * len(piv) + 3))
    im = ax2.imshow(piv.values, cmap="RdBu_r", vmin=-.5, vmax=.5, aspect="auto")
    ax2.set_xticks(range(piv.shape[1])); ax2.set_xticklabels([f"{w}\n{t}" for w, t in piv.columns], rotation=60, ha="right", fontsize=7)
    ax2.set_yticks(range(len(piv))); ax2.set_yticklabels(piv.index, fontsize=8)
    for i in range(piv.shape[0]):
        for j in range(piv.shape[1]):
            v = piv.values[i, j]
            if not np.isnan(v):
                star = "*" if (rob.values[i, j] == True) else ""
                ax2.text(j, i, f"{v:.2f}{star}", ha="center", va="center", fontsize=7)
    plt.colorbar(im, label="Spearman rho"); ax2.set_title("Weather vs event metrics (* = robust to all checks)")
    plt.tight_layout(); plt.savefig(FIG / "weather_rho_heatmap.png", dpi=130); plt.close(fig)

meta = dict(input=str(src), sha256=sha, n_events=int(len(ev)), params=vars(a),
            versions=dict(python=platform.python_version(), pandas=pd.__version__, numpy=np.__version__, scipy=scipy.__version__),
            runtime_sec=round(time.time() - T0, 1), classes={k: int(v) for k, v in cnt.items()})
(OUT / "run_metadata.json").write_text(json.dumps(meta, indent=2, default=str), encoding="utf-8")

hdr("8) LIMITATIONS TO STATE IN ANY REPORT")
print("1. Classes are land-cover-based hypotheses (MODIS MCD12Q1 2023, 500 m); they are not verified fire causes.")
print("2. Satellite fire detections are overpass-limited (VIIRS S-NPP); small/short/cloud-obscured fires are missed.")
print("3. Event centroid may fall on a mixed pixel; land cover is for 2023 while events span 2025-2026.")
print("4. 'Suspect thermal source' is inferred from recurrence/night/flag, not from facility records.")
print("5. Weather (gridded daily) is coarse relative to fire size; associations are exploratory, non-causal.")
print("6. Heavy concentration in Khuzestan means national statements are strongly influenced by one province.")
print("7. Classes with n < min-n are descriptive only; chi2 p-values with many small cells are approximate.")
print(f"\nSaved to {OUT}: events_classified_*.parquet/.csv, class_profiles.csv, class_by_month.csv, class_by_province.csv,")
print("  class_sensitivity.csv, class_kruskal.csv, class_pairwise.csv, class_weather_tests.csv, data_quality.csv,")
print(f"  run_metadata.json, analysis_log.txt | Figures: {FIG}\\event_classes.png, weather_rho_heatmap.png")
print(f"Finished in {time.time() - T0:.1f}s")
sys.stdout = sys.__stdout__
LOG.close()
