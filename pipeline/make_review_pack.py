#!/usr/bin/env python3
r"""
make_review_pack.py - collect the small, informative outputs of the pipeline into ONE zip you can send for interpretation.

  python make_review_pack.py            # writes results_for_review_light.zip and results_for_review_full.zip

light = logs + all statistics tables + figures + gap tables + (optional) validation labels + MANIFEST (no event-level rows)
full  = light + event-level classified tables (events_classified_*.csv, events_*.csv)
"""
import json, platform, sys, zipfile
from pathlib import Path

ROOT = Path.cwd()
MAXF = 30e6
TAGS = ["10y", "10y_snpp"]
LIGHT, FULL = [], []


def add(lst, pattern, base=None):
    for p in sorted((base or ROOT).glob(pattern)):
        if p.is_file() and p.stat().st_size <= MAXF: lst.append(p)


add(LIGHT, "logs/*.log"); add(LIGHT, "logs/*.json"); add(LIGHT, "REVIEW_SUMMARY.txt")
for T in TAGS:
    add(LIGHT, f"data/processed_{T}/cleaning_report.json"); add(LIGHT, f"data/processed_{T}/monthly_*.csv")
    add(LIGHT, f"data/processed_{T}/province_*.csv"); add(LIGHT, f"data/processed_{T}/static_cells_*.csv")
    add(LIGHT, f"data/typology_{T}/type_profiles_*.csv")
    add(LIGHT, f"data/classified_{T}/*.csv"); add(LIGHT, f"data/classified_{T}/*.json"); add(LIGHT, f"data/classified_{T}/analysis_log.txt")
    add(LIGHT, f"output_{T}/*.png"); add(LIGHT, f"figures_{T}/*.png"); add(LIGHT, f"figures_{T}/*.jpg")
    add(FULL, f"data/classified_{T}/events_classified_*.csv"); add(FULL, f"data/events_{T}/events_*.csv")
add(LIGHT, "data/firms_raw/gap_days_action.csv"); add(LIGHT, "data/firms_raw/*_daily_coverage.csv"); add(LIGHT, "data/firms_raw/*_gap_classification.csv")
add(LIGHT, "data/classified_*/validation_labels.csv"); add(LIGHT, "validation_labels*.csv")
_seen = set(); _u = []
for _p in LIGHT:
    if _p.resolve() not in _seen: _seen.add(_p.resolve()); _u.append(_p)
LIGHT = _u
# event-level files must not leak into the light pack
FULLNAMES = {p.resolve() for p in FULL}
LIGHT = [p for p in LIGHT if p.resolve() not in FULLNAMES]


def versions():
    out = [f"python {platform.python_version()} on {platform.platform()}"]
    for m in ["pandas", "numpy", "scipy", "sklearn", "geopandas", "rasterio", "matplotlib", "plotly", "streamlit"]:
        try:
            mod = __import__(m); out.append(f"{m} {getattr(mod, '__version__', '?')}")
        except Exception:
            out.append(f"{m} (not installed)")
    return out


def build(name, files):
    manifest = ["Review pack: " + name, "", *versions(), "", "Files:"]
    tot = 0
    for p in files:
        manifest.append(f"  {p.relative_to(ROOT)}  ({p.stat().st_size / 1024:.0f} KB)"); tot += p.stat().st_size
    manifest += ["", f"Total uncompressed: {tot / 1e6:.1f} MB", "",
                 "Most informative files: data/classified_10y/analysis_log.txt, logs/*_classes.log, logs/*_cluster.log, logs/*_typology.log,",
                 "class_by_fireyear.csv, class_weather_tests.csv, class_gap_sensitivity.csv, gap_days_action.csv, validation_labels.csv."]
    with zipfile.ZipFile(ROOT / name, "w", zipfile.ZIP_DEFLATED) as z:
        for p in files: z.write(p, str(p.relative_to(ROOT)))
        z.writestr("MANIFEST.txt", "\n".join(manifest))
    print(f"{name}: {len(files)} files, {(ROOT / name).stat().st_size / 1e6:.1f} MB")


def clip(text, n):
    return text if len(text) <= n else text[: n // 2] + "\n[... truncated ...]\n" + text[-n // 2:]


def tail(path, k):
    try: return "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-k:])
    except Exception as e: return f"(cannot read: {e})"


def table(path, rows=60, sort=None):
    import pandas as pd
    try:
        d = pd.read_csv(path)
        if sort and sort in d.columns: d = d.sort_values(sort)
        return d.head(rows).to_string(index=False, max_cols=16)
    except Exception as e:
        return f"(cannot read: {e})"


def build_summary():
    out = []
    def sec(title, body): out.append("\n" + "=" * 100 + f"\n{title}\n" + "=" * 100 + "\n" + body)
    sec("ENVIRONMENT", "\n".join(versions()))
    rs = ROOT / "logs" / "run_summary.json"
    if rs.exists():
        try: sec("STEP TIMINGS", "\n".join(f"{x['step']:28s} ok={x['ok']}  {x['seconds'] / 60:.1f} min" for x in json.loads(rs.read_text())))
        except Exception: pass
    for T in TAGS:
        v = "PRIMARY (gap-patched S-NPP)" if T == "10y" else "SENSITIVITY (S-NPP only)"
        al = ROOT / f"data/classified_{T}/analysis_log.txt"
        if al.exists(): sec(f"{v}: analysis_log.txt", clip(al.read_text(encoding="utf-8", errors="replace"), 110000))
        cr = ROOT / f"data/processed_{T}/cleaning_report.json"
        if cr.exists(): sec(f"{v}: cleaning_report.json", clip(cr.read_text(encoding="utf-8", errors="replace"), 6000))
        for nm, k in [("clean", 70), ("cluster", 90), ("weather", 30), ("typology", 90), ("gapflags", 30), ("landcover", 60), ("prepare", 30)]:
            lg = ROOT / "logs" / f"{'filled' if T == '10y' else 'snpp'}_{nm}.log"
            if lg.exists(): sec(f"{v}: log tail {nm} (last {k} lines)", tail(lg, k))
        for nm, rows, srt in [("class_by_fireyear.csv", 40, None), ("class_by_month.csv", 20, None), ("class_sensitivity.csv", 20, None),
                              ("class_gap_sensitivity.csv", 20, None), ("class_profiles.csv", 20, None), ("class_kruskal.csv", 20, None),
                              ("class_weather_tests.csv", 40, "p_bh")]:
            f = ROOT / f"data/classified_{T}" / nm
            if f.exists(): sec(f"{v}: {nm}", table(f, rows, srt))
        tp = ROOT / f"data/typology_{T}" / f"type_profiles_{'VIIRS_FILLED_SP' if T == '10y' else 'VIIRS_SNPP_SP'}.csv"
        if tp.exists(): sec(f"{v}: type profiles", table(tp, 20))
    for nm in ["common_gaps_check", "common_gaps_fill"]:
        lg = ROOT / "logs" / f"{nm}.log"
        if lg.exists(): sec(f"log tail {nm}", tail(lg, 90))
    ga = ROOT / "data/firms_raw/gap_days_action.csv"
    if ga.exists():
        try:
            import pandas as pd
            sec("gap_days_action (counts)", pd.read_csv(ga).action.value_counts().to_string())
        except Exception as e:
            sec("gap_days_action", f"(cannot summarise: {e})")
    for vf in sorted(ROOT.glob("data/classified_*/validation_labels.csv")):
        import pandas as pd
        try:
            d = pd.read_csv(vf); d["verdict"] = d["verdict"].fillna("")
            g = d.groupby("event_class").verdict.agg(sampled="size", yes=lambda s: s.str.startswith("Yes").sum(),
                                                      no=lambda s: s.str.startswith("No").sum(), unclear=lambda s: s.str.startswith("Unclear").sum())
            g["precision_%"] = (100 * g.yes / (g.yes + g.no).replace(0, float("nan"))).round(1)
            sec(f"VALIDATION LABELS ({vf.parent.name})", g.to_string())
        except Exception as e:
            sec(f"VALIDATION LABELS ({vf})", f"(cannot read: {e})")
    txt = "\n".join(out)
    (ROOT / "REVIEW_SUMMARY.txt").write_text(clip(txt, 600000), encoding="utf-8")
    print(f"REVIEW_SUMMARY.txt: {(ROOT / 'REVIEW_SUMMARY.txt').stat().st_size / 1024:.0f} KB (one text file with all key results)")



if not LIGHT:
    sys.exit("Nothing to pack yet (no logs or results found). Run run_all.py first.")
build_summary()
LIGHT = [x for x in LIGHT if x.name != "REVIEW_SUMMARY.txt"] + [ROOT / "REVIEW_SUMMARY.txt"]
build("results_for_review_light.zip", LIGHT)
build("results_for_review_full.zip", LIGHT + FULL)
