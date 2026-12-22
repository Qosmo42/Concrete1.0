"""Download the CURRENT price snapshot used by the dashboard, up to the latest trading day.

This is separate from the frozen reference snapshot in ``backend/data/`` (written by
``fetch_data.py``), which is what reproduces the published research results and is
never overwritten by this script.

The calls are the same as the reference configuration, with a later end date:

* Module A (GARCH stocks): auto_adjust=True, from 2019-01-01, as the original notebook.
* Module B (K-means universe): dividend-adjusted closes (auto_adjust=True) plus Tata
  Motors' pre-demerger history from TMPV.NS (owner decision A).

Nothing is imputed or adjusted here. Known unadjusted corporate actions are applied
by the loader (``risk_engine.data.snapshot.CORPORATE_ACTION_BREAKS``), so the raw
download stays as Yahoo served it.

    python backend/scripts/fetch_current.py            # up to today
    python backend/scripts/fetch_current.py --end 2026-06-30
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_data as fd  # noqa: E402  (same ticker lists and download helper)

OUT_DIR = fd.DATA_DIR / "current"
START = "2019-01-01"


def main(argv: list[str] | None = None) -> int:
    import yfinance as yf

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--end", help="last calendar date to include (default: today)")
    args = ap.parse_args(argv)
    last = date.fromisoformat(args.end) if args.end else date.today()
    end_exclusive = (last + timedelta(days=1)).isoformat()

    failed: dict[str, list[str]] = {"garch": [], "kmeans": []}
    frames = []
    for t in fd.GARCH_TICKERS.values():
        f = fd._download(t, START, end_exclusive, auto_adjust=True)
        if f.empty:
            failed["garch"].append(t)
        frames.append(f)
    garch = pd.concat(frames, ignore_index=True)

    frames = []
    for t in fd.KMEANS_TICKERS:
        f = fd._download(t, START, end_exclusive, auto_adjust=True)
        if f.empty:
            failed["kmeans"].append(t)
        frames.append(f)
    km = pd.concat([f for f in frames if not f.empty], ignore_index=True)

    tm = fd._download("TMPV.NS", START, end_exclusive, auto_adjust=True)
    tm["ticker"] = "TATAMOTORS.NS"
    tm["auto_adjust"] = True

    if failed["garch"]:
        print(f"Download failed for Module A tickers {failed['garch']}; nothing written.", file=sys.stderr)
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    garch.to_csv(OUT_DIR / "garch_prices.csv.gz", index=False, float_format="%.10g")
    km.to_csv(OUT_DIR / "kmeans_close_adjusted.csv.gz", index=False, float_format="%.10g")
    tm.to_csv(OUT_DIR / "kmeans_tatamotors_tmpv.csv.gz", index=False, float_format="%.10g")

    provenance = {
        "vintage": "current",
        "source": "Yahoo Finance via yfinance",
        "yfinance_version": yf.__version__,
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "requested_end_exclusive": end_exclusive,
        "last_price_date": {"garch": garch["date"].max(), "kmeans": km["date"].max()},
        "garch": {"tickers": fd.GARCH_TICKERS, "start": START, "auto_adjust": True,
                  "rows": int(len(garch)), "failed": failed["garch"]},
        "kmeans": {"tickers": fd.KMEANS_TICKERS, "start": START, "auto_adjust": True,
                   "rows": int(len(km)), "failed": failed["kmeans"],
                   "substitutions": {"TATAMOTORS.NS": "TMPV.NS"}},
    }
    (OUT_DIR / "provenance.json").write_text(json.dumps(provenance, indent=2))
    print(json.dumps(provenance, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
