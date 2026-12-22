# Data dictionary

The dictionary has two parts:

- §1: the frozen input files
- §2: the published dashboard JSON (`frontend/public/data/risk_dashboard.json`, schema **1.1.0**)

The authoritative schema is `backend/risk_engine/schemas/dashboard.py`. The frontend mirrors it in `frontend/src/types/dashboard.ts` and refuses any other schema version.

**Conventions.**
- A field name ending in `_pct` is in percent (1.0 = 1%).
- Fractions have no suffix (0.25 = 25%).
- Peer features are annualised decimals, as in the original code.
- Dates are ISO `YYYY-MM-DD` strings.
- **A missing value is `null`, never 0.** Every model is strict (`extra="forbid"`).

## 1. Input and reference files (`backend/data/`)

| File | Columns | Content |
|---|---|---|
| `garch_prices.csv.gz` | `date, ticker, close` | Yahoo closes (`auto_adjust=True`) for TCS.NS, INFY.NS, ASIANPAINT.NS, BAJFINANCE.NS, 2019-01-01 to 2024-12-30 |
| `kmeans_close.csv.gz` | `date, ticker, close` | Raw closes (`auto_adjust=False`) for the 50-ticker K-means list. This is the as-pinned variant |
| `kmeans_close_adjusted.csv.gz` | `date, ticker, close` | Dividend-adjusted closes, same list. This is the accepted variant (owner decision A) |
| `kmeans_tatamotors_tmpv.csv.gz` | `date, ticker, close, auto_adjust` | Pre-demerger Tata Motors history from TMPV.NS, stored as TATAMOTORS.NS, in both adjustment modes |
| `provenance.json` | | Download time (UTC), yfinance version, tickers, date ranges, row counts, failed downloads |
| `reference/garch_original_forecasts.csv` | `date, stock, ret, GARCH, mu, nu, EWMA, Hist21` | Output of the original notebook cells: returns (%) and variance forecasts |
| `reference/kmeans_original_*.csv` | | Output of the original `KMeans.py`: per-stock report, cluster statistics and transitions. The `_as_pinned` files are the unadjusted variant |
| `reference/reproduction_results.json` | | Published vs reproduced values written by `tests/reproduce.py` |
| `diagnostics/kmeans_sensitivity.csv` | | The K-means figure under each price, universe and window variant |
| `current/garch_prices.csv.gz` | `date, ticker, close` | Current snapshot: Module A closes (`auto_adjust=True`) from 2019-01-01 to the latest trading day |
| `current/kmeans_close_adjusted.csv.gz` | `date, ticker, close` | Current snapshot: dividend-adjusted closes for the K-means list |
| `current/kmeans_tatamotors_tmpv.csv.gz` | `date, ticker, close, auto_adjust` | Current snapshot: Tata Motors history from TMPV.NS. Prices from the corporate-action break onwards are dropped by the loader |
| `current/provenance.json` | | Download time, yfinance version, last price date, failed downloads |

## 2. `risk_dashboard.json`

### Top level

| Field | Type | Description |
|---|---|---|
| `metadata` | object | `title`, `schema_version`, `generated_at_utc`, `generator`, `disclaimer` |
| `reporting_period` | object | Out-of-sample `start` and `end`, `out_of_sample_days` (979), `full_sample_start`, `description` |
| `provenance` | object | Source repos (url, pinned commit, role, licence), data source, download time, yfinance version, tickers, K-means data variant, failed downloads, the reproduction table, owner decisions |
| `model_specs[]` | object | Per model: `key`, `label`, `origin` (`original` or `new`), `distribution`, `formula`, `parameters` |
| `margin` | object | Module A, Margin Risk Monitor |
| `peer` | object | Module B, Peer Risk Map |
| `committee` | object | `observations[]` (at most 3) and the `rules` that generate them |
| `limitations[]` | string | Limitations shown in the UI and the note |

`provenance.dashboard_data` (new in 1.1.0) says which snapshot the file was built from:

- `vintage`: `reference` or `current`
- `description`
- `downloaded_at_utc` and `yfinance_version`
- `last_price_date`
- `corporate_action_breaks[]`, each with `ticker`, `from_date` and `note`

`provenance.data_downloaded_at_utc` and `provenance.yfinance_version` always describe the frozen reference snapshot used by the reproduction.

`provenance.reproduction[]` holds one row per published result. Each row has `metric`, `description`, `published`, `reproduced`, `difference`, `tolerance` and `status` (`PASS`, `FAIL` or `ACCEPTED (owner decision A)`).

### `margin` (Module A)

| Field | Description |
|---|---|
| `oos_start`, `oos_end` | Out-of-sample period of the rolling forecasts |
| `model_summary[]` | Per model and VaR level: `avg_breach_rate_pct`, `pass_both`, `pass_kupiec`, `pass_christoffersen`, `instruments` |
| `avg_qlike_gain_vs_hist21_pct`, `avg_qlike_gain_vs_ewma_pct` | Average QLIKE reduction achieved by GARCH-t |
| `stress_windows[]` | `key`, `name`, `start`, `end`, `description` |
| `stress_peer_observations[]` | Adani stocks in the Adani window, from the peer panel: `cumulative_return_pct`, `worst_day`, `worst_return_pct`, `max_drawdown_pct`, `sector` |
| `margin_proxy_definition` | Text definition of the illustrative proxy |
| `instruments[]` | See below |

`instruments[]` (one entry per stock):

| Field | Description |
|---|---|
| `name`, `ticker` | e.g. `TCS`, `TCS.NS` |
| `full_sample` | Full-sample GARCH-t fit: `omega, alpha, beta, mu, nu`; p-values of α and β; `persistence` = α+β; `half_life_days`; `long_run_vol_ann_pct`; `converged` |
| `jumps[]` | Days with \|return\| > 20%, with the price ratio. Flagged and never removed |
| `series.dates` | Every trading date from the first return to the last |
| `series.ret_pct` | Daily log return in % |
| `series.vol_ann_pct[model]` | Annualised forecast volatility in %. `null` outside each model's availability |
| `series.var99_pct[model]`, `series.var95_pct[model]` | One-day VaR in % (a positive loss). `null` before the out-of-sample start |
| `series.margin_pct[model]` | Illustrative margin proxy, VaR99 · √2, in % |
| `series.breach_dates_99[model]`, `series.breach_dates_95[model]` | Breach dates (`ret < −VaR`) |
| `backtests[]` | Per model and level: `days`, `expected_breaches`, `breaches`, `breach_rate_pct`, the `kupiec`, `christoffersen` and `conditional_coverage` tests, `pass_both` and `interpretation` |
| `accuracy` | `mse` and `qlike` per model. `vs_ewma` and `vs_hist21` give `qlike_gain_pct`, `dm_stat`, `dm_p` and `significant_5pct` |
| `margin_metrics[model]` | See the table below |
| `margin_events[model][]` | Sharp-increase episodes: `start`, `peak_date`, `max_5d_increase`, `margin_at_peak_pct`, `days` |
| `material_breaches[]` | 99% breaches of GARCH-t and EWMA, largest excess loss first: `date`, `model`, `level`, `return_pct`, `var_pct`, `excess_loss_pct` |
| `stress[]` | Per stress window: observations, out-of-sample observations, cumulative and worst return, `peak_vol_ann_pct`, `breaches_99`, `margin_change_pct` (each `null` where not out-of-sample), and a `note` |

Each test object (`kupiec`, `christoffersen`, `conditional_coverage`) has `name`, `null_hypothesis`, `statistic`, `df`, `p_value`, `significance` and `passed`.

`margin_metrics[model]` fields:

| Field | Description |
|---|---|
| `start_pct`, `end_pct` | Proxy level on the first and last out-of-sample day |
| `peak_pct`, `trough_pct`, `peak_to_trough` | Highest and lowest proxy level, and their ratio |
| `max_1d_increase`, `max_5d_increase`, `max_20d_increase` | Largest relative rise over 1, 5 and 20 days |
| `max_5d_increase_date` | Date of the largest 5-day rise |
| `sharp_increase_days` | Days with a 5-day rise above 25% |
| `corr_margin5d_prior_return5d` | Correlation of the 5-day proxy change with the prior 5-day return |

### `peer` (Module B)

| Field | Description |
|---|---|
| `k`, `data_variant`, `universe[]`, `features[]` | Model setup |
| `windows[]` | One per yearly model. `name` is the original label, `start`/`end` the window bounds, `data_first`/`data_last` the dates actually covered, `label` the display text. `partial` (1.1.0) marks a year-to-date window. `excluded[]` (1.1.0) lists tickers removed before clustering, as `ticker` and `reason` |
| `windows[].clusters[]` | `cluster` (raw K-means id), `display_cluster` (aligned id), `tier`, `tier_label`, `risk_score`, `stocks`, averages of each feature, `sharpe_min`, `sharpe_max`, `description`, `members[]` |
| `windows[].members[]` | Per stock: `sector` (null if unknown), `cluster`, `display_cluster`, `tier` and the five unscaled features |
| `tier_rule`, `tier_labels` | Text of the tier rule, and the label for each tier |
| `alignment_note` | Explains that alignment is for display only |
| `tier_migrations[]`, `cluster_migrations[]` | `from_window`, `to_window`, `states`, `counts[from][to]` |
| `watchlist_rules`, `watchlists[]` | Rule texts. Per window pair, the items with `reasons[]`, previous and current tier and volatility, `max_drawdown` and `sharpe` |
| `sector_source`, `sector_comparison[]` | Where the sector table comes from. Per window: `adjusted_rand_index`, sectors spanning 2+ clusters, within-sector and within-cluster volatility dispersion and correlation, and per-sector cluster counts |

### `committee.observations[]`

Each observation has `key` (R1–R4), `title`, `statement`, `evidence[]` (label and value pairs) and `consideration`. All of them are generated from the rules in `backend/risk_engine/reporting/observations.py`.
