"""Fetch live multi-asset market & CBRT macro data, run walk-forward backtest, and export JSON/CSV."""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple
from urllib.parse import quote

import numpy as np
import pandas as pd
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine.portfolio import (
    TRADING_DAYS,
    black_litterman_posterior,
    build_macro_regime_views,
    condition_number,
    estimate_ledoit_wolf_cov,
    estimate_sample_cov,
    risk_contributions,
    run_walk_forward_backtest,
    solve_max_utility,
    solve_min_variance,
    solve_risk_parity,
)
from engine.risk import (
    compute_drawdown_series,
    evaluate_crisis_windows,
    summarize_performance,
)

HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
TCMB_REPO_URL = (
    "https://www.tcmb.gov.tr/wps/wcm/connect/EN/TCMB+EN/Main+Menu/"
    "Core+Functions/Monetary+Policy/Central+Bank+Interest+Rates/1+Week+Repo"
)
TCMB_CPI_URL = (
    "https://www.tcmb.gov.tr/wps/wcm/connect/EN/TCMB+EN/Main+Menu/"
    "Statistics/Inflation+Data/Consumer+Prices"
)

ASSET_META = {
    "XU100_USD": {"label": "BIST 100 (USD)", "region": "Türkiye", "asset_class": "EM Equity"},
    "DAX_USD": {"label": "DAX 40 (USD)", "region": "Germany / EU", "asset_class": "DM Equity"},
    "SP500": {"label": "S&P 500", "region": "United States", "asset_class": "DM Equity"},
    "GOLD": {"label": "Gold", "region": "Global", "asset_class": "Real Asset / Hedge"},
    "UST_7_10Y": {"label": "US 7–10Y Treasury (IEF)", "region": "United States", "asset_class": "Sovereign Rates"},
    "TRY_CARRY": {"label": "TRY Money Market (USD)", "region": "Türkiye", "asset_class": "EM Carry / Cash"},
}


def fetch_yahoo_daily(symbol: str, range_str: str = "10y", use_adj: bool = True) -> pd.Series:
    """Fetch daily close / adjusted-close series from Yahoo Finance v8 chart JSON API."""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(symbol)}?range={range_str}&interval=1d"
    resp = requests.get(url, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    payload = resp.json()["chart"]["result"][0]
    timestamps = payload["timestamp"]
    quote_block = payload["indicators"]["quote"][0]
    adj_blocks = payload["indicators"].get("adjclose", [])
    if use_adj and adj_blocks and adj_blocks[0].get("adjclose"):
        prices = adj_blocks[0]["adjclose"]
    else:
        prices = quote_block["close"]

    dates = pd.to_datetime(timestamps, unit="s", utc=True).tz_convert(None).normalize()
    ser = pd.Series(prices, index=dates, dtype=float).dropna()
    ser = ser[~ser.index.duplicated(keep="last")].sort_index()
    ser = ser[ser > 0]
    return ser


def sanitize_fx_glitches(ser: pd.Series, jump_threshold: float = 0.35) -> pd.Series:
    """Remove isolated single-day Yahoo FX bad prints that immediately revert the next day."""
    s = ser.copy()
    vals = s.values.copy()
    for i in range(1, len(vals) - 1):
        prev_v, curr_v, next_v = vals[i - 1], vals[i], vals[i + 1]
        if prev_v > 0 and next_v > 0:
            r1 = abs(curr_v / prev_v - 1.0)
            r2 = abs(next_v / curr_v - 1.0)
            r_span = abs(next_v / prev_v - 1.0)
            if r1 > jump_threshold and r2 > jump_threshold and r_span < 0.12:
                vals[i] = 0.5 * (prev_v + next_v)
    return pd.Series(vals, index=s.index, name=s.name)


def _parse_float(txt: str) -> float | None:
    cleaned = txt.strip().replace(",", ".")
    if not cleaned or cleaned == "-":
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def fetch_tcmb_policy_rate() -> pd.Series:
    """Scrape official CBRT 1-Week Repo policy rate history (annualized decimal)."""
    r = requests.get(TCMB_REPO_URL, headers=HEADERS, timeout=20)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    rows: List[Tuple[pd.Timestamp, float]] = []
    for tr in soup.find_all("tr"):
        cells = [td.get_text(" ", strip=True) for td in tr.find_all(["td", "th"])]
        if len(cells) >= 3 and re.match(r"^\d{2}\.\d{2}\.\d{2,4}$", cells[0]):
            d_str = cells[0]
            parts = d_str.split(".")
            yr = int(parts[2])
            if yr < 100:
                yr += 2000
            dt = pd.Timestamp(year=yr, month=int(parts[1]), day=int(parts[0]))
            rate = _parse_float(cells[2]) or _parse_float(cells[1])
            if rate is not None:
                rows.append((dt, rate / 100.0))
    ser = pd.Series([v for _, v in rows], index=[d for d, _ in rows]).sort_index()
    return ser[~ser.index.duplicated(keep="last")]


def fetch_tcmb_cpi_yoy() -> pd.Series:
    """Scrape official TCMB monthly headline CPI YoY (%) indexed by month-end."""
    r = requests.get(TCMB_CPI_URL, headers=HEADERS, timeout=20)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    rows: List[Tuple[pd.Timestamp, float]] = []
    for tr in soup.find_all("tr"):
        cells = [td.get_text(" ", strip=True) for td in tr.find_all(["td", "th"])]
        if len(cells) >= 3 and re.match(r"^\d{2}-\d{4}$", cells[0]):
            m, y = map(int, cells[0].split("-"))
            dt = pd.Timestamp(year=y, month=m, day=1) + pd.offsets.MonthEnd(0)
            yoy = _parse_float(cells[1])
            if yoy is not None:
                rows.append((dt, yoy))
    ser = pd.Series([v for _, v in rows], index=[d for d, _ in rows]).sort_index()
    return ser[~ser.index.duplicated(keep="last")]


def build_asset_return_panel() -> Tuple[pd.DataFrame, pd.Series, Dict[str, float]]:
    """Fetch live data and build USD-harmonized daily return panel + lagged CBRT real rate."""
    print("1/4 Fetching 10y daily market prices from Yahoo Finance...")
    xu100_try = fetch_yahoo_daily("XU100.IS", use_adj=False)
    dax_eur = fetch_yahoo_daily("^GDAXI", use_adj=False)
    sp500 = fetch_yahoo_daily("^GSPC", use_adj=False)
    gold = fetch_yahoo_daily("GC=F", use_adj=False)
    ief = fetch_yahoo_daily("IEF", use_adj=True)
    usdtry = sanitize_fx_glitches(fetch_yahoo_daily("USDTRY=X", use_adj=False))
    eurusd = sanitize_fx_glitches(fetch_yahoo_daily("EURUSD=X", use_adj=False))

    print("2/4 Scraping official CBRT 1-Week Repo & CPI inflation series...")
    cbrt_repo = fetch_tcmb_policy_rate()
    cpi_yoy = fetch_tcmb_cpi_yoy()

    # Align on business days where US S&P 500 trades; forward-fill holidays up to 4 days
    idx = sp500.index
    raw = pd.DataFrame(
        {
            "xu100_try": xu100_try.reindex(idx).ffill(limit=4),
            "dax_eur": dax_eur.reindex(idx).ffill(limit=4),
            "SP500": sp500.reindex(idx),
            "GOLD": gold.reindex(idx).ffill(limit=4),
            "UST_7_10Y": ief.reindex(idx).ffill(limit=4),
            "usdtry": usdtry.reindex(idx).ffill(limit=4),
            "eurusd": eurusd.reindex(idx).ffill(limit=4),
        }
    ).dropna()

    # Harmonize BIST 100 and DAX into USD terms
    prices_usd = pd.DataFrame(index=raw.index)
    prices_usd["XU100_USD"] = raw["xu100_try"] / raw["usdtry"]
    prices_usd["DAX_USD"] = raw["dax_eur"] * raw["eurusd"]
    prices_usd["SP500"] = raw["SP500"]
    prices_usd["GOLD"] = raw["GOLD"]
    prices_usd["UST_7_10Y"] = raw["UST_7_10Y"]

    rets = prices_usd.pct_change().dropna()

    # Daily USD-denominated TRY money-market carry return using strictly lagged CBRT repo rate
    repo_daily = cbrt_repo.reindex(raw.index, method="ffill").shift(1).bfill()
    day_gaps = raw.index.to_series().diff().dt.days.fillna(1).clip(lower=1, upper=7)
    fx_ratio = raw["usdtry"].shift(1) / raw["usdtry"]
    try_carry_ret = (1.0 + repo_daily * (day_gaps / 365.0)) * fx_ratio - 1.0
    rets["TRY_CARRY"] = try_carry_ret.reindex(rets.index)
    rets = rets.dropna()

    # Lagged ex-post real policy rate (shift monthly CPI release by 1 month to prevent look-ahead)
    cpi_release = cpi_yoy.copy()
    cpi_release.index = cpi_release.index + pd.DateOffset(months=1)
    cpi_daily = cpi_release.reindex(rets.index, method="ffill")
    repo_pct_daily = (cbrt_repo * 100.0).reindex(rets.index, method="ffill")
    lagged_real_rate = (repo_pct_daily - cpi_daily).dropna()

    # Track FX drag on BIST 100 over the sample
    xu100_try_tot = float(raw["xu100_try"].iloc[-1] / raw["xu100_try"].iloc[0] - 1.0)
    xu100_usd_tot = float(prices_usd["XU100_USD"].iloc[-1] / prices_usd["XU100_USD"].iloc[0] - 1.0)
    meta_stats = {
        "latest_usdtry": round(float(raw["usdtry"].iloc[-1]), 4),
        "latest_cbrt_repo_pct": round(float(cbrt_repo.iloc[-1] * 100.0), 2),
        "latest_cpi_yoy_pct": round(float(cpi_yoy.iloc[-1]), 2),
        "latest_real_rate_pp": round(float(cbrt_repo.iloc[-1] * 100.0 - cpi_yoy.iloc[-1]), 2),
        "bist100_try_10y_pct": round(xu100_try_tot * 100.0, 1),
        "bist100_usd_10y_pct": round(xu100_usd_tot * 100.0, 1),
    }
    return rets, lagged_real_rate, meta_stats


def main() -> None:
    rets, lagged_real_rate, macro_meta = build_asset_return_panel()
    print(f"    -> Aligned {len(rets)} trading days ({rets.index[0].date()} to {rets.index[-1].date()})")

    print("3/4 Running strict monthly walk-forward out-of-sample backtest (10 bps tx cost)...")
    wf = run_walk_forward_backtest(
        asset_returns=rets,
        lagged_real_rate=lagged_real_rate,
        lookback_days=252,
        tx_cost_bps=10.0,
        max_weight=0.50,
        risk_aversion=2.5,
    )

    metrics = {
        name: summarize_performance(ser, rf_annual=0.0, avg_monthly_turnover=wf.turnovers[name])
        for name, ser in wf.strategy_returns.items()
    }
    asset_metrics = {
        col: summarize_performance(rets.loc[wf.regime_series.index, col], rf_annual=0.0)
        for col in rets.columns
    }
    crises = evaluate_crisis_windows(wf.strategy_returns, rets)

    # Latest 252-day snapshot for interactive Black-Litterman & Stress-Test Sandbox
    recent = rets.iloc[-252:]
    cov_lw, latest_shrink = estimate_ledoit_wolf_cov(recent)
    cov_sample = estimate_sample_cov(recent)
    corr_lw = pd.DataFrame(cov_lw, index=rets.columns, columns=rets.columns)
    std_vec = np.sqrt(np.diag(cov_lw))
    corr_mat = cov_lw / np.outer(std_vec, std_vec)

    w_erc_latest = solve_risk_parity(cov_lw, max_weight=0.55)
    w_lwmv_latest = solve_min_variance(cov_lw, max_weight=0.50)
    sp_vol21 = float(rets["SP500"].iloc[-21:].std() * np.sqrt(TRADING_DAYS))
    sp_vol_med = float((rets["SP500"].rolling(21).std() * np.sqrt(TRADING_DAYS)).median())
    P_now, Q_now, regime_now = build_macro_regime_views(
        list(rets.columns), macro_meta["latest_real_rate_pp"], sp_vol21 / max(sp_vol_med, 1e-6)
    )
    pi_now, mu_bl_now, cov_bl_now = black_litterman_posterior(
        cov_lw, w_erc_latest, P_now, Q_now, tau=0.05, risk_aversion=2.5
    )
    w_bl_latest = solve_max_utility(mu_bl_now, cov_bl_now, risk_aversion=2.5, max_weight=0.50)

    # Downsample daily equity & drawdown curves to weekly (Fridays + last day) for fast browser charts
    eq_df = pd.DataFrame({k: (1.0 + s).cumprod() * 100.0 for k, s in wf.strategy_returns.items()})
    dd_df = pd.DataFrame({k: compute_drawdown_series(s) * 100.0 for k, s in wf.strategy_returns.items()})
    vol60_df = pd.DataFrame(
        {k: s.rolling(60).std() * np.sqrt(TRADING_DAYS) * 100.0 for k, s in wf.strategy_returns.items()}
    )

    sample_idx = eq_df.resample("W-FRI").last().index
    # Map nearest available trading dates
    weekly_dates = sorted(set(eq_df.index[eq_df.index.get_indexer(sample_idx, method="pad").clip(min=0)]).union({eq_df.index[0], eq_df.index[-1]}))

    # Regime-conditional annualized performance
    regime_breakdown = []
    for reg_name, grp_idx in wf.regime_series.groupby(wf.regime_series).groups.items():
        if len(grp_idx) < 20:
            continue
        row = {"regime": reg_name, "trading_days": int(len(grp_idx)), "strategies": {}}
        for s_name, s_ret in wf.strategy_returns.items():
            sub = s_ret.loc[grp_idx]
            ann_r = float(sub.mean() * TRADING_DAYS * 100.0)
            ann_v = float(sub.std(ddof=1) * np.sqrt(TRADING_DAYS) * 100.0)
            sh = float((sub.mean() / sub.std(ddof=1)) * np.sqrt(TRADING_DAYS)) if ann_v > 0 else 0.0
            row["strategies"][s_name] = {
                "ann_return_pct": round(ann_r, 2),
                "ann_vol_pct": round(ann_v, 2),
                "sharpe": round(sh, 2),
            }
        regime_breakdown.append(row)

    # Monthly weight history for Macro Black-Litterman & Risk Parity
    bl_weights_hist = [
        {"date": d.strftime("%Y-%m-%d"), **{c: round(float(r[c]) * 100.0, 2) for c in rets.columns}}
        for d, r in wf.weights_history["Macro Black-Litterman"].iterrows()
    ]

    # Export CSVs
    exports_dir = ROOT / "data" / "exports"
    exports_dir.mkdir(parents=True, exist_ok=True)
    eq_df.round(4).to_csv(exports_dir / "backtest_equity_curves.csv")
    pd.DataFrame(metrics).T.to_csv(exports_dir / "strategy_metrics.csv")
    rets.round(6).to_csv(exports_dir / "asset_returns_usd.csv")

    payload = {
        "updated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sample_window": {
            "full_start": rets.index[0].strftime("%Y-%m-%d"),
            "oos_start": eq_df.index[0].strftime("%Y-%m-%d"),
            "end": eq_df.index[-1].strftime("%Y-%m-%d"),
            "oos_trading_days": int(len(eq_df)),
            "lookback_days": 252,
            "tx_cost_bps": 10.0,
        },
        "macro_snapshot": {
            **macro_meta,
            "current_regime": regime_now,
            "sp500_vol21_pct": round(sp_vol21 * 100.0, 2),
            "avg_lw_shrinkage": round(float(wf.shrinkage_series.mean()), 4),
            "latest_lw_shrinkage": round(latest_shrink, 4),
            "avg_cond_sample": round(wf.cond_sample_avg, 2),
            "avg_cond_lw": round(wf.cond_lw_avg, 2),
            "latest_cond_sample": round(condition_number(cov_sample), 2),
            "latest_cond_lw": round(condition_number(cov_lw), 2),
        },
        "assets": [
            {"id": c, **ASSET_META[c], "metrics": asset_metrics[c]}
            for c in rets.columns
        ],
        "strategy_metrics": metrics,
        "crisis_replays": crises,
        "regime_breakdown": regime_breakdown,
        "timeseries": {
            "dates": [d.strftime("%Y-%m-%d") for d in weekly_dates],
            "equity": {
                k: [round(float(eq_df.loc[d, k]), 2) for d in weekly_dates]
                for k in eq_df.columns
            },
            "drawdown": {
                k: [round(float(dd_df.loc[d, k]), 2) for d in weekly_dates]
                for k in dd_df.columns
            },
            "vol60": {
                k: [
                    None if pd.isna(vol60_df.loc[d, k]) else round(float(vol60_df.loc[d, k]), 2)
                    for d in weekly_dates
                ]
                for k in vol60_df.columns
            },
        },
        "bl_weights_history": bl_weights_hist,
        "sandbox": {
            "asset_ids": list(rets.columns),
            "cov_lw_annual": [[round(float(x), 6) for x in row] for row in cov_lw],
            "corr_lw": [[round(float(x), 4) for x in row] for row in corr_mat],
            "pi_equilibrium_pct": [round(float(x * 100.0), 2) for x in pi_now],
            "mu_bl_latest_pct": [round(float(x * 100.0), 2) for x in mu_bl_now],
            "weights_erc_pct": [round(float(x * 100.0), 2) for x in w_erc_latest],
            "weights_lwmv_pct": [round(float(x * 100.0), 2) for x in w_lwmv_latest],
            "weights_bl_pct": [round(float(x * 100.0), 2) for x in w_bl_latest],
            "rc_erc_pct": [round(float(x * 100.0), 2) for x in risk_contributions(w_erc_latest, cov_lw)],
            "rc_bl_pct": [round(float(x * 100.0), 2) for x in risk_contributions(w_bl_latest, cov_lw)],
            "daily_returns_recent": {
                c: [round(float(v), 5) for v in recent[c].values]
                for c in rets.columns
            },
        },
    }

    out_path = ROOT / "docs" / "data" / "portfolio_data.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"4/4 Saved {out_path} ({out_path.stat().st_size:,} bytes) + CSV exports!")
    print("\n=== OUT-OF-SAMPLE STRATEGY SUMMARY ===")
    for k, m in metrics.items():
        print(
            f"  {k:26s} | CAGR {m['cagr_pct']:6.2f}% | Vol {m['ann_vol_pct']:5.2f}% | "
            f"Sharpe {m['sharpe']:5.3f} | MaxDD {m['max_drawdown_pct']:6.2f}% | 99% CVaR {m['hist_cvar_99_pct']:4.2f}%"
        )


if __name__ == "__main__":
    main()
