"""Download the price snapshots used by both original research projects.

Each download mirrors the call made by the original code, so the snapshot is
the same data the original notebook / app would have received:

* GARCH (GARCH_Volatility_VaR.ipynb, cell 4):
    yf.download(ticker, start="2019-01-01", end="2024-12-31",
                auto_adjust=True, progress=False)["Close"]
* K-means (KMeans.py, download_data):
    yf.download(ticker, start=2019-01-01, end=2025-01-01, progress=False)["Close"]
  with the yfinance default of the pinned version (0.2.49: auto_adjust=False),
  i.e. split-adjusted but not dividend-adjusted closing prices.

The snapshot is stored in long format (date, ticker, close) without any
imputation. Run once with network access to Yahoo Finance:

    python backend/scripts/fetch_data.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

GARCH_TICKERS = {
    "TCS": "TCS.NS",
    "Infosys": "INFY.NS",
    "Asian Paints": "ASIANPAINT.NS",
    "Bajaj Finance": "BAJFINANCE.NS",
}
GARCH_START, GARCH_END = "2019-01-01", "2024-12-31"

# Verbatim ticker list from KMeans.py (nifty50_tickers), same order.
KMEANS_TICKERS = [
    "RELIANCE.NS", "HDFCBANK.NS", "ICICIBANK.NS", "INFY.NS", "TCS.NS",
    "HINDUNILVR.NS", "ITC.NS", "SBIN.NS", "BHARTIARTL.NS", "KOTAKBANK.NS",
    "LT.NS", "AXISBANK.NS", "BAJFINANCE.NS", "ASIANPAINT.NS", "MARUTI.NS",
    "HCLTECH.NS", "SUNPHARMA.NS", "TITAN.NS", "TATAMOTORS.NS", "ULTRACEMCO.NS",
    "BAJAJFINSV.NS", "WIPRO.NS", "NTPC.NS", "POWERGRID.NS", "ADANIPORTS.NS",
    "JSWSTEEL.NS", "TECHM.NS", "ADANIENT.NS", "TATASTEEL.NS", "NESTLEIND.NS",
    "M&M.NS", "ONGC.NS", "GRASIM.NS", "INDUSINDBK.NS", "HINDALCO.NS",
    "CIPLA.NS", "DRREDDY.NS", "BAJAJ-AUTO.NS", "COALINDIA.NS", "EICHERMOT.NS",
    "SBILIFE.NS", "HDFCLIFE.NS", "BRITANNIA.NS", "TATACONSUM.NS", "APOLLOHOSP.NS",
    "HEROMOTOCO.NS", "DIVISLAB.NS", "UPL.NS", "BPCL.NS", "SHREECEM.NS",
]
KMEANS_START, KMEANS_END = "2019-01-01", "2025-01-01"


def _close_series(df: pd.DataFrame) -> pd.Series:
    close = df["Close"]
    if isinstance(close, pd.DataFrame):
        close = close.iloc[:, 0]
    return close


def _download(ticker: str, start: str, end: str, auto_adjust: bool) -> pd.DataFrame:
    import yfinance as yf

    df = yf.download(ticker, start=start, end=end, auto_adjust=auto_adjust, progress=False)
    if df is None or df.empty:
        return pd.DataFrame(columns=["date", "ticker", "close"])
    s = _close_series(df)
    out = pd.DataFrame({"date": s.index.strftime("%Y-%m-%d"), "ticker": ticker, "close": s.values})
    return out


def main() -> int:
    import yfinance as yf

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    failed: dict[str, list[str]] = {"garch": [], "kmeans": []}

    frames = []
    for ticker in GARCH_TICKERS.values():
        f = _download(ticker, GARCH_START, GARCH_END, auto_adjust=True)
        if f.empty:
            failed["garch"].append(ticker)
        frames.append(f)
    garch = pd.concat(frames, ignore_index=True)
    garch.to_csv(DATA_DIR / "garch_prices.csv.gz", index=False, float_format="%.10g")

    frames = []
    for ticker in KMEANS_TICKERS:
        f = _download(ticker, KMEANS_START, KMEANS_END, auto_adjust=False)
        if f.empty:
            failed["kmeans"].append(ticker)
        frames.append(f)
    km = pd.concat(frames, ignore_index=True)
    km.to_csv(DATA_DIR / "kmeans_close.csv.gz", index=False, float_format="%.10g")

    # Sensitivity snapshot only (not used by the reproduction): dividend-adjusted
    # closes, i.e. what yfinance >= 0.2.51 returns by default (auto_adjust=True).
    frames = [_download(t, KMEANS_START, KMEANS_END, auto_adjust=True) for t in KMEANS_TICKERS]
    pd.concat(frames, ignore_index=True).to_csv(DATA_DIR / "kmeans_close_adjusted.csv.gz", index=False,
                                                float_format="%.10g")

    # Tata Motors was demerged/renamed in 2025 and TATAMOTORS.NS is no longer served.
    # Its pre-2025 history is served under the successor ticker TMPV.NS; it is stored
    # under the original ticker name for the owner-approved reference configuration.
    frames = []
    for adj in (False, True):
        f = _download("TMPV.NS", KMEANS_START, KMEANS_END, auto_adjust=adj)
        f["ticker"] = "TATAMOTORS.NS"
        f["auto_adjust"] = adj
        frames.append(f)
    pd.concat(frames, ignore_index=True).to_csv(DATA_DIR / "kmeans_tatamotors_tmpv.csv.gz", index=False,
                                                float_format="%.10g")

    provenance = {
        "source": "Yahoo Finance via yfinance",
        "yfinance_version": yf.__version__,
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "garch": {"tickers": GARCH_TICKERS, "start": GARCH_START, "end_exclusive": GARCH_END,
                  "auto_adjust": True, "rows": int(len(garch)), "failed": failed["garch"]},
        "kmeans": {"tickers": KMEANS_TICKERS, "start": KMEANS_START, "end_exclusive": KMEANS_END,
                   "auto_adjust": False, "rows": int(len(km)), "failed": failed["kmeans"]},
    }
    (DATA_DIR / "provenance.json").write_text(json.dumps(provenance, indent=2))
    print(json.dumps(provenance, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
