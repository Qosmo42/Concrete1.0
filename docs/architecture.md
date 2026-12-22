# Architecture

```mermaid
flowchart LR
  subgraph Sources["Original research (unmodified, pinned commits)"]
    G[GARCH-Volatility-Estimation<br/>notebook]
    K[K-Means-on-Stocks<br/>KMeans.py]
  end
  Y[(Yahoo Finance<br/>one-off snapshot)] --> D[backend/data/*.csv.gz<br/>+ provenance.json]
  G -. executed by .-> R[tests/reproduce.py]
  K -. executed by .-> R
  Y2[(Yahoo Finance<br/>current snapshot)] --> DC[backend/data/current]
  DC --> E
  D --> R
  R --> REF[data/reference/*<br/>original outputs]
  D --> E[risk_engine<br/>garch · ewma · historical · backtesting<br/>diagnostics · stress · clustering]
  REF -. equivalence tests .- E
  E --> B[risk_engine.build<br/>Pydantic schema v1.1.0]
  B --> J[(frontend/public/data/<br/>risk_dashboard.json)]
  J --> N[reporting.generate_note<br/>Risk Committee Note PDF]
  J --> F[Vite + React + ECharts<br/>static site]
  F --> P[GitHub Pages]
```

## Principles

- **One direction of flow.** Models run once, offline, in Python. The browser only reads `risk_dashboard.json` and recomputes no model. The one exception is the backtest *statistics* for a user-selected date range. They are recomputed from the published daily VaR and breaches, and tested against Python.
- **Two data vintages.** A frozen `reference` snapshot reproduces the published results. A `current` snapshot, refreshed on demand, feeds the dashboard. The tests check that they agree where they overlap.
- **The originals are oracles, not dependencies at runtime.** Neither source repository has a licence, so no code is copied. `reproduce.py` clones the pinned commits outside the repo and executes the original cells and script against the frozen data (yfinance and Streamlit are stubbed). The refactored modules are then tested against those outputs.
- **Nulls, never zeros.** Missing values travel as `null` from pandas to JSON (`allow_nan=False`) to the UI, which shows "–" or an empty state.
- **Deterministic outputs.** The data is frozen, seeds are fixed and versions are pinned. The committee text comes from rules.

## Repository layout

```
backend/
  risk_engine/
    config.py            all model constants
    data/                snapshot loaders, log returns, jump flags
    garch/ ewma/ historical/
    backtesting/         VaR formulas, Kupiec, Christoffersen, conditional coverage
    diagnostics/         QLIKE / MSE, Diebold-Mariano, procyclicality
    stress/              stress-window definitions and extraction
    clustering/          features, K-means, tiers, alignment, migration, watchlist, sector comparison
    reference/sectors.py manually transcribed sector table
    margin_pipeline.py   Module A orchestration
    peer_pipeline.py     Module B orchestration
    schemas/dashboard.py versioned Pydantic schema
    reporting/           committee rules and PDF generator
    build.py             writes risk_dashboard.json
  scripts/               fetch_data.py, fetch_sources.sh, kmeans_sensitivity.py
  tests/                 reproduce.py and the pytest suite
  data/                  frozen snapshot, reference outputs, diagnostics
frontend/
  src/app                shell, navigation, theme
  src/pages              Overview, MarginRisk, PeerRisk, Methodology
  src/charts             ECharts wrapper, option builders, colour tokens
  src/components         UI primitives
  src/lib                formatting and filtering (pure functions)
  src/test               Vitest suites
docs/                    methodology, architecture, data dictionary, reports, note PDF
.github/workflows/       CI and Pages deployment
```

## Build commands

| Step | Command (from `backend/`) | Output |
|---|---|---|
| Refresh to the latest trading day (all steps below plus tests) | `bash scripts/refresh.sh` | everything below |
| Fetch the current snapshot | `python scripts/fetch_current.py [--end YYYY-MM-DD]` | `data/current/*` |
| Re-fetch the frozen reference snapshot (rarely needed) | `python scripts/fetch_data.py` | `data/*.csv.gz` |
| Fetch the original sources | `bash scripts/fetch_sources.sh` | `_sources/` next to the repository (or `$CHRI_SOURCES_DIR`) |
| Reproduce the published results | `python tests/reproduce.py` | `data/reference/*`, exit code |
| Build the dashboard data | `python -m risk_engine.build [--vintage current\|reference]` | `frontend/public/data/risk_dashboard.json` |
| Golden values for the browser backtests | `python scripts/backtest_golden.py` | `frontend/src/test/golden_backtests.json` |
| Build the note | `python -m risk_engine.reporting.generate_note` | `docs/risk_committee_note.pdf` and a copy in `frontend/public/` |
| Test | `pytest` | |

The frontend commands (from `frontend/`) are `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. The output goes to `frontend/dist`.

## Continuous integration

`.github/workflows/ci.yml` runs two jobs:

- **backend:** pytest, including the run of the original code against the pinned sources.
- **frontend:** typecheck, Vitest and the production build.

`.github/workflows/pages.yml` builds the frontend and deploys `frontend/dist` to GitHub Pages.
