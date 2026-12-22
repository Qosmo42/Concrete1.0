"""Reproduce the published results of the two original research projects.

This script executes the ORIGINAL code, read from pinned clones of the
original repositories, against the frozen price snapshot in ``backend/data``.
The original repositories carry no licence file, so their code is not copied
into this repository: it is read from ``$CHRI_SOURCES_DIR`` (default:
``../_sources`` next to this repository; see ``backend/scripts/fetch_sources.sh``).

Only three things are substituted, none of which touches the analytics:

1. ``yfinance``: replaced by a stub that returns the frozen snapshot for the
   same (ticker, start, end, auto_adjust) call, so results do not depend on
   Yahoo Finance revising its data.
2. ``streamlit`` (K-means app UI) and IPython-only syntax (``!pip``,
   ``display``): replaced by no-ops.
3. ``KMeans.main()`` passes a ``dict`` to ``run_kmeans_for_window``, which then
   calls ``data.loc[...]`` and fails. The harness calls
   ``run_kmeans_for_window`` with the (date x [Close, ticker]) frame the
   function is written for, built from the dict returned by the original
   ``download_data``. See docs/reproduction_report.md.

Usage:
    python backend/tests/reproduce.py            # full run (daily GARCH refit, a few minutes)
Outputs:
    backend/data/reference/reproduction_results.json
    backend/data/reference/garch_original_forecasts.csv
    backend/data/reference/kmeans_original_report.csv
Exit status is non-zero if any published result fails to reproduce.
"""
from __future__ import annotations

import io
import json
import math
import os
import subprocess
import sys
import types
from contextlib import redirect_stdout
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
sys.path.insert(0, str(BACKEND))

from risk_engine.data import snapshot  # noqa: E402

SOURCES = Path(os.environ.get("CHRI_SOURCES_DIR", REPO.parent / "_sources"))
GARCH_SRC = SOURCES / "garch-source"
KMEANS_SRC = SOURCES / "kmeans-source"
PINNED = {
    "garch-source": "2b937865d9054cab9338775f936a0d3457307efb",
    "kmeans-source": "8d5d79c59aab0944c8ed1bee70c6191fe84c5197",
}
REF_DIR = BACKEND / "data" / "reference"

# Published values and the tolerance implied by the precision they were published at
# (half a unit in the last published decimal place).
PUBLISHED = {
    "garch_t_99_avg_breach_rate_pct": (1.28, 0.005),
    "ewma_99_avg_breach_rate_pct": (1.97, 0.005),
    "garch_t_99_pass_both": (4, 0),
    "ewma_99_pass_both": (1, 0),
    "qlike_gain_vs_hist21_avg_pct": (4.9, 0.05),
    "kmeans_k4_2024_cluster_sharpe": (3.07, 0.005),
}
# Owner decision A (docs/reproduction_report.md section 4): the K-means figure is
# reproduced with the accepted data configuration and recorded as reproduced to two
# significant figures. The approved deviation bound is 0.01; anything larger fails.
OWNER_APPROVED = {"kmeans_k4_2024_cluster_sharpe": 0.01}


# --------------------------------------------------------------------------- stubs
def _yfinance_stub(long_frame: pd.DataFrame, multi_level: bool) -> types.ModuleType:
    """A ``yfinance`` replacement serving the frozen snapshot.

    ``multi_level=True`` mimics yfinance>=0.2.48 single-ticker output, whose
    columns are a (Price, Ticker) MultiIndex.
    """
    mod = types.ModuleType("yfinance")

    def download(ticker, start=None, end=None, auto_adjust=None, progress=False, **_):
        s = snapshot.ticker_series(long_frame, ticker, str(start), str(end))
        df = pd.DataFrame({"Close": s})
        if multi_level:
            df.columns = pd.MultiIndex.from_tuples([("Close", ticker)], names=["Price", "Ticker"])
        return df

    mod.download = download
    mod.__version__ = "snapshot-stub"
    return mod


def _streamlit_stub() -> types.ModuleType:
    mod = types.ModuleType("streamlit")
    for name in ("warning", "error", "write", "success", "pyplot", "dataframe", "header", "title"):
        setattr(mod, name, lambda *a, **k: None)
    return mod


def _check_pinned(path: Path, key: str) -> str:
    if not path.exists():
        raise SystemExit(f"Original repository not found at {path}. Run backend/scripts/fetch_sources.sh")
    head = subprocess.check_output(["git", "-C", str(path), "rev-parse", "HEAD"], text=True).strip()
    if head != PINNED[key]:
        raise SystemExit(f"{path} is at {head}, expected pinned commit {PINNED[key]}")
    return head


# --------------------------------------------------------------------------- GARCH
GARCH_CELLS = [2, 4, 7, 10, 12, 16, 24]  # config, data, full fit, rolling forecasts, accuracy, VaR, summary


def run_original_garch() -> dict:
    head = _check_pinned(GARCH_SRC, "garch-source")
    nb = json.loads((GARCH_SRC / "GARCH_Volatility_VaR.ipynb").read_text())
    sys.modules["yfinance"] = _yfinance_stub(snapshot.garch_long(), multi_level=True)
    ns: dict = {"display": lambda *a, **k: None, "__name__": "garch_notebook"}
    plt.show = lambda *a, **k: plt.close("all")
    log = io.StringIO()
    for i in GARCH_CELLS:
        src = "".join(nb["cells"][i]["source"])
        src = "\n".join(line for line in src.splitlines() if not line.lstrip().startswith("!"))
        print(f"  executing original notebook cell {i} ...", file=sys.stderr, flush=True)
        with redirect_stdout(log):
            exec(compile(src, f"GARCH_Volatility_VaR.ipynb[cell {i}]", "exec"), ns)
    var_df: pd.DataFrame = ns["var_df"]
    acc: pd.DataFrame = ns["accuracy_df"]
    v99g = var_df.xs(("99%", "GARCH-t"), level=("Level", "Model"))
    v99e = var_df.xs(("99%", "EWMA-normal"), level=("Level", "Model"))

    REF_DIR.mkdir(parents=True, exist_ok=True)
    frames = []
    for name, df in ns["forecasts"].items():
        f = df.copy()
        f.insert(0, "stock", name)
        frames.append(f.rename_axis("date").reset_index())
    pd.concat(frames).to_csv(REF_DIR / "garch_original_forecasts.csv", index=False, float_format="%.12g")

    per_stock = []
    for stock in v99g.index:
        per_stock.append({
            "stock": stock,
            "days": int(v99g.loc[stock, "Days"]),
            "garch_breaches": int(v99g.loc[stock, "Actual breaches"]),
            "garch_breach_rate_pct": float(v99g.loc[stock, "Breach rate %"]),
            "garch_kupiec_p": float(v99g.loc[stock, "Kupiec p"]),
            "garch_christoffersen_p": float(v99g.loc[stock, "Christoffersen p"]),
            "ewma_breaches": int(v99e.loc[stock, "Actual breaches"]),
            "ewma_breach_rate_pct": float(v99e.loc[stock, "Breach rate %"]),
            "ewma_kupiec_p": float(v99e.loc[stock, "Kupiec p"]),
            "ewma_christoffersen_p": float(v99e.loc[stock, "Christoffersen p"]),
            "qlike_gain_vs_hist21_pct": float(acc.loc[stock, "QLIKE gain vs Hist21 %"]),
            "dm_p_vs_hist21": float(acc.loc[stock, "DM p vs Hist21"]),
            "qlike_gain_vs_ewma_pct": float(acc.loc[stock, "QLIKE gain vs EWMA %"]),
            "dm_p_vs_ewma": float(acc.loc[stock, "DM p vs EWMA"]),
        })
    full_params = ns["params_df"].reset_index().to_dict(orient="records")
    return {
        "source_commit": head,
        "observations": {n: {"returns": int(len(r)), "start": str(r.index[0].date()), "end": str(r.index[-1].date())}
                         for n, r in ns["returns"].items()},
        "notebook_summary_output": log.getvalue().split("Forecast accuracy (QLIKE")[-1].strip(),
        "per_stock": per_stock,
        "full_sample_params": full_params,
        "metrics": {
            "garch_t_99_avg_breach_rate_pct": float(v99g["Breach rate %"].mean()),
            "ewma_99_avg_breach_rate_pct": float(v99e["Breach rate %"].mean()),
            "garch_t_99_pass_both": int(v99g["Pass (both p>0.05)"].sum()),
            "ewma_99_pass_both": int(v99e["Pass (both p>0.05)"].sum()),
            "qlike_gain_vs_hist21_avg_pct": float(acc["QLIKE gain vs Hist21 %"].mean()),
        },
    }


# --------------------------------------------------------------------------- K-means
def run_original_kmeans(variant: str = "accepted") -> dict:
    head = _check_pinned(KMEANS_SRC, "kmeans-source")
    sys.modules["streamlit"] = _streamlit_stub()
    src = (KMEANS_SRC / "KMeans.py").read_text()
    mod = types.ModuleType("original_kmeans")
    mod.__file__ = str(KMEANS_SRC / "KMeans.py")
    exec(compile(src, str(KMEANS_SRC / "KMeans.py"), "exec"), mod.__dict__)
    mod.yf = _yfinance_stub(snapshot.kmeans_long(variant), multi_level=True)

    # Same parameters as main(): default slider/date inputs, "Select All" stocks.
    k = 4
    download_start, download_end = pd.to_datetime("2019-01-01"), pd.to_datetime("2025-01-01")
    data = mod.download_data(mod.nifty50_tickers, download_start.date(), download_end.date())
    frame = pd.concat({"Close": data["Close"]}, axis=1)  # shape run_kmeans_for_window indexes into

    time_windows = []
    for year in range(2020, 2025):
        start, end = f"{year-1}-01-01", f"{year}-01-01"
        if pd.to_datetime(start) >= download_start and pd.to_datetime(end) <= download_end:
            time_windows.append({"name": f"{year}", "start": start, "end": end})
    results = [mod.run_kmeans_for_window(frame, w, k=k) for w in time_windows]
    plt.close("all")
    stock_report, cluster_stats = mod.create_report(results, k=k)
    transitions = mod.create_transitions(stock_report)

    REF_DIR.mkdir(parents=True, exist_ok=True)
    sfx = "" if variant == "accepted" else f"_{variant}"
    stock_report.to_csv(REF_DIR / f"kmeans_original_report{sfx}.csv", index=False, float_format="%.12g")
    cluster_stats.to_csv(REF_DIR / f"kmeans_original_cluster_stats{sfx}.csv", index=False,
                         float_format="%.12g")
    transitions.to_csv(REF_DIR / f"kmeans_original_transitions{sfx}.csv", index=False)

    y24 = cluster_stats[cluster_stats["Year"] == "2024"].set_index("Cluster")
    return {
        "source_commit": head,
        "data_variant": variant,
        "universe_requested": len(mod.nifty50_tickers),
        "universe_downloaded": int(data["Close"].shape[1]),
        "windows": time_windows,
        "stocks_clustered": {r["window"]: int(len(r["results"])) for r in results},
        "cluster_stats_2024": {c: {"stocks": int(row["Stock_Count"]),
                                   "sharpe_avg": float(row["Sharpe_Ratio_Avg"]),
                                   "return_avg": float(row["Mean_Returns_Avg"]),
                                   "vol_avg": float(row["Volatility_Avg"])}
                               for c, row in y24.iterrows()},
        "metrics": {"kmeans_k4_2024_cluster_sharpe": float(y24["Sharpe_Ratio_Avg"].max())},
    }


# --------------------------------------------------------------------------- compare
def compare(metrics: dict) -> list[dict]:
    rows = []
    for key, (pub, tol) in PUBLISHED.items():
        rep = metrics.get(key)
        if rep is None:
            rows.append({"metric": key, "published": pub, "reproduced": None, "difference": None,
                         "tolerance": tol, "status": "NOT RUN"})
            continue
        diff = rep - pub
        # Compare at the published precision (a tiny epsilon absorbs float representation).
        if abs(diff) <= tol + 1e-12:
            status = "PASS"
        elif key in OWNER_APPROVED and abs(diff) <= OWNER_APPROVED[key] + 1e-12:
            status = "ACCEPTED (owner decision A)"
        else:
            status = "FAIL"
        rows.append({"metric": key, "published": pub, "reproduced": rep, "difference": diff,
                     "tolerance": tol, "status": status})
    return rows


def main() -> int:
    out: dict = {"provenance": snapshot.provenance()}
    print("Running original GARCH notebook (daily refit, 4 x 979 fits) ...", file=sys.stderr)
    out["garch"] = run_original_garch()
    print("Running original K-means app functions ...", file=sys.stderr)
    out["kmeans"] = run_original_kmeans("accepted")
    out["kmeans_as_pinned"] = run_original_kmeans("as_pinned")
    metrics = {**out["garch"]["metrics"], **out["kmeans"]["metrics"]}
    out["comparison"] = compare(metrics)
    REF_DIR.mkdir(parents=True, exist_ok=True)
    (REF_DIR / "reproduction_results.json").write_text(json.dumps(out, indent=2, default=str))

    print(f"\n{'Metric':<36}{'Published':>11}{'Reproduced':>13}{'Diff':>10}  Status")
    for r in out["comparison"]:
        rep = "n/a" if r["reproduced"] is None else f"{r['reproduced']:.4f}"
        diff = "n/a" if r["difference"] is None else f"{r['difference']:+.4f}"
        print(f"{r['metric']:<36}{r['published']:>11}{rep:>13}{diff:>10}  {r['status']}")
    pinned = out["kmeans_as_pinned"]["metrics"]["kmeans_k4_2024_cluster_sharpe"]
    print(f"(informational) K-means as pinned (raw closes, 49 tickers): {pinned:.4f}")
    return 0 if all(r["status"] != "FAIL" for r in out["comparison"]) else 1


if __name__ == "__main__":
    sys.exit(main())
