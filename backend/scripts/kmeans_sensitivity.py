"""Diagnostic: why the K-means "2024 cluster Sharpe 3.07" does not reproduce exactly.

Runs the ORIGINAL ``KMeans.py`` functions (unchanged) on input variants that the
code leaves ambiguous. Nothing here changes the clustering algorithm.

Variants:
  prices   raw close (pinned yfinance 0.2.49 default, auto_adjust=False)
           vs dividend-adjusted close (yfinance >= 0.2.51 default, auto_adjust=True)
  universe 49 tickers (TATAMOTORS.NS no longer served by Yahoo)
           vs 50 tickers using TMPV.NS history (Tata Motors' post-demerger ticker,
           same listed entity and price history before 2025) as TATAMOTORS.NS
  window   the code's "2024" window (2023-01-01..2024-01-01)
           vs calendar 2024 (2024-01-01..2025-01-01)
  metric   max over clusters of the equal-weighted mean member Sharpe (Sharpe_Ratio_Avg)
           vs max over clusters of the Sharpe of an equal-weighted daily-rebalanced cluster portfolio

Usage: python backend/scripts/kmeans_sensitivity.py
Output: backend/data/diagnostics/kmeans_sensitivity.csv
"""
from __future__ import annotations

import sys
import types
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / "tests"))

import reproduce as R  # noqa: E402
from risk_engine.data import snapshot  # noqa: E402

DATA = BACKEND / "data"


def _read(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path)
    df["date"] = pd.to_datetime(df["date"])
    return df


def main() -> None:
    R._check_pinned(R.KMEANS_SRC, "kmeans-source")
    sys.modules["streamlit"] = R._streamlit_stub()
    mod = types.ModuleType("original_kmeans")
    exec(compile((R.KMEANS_SRC / "KMeans.py").read_text(), "KMeans.py", "exec"), mod.__dict__)

    raw = snapshot.kmeans_long()
    adj = _read(DATA / "kmeans_close_adjusted.csv.gz")
    tm = _read(DATA / "kmeans_tatamotors_tmpv.csv.gz")
    tm_raw = tm[~tm["auto_adjust"]].drop(columns="auto_adjust")
    tm_adj = tm[tm["auto_adjust"]].drop(columns="auto_adjust")

    def frame(long: pd.DataFrame) -> pd.DataFrame:
        mod.yf = R._yfinance_stub(long, multi_level=True)  # bind the stub inside the original module
        d = mod.download_data(mod.nifty50_tickers, pd.Timestamp("2019-01-01").date(),
                              pd.Timestamp("2025-01-01").date())
        return pd.concat({"Close": d["Close"]}, axis=1)

    windows = {"code '2024' (2023-01-01..2024-01-01)": ("2023-01-01", "2024-01-01"),
               "calendar 2024 (2024-01-01..2025-01-01)": ("2024-01-01", "2025-01-01")}
    rows = []
    for pname, base, extra in [("raw close (auto_adjust=False)", raw, tm_raw),
                               ("dividend-adjusted (auto_adjust=True)", adj, tm_adj)]:
        for uname, long in [("49 (TATAMOTORS.NS unavailable)", base),
                            ("50 (TMPV.NS history as TATAMOTORS.NS)", pd.concat([base, extra]))]:
            fr = frame(long)
            for wname, (s, e) in windows.items():
                res = mod.run_kmeans_for_window(fr, {"name": "2024", "start": s, "end": e}, k=4)
                plt.close("all")
                _, stats = mod.create_report([res], k=4)
                members = res["results"]
                rets = fr["Close"].loc[s:e].pct_change().dropna().dropna(axis=1)
                port = []
                for _, g in members.groupby("Cluster"):
                    pr = rets[g.index].mean(axis=1)
                    port.append(pr.mean() * 252 / (pr.std() * np.sqrt(252)))
                rows.append({
                    "prices": pname, "universe": uname, "window": wname,
                    "stocks_clustered": len(members),
                    "cluster_sizes": " / ".join(str(x) for x in sorted(stats["Stock_Count"])),
                    "max_cluster_avg_sharpe": round(float(stats["Sharpe_Ratio_Avg"].max()), 4),
                    "cluster_avg_sharpes": " / ".join(f"{x:.3f}" for x in sorted(stats["Sharpe_Ratio_Avg"])),
                    "max_cluster_portfolio_sharpe": round(float(max(port)), 4),
                })
    out = pd.DataFrame(rows)
    (DATA / "diagnostics").mkdir(exist_ok=True)
    out.to_csv(DATA / "diagnostics" / "kmeans_sensitivity.csv", index=False)
    with pd.option_context("display.width", 250, "display.max_colwidth", 50):
        print(out.to_string())


if __name__ == "__main__":
    main()
