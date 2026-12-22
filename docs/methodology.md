# Methodology

This document describes every quantity shown in the dashboard and the Risk Committee Note.
The full reproduction of the two source projects is in [`reproduction_report.md`](reproduction_report.md).
The code-level inventory of those projects is in [`source_inventory.md`](source_inventory.md).

> This project is an illustrative research prototype using historical equity data. It is not a production clearing-house margin methodology, regulatory model or investment recommendation.

## 1. Data

| Use | Universe | Prices | Period | Source call |
|---|---|---|---|---|
| Margin Risk Monitor (Module A) | TCS, Infosys, Asian Paints, Bajaj Finance (NSE) | Yahoo Finance closes (`auto_adjust=True`) | 2019-01-01 to 2024-12-31 | Same call as the GARCH notebook |
| Peer Risk Map (Module B) | 50 NSE large caps, the original `KMeans.py` list | Dividend-adjusted closes (owner decision A) | 2019-01-01 to 2024-01-01 | Same call as `KMeans.py` |

The table above is the **reference** snapshot. There are two snapshots:

| Vintage | Location | Written by | Used for |
|---|---|---|---|
| `reference` | `backend/data/` | `scripts/fetch_data.py`, once | The reproduction of the published results and the equivalence tests. It is frozen and never overwritten. |
| `current` | `backend/data/current/` | `scripts/fetch_current.py`, on each refresh | The dashboard and the committee note. The same download calls, from 2019-01-01 to the latest trading day. |

- `provenance.json` in each folder records the download time and library version.
- A test checks that the current snapshot matches the reference prices on every overlapping day. At the 2026-12-20 refresh they agree to within 6e-7 relative, which is rounding.
- Nothing is imputed. Missing prices stay missing.
- In Module B, each window forward-fills prices for return computation only, exactly as the original does. Any ticker with no data in a window is dropped from that window.
- Yahoo no longer serves `TATAMOTORS.NS` after the Tata Motors demerger. Its pre-demerger history is restored from `TMPV.NS` and stored under the original ticker. This is part of owner decision A, and the reproduction report shows both variants.
- **Unadjusted corporate actions.** The |return| > 20% jump screen found that the `TMPV.NS` series falls 40% (log return −51%) on 2025-10-14. That is the demerger of the commercial-vehicle business, which listed separately as `TMCV.NS` on 2025-11-12, and Yahoo does not adjust for it. The loader drops that ticker's prices from that date (`snapshot.CORPORATE_ACTION_BREAKS`), and the peer pipeline excludes it from every window that contains the date. No adjustment factor is estimated. The exclusion is shown in the UI and in the JSON (`peer.windows[].excluded`).

## 2. Volatility models (Module A)

Returns are `r_t = 100 · ln(P_t / P_{t-1})` (percent). Each forecast for day *t* uses information up to *t−1* only.

| Key | Model | Origin | Specification |
|---|---|---|---|
| `garch_t` | GARCH(1,1), Student-t errors | original | `σ²_t = ω + α ε²_{t−1} + β σ²_{t−1}`. Constant mean. Refitted every day on a rolling 500-day window with the `arch` package, warm-started from the previous fit. |
| `ewma` | EWMA (RiskMetrics) | original | `σ²_t = λ σ²_{t−1} + (1−λ) r²_{t−1}` with λ = 0.94, seeded with the variance of the first 500 returns. |
| `hist21` | 21-day historical volatility | original | Sample variance of the previous 21 returns. Used for VaR under a normal assumption. |
| `hs500` | 500-day historical simulation | new | Empirical 1% / 5% quantile of the previous 500 returns. It is a non-parametric benchmark. |

The out-of-sample period starts on the 501st return (2021-01-12) and runs to the last date in the snapshot, following the original's rolling design. In the reference snapshot it is the 979 trading days to 2024-12-30, the period of the published results. In the current snapshot (prices to 2026-12-18) it is 1,467 days. Every day after 2024-12-30 extends the original method to new data and has no published counterpart.

**Numerical sensitivity of the daily refit.** Re-downloaded prices differ from the reference by less than 1e-6. EWMA and historical forecasts on the overlapping days agree to within 1e-4. The daily GARCH maximum-likelihood refit is a numerical optimisation and can settle on a slightly different solution: this happened on 4 of 979 TCS days (by up to 5.7%), and on none for the other stocks. No breach changed for any model, level or stock. `tests/test_current_data.py` bounds this.

- **VaR.** GARCH-t VaR is `−(μ + σ · t_ν⁻¹(1−level) · √((ν−2)/ν))`, using μ, σ and ν from that day's rolling fit. EWMA and Hist21 VaR are zero-mean normal: `−σ · Φ⁻¹(1−level)`. All VaR values are positive loss numbers in percent.
- **Breach.** Day *t* breaches when `r_t < −VaR_t` (strict).

## 3. Backtesting

| Test | Null hypothesis | Statistic | Used for pass/fail |
|---|---|---|---|
| Kupiec proportion-of-failures | breach probability = 1 − level | LR ~ χ²(1) | yes |
| Christoffersen independence | breaches are serially independent (first-order Markov) | LR ~ χ²(1) | yes |
| Christoffersen conditional coverage | both of the above jointly | LR ~ χ²(2) | no (shown for reference) |

A model passes when both the Kupiec and independence p-values are above 0.05. This is the original's rule. The independence test with 1 degree of freedom is the one the original calls "Christoffersen".

### Backtests for a selected date range (new)

The published backtests cover the full out-of-sample period. When the user picks a shorter range on the Margin Risk Monitor, the dashboard recomputes the three tests for that range in the browser (`frontend/src/lib/backtest.ts`):

- **Inputs.** The published daily VaR and breach dates for each model, restricted to days in the range that have both a VaR and a return. The models are not re-run.
- **Formulas.** The same as `risk_engine/backtesting/tests.py`. χ² tail probabilities use the regularised upper incomplete gamma function.
- **Verification.** `backend/scripts/backtest_golden.py` runs the Python tests on the same series for 224 cases (every instrument, model and level; seven ranges, from five days to the full period). The frontend tests require the TypeScript results to match them to 1e-9. Over the full period they must also reproduce every published backtest exactly, interpretation text included.
- **Short ranges.** Below 250 days the UI warns that the tests have little power. A range with no out-of-sample VaR shows an empty state, never zeros.

## 4. Forecast accuracy

- The squared return is the proxy for realised variance. MSE = `mean((r² − σ²)²)` and QLIKE = `mean(r²/σ² − ln(r²/σ²) − 1)`. Days with r = 0 are excluded from QLIKE, where it is undefined.
- QLIKE gain vs a benchmark = `100 · (1 − QLIKE_garch / QLIKE_benchmark)`, averaged across the four stocks.
- Diebold-Mariano on the QLIKE loss differential, with a Newey-West variance (lag ⌊T^(1/3)⌋). This is new and is reported per stock.

## 5. Illustrative margin proxy and procyclicality

- **Margin proxy** = `VaR99_t · √MPOR` with MPOR = 2 days, as a percentage of position value.
- It is **not** a CCP initial-margin model. It has no liquidity, concentration or stress add-ons, no portfolio offsets and no anti-procyclicality tools, and makes no regulatory claim.

Procyclicality diagnostics (per model):

| Metric | Definition |
|---|---|
| Peak / trough, peak-to-trough | Maximum and minimum of the proxy over the out-of-sample period, and their ratio |
| Max 1 / 5 / 20-day increase | Largest relative rise `m_t / m_{t−h} − 1` |
| Sharp-increase days | Days with a 5-day relative rise above 25%. Consecutive days are grouped into events |
| Corr(5-day margin change, prior 5-day return) | Daily correlation of `m_t/m_{t−5} − 1` with the cumulative log return from t−5 to t−1, the returns that drive that change. Windows overlap. A negative value means margins rise after losses, which is the procyclical pattern |

## 6. Stress windows

| Key | Window | Dates |
|---|---|---|
| `covid19` | COVID-19 market crash | 2020-02-17 to 2020-06-30 |
| `adani_hindenburg` | Hindenburg report on the Adani Group | 2023-01-16 to 2023-02-28 |

The COVID-19 window predates the out-of-sample period. In that window, out-of-sample VaR, breaches and margin are `null` and the UI shows an empty state. Coverage is never filled in. The Adani window falls inside the out-of-sample period. Adani Enterprises and Adani Ports are not in Module A, so their price behaviour comes from the Module B panel.

## 7. Peer clustering (Module B)

Window "Y" covers prices from (Y−1)-01-01 to Y-01-01, so the window labelled 2024 contains 2023 data. This is the original's convention, and the UI states the data range for every window.

The original covers windows 2020 to 2024, and the reference build uses exactly those. With the current snapshot, windows are added in the same convention until the data runs out (`config.kmeans_windows`). With prices to 2026-12-18:

- window 2025 holds 2024 data and window 2026 holds 2025 data
- window **2027** holds 2026 data to date, and is flagged `partial` (year to date)

Windows 2020 to 2024 give identical memberships and tiers from either snapshot, and this is tested.

1. Features per stock, computed from daily simple returns:
   - annualised mean return
   - annualised volatility
   - Sharpe ratio (no risk-free rate)
   - maximum drawdown
   - MA50/MA200 ratio at window end
2. Each feature is scaled min-max to [1, 10] across the stocks in that window.
3. K-means with k = 4, `random_state=42`, `n_init=10` (scikit-learn 1.5.2), fitted independently per window.

### Risk tiers (new)

K-means cluster ids are arbitrary. Within each window, clusters are ranked by:

```
risk score = mean( z(average member volatility), z(−average member max drawdown) )
```

The score is standardised across the four clusters, and Tier 1 has the lowest score. Return, Sharpe and MA ratio do not enter the tier. Tiers are relative to the universe in that window.

### Display alignment (new)

To keep colours stable from year to year, the clusters of each window are matched to those of the previous window with the Hungarian algorithm on standardised cluster means. Only display ids change; the analysis is unaffected.

### Migration and watchlist (new)

- Transition matrices count stocks between consecutive windows, both by tier and by aligned cluster.
- A stock enters the watchlist if any of these holds:
  - it moved into the top tier from a lower one
  - its tier rose by two or more
  - its volatility rose by more than 25% relative
  - its max drawdown was deeper than −25%

### Sector comparison (new)

Sector labels are a manually transcribed NSE industry table in `backend/risk_engine/reference/sectors.py`. They are not part of the original research. For each window the comparison reports:

- the Adjusted Rand Index between sectors and clusters
- how many sectors span two or more clusters
- within-group volatility dispersion
- average within-group return correlation

## 8. Committee observations

The note and dashboard show at most three observations, chosen by fixed rules in priority order:

| Rule | Fires when |
|---|---|
| R1 coverage | An original model's 99% VaR is rejected by Kupiec for at least one stock |
| R2 procyclicality | The GARCH-t margin proxy has at least one 5-day rise above 25% |
| R3 peer migration | At least one stock moved into the top tier in the latest window |
| R4 clustering | An original model's 99% breaches are serially dependent |

The text is generated from templates filled with computed values. Nothing is written by hand.
