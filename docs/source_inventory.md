# Source inventory

This document records what was found in the two original research repositories, by
reading the executable code and the saved notebook outputs directly rather than relying
on the README descriptions. Both repositories belong to the project owner (GitHub
`upspal`, Pranav Uppal) and are used here **read-only**.

| | GARCH-Volatility-Estimation | K-Means-on-Stocks |
|---|---|---|
| URL | https://github.com/upspal/GARCH-Volatility-Estimation | https://github.com/upspal/K-Means-on-Stocks |
| Commit inspected (pinned) | `2b937865d9054cab9338775f936a0d3457307efb` | `8d5d79c59aab0944c8ed1bee70c6191fe84c5197` |
| History | 11 commits, 2024-11-28 → 2025 (Colab rewrite) | 33 commits, 2024-10-17 → 2025-08 (+ dependabot) |
| Licence file | **None** | **None** |
| Committed datasets | None at HEAD (CSV files existed in history, 2015–2019, removed in `18bf046`) | None |

## 1. Licence and attribution

Neither repository contains a `LICENSE` file, and neither README states licence terms.
Under default copyright, that means **no redistribution licence is granted**, even though
the repositories are public. In line with the project rules, this repository therefore:

* does **not** copy or vendor any original source file;
* treats both repositories as documented, pinned, external dependencies
  (`backend/scripts/fetch_sources.sh` clones them outside this repository);
* executes the original code unchanged in `backend/tests/reproduce.py`, reading it from
  those clones;
* contains clean-room re-implementations of the documented methods in
  `backend/risk_engine/`, tested for numerical equivalence against the original outputs.

Recommendation to the owner: add an explicit licence (for example MIT) to both original
repositories. That would allow the original files to be vendored, and it would make
reuse by others unambiguous.

## 2. GARCH-Volatility-Estimation

### Files

| File | Purpose |
|---|---|
| `GARCH_Volatility_VaR.ipynb` (25 cells, with saved outputs) | The entire analysis. Saved outputs come from a Google Colab run that used **arch 8.0.0, numpy 2.1.3, pandas 2.2.3, scipy 1.16.3** (from the `!pip install arch` cell output). |
| `README.md` | Methodology summary and the published results tables. The tables agree with the notebook's saved outputs. |
| `requirements.txt` | Pins `arch==7.2.0`, which is **not** the version the published outputs were produced with (8.0.0). `yfinance` is not listed although the notebook imports it. |
| `plots/*.png` (8) | Forecast-vs-realised volatility and 99% VaR backtest charts per stock. They are exported from the notebook. |
| History: `data/{tcs,infosys,asianpaints,bajaj}.csv` | 1,224–1,253 rows, `Date` (dd/mm/yyyy), unadjusted `Close`, and `daily returns`, covering **2015-01-05 → 2019-12-26**. They belong to an earlier version of the study and are **not** the data behind the published results. Infosys closes (7.875) are in USD (ADR), not INR. These files are not used. |
| History: `GARCH.ipynb` | Earlier version (2024), superseded by `GARCH_Volatility_VaR.ipynb`. |

### Data dependencies (as executed)

* Source: Yahoo Finance via `yf.download(ticker, start="2019-01-01", end="2024-12-31", auto_adjust=True)`.
  The close is adjusted for splits, bonuses and dividends.
* Tickers: TCS.NS, INFY.NS, ASIANPAINT.NS, BAJFINANCE.NS.
* Frequency: daily NSE trading days. Saved output: **1,479 returns per stock, 2019-01-02 → 2024-12-30**.
* Units: log returns × 100 (that is, percent). Variance is in %². Annualisation uses √252.
* The notebook's jump screen flags one move above 20%: Bajaj Finance, 2020-03-23, −26.44%.
  This is the COVID-19 crash, not a corporate action.
* Missing data: `dropna()` on prices and on returns. Nothing is imputed.

### Methodology (from code)

| Step | Original function / cell | Definition |
|---|---|---|
| Returns | cell 4 | `r_t = 100 · ln(P_t / P_{t-1})` |
| Full-sample fit | cell 7 | `arch_model(r, mean="Constant", vol="GARCH", p=1, q=1, dist="t")`; reports persistence α+β, half-life ln 0.5 / ln(α+β), and long-run volatility √(ω/(1−α−β))·√252 |
| Rolling GARCH | `garch_rolling_forecast` (cell 10) | For each i ≥ 500, fits on `r[i-500:i]`, **refitted daily** (`REFIT_EVERY=1`) and warm-started from the previous day's parameters. The one-step forecast variance, μ and ν are stored at date i. **979 out-of-sample days** per stock. |
| EWMA | `ewma_forecast` | σ²₀ = var(r[:500]); σ²_t = 0.94·σ²_{t−1} + 0.06·r²_{t−1}. Zero mean. Uses data up to t−1. |
| Historical vol | `hist_forecast` | `rolling(21).std()² .shift(1)` |
| Loss functions | `losses` | MSE of variance; QLIKE = r²/h − ln(r²/h) − 1, which excludes days with r = 0 |
| DM test | `diebold_mariano` | Newey-West HAC variance with lag ⌊T^{1/3}⌋ and a two-sided normal p-value |
| VaR | cell 16 | GARCH: −(μ + σ·t_ν⁻¹(q)·√((ν−2)/ν)). EWMA: −σ·Φ⁻¹(q). Positive VaR is a loss in %. |
| Breach | cell 16 | `ret < −VaR` (strict) |
| Kupiec POF | `kupiec` | LR = −2[ln L(p) − ln L(π̂)], χ²(1). Pass if p > 0.05. |
| Christoffersen | `christoffersen` | **Independence** LR only (first-order Markov transition counts), χ²(1). It is *not* the joint conditional-coverage test. Pass if p > 0.05. |
| Pass criterion | cell 16 | Kupiec p > 0.05 **and** Christoffersen p > 0.05 |
| Averages | cell 24 | Simple (unweighted) mean of the four per-stock figures. All stocks have the same 979-day denominator. |
| 3/6/9-month vol | cell 19 | Mean of the full-sample conditional volatility over the trailing window |
| 14-day path | cell 21 | `res.forecast(horizon=14)` from the full-sample fit |

### Published findings (saved outputs, cell 24 and README)

* 99% VaR average breach rate: GARCH-t **1.28%**, EWMA-normal **1.97%**.
* Pass both tests at 99%: GARCH-t **4/4**, EWMA-normal **1/4** (only Infosys passes).
* Average QLIKE improvement against 21-day historical volatility: **4.9%**. Against EWMA: 1.2%, not significant for any stock.
* Full-sample parameters: persistence 0.962 / 0.903 / 0.506 / 0.994; ν between 3.4 and 4.8.

### Reusable components

Return construction, rolling GARCH-t forecaster, EWMA, historical volatility, VaR
quantiles, breach series, Kupiec and Christoffersen tests, QLIKE/MSE losses, DM test,
full-sample diagnostics.

### Refactoring requirements

* The notebook mixes configuration, I/O, modelling and plotting in global state. Each step needs to become a pure function.
* The dates are implicit (the forecast for date *i* is stored at *i*). This needs to be made explicit in schemas.
* There is no historical-simulation VaR. It is new in this project and clearly labelled as an addition.
* The version pin for `arch` needs correcting (8.0.0).

## 3. K-Means-on-Stocks

### Files

| File | Purpose |
|---|---|
| `KMeans.py` | Streamlit app. Yearly K-means clustering of 50 NSE tickers using **scikit-learn `KMeans(n_clusters=k, random_state=42, n_init=10)`**, *not* the manual implementation described in the README. |
| `KMeans.ipynb` (11 cells, **no saved outputs**) | The manual K-means described in the README (random centroids, **geometric-mean** centroid update, `niftystocks` universe, `Adj Close`, 2010–2021, three daily, non-annualised features). Its random initialisation is unseeded, so the result cannot be reproduced deterministically. It produces no published numbers. |
| `README.md` | Describes the notebook (manual K-means, three features). It does **not** describe the Streamlit app's five features or sklearn's K-means. **It does not publish any Sharpe ratio or the value 3.07.** |
| `requirements.txt` | `scikit-learn==1.5.2`, `yfinance==0.2.49`, `pandas==2.2.3`, `numpy==2.1.3`, `streamlit==1.40.1` |

No published numeric results exist in the repository, git history, notebook outputs or
README. The figure "k = 4, 2024 cluster Sharpe ratio 3.07" comes from the project brief,
so its exact definition has to be inferred from the code (see
`docs/reproduction_report.md`).

### Data dependencies (as executed by `KMeans.py`)

* `yf.download(ticker, start=2019-01-01, end=2025-01-01)` for each ticker, using the 50
  hard-coded tickers in `nifty50_tickers`.
* With the pinned yfinance 0.2.49, `auto_adjust` defaults to **False**, so `Close` is the
  raw close, adjusted for splits and **not** for dividends.
* `TATAMOTORS.NS` is in the list. Tata Motors was later demerged and renamed, so Yahoo
  may no longer serve the ticker. Any ticker that fails to download is dropped
  (`failed_tickers`), not imputed.

### Methodology (from code: `run_kmeans_for_window`, `create_report`, `create_transitions`)

* Windows: for each year Y ∈ 2020…2024, prices from **(Y−1)-01-01 to Y-01-01 inclusive**.
  The window *named* "2024" therefore contains **calendar-2023** data, plus 2024-01-01,
  which was an NSE trading day.
* Returns: `pct_change()` (simple returns). Then `.dropna()` drops any **date** with a
  missing value for any ticker, and `.dropna(axis=1)` drops tickers.
* Features per stock:
  * Mean Returns = mean(r)·252
  * Volatility = std(r)·√252
  * **Sharpe Ratio = Mean Returns / Volatility**, annualised, with **no risk-free rate**
  * Max Drawdown of the cumulative simple-return path
  * Rolling_50_200_Ratio = MA50/MA200 on the last day of the window
* Scaling: per feature, min-max to [1, 10].
* Clustering: sklearn KMeans (Lloyd, k-means++, `random_state=42`, `n_init=10`). Labels are shifted to 1…k.
* Yearly models are estimated independently, so **cluster labels are not comparable across years**.
* Report: `cluster_stats` groups by (Year, Cluster) and gives mean/min/max of each feature (`Sharpe_Ratio_Avg` = equal-weighted mean of the members' Sharpe ratios) and `Stock_Count`.
* Transitions: per stock, the cluster label in each of the five windows.

### Defect found in the current code

`main()` calls `download_data()`, which returns a **dict** `{'Close': DataFrame}`. It then
passes that dict to `run_kmeans_for_window`, which calls `data.loc[...]` and raises
`AttributeError`. The defect was introduced in commit `676e713` (2025-08-03). Before that
commit, `data` came from `yf.download(list_of_tickers)`, a DataFrame with (Price, Ticker)
columns, which is the shape `run_kmeans_for_window` indexes into. The reproduction harness
calls the original functions with that frame shape. No analytical code is changed.

### Reusable components

Feature engineering (annualised return, volatility, Sharpe, drawdown, MA ratio), min-max
[1, 10] scaling, sklearn K-means configuration, cluster statistics, transition table.

### Refactoring requirements

* Separate the data loading from the UI and fix the dict/DataFrame mismatch at the adapter boundary.
* Make the window naming explicit: the "2024" window holds 2023 data.
* Add an explicit, transparent risk-tier mapping, because cluster ids are arbitrary.
* Add cross-year label alignment for display only, keeping the original labels.

## 4. Sector data

Neither repository contains sector classifications. Any sector mapping used in this
project is introduced as a separately documented reference table (see
`docs/data_dictionary.md`). It is not attributed to the original research.
