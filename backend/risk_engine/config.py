"""Model settings. Values reproduce the original research configuration unless marked NEW."""
from __future__ import annotations

# --- GARCH / VaR (GARCH_Volatility_VaR.ipynb, cell 2) -----------------------
WINDOW = 500            # rolling estimation window, trading days
REFIT_EVERY = 1         # parameters refitted daily
DIST = "t"              # Student-t innovations
EWMA_LAMBDA = 0.94      # RiskMetrics decay
HIST_WINDOW = 21        # historical-volatility window, trading days
VAR_LEVELS = (0.99, 0.95)
TRADING_DAYS = 252
JUMP_THRESHOLD = 20.0   # |daily log return| in % flagged for corporate-action review
TEST_SIGNIFICANCE = 0.05  # pass if p-value > 0.05 (Kupiec, Christoffersen)

# --- NEW in this project (not part of the original research) ----------------
HS_WINDOW = 500          # historical-simulation VaR look-back, same length as the GARCH window
MPOR_DAYS = 2            # illustrative margin period of risk used to scale 1-day VaR
SHARP_INCREASE_5D = 0.25  # flag a 5-day relative margin-proxy increase above 25%

# --- K-means (KMeans.py) ----------------------------------------------------
K = 4
KMEANS_RANDOM_STATE = 42
KMEANS_N_INIT = 10
KMEANS_FIRST_WINDOW = 2020
KMEANS_WINDOWS = tuple(  # the original's windows, used with the reference data
    {"name": str(y), "start": f"{y-1}-01-01", "end": f"{y}-01-01"} for y in range(KMEANS_FIRST_WINDOW, 2025)
)


def kmeans_windows(last_date) -> tuple[dict, ...]:
    """NEW: the original's yearly windows, extended to the last available price date.

    Window "Y" keeps the original convention (prices from Y-1-01-01 to Y-01-01). The
    last window is included as long as it has data, and is flagged ``partial`` when the
    data ends before its end date (a year-to-date window).
    """
    import pandas as pd

    last = pd.Timestamp(last_date)
    out = []
    for y in range(KMEANS_FIRST_WINDOW, last.year + 2):
        start, end = pd.Timestamp(f"{y-1}-01-01"), pd.Timestamp(f"{y}-01-01")
        if start > last:
            break
        out.append({"name": str(y), "start": f"{y-1}-01-01", "end": f"{y}-01-01", "partial": bool(last < end)})
    return tuple(out)
