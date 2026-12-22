# Reproduction report

**Status: 5 of 6 published results reproduce within published precision. The K-means
Sharpe figure (3.07) does not reproduce exactly. The closest configuration gives 3.0628.
On 2026-12-20 the project owner approved option A (§4): the accepted configuration is
the K-means reference for this project, and the figure is recorded as reproduced to two
significant figures. Refactoring resumed after that decision.**

Command: `python backend/tests/reproduce.py` (about 40 s; daily GARCH refit, 4 × 979 fits).
Machine-readable output: `backend/data/reference/reproduction_results.json`.

## 1. How the reproduction was run

* **Original code, unchanged.** The harness executes the original notebook cells
  (`GARCH_Volatility_VaR.ipynb` cells 2, 4, 7, 10, 12, 16 and 24) and the original
  `KMeans.py` functions (`download_data`, `run_kmeans_for_window`, `create_report`,
  `create_transitions`). It reads them from clones pinned to GARCH `2b93786` and K-means
  `8d5d79c`. The code is not copied into this repository because neither original has a
  licence (see `docs/source_inventory.md`).
* **Original data source, frozen.** `backend/scripts/fetch_data.py` repeats the original
  Yahoo Finance download calls (same tickers, dates and `auto_adjust` setting). It was run
  on 2026-12-20 with yfinance 1.9.0, and the result is stored in `backend/data/*.csv.gz`.
  The harness replaces `yfinance` with a stub that serves that snapshot.
* **Library versions:** arch 8.0.0, numpy 2.1.3 and pandas 2.2.3 match the published
  Colab run. scikit-learn 1.5.2 matches the K-means pin. scipy is 1.18.1 (the Colab run
  used 1.16.3).
* **Substitutions, none of them analytical:** `!pip` lines and `display()` are removed or
  replaced with no-ops, Streamlit calls are no-ops, and `KMeans.main()`'s dict-vs-DataFrame
  defect is bypassed by calling `run_kmeans_for_window` with the frame shape it indexes into.
* **Tolerance:** half a unit in the last published decimal place (for example, ±0.005 for
  a figure published as 1.28). Counts must match exactly.

## 2. Results

| # | Published result | Published | Reproduced | Difference | Tolerance | Status |
|---|---|---|---|---|---|---|
| 1 | GARCH(1,1)-t 99% VaR average breach rate | 1.28% | 1.2768% | −0.0032 pp | ±0.005 | **PASS** |
| 2 | EWMA-normal 99% VaR average breach rate | 1.97% | 1.9663% | −0.0037 pp | ±0.005 | **PASS** |
| 3a | GARCH-t passes Kupiec and Christoffersen (99%) | 4 / 4 | 4 / 4 | 0 | exact | **PASS** |
| 3b | EWMA-normal passes Kupiec and Christoffersen (99%) | 1 / 4 | 1 / 4 | 0 | exact | **PASS** |
| 4 | QLIKE forecast-loss reduction vs 21-day historical vol | 4.9% | 4.9150% | +0.015 pp | ±0.05 | **PASS** |
| 5 | K-means k = 4, "2024" cluster Sharpe ratio (accepted configuration, §4) | 3.07 | 3.0628 | −0.0072 | ±0.005 (owner-approved bound ±0.01) | **ACCEPTED (owner decision A)** |
| 5′ | *Same metric, as pinned (raw closes, 49 tickers), for information* | 3.07 | 2.8427 | −0.2273 | ±0.005 | not reproduced |

### 2.1 GARCH detail: every figure reproduces at the notebook's displayed precision

Each stock has 979 out-of-sample days (first forecast at return index 500; returns run
2019-01-02 → 2024-12-30, 1,479 per stock, the same as the saved notebook output).

| Stock | GARCH-t breaches | GARCH Kupiec p | GARCH Christ. p | EWMA breaches | EWMA Kupiec p | EWMA Christ. p | QLIKE gain vs Hist21 | DM p |
|---|---|---|---|---|---|---|---|---|
| TCS | 10 (1.0215%) | 0.9464 | 0.6494 | 18 (1.8386%) | 0.0182 | 0.4113 | 5.4449% | 0.0040 |
| Infosys | 10 (1.0215%) | 0.9464 | 0.6494 | 14 (1.4300%) | 0.2040 | 0.5237 | 1.8738% | 0.3185 |
| Asian Paints | 15 (1.5322%) | 0.1207 | 0.5091 | 25 (2.5536%) | 0.0000 | 0.1454 | 6.1304% | 0.0381 |
| Bajaj Finance | 15 (1.5322%) | 0.1207 | 0.4942 | 20 (2.0429%) | 0.0040 | 0.3608 | 6.2109% | 0.0138 |

The breach counts and p-values are identical to the saved notebook output. The full-sample
α, β and ν are identical to 4 dp. The only visible difference is that the TCS QLIKE gain is
5.4449% here against 5.4414% in the saved output (Asian Paints: 6.1304% against 6.1302%).
This sits in the 4th significant figure and comes from the optimiser and scipy version.
It does not affect any published (1 dp) value.

### 2.2 Metric definitions (from the original code)

| Metric | Formula | Original location |
|---|---|---|
| Breach | `ret_t < −VaR_t` (strict), where `ret` is 100·log return | cell 16 |
| GARCH-t VaR | `−(μ̂ + σ̂_t · t_ν⁻¹(0.01)·√((ν−2)/ν))`, with μ, ν from the rolling fit | cell 16, `std_t_ppf` |
| EWMA VaR | `−Φ⁻¹(0.01)·σ̂_t`, zero mean, λ = 0.94, seeded with var of the first 500 returns | cell 10 `ewma_forecast`, cell 16 |
| Breach rate | breaches / 979 per stock. The "average" is the unweighted mean over 4 stocks (same denominator for GARCH and EWMA). | cells 16, 24 |
| Kupiec | POF LR ~ χ²(1); H₀: breach probability = 1%; pass if p > 0.05 | `kupiec` |
| Christoffersen | **Independence** LR ~ χ²(1) on first-order Markov transitions over the same 979 days; H₀: breaches serially independent; pass if p > 0.05. This is not the joint conditional-coverage χ²(2) test. | `christoffersen` |
| Pass both | Kupiec p > 0.05 **and** Christoffersen p > 0.05 | cell 16 |
| Forecast error reduction | `100·(1 − mean QLIKE_GARCH / mean QLIKE_Hist21)` per stock, then an unweighted mean over 4 stocks. QLIKE uses r² as the variance proxy and excludes zero-return days. | `losses`, cells 12, 24 |
| K-means Sharpe | per stock `(mean(r)·252)/(std(r)·√252)`, simple returns, no risk-free rate. Per cluster `Sharpe_Ratio_Avg` = equal-weighted mean of the members. | `run_kmeans_for_window`, `create_report` |

## 3. K-means divergence analysis

### 3.1 The published figure has no source in the repository

The K-Means-on-Stocks repository (README, both code files, full git history) contains
**no** Sharpe value and no saved notebook outputs. The figure 3.07 comes only from the
project brief, so its exact calculation had to be inferred. The most direct reading of
the code is the **highest `Sharpe_Ratio_Avg` among the four clusters in the window named
"2024"**. Note that this window covers **2023-01-01 → 2024-01-01**, that is, calendar
2023 data.

### 3.2 Sensitivity analysis (original functions, unchanged; `backend/scripts/kmeans_sensitivity.py`)

| Prices | Universe | Window | Cluster sizes | Max cluster-avg Sharpe | Max cluster-portfolio Sharpe |
|---|---|---|---|---|---|
| raw close (pinned yfinance 0.2.49) | 49 | code "2024" (2023 data) | 2/4/21/22 | **2.8427** | 4.4265 |
| raw close | 50 † | code "2024" | 2/5/21/22 | 2.8862 | 4.7275 |
| dividend-adjusted | 49 | code "2024" | 2/4/21/22 | 3.0596 | 4.7887 |
| **dividend-adjusted** | **50 †** | **code "2024"** | **2/5/21/22** | **3.0628** | 5.0196 |
| raw close | 49 | calendar 2024 | 2/7/20/20 | 1.1139 | 2.0350 |
| dividend-adjusted | 50 † | calendar 2024 | 2/11/17/20 | 1.3067 | 2.3784 |

† `TATAMOTORS.NS` is no longer served by Yahoo Finance (the company demerged and was
renamed in 2025). For this diagnostic only, its pre-2025 history was taken from
`TMPV.NS`, the same listed entity under its new ticker (₹173.45 on 2019-01-01, ₹740.15
on 2024-12-31, unadjusted).

### 3.3 Likely causes, in order of impact

1. **Price adjustment (+0.21).** The pinned `yfinance==0.2.49` returns *raw* closes
   (`auto_adjust=False`). yfinance 0.2.51 and later return dividend-adjusted
   closes by default. The published figure is consistent only with **dividend-adjusted**
   prices, so the original run most likely used a newer yfinance than the one pinned
   (for example on Streamlit Cloud). This is the main source of the gap.
2. **Universe (+0.003 to +0.04).** One of the 50 tickers is unavailable today. Restoring
   it via its successor ticker moves the result from 3.0596 to 3.0628. It also changes
   cluster membership (the top cluster grows from 4 to 5 stocks).
3. **Residual (−0.0072 at best).** Even the closest configuration, **3.0628**, rounds to
   3.06, not 3.07. The remaining causes cannot be distinguished with the information
   available. Candidates are revisions to Yahoo's historical data since the original
   run, a different stock selection in the app's multiselect, or a different
   pandas/scikit-learn version. The original stock-level output would settle the
   question, but it was never committed.
4. **Interpretation is otherwise robust.** Calendar-2024 data gives 1.1–1.3, and a
   cluster-portfolio Sharpe gives 4.4–5.0. Neither is near 3.07, so the code-window
   cluster-average definition is the only consistent reading.

### 3.4 What has *not* been done

The clustering algorithm, features, scaling, k, `random_state`, windows and Sharpe
definition were not changed to force agreement. Committed `backend/data/reference/kmeans_original_*.csv`
files contain the accepted-configuration run; the `*_as_pinned.csv` files contain the run
on raw closes that the pinned code produces.

## 4. Owner decision

**Decision (2026-12-20): option A.** The accepted K-means reference configuration is
dividend-adjusted closes, the original 50-ticker universe (Tata Motors via `TMPV.NS`) and
the code's "2024" window. `reproduce.py` reports the metric as
`ACCEPTED (owner decision A)` if it lies within ±0.01 of 3.07, and fails otherwise. All
downstream peer-risk analytics use the accepted configuration
(`snapshot.kmeans_long("accepted")`).

The options that were presented:

* **A. Accept** the closest faithful configuration (dividend-adjusted closes, the
  original 50-ticker universe with Tata Motors via `TMPV.NS`, the code's "2024" window)
  as the K-means reference: **3.0628 against 3.07 published (−0.007)**. Record it as
  "reproduced to 2 significant figures; exact figure not recoverable". *(Recommended.)*
* **B. Accept** the as-pinned configuration (raw closes, yfinance 0.2.49 behaviour, 49
  available tickers): **2.8427**. Record 3.07 as not reproduced.
* **C. Provide** the original K-means output (CSV export or screenshot) or the exact
  environment that produced 3.07, so the divergence can be resolved exactly.

The GARCH pipeline reproduces fully and can proceed on any of these options.
