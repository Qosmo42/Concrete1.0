<div align="center">

![Nova Analytics — AI-Powered Predictive Analytics Platform](docs/assets/banner.svg)

<p>
  <img src="https://img.shields.io/badge/Python-3.11--3.13-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.11-3.13" />
  <img src="https://img.shields.io/badge/Django-5.2-092E20?style=flat-square&logo=django&logoColor=white" alt="Django 5.2" />
  <img src="https://img.shields.io/badge/ML-XGBoost%20%7C%20LSTM%20%7C%20RF%20%7C%20LR-F59E0B?style=flat-square" alt="ML Models" />
  <img src="https://img.shields.io/badge/AI-Google%20Gemini%20Flash%20Lite-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Charts-Plotly.js%20(Offline)-3F4F75?style=flat-square&logo=plotly&logoColor=white" alt="Plotly.js" />
  <img src="https://img.shields.io/badge/Database-SQLite%20(WAL)-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite WAL" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="MIT License" /></a>
</p>

**Local-first Django + SQLite predictive analytics platform built on the UCI Online Retail dataset (541,909 transaction lines).**  
Clean data, train and compare four forecasting models, segment customers, score anomalies, ingest real-time events, and ask a fast Google Gemini AI assistant — all inside a compact, dark/light glassmorphism dashboard.

</div>

---

## Table of Contents

- [Highlights](#highlights)
- [Animated UI Preview](#animated-ui-preview)
- [System Architecture](#system-architecture)
- [Interactive Visualizations](#interactive-visualizations)
- [Real-Time & Batch Scoring Pipeline](#real-time--batch-scoring-pipeline)
- [Fast AI Assistant](#fast-ai-assistant)
- [Quick Start](#quick-start)
- [Pages Overview](#pages-overview)
- [API Reference](#api-reference)
- [ML Pipeline & Measured Results](#ml-pipeline--measured-results)
- [Performance Benchmarks](#performance-benchmarks)
- [Configuration (`.env`)](#configuration-env)
- [Security Notes](#security-notes)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Dataset Attribution](#dataset-attribution)
- [License](#license)

---

## Highlights

- **End-to-end ML pipeline** (`ml/`) with chronological splitting, leak-free feature engineering, and validation-only model selection across **Linear Regression**, **Random Forest**, **XGBoost**, and **LSTM**.
- **Random values & live custom-data predictions** on Dashboard, Forecasting, Customers, Products, and Anomalies — every prediction immediately plots into live Plotly containers (`#fc-live`, `#cust-live`, `#prod-live`, `#anom-live`).
- **Real-time event ingestion & batch CSV scoring** (`/realtime/`) backed by `RealTimeEvent` and cached `IsolationForest` scoring for low-latency anomaly detection.
- **Fast Google Gemini integration** defaulting to `gemini-3.5-flash-lite` with pooled client reuse, automatic model fallbacks, single-attempt HTTP timeout protection, and DB-cached explanations.
- **Offline-ready Plotly.js visualizations** with SVG/Canvas rendering (no WebGL dependency errors) and compact dark/light glassmorphism UI.
- **Tuned local API stack** featuring SQLite WAL mode, `GZipMiddleware`, `LocMemCache`, background server warmup, `X-Response-Time-Ms` timing headers, and clean JSON error responses (`403`/`404`/`500`).
- **One-click Windows launchers** (`start.bat` / `stop.bat`) with PID tracking and `/api/health/` readiness probing.

---

## Animated UI Preview

![Nova Analytics Compact Glassmorphism UI](docs/assets/ui-interface.svg)

A streamlined 12-page dashboard with a transparent-scrollbar sidebar, global date/country filters, 4-column KPI cards, aligned AI assistant panel, stacked anomaly tables with sticky headers, and section-specific charts only.

---

## System Architecture

![Nova Analytics 4-Layer Architecture](docs/assets/architecture.svg)

- **Presentation layer**: Django templates, compact dark/light CSS (`app.css`), bundled `plotly.min.js`, and `AbortController` timeout + GET retry fetch helpers (`app.js`).
- **API & middleware layer**: 25+ REST endpoints with `GZipMiddleware`, `SecurityHeadersMiddleware` (strict CSP, `X-Response-Time-Ms`, structured JSON errors), and non-blocking `runserver` warmup.
- **Services & ML layer**: Cached model loaders, Plotly figure builders, real-time scorer, ReportLab PDF & CSV exporters, and grounded Gemini client.
- **Persistence layer**: SQLite with WAL journal mode (`synchronous=NORMAL`, `temp_store=MEMORY`, `cache_size=-32000`), serialized model artifacts in `artifacts/models/`, and `LocMemCache` (`MAX_ENTRIES=1000`).

---

## Interactive Visualizations

![Nova Analytics Interactive Visualizations](docs/assets/visualizations.svg)

![Random Values & Live Custom Predictions](docs/assets/random-predict.svg)

Every chart is computed dynamically from the active dataset and rendered with `go.Scatter` / `safeTraces` fallback so environments without WebGL render crisply without browser errors:

- **Revenue Forecast Bands**: Historical series, multi-horizon forecasts anchored to the current date (`today_iso`), and prediction intervals.
- **PCA Customer Clusters**: RFM + K-Means segments (`Champions`, `Loyal`, `At Risk`, `Lost/Churned`) with interactive spend what-if plots.
- **Anomaly Detection Markers**: Weekday-adjusted robust z-score + `IsolationForest` flags for both daily revenue spikes and unusual invoices.

### Anomaly Detection Engine

![Animated Daily & Invoice Anomaly Detection](docs/assets/anomaly-detection.svg)

### Customer Segmentation & 90-Day Spend

![Animated Customer RFM Segments & Spend Prediction](docs/assets/customer-segments.svg)

---

## Real-Time & Batch Scoring Pipeline

![Nova Analytics Real-Time & Batch Scoring Flow](docs/assets/realtime-pipeline.svg)

Visit **`/realtime/`** to:
- **Ingest live transactions** individually or generate realistic random events (`GET /api/realtime/random/` → `POST /api/realtime/ingest/`).
- **Score custom CSV batches** (`POST /api/realtime/batch/`) and download scored results (`GET /api/realtime/batch/<token>/csv/`).
- **Inspect recent anomalies** scored by the cached `IsolationForest` scorer (~24.8 ms per invoice) without retraining or importing TensorFlow on the request path.

---

## Fast AI Assistant

![Nova Analytics Fast Gemini AI Assistant](docs/assets/ai-assistant.svg)

Grounded exclusively in **computed aggregate metrics** (no raw customer rows are ever sent):
- Default model: `gemini-3.5-flash-lite` (automatic fallback chain: `gemini-flash-lite-latest`, `gemini-3-flash-preview`, `gemini-flash-latest`).
- Optimized client singleton with `HttpRetryOptions(attempts=1)`, `GEMINI_TIMEOUT_SECONDS=15`, compact context briefs, and `gemini:fast_model` caching.
- Observed live latency: **1.32 s** on short prompts and **8.38 s** on multi-bullet chat (down from **34.29 s** cold / **19 s+** gateway timeouts).
- Works gracefully without an API key: rule-based insights, charts, predictions, and exports remain fully functional.

---

## Quick Start

### Option A — Windows One-Click Launchers

```bat
start.bat    :: Starts Django server in background, probes /api/health/, opens browser
stop.bat     :: Cleanly stops tracked server PIDs stored in .runtime\server.pid
```

### Option B — Manual CLI (Windows / macOS / Linux)

Python **3.11–3.13** is recommended.

```bash
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS / Linux:
source venv/bin/activate

pip install -r requirements.txt
copy .env.example .env      # macOS / Linux: cp .env.example .env
# Edit .env and add your free GEMINI_API_KEY (https://aistudio.google.com/apikey)

python manage.py migrate    # Applies schema & indexes (incl. RealTimeEvent)
python manage.py runserver
```

Open **http://127.0.0.1:8000**.

> **Note:** Trained models are included in `artifacts/models/`. Local database files (`db.sqlite3`) and raw datasets (`data/*.xlsx`, `data/*.csv`) are excluded from Git for repository size and privacy — run `python manage.py migrate`, then either upload your dataset on `/data/` or run `python manage.py run_pipeline --file "data/Online Retail.xlsx"`. If you prefer not to install TensorFlow, remove it from `requirements.txt` — the LSTM model is skipped automatically while Linear Regression, Random Forest, and XGBoost run normally.

---

## Pages Overview

| Route | Page | Purpose |
|---|---|---|
| `/` | Dashboard | Clickable KPI cards, revenue trend, 30-day forecast, insights, global date & country filters |
| `/sales/` | Sales Analytics | Trends, weekday/hour heatmap, country revenue, distributions, correlation heatmap |
| `/forecasting/` | Forecasting | Actual vs predicted, current-date-anchored `New data` & `Date` modes, random values, live plot (`#fc-live`), save & explain |
| `/models/` | Model Lab | LR / RF / XGBoost / LSTM vs naive baselines (MAE, RMSE, R², MAPE, sMAPE, MASE, bias), residuals, feature importance |
| `/customers/` | Customers | RFM analysis, K-Means PCA clusters, 90-day spend prediction, random values, what-if & live plot (`#cust-live`) |
| `/products/` | Products | Top-10, ABC/Pareto, momentum, basket pairs (lift), custom product prediction & live plot (`#prod-live`) |
| `/anomalies/` | Anomalies | Aligned daily & invoice anomaly tables (sticky headers), custom & random scoring with live plot (`#anom-live`) |
| `/realtime/` | Real-Time Lab | Live event ingestion, random generator, CSV batch scoring, downloadable scored CSV |
| `/assistant/` | AI Assistant | Fast Gemini chat grounded in aggregated dataset statistics |
| `/data/` | Data & Upload | Upload a new `.xlsx`/`.csv` dataset; pipeline re-runs in the background |
| `/reports/` | Reports | 10 downloadable CSV exports and a generated PDF executive report |
| `/history/` | History | Browse, inspect, delete, or clear saved predictions & AI explanations |

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health/` | Fast readiness check (file-existence model check, zero TF import) |
| `GET` | `/api/kpis/` | Cached dashboard KPI aggregates |
| `GET` | `/api/chart/<name>/` | Cached serialized Plotly figure JSON |
| `GET` | `/api/insights/` | Grounded rule-based / AI insight cards |
| `GET` | `/api/products/` | Search products (`?q=`) or sample random product (`?random=1`) |
| `GET` | `/api/customers/random/` | Sample a random customer profile for what-if prediction |
| `POST` | `/api/predict/forecast/` | Multi-horizon forecast (existing date or custom series) |
| `POST` | `/api/predict/customer/` | 90-day customer spend prediction |
| `POST` | `/api/predict/product/` | Product demand/trend prediction |
| `POST` | `/api/predict/anomaly/` | Daily or invoice anomaly scoring (cached `IsolationForest`) |
| `GET` | `/api/realtime/state/` | Current real-time feed state and summary metrics |
| `GET` | `/api/realtime/random/` | Generate a realistic synthetic transaction payload |
| `POST` | `/api/realtime/ingest/` | Ingest and score a single real-time event |
| `POST` | `/api/realtime/clear/` | Clear stored real-time events |
| `POST` | `/api/realtime/batch/` | Upload and score a CSV batch of transactions |
| `GET` | `/api/realtime/batch/<token>/csv/` | Download the scored batch CSV |
| `POST` | `/api/explain/<pk>/` | Generate and DB-cache AI explanation for a saved prediction |
| `POST` | `/api/assistant/chat/` | Send a message to the grounded Gemini assistant |
| `POST` | `/api/assistant/clear/` | Reset assistant chat history |
| `POST` | `/data/upload/` | Upload a replacement `.xlsx`/`.csv` dataset |
| `GET` | `/api/dataset/<pk>/status/` | Poll background pipeline execution status |
| `GET` | `/reports/csv/<name>/` | Export one of 10 analytical CSV reports |
| `GET` | `/reports/pdf/` | Export a ReportLab PDF summary report |
| `POST` | `/history/<pk>/delete/` | Delete a saved prediction |
| `POST` | `/history/clear/` | Clear all saved prediction history |

---

## ML Pipeline & Measured Results

Re-run the full training pipeline from the command line:

```bash
python manage.py run_pipeline --file "data/Online Retail.xlsx"
```

### Pipeline Stages

1. **Cleaning (`ml/data.py`)**: Reads UTF-8/BOM CSV or Excel with flexible header normalization, drops exact duplicates, splits cancellations (`C` invoices) into returns, removes non-positive quantity/price, filters non-merchandise codes (`POST`, `DOT`, `M`, `BANK CHARGES`, etc.), and removes fully reversed orders. **541,909 → 519,732 clean rows.** Alphanumeric `CustomerID`s are factorized deterministically; anonymous lines remain for sales analytics.
2. **Forecasting (`ml/forecasting.py`)**: Direct multi-horizon (1–30 trading days) models using scale-free trailing features relative to a 12-day level, weekday, and calendar gap. Supports rolling-window fallback for short custom series (14–23 days) and automatic Keras weight-rebuild fallback across Keras 3.14–3.16.
3. **Customers (`ml/customers.py`)**: Log-scaled standardized RFM + K-Means (with silhouette selection and small-dataset guards) plus a 90-day spend regression model using explicit temporal cutoffs.
4. **Anomalies & Products (`ml/anomalies.py`, `ml/products.py`)**: Weekday-adjusted robust z-score + `IsolationForest` daily/invoice scoring (`score_daily_point()`, `score_invoice_point()`), ABC/Pareto analysis, momentum, and basket lift pairs.

### Leakage Safeguards

- Strict chronological **70 / 15 / 15** split by target day (never shuffled).
- Features use only observations at or before the forecast origin (verified by unit tests).
- Scalers fit on the training block only.
- Hyperparameters tuned on validation data; deployed model chosen on **validation** RMSE; test set scored once.
- Customer 90-day spend uses strict feature cutoffs before target windows.

### Measured Results (UCI Online Retail)

![Animated ML Model Lab Benchmark Comparison](docs/assets/ml-model-lab.svg)

Split: train through **2011-09-01**, validation **2011-09-02 to 2011-10-20**, test **2011-10-21 to 2011-12-09** (43 trading days).

| Metric / Model | Result |
|---|---|
| 1-day test R² — **Linear Regression** | `0.16` *(validation-selected)* |
| 1-day test R² — **Random Forest** | `0.20` |
| 1-day test R² — **LSTM** | `0.27` |
| 1-day test R² — **XGBoost** | `0.30` *(best on test)* |
| Pooled 1–14 day test RMSE | All four models beat the best naive baseline |
| Customer K-Means (`k=4`) | Silhouette `~0.34`; Champions drive `~64%` of revenue |
| Customer 90d spend (XGBoost vs carry-forward) | MAE `~547` vs `~585`, RMSE `~2,695` vs `~2,693`, R² `~0.53` |
| Return rate | `~0.92%` of gross sales value |

> Daily wholesale retail revenue is inherently spiky with ~1 year of history, so treat forecasts as indicative rather than exact. Model Lab reports both validation-selected and best-on-test transparently.

---

## Performance Benchmarks

![Animated API Latency Benchmarks](docs/assets/api-performance.svg)

Measured warm latencies on local Django + SQLite (WAL) with `GZipMiddleware` enabled after `_warmup()`:

| Endpoint | Before | Warm After | Payload (gzip) |
|---|---:|---:|---:|
| `GET /api/health/` *(cold)* | `17,474.2 ms` | `4,257.2 ms` | `213 B` |
| `GET /api/health/` *(warm)* | — | `3.4 ms` | `213 B` |
| `GET /api/kpis/` | `28.4 ms` | `1.9 ms` | `1,520 B` |
| `GET /api/insights/` | `75.7 ms` | `23.1 ms` | `1,370 B` |
| `GET /api/chart/sales_trend/` | `56.0 ms` | `1.5 ms` | `7,029 B` |
| `GET /api/chart/revenue_forecast/` | `88.5 ms` | `0.9 ms` | `3,973 B` |
| `GET /api/chart/segments_scatter/` | `103.5 ms` | `19.8 ms` | `127,056 B` |
| `GET /api/realtime/state/` | `72.4 ms` | `20.2 ms` | `602 B` |
| `GET /api/products/?q=BAG` | `9.0 ms` | `2.9 ms` | `399 B` |
| `POST /api/predict/anomaly/` *(invoice)* | — | `24.8 ms` | — |

---

## Configuration (`.env`)

Copy `.env.example` to `.env` and adjust as needed (never commit `.env`):

```env
# Google Gemini API (https://aistudio.google.com/apikey)
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODELS=gemini-flash-lite-latest,gemini-3-flash-preview,gemini-flash-latest
GEMINI_TIMEOUT_SECONDS=15

# Django settings (leave DJANGO_SECRET_KEY blank to auto-generate .django_secret_key)
DJANGO_SECRET_KEY=
DJANGO_DEBUG=False
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,[::1]
DJANGO_TIME_ZONE=UTC
MAX_UPLOAD_MB=60
```

---

## Security Notes

- Strict **Content-Security-Policy** (no inline scripts) via `SecurityHeadersMiddleware`.
- **CSRF protection** on all POST endpoints.
- **Upload validation** checking extension, file size (`MAX_UPLOAD_MB`), and required columns.
- **Escaped markdown rendering** for AI responses; only aggregated metrics leave the local host when Gemini is configured.
- **Secrets & runtime files isolated from Git** (`.env`, `.django_secret_key`, `db.sqlite3*`, `venv/`, `.runtime/`, `data/*.xlsx`, `data/*.csv` are all in `.gitignore`).
- Intended for local use; set a strong `DJANGO_SECRET_KEY`, explicit `DJANGO_ALLOWED_HOSTS`, and a production WSGI/ASGI server before exposing over a network.

---

## Project Structure

```text
AI_Predictive_Analytics_Project/
├── analytics/
│   ├── migrations/              # Includes 0002_realtimeevent.py
│   ├── services/                # charts, gemini, insights, models_cache, pipeline_runner, queries, realtime, reports
│   ├── static/analytics/        # css/app.css, js/app.js, js/plotly.min.js (offline MIT)
│   ├── templates/analytics/     # 12 pages + base.html, _filters.html, _chart.html
│   ├── apps.py                  # SQLite WAL pragmas & background runserver warmup
│   ├── middleware.py            # Security headers, X-Response-Time-Ms, JSON errors
│   └── urls.py                  # Page & API route table
├── artifacts/models/            # Pre-trained LR, RF, XGBoost, LSTM & spend models
├── config/                      # Django settings, urls, wsgi, asgi
├── docs/assets/                 # 11 animated SVGs used in this README
├── ml/                          # Cleaning, forecasting, customers, products, anomalies, metrics, pipeline
├── data/                        # Local dataset folder (*.xlsx / *.csv gitignored)
├── .env.example                 # Environment template (no real secrets)
├── LICENSE                      # MIT License
├── NOTICE                       # Third-party dataset & library notices
├── requirements.txt
├── start.bat / stop.bat         # Windows lifecycle scripts
└── manage.py
```

---

## Testing

```bash
python manage.py test analytics
```

Covers cleaning rules, evaluation metrics, leakage prevention, page rendering, CSP headers, `404`/`403` JSON handling, upload validation, and Gemini-unconfigured fallback behavior (`13` tests).

---

## Troubleshooting

- **"Gemini not configured" badge**: Add `GEMINI_API_KEY` to `.env` and restart the server.
- **Slow or failing Gemini model**: Keep `GEMINI_MODEL=gemini-3.5-flash-lite` or adjust `GEMINI_FALLBACK_MODELS` in `.env`.
- **LSTM skipped / missing**: Install `tensorflow-cpu` (or ignore — LR, RF, and XGBoost run without it).
- **Upload rejected**: Ensure the file contains `InvoiceNo`, `StockCode`, `Quantity`, `InvoiceDate`, and `UnitPrice` (`Description`, `CustomerID`, `Country` optional) with sufficient date history.
- **Port 8000 already in use**: Run `stop.bat` on Windows, or start manually on another port with `python manage.py runserver 8001`.

---

## Dataset Attribution

- **Dataset**: Chen, D. (2015). *Online Retail* [Dataset]. UCI Machine Learning Repository. [https://doi.org/10.24432/C5BW33](https://doi.org/10.24432/C5BW33) — **CC BY 4.0**. The bundled `db.sqlite3` and `artifacts/models/` contain cleaned, aggregated, and modelled derivatives of this dataset. Raw `data/*.xlsx` and `data/*.csv` files are gitignored.
- **Visualization library**: `plotly.js` (`analytics/static/analytics/js/plotly.min.js`) — MIT License, © Plotly, Inc.
- See [`NOTICE`](NOTICE) for full third-party attribution details.

---

## License

This project's code and documentation are released under the **[MIT License](LICENSE)** — Copyright © 2026 jishnu vardhan kancharla.
