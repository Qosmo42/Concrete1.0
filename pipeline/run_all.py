#!/usr/bin/env python3
r"""
run_all.py - runs the WHOLE 10-year Iran fire pipeline, step by step, resumable, with one log per step.

  python run_all.py                  # everything that is not already done (primary 'filled' variant, then 'snpp' sensitivity)
  python run_all.py --list           # show the plan and which steps are already done
  python run_all.py --only filled    # primary analysis only
  python run_all.py --force weather,classes     # redo selected step names (for the chosen variants)
  python run_all.py --install        # pip-install missing Python packages first

Run it from the project folder (the one that contains data\ and the scripts). Finished steps are detected from their output files
and skipped, so after any failure or Ctrl+C you can simply run the same command again.
FIRMS MAP_KEY: set FIRMS_MAP_KEY or you will be asked once (hidden) only if a download step actually has to run.
At the end it builds REVIEW_SUMMARY.txt (one text file) and results_for_review_light.zip (+ _full.zip) for the interpretation.
"""
import argparse, getpass, importlib.util, json, os, subprocess, sys, time
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("--only", choices=["filled", "snpp", "all"], default="all")
ap.add_argument("--list", action="store_true")
ap.add_argument("--dry-run", action="store_true")
ap.add_argument("--force", default="", help="comma list of step names to redo (e.g. clean,cluster,weather)")
ap.add_argument("--install", action="store_true", help="pip install missing packages")
ap.add_argument("--no-env-check", action="store_true")
ap.add_argument("--skip-downloads", action="store_true")
a = ap.parse_args()

ROOT = Path.cwd()
PY = sys.executable
LOGS = ROOT / "logs"
D = lambda *p: ROOT.joinpath(*p)
FORCE = {x.strip() for x in a.force.split(",") if x.strip()}

SCRIPTS = ["download_firms.py", "check_firms_gaps.py", "fill_firms_gaps.py", "download_open_data.py", "prepare_10y_input.py",
           "clean_fires.py", "cluster_events.py", "weather_join.py", "event_typology.py", "event_gap_flags.py",
           "landcover_local.py", "event_classes.py", "make_figures.py", "make_review_pack.py"]
PKGS = {"pandas": "pandas", "numpy": "numpy", "scipy": "scipy", "sklearn": "scikit-learn", "geopandas": "geopandas",
        "matplotlib": "matplotlib", "requests": "requests", "pyarrow": "pyarrow", "rasterio": "rasterio", "shapely": "shapely"}


def hdr(t): print("\n" + "=" * 100 + f"\n{t}\n" + "=" * 100, flush=True)


def newer(path, ref):
    return path.exists() and ref.exists() and path.stat().st_mtime > ref.stat().st_mtime


def all_exist(*paths): return lambda: all(Path(p).exists() and Path(p).stat().st_size > 0 for p in paths)


def tifs(): return len(list(D("data", "ext", "worldcover").glob("*.tif"))) >= 40


def plan():
    raw = D("data", "firms_raw")
    cls_csv = raw / "VIIRS_SNPP_SP_gap_classification.csv"
    steps = [
        dict(v=None, name="dl_snpp", title="Download FIRMS S-NPP 2016-10..2026-09", key=True, long=True, dl=True,
             cmd=[PY, "download_firms.py", "--start", "2016-10-01", "--end", "2026-09-30", "--sources", "VIIRS_SNPP_SP", "--out", "data/firms_raw"],
             done=all_exist(raw / "VIIRS_SNPP_SP_all.csv")),
        dict(v=None, name="dl_noaa20", title="Download FIRMS NOAA-20 2018-04..2026-09 (gap reference)", key=True, long=True, dl=True,
             cmd=[PY, "download_firms.py", "--start", "2018-04-02", "--end", "2026-09-30", "--sources", "VIIRS_NOAA20_SP", "--out", "data/firms_raw"],
             done=all_exist(raw / "VIIRS_NOAA20_SP_all.csv")),
        dict(v=None, name="gaps_check", title="Find and classify data-gap days",
             cmd=[PY, "check_firms_gaps.py", "--in", "data/firms_raw", "--source", "VIIRS_SNPP_SP", "--ref", "VIIRS_NOAA20_SP", "--out", "data/firms_raw"],
             done=all_exist(cls_csv)),
        dict(v=None, name="gaps_fill", title="Patch true outage days with NOAA-20",
             cmd=[PY, "fill_firms_gaps.py", "--in", "data/firms_raw", "--source", "VIIRS_SNPP_SP", "--ref", "VIIRS_NOAA20_SP", "--out", "data/firms_raw"],
             done=lambda: newer(raw / "VIIRS_filled_all.csv", cls_csv) and (raw / "gap_days_action.csv").exists()),
        dict(v=None, name="dl_worldcover", title="Download ESA WorldCover tiles (10 m)", long=True, dl=True,
             cmd=[PY, "download_open_data.py", "worldcover", "--out", "data/ext/worldcover"], done=tifs),
    ]
    for v in (["filled", "snpp"] if a.only == "all" else [a.only]):
        S, T = ("VIIRS_FILLED_SP", "10y") if v == "filled" else ("VIIRS_SNPP_SP", "10y_snpp")
        gapopt = [] if v == "filled" else ["--treat-filled-as-gap"]
        steps += [
            dict(v=v, name="prepare", title="Stage input", cmd=[PY, "prepare_10y_input.py", "--in", "data/firms_raw", "--out", f"data/firms_{T}", "--variant", v],
                 done=all_exist(D("data", f"firms_{T}", S, "iran_all.csv"))),
            dict(v=v, name="clean", title="Clean detections (Iran clip, type 0, static cells per fire-year)", long=True,
                 cmd=[PY, "clean_fires.py", "--src", f"data/firms_{T}", "--sensors", S, "--out", f"data/processed_{T}", "--fig", f"output_{T}", "--static-window", "fy"],
                 done=all_exist(D("data", f"processed_{T}", f"fires_clean_{S}.parquet"))),
            dict(v=v, name="cluster", title="Cluster detections into events", long=True,
                 cmd=[PY, "cluster_events.py", "--sensor", S, "--in", f"data/processed_{T}", "--out", f"data/events_{T}", "--fig", f"output_{T}"],
                 done=all_exist(D("data", f"events_{T}", f"events_{S}.parquet"))),
            dict(v=v, name="weather", title="Attach NASA POWER weather (10-year cache data\\weather_10y)", long=True,
                 cmd=[PY, "weather_join.py", "--events", f"data/events_{T}", "--sensor", S, "--out", f"data/features_{T}", "--wx", "data/weather_10y",
                      "--fig", f"output_{T}", "--start", "20160901", "--end", "20260930"],
                 done=all_exist(D("data", f"features_{T}", f"event_features_{S}.parquet"))),
            dict(v=v, name="typology", title="Typology (recurrence inside the same fire-year)",
                 cmd=[PY, "event_typology.py", "--in", f"data/features_{T}", "--sensor", S, "--out", f"data/typology_{T}", "--fig", f"output_{T}", "--recur-scope", "fy"],
                 done=all_exist(D("data", f"typology_{T}", f"events_typed_{S}.parquet"))),
            dict(v=v, name="gapflags", title="Flag events touching data gaps",
                 cmd=[PY, "event_gap_flags.py", "--events", f"data/typology_{T}", "--det", f"data/events_{T}", "--gaps", "data/firms_raw/gap_days_action.csv",
                      "--sensor", S, "--out", f"data/typology_{T}_flagged"] + gapopt,
                 done=all_exist(D("data", f"typology_{T}_flagged", f"events_typed_{S}.parquet"))),
            dict(v=v, name="landcover", title="Land cover from WorldCover (500 m buffer)",
                 cmd=[PY, "landcover_local.py", "--in", f"data/typology_{T}_flagged", "--sensor", S, "--tiles", "data/ext/worldcover", "--out", f"data/landcover_{T}"],
                 done=all_exist(D("data", f"landcover_{T}", f"events_landcover_{S}.parquet"))),
            dict(v=v, name="classes", title="Event classes and national statistics",
                 cmd=[PY, "event_classes.py", "--in", f"data/landcover_{T}", "--sensor", S, "--out", f"data/classified_{T}", "--fig", f"output_{T}"],
                 done=all_exist(D("data", f"classified_{T}", f"events_classified_{S}.parquet"), D("data", f"classified_{T}", "analysis_log.txt"))),
        ]
        steps.append(dict(v=v, name="figures", title="Readable figures (large, de-cluttered, layout-audited)",
                          cmd=[PY, "make_figures.py", "--in", f"data/classified_{T}", "--sensor", S, "--out", f"figures_{T}", "--geo", "data/geo/IRN_ADM1.geojson"],
                          done=all_exist(D(f"figures_{T}", "01_national_overview.png"))))
        if v == "filled" or a.only == "snpp":
            steps.append(dict(v=v, name="pack", title="Build review pack", cmd=[PY, "make_review_pack.py"], done=lambda: False, always=True))
    if a.only == "all":
        steps.append(dict(v="snpp", name="pack_final", title="Build final review pack (both variants)", cmd=[PY, "make_review_pack.py"], done=lambda: False, always=True))
    return steps


def env_check():
    hdr("0) ENVIRONMENT CHECK")
    print(f"Python {sys.version.split()[0]} | folder {ROOT}")
    miss_s = [s for s in SCRIPTS if not (ROOT / s).exists()]
    if miss_s: sys.exit(f"Missing script files in this folder: {miss_s}\nExtract the whole zip here (next to your data folder).")
    if not (ROOT / "data").exists(): print("WARNING: no data\\ folder here. Are you in the project folder?")
    miss = [pip for mod, pip in PKGS.items() if importlib.util.find_spec(mod) is None]
    if miss:
        cmd = [PY, "-m", "pip", "install"] + miss
        if a.install:
            print("Installing:", " ".join(miss)); subprocess.check_call(cmd)
        else:
            sys.exit("Missing Python packages: " + ", ".join(miss) + "\nInstall with:  " + " ".join(cmd) + "\n(or run:  python run_all.py --install)")
    print("All required scripts and packages are present.")


def run(cmd, log, env):
    """Run a command, echo live, write a log where carriage-return progress lines are collapsed."""
    p = subprocess.Popen(cmd, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    cur = ""; lines = []
    with open(log, "w", encoding="utf-8") as lf:
        while True:
            b = p.stdout.read(1)
            if not b: break
            if b[0] >= 0x80:  # collect a full UTF-8 sequence
                n = 3 if b[0] >= 0xF0 else 2 if b[0] >= 0xE0 else 1
                b += p.stdout.read(n)
            ch = b.decode("utf-8", errors="replace")
            sys.stdout.write(ch); sys.stdout.flush()
            if ch == "\r": cur = ""
            elif ch == "\n":
                lf.write(cur + "\n"); lines.append(cur); cur = ""
            else: cur += ch
        if cur: lf.write(cur + "\n"); lines.append(cur)
    return p.wait(), lines


def main():
    if not a.no_env_check: env_check()
    steps = plan()
    LOGS.mkdir(exist_ok=True)
    hdr("PLAN")
    for i, s in enumerate(steps, 1):
        forced = s["name"] in FORCE
        st = "ALWAYS" if s.get("always") else ("redo" if forced else ("done" if s["done"]() else "to do"))
        print(f"{i:2d}. [{(s['v'] or 'common'):6s}] {s['name']:14s} {st:6s} {s['title']}")
    if a.list or a.dry_run: return
    env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
    summary, t_all = [], time.time()
    for i, s in enumerate(steps, 1):
        tag = f"{s['v'] or 'common'}_{s['name']}"
        if a.skip_downloads and s.get("dl") and not s["done"](): print(f"[SKIP] {tag} (--skip-downloads)"); continue
        if not s.get("always") and s["done"]() and s["name"] not in FORCE:
            print(f"[SKIP] {tag}: output already present"); continue
        if s.get("key") and not env.get("FIRMS_MAP_KEY"):
            env["FIRMS_MAP_KEY"] = os.environ.get("FIRMS_MAP_KEY") or getpass.getpass("FIRMS MAP_KEY (hidden): ")
        hdr(f"STEP {i}/{len(steps)}  {tag}: {s['title']}" + ("   (can take a long time)" if s.get("long") else ""))
        print("$ " + " ".join(s["cmd"]).replace(str(PY), "python"), flush=True)
        t0 = time.time()
        rc, lines = run(s["cmd"], LOGS / f"{tag}.log", env)
        dt = time.time() - t0
        ok = rc == 0 and (s.get("always") or s["done"]())
        if not ok and s.get("always"):
            print(f"[WARNING] {tag} failed (exit {rc}); the pipeline results are unaffected. See {LOGS / (tag + '.log')}"); ok = True
        summary.append(dict(step=tag, rc=rc, ok=ok, seconds=round(dt, 1)))
        (LOGS / "run_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        if not ok:
            hdr(f"FAILED: {tag} (exit code {rc}, {dt:.0f}s)")
            print("Last lines of the log:\n" + "\n".join(lines[-25:]))
            print(f"\nFull log: {LOGS / (tag + '.log')}\nFix the problem (or send me this log), then run the same command again: finished steps are skipped.")
            sys.exit(1)
        print(f"[OK] {tag} in {dt / 60:.1f} min")
    hdr(f"ALL DONE in {(time.time() - t_all) / 60:.1f} min")
    for f in ["results_for_review_light.zip", "results_for_review_full.zip"]:
        if (ROOT / f).exists(): print(f"{f}: {(ROOT / f).stat().st_size / 1e6:.1f} MB")
    print("If you cannot upload a zip: send REVIEW_SUMMARY.txt (one text file with every key result) and the figures_10y\\*.jpg images.")
    print("Otherwise send results_for_review_light.zip. Dashboard:  streamlit run fire_dashboard.py")


if __name__ == "__main__":
    main()
