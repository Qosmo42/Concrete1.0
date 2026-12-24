# Macro-Regime Multi-Asset Portfolio & Risk Engine

**Live Interactive Workbench:** [https://atacankck.github.io/macro-regime-portfolio-engine/](https://atacankck.github.io/macro-regime-portfolio-engine/)

An institutional-grade Python quantitative portfolio construction, walk-forward backtesting, and tail-risk analytics engine bridging **Türkiye (BIST 100 USD, TRY Carry)**, **Europe (DAX 40 USD)**, and **Global core assets (S&P 500, Gold, US 7–10Y Treasuries)**—paired with a real-time browser-based Black–Litterman & Stress-Test Sandbox.

## Key Empirical Results (Out-of-Sample Walk-Forward: Jan 2018 – Dec 2026)

All 5 strategies are rebalanced strictly monthly using a rolling 252-day backward-looking estimation window, **10 bps proportional turnover transaction costs**, long-only bounds (`[0%, 50%]`), and **1-month lagged** CBRT inflation/policy-rate regimes (zero look-ahead bias):

| Strategy (OOS Walk-Forward) | CAGR | Ann. Vol | Sharpe | Sortino | Calmar | Max Drawdown | 99% Hist VaR | 99% CF VaR | 99% CVaR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Macro Black–Litterman** | **6.43%** | 8.81% | **0.752** | **1.031** | **0.317** | **−20.26%** | 1.34% | 4.53% | 2.16% |
| **Risk Parity (ERC)** | 4.91% | 7.67% | 0.663 | 0.923 | 0.214 | −22.89% | 1.29% | 2.03% | 1.95% |
| **Ledoit–Wolf Min-Variance** | 3.55% | 6.34% | 0.583 | 0.792 | 0.122 | −29.13% | 1.09% | 1.92% | 1.74% |
| **Sample Min-Variance** | 3.23% | 6.26% | 0.538 | 0.729 | 0.109 | −29.61% | 1.06% | 1.98% | 1.75% |
| **Equal Weight (1/N)** | 5.14% | 11.21% | 0.503 | 0.691 | 0.216 | −23.80% | 2.07% | 3.83% | 2.96% |

### Highlights That Matter to Portfolio Managers
- **Currency-Harmonized Reality:** Over the 10-year window (`2016–2026`), BIST 100 rose **+1,315.0% in nominal TRY**, yet returned **−2.8% in USD**. All returns and carry indexes are strictly converted to USD before covariance estimation.
- **Matrix Conditioning via Ledoit–Wolf Shrinkage:** Shrinkage reduces the average rolling 6×6 covariance condition number from **77.44 → 20.81** (and **282.52 → 57.32** in the latest 252-day window), improving out-of-sample Min-Variance Sharpe (`0.583` vs. `0.538`).
- **Historical Crisis Discipline:** During the **2020 COVID-19 Crash** (S&P 500 `−33.6%`, DAX `−37.0%`, BIST USD `−35.0%`), Macro Black–Litterman limited drawdown to **`−3.82%`** (vs. `−18.89%` Equal Weight). During the **2018 TRY Currency Shock**, because lagged real rates were still positive before the sudden August crunch, Macro Black–Litterman absorbed `−10.68%` while Ledoit–Wolf Min-Variance lost only `−1.52%`—demonstrating transparent, un-cherry-picked out-of-sample behavior.

## Quantitative Methodology

1. **Ledoit–Wolf Covariance Shrinkage (`engine/portfolio.py`):** Estimates optimal linear shrinkage toward the scaled identity target to suppress estimation noise in sample covariance inversion.
2. **Equal Risk Contribution / Risk Parity (`solve_risk_parity`):** Minimizes $\sum_{i=1}^N \left(\frac{w_i (\Sigma w)_i}{w^\top \Sigma w} - \frac{1}{N}\right)^2$ via bounded SLSQP so every asset contributes equally to portfolio variance.
3. **Black–Litterman with Macro-Regime Views (`black_litterman_posterior`):** Blends the reverse-optimized Risk-Parity equilibrium prior $\Pi = \delta \Sigma w_{\text{eq}}$ with lagged CBRT real-rate + S&P 500 volatility regime views $(P, Q)$:
   $$\mu_{\text{BL}} = \left[(\tau \Sigma)^{-1} + P^\top \Omega^{-1} P\right]^{-1}\left[(\tau \Sigma)^{-1}\Pi + P^\top \Omega^{-1} Q\right]$$
4. **Tail-Risk Analytics (`engine/risk.py`):** Computes Historical Simulation, Parametric Gaussian, and **Cornish–Fisher** (fourth-moment skewness & excess-kurtosis adjusted) 95%/99% Value-at-Risk alongside Expected Shortfall (CVaR).

## Quick Start

```bash
pip install -r requirements.txt
python scripts/fetch_and_run.py
pytest -v
python -m http.server 8000 --directory docs
```

## Author

**İsmail Atacan Küçük** — B.S. Economics, Bilkent University (Incoming Exchange Student, University of Mannheim).
Licensed under the [MIT License](LICENSE).
