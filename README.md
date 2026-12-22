<div align="center">

# 🚚 DropWise
### AI-Powered Last-Mile Delivery Optimisation, DIGIPIN Consolidation & RTO Prevention Platform for Indian Cities

**Aligned with India's Digital Public Infrastructure:** `India Post DIGIPIN` • `ONDC Beckn 1.2` • `Keyless OpenStreetMap`

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI_Python_3.11%2F3.12-009688?style=flat-square)](backend/)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js_15_%2B_TypeScript-0B3D91?style=flat-square)](frontend/)
[![OR-Tools](https://img.shields.io/badge/Optimisation-Google_OR--Tools_VRPTW-138808?style=flat-square)](backend/app/opt/vrp.py)
[![LightGBM](https://img.shields.io/badge/ML-LightGBM_%2B_Isotonic_%2B_SHAP-FF9933?style=flat-square)](ml/)
[![Docker](https://img.shields.io/badge/Deploy-Docker_Compose-2496ED?style=flat-square)](docker-compose.yml)

**Created by [Anurag Kumar Singh](#authors) & [Prakhar Gupta](#authors)**

</div>

---

## 📑 Presentation & Documentation Links

| Document | Format | Description |
|---|---|---|
| **[DropWise Presentation Deck](docs/DropWise_Presentation.pptx)** | PowerPoint (`.pptx`, 10 slides) | Widescreen 16:9 deck with native editable charts, tables & speaker notes |
| **[Idea Documentation & Interactive Deck](docs/DropWise_Idea_Documentation_and_Presentation.html)** | Single-file HTML | Offline 8-slide deck + full PDF-printable documentation & inline SVGs |
| **[Benchmark Results](docs/benchmark.md)** | Markdown (auto-generated) | Reproducible Baseline vs Optimised table & 7-day Monte Carlo output |
| **[Assumptions & Modeling Notes](docs/assumptions.md)** | Markdown | Synthetic Bengaluru parameters, causal logits, cost model & uplifts |
| **[5-Slide Pitch Narrative](docs/pitch.md)** | Markdown | Problem → Insight → Solution → Results → Impact & Roadmap |
| **[3-Minute Live Demo Script](docs/demo-script.md)** | Markdown | Exact UI clicks, timing cues & judge talking points |

---

## 1. Problem & Solution Overview

Failed deliveries and poorly planned routes push last-mile cost per order to **₹40–50+** in Indian metros:
- **Fragmented stops:** Riders visit the same gated residential society **6–12 times a day** due to manual pincode-sheet assignment.
- **High RTO losses:** COD reluctance, landmark-only addresses (*"opposite water tank"*), evening unavailability, and repeat failures drive **20–25%** first-attempt failure rates — triggering **₹65 re-attempts** and **₹145 forward+reverse RTOs**.

**DropWise** replaces distance-only routing with an integrated **Predict → Consolidate → Optimise → Intervene** pipeline:
1. **Consolidates** duplicate society & DIGIPIN-8 (~60 m) orders into single physical stops (**67.9% fewer stops**).
2. **Predicts** calibrated first-attempt failure risk (`p_fail`) with **LightGBM + Isotonic Calibration + plain-language top-3 SHAP reasons**.
3. **Optimises** multi-rider routes with **Google OR-Tools VRPTW**, factoring parcel capacity, soft risk-weighted time windows, learned rider-preference zone friction, and toggleable **Fairness mode**.
4. **Prevents failures pre-dispatch** via a net-benefit intervention simulator (WhatsApp confirmation, prepaid UPI nudge, slot reschedule, hold-back) and **India Post DIGIPIN Address Intelligence**.
5. **Proves exact ₹ & CO₂ saved** with zero double-counting via an additive 4-stage waterfall and a paired-seed **7-day Monte Carlo simulation**.

---

## 2. Verified Benchmark Results (Zero Fabricated Numbers)

Every number below is computed directly by running `make benchmark` (`python -m sim.benchmark`) on a seeded Bengaluru micro-hub (`Koramangala 560034`, `1,000` orders/day, `28` EV/petrol riders — full output in [docs/benchmark.md](docs/benchmark.md)):

### Single Demo Day Waterfall (`seed = 42`, `weather = rain`)

| Stage | Cost / Delivery (₹) | Total km | Rider Hours | Notes |
|---|---:|---:|---:|---|
| **Baseline** | ₹47.27 | 536.2 km | 93.6 h | Unconsolidated, sequential nearest-neighbour |
| **+ Consolidation** | ₹36.62 | 466.9 km | — | `1,000 → 321` stops (**67.9% fewer**) |
| **+ Smart Routing (VRPTW)** | ₹34.03 | 365.7 km | 44.3 h | OR-Tools capacity + risk-weighted windows |
| **+ Failure Prevention (Optimised)** | **₹29.94** | **365.7 km** | **44.3 h** | Net of ₹922 pre-dispatch intervention cost |

> **Headline Demo-Day Saving:** **₹17.33 / delivery (36.7%)**  
> **Exact Waterfall Identity:** `Consolidation (−₹10.65) + Smart Routing (−₹2.59) + Failure Prevention (−₹4.09) = −₹17.33`

### 7-Day Paired-Seed Monte Carlo (`seeds 500–506`, Mean ± 95% CI)

| Metric | Baseline | DropWise Optimised | Delta |
|---|---:|---:|---:|
| **Cost / Delivery** | ₹43.84 ± 5.32 | **₹28.21 ± 4.76** | **−₹15.63 ± 0.76 (36.1%)** |
| **First-Attempt Success** | 75.00 ± 3.11% | **80.86 ± 3.49%** | **+5.9 pp** |
| **km / Delivery** | 0.530 ± 0.020 | **0.370 ± 0.020** | **−30.2%** |
| **Stops / Delivery** | 1.000 | **0.320 ± 0.020** | **−68.0%** |
| **On-Time Delivery %** | 51.30 ± 1.09% | **93.23 ± 0.88%** | **+41.9 pp** |

### Additional Verified Metrics
- **LightGBM Failed-Delivery Model** (held-out days `2001–2003`, `n = 3,000`, zero leakage): **ROC-AUC `0.7227`**, **PR-AUC `0.3874`** (base prevalence `0.202`), **Brier `0.1432 → 0.1438`** (`isotonic` calibration). Top SHAP drivers: `is_cod (0.443)`, `prior_failures (0.254)`, `address_quality_score (0.214)`, `cod_x_high_value (0.126)`, `past_failure_rate (0.103)`.
- **Live API Run** (`seed = 42`, rider-preference zone penalties ON): **₹16.23 / delivery saved (36.5%)**, VRP solve time **~1.25 s**.
- **Emergency Disruption Re-Plan** (`2 riders absent`): **1.26 s** solve time (`<3 s` SLA), **25 routes rerouted**, live Before/After map diff.
- **Green Logistics (CO₂ & Fuel, live rain run):** **6.33 kg CO₂ saved/day (−36.2%)**, **1.38 L fuel saved**, **44.7% EV km share**, **2.31 tonnes CO₂/yr** projected per hub.
- **Sensitivity Tornado:** Savings shift `[−₹2.14, +₹2.69]` across `0.7×–1.4×` base failure rate, `[−₹1.65, +₹1.37]` across `25%–70%` COD share, and `[+₹0.24, −₹0.39]` across `20–36` riders.

---

## 3. System Architecture Diagram

```mermaid
flowchart TB
    subgraph SIM["/sim — Synthetic City, Cost & Proof Engine"]
        GEN["Seeded Bengaluru Generator<br/>1 Hub • 1,000 Orders • 28 Riders<br/>35 Societies • Causal Failure Noise"]
        DGP["India Post DIGIPIN Encoder<br/>4×4 Hierarchical Grid (~4m cell)"]
        HIST["14-Day Rider GPS History<br/>Learned Pincode Friction Penalties"]
        COST["Editable Cost Model<br/>₹/hr • ₹/km • Re-attempt • RTO"]
        MC["7-Day Paired Monte Carlo<br/>+ Tornado Sensitivity Sweep"]
    end

    subgraph ML["/ml — Explainable Failure Prediction & Address AI"]
        FEAT["Shared Feature Pipeline<br/>(Day-Grouped Split, Zero Leakage)"]
        LGB["LightGBM Classifier<br/>+ Isotonic / Platt Calibration"]
        SHAP["SHAP TreeExplainer<br/>Top-3 Plain-English Reasons"]
        ADDR["Address Intelligence<br/>DIGIPIN Snap + Δp_fail Simulator"]
    end

    subgraph OPT["/backend/app/opt — Consolidation & Routing"]
        MAT["Vectorised Distance/Time Matrix<br/>Haversine × 1.32 × Weather × Zone<br/>(Optional OSRM_URL Hook)"]
        CONS["Order Consolidation Engine<br/>Building ID + DIGIPIN-8 + H3/DBSCAN"]
        BASE["Naive Baseline Solver<br/>Sequential Pincode + Nearest Neighbour"]
        VRP["Google OR-Tools VRPTW<br/>Parallel Sectors • Risk Windows<br/>Fairness Mode • <3s Re-Plan"]
        INT["Pre-Dispatch Intervention Sim<br/>WhatsApp • UPI • Reschedule • Hold-Back"]
    end

    subgraph API["/backend — FastAPI + Storage + Copilot"]
        FAST["FastAPI REST API (Pydantic v2)<br/>+ ONDC Beckn 1.2 Export"]
        PG[("PostgreSQL 16<br/>Runs & Summaries")]
        RD[("Redis 7<br/>MC & Sensitivity Cache")]
        COP["Grounded Ops Copilot<br/>Deterministic Facts + Opt. Gemini/Claude"]
    end

    subgraph UI["/frontend — Gov / DPI Light Portal (Next.js 15)"]
        TOP["Official Ashoka-Navy Header<br/>EN / हिन्दी • Big Action Buttons<br/>CSV • ONDC JSON • Print PDF"]
        MAP["MapLibre GL + Keyless OSM<br/>Risk Dots • Rider Filter • Diff View"]
        VIZ["Recharts Analytics<br/>Waterfall • Calibration • MC CI • Tornado"]
        WA["Stop Inspector Modal<br/>SHAP • DIGIPIN Fix • WhatsApp + UPI"]
    end

    GEN --> DGP & FEAT & CONS
    FEAT --> LGB --> SHAP --> INT
    LGB --> ADDR
    CONS --> MAT --> VRP & BASE
    HIST --> MAT
    COST --> VRP & INT & MC
    VRP & BASE & INT & MC & ADDR --> FAST
    FAST <--> PG & RD & COP
    FAST --> TOP & MAP & VIZ & WA
```

---

## 4. End-to-End Execution Flow

```mermaid
flowchart LR
    A["1. Generate Day<br/>Seeded Hub + DIGIPIN"] --> B["2. Predict Risk<br/>Calibrated LightGBM + SHAP"]
    B --> C["3. Consolidate<br/>Societies & DIGIPIN-8<br/>1,000 → 321 Stops"]
    C --> D["4. Optimise VRPTW<br/>OR-Tools Parallel Sectors<br/>~1.25s Solve"]
    D --> E["5. Intervene & Prove<br/>WhatsApp / UPI / Hold-Back<br/>Waterfall + CO₂ + 7-Day MC"]
    E --> F{"Mid-Day<br/>Disruption?"}
    F -- "Rider Absent / Surge / Road Block" --> D
    F -- "Export" --> G["Dispatch CSV • ONDC JSON<br/>Printable PDF Report"]
```

---

## 5. Key Features & Winning Differentiators

- **Crisp Indian Gov / DPI Light Portal UI:** Tricolor accent ribbon, Ashoka Navy (`#0B3D91`) header, high-contrast white cards, **big accessible action buttons**, **English / हिन्दी** toggle, and optional dark mode.
- **Interactive Dispatch Map (Zero Paid API Keys):** Keyless **OpenStreetMap** tiles via MapLibre GL, stops coloured by failure risk and sized by parcel count, cluster halos, **Rider Route Filter chips**, **Pincode Risk Leaderboard** filtering, and **Before/After Diff** overlay.
- **Live Editable Cost Model & Exact Waterfall:** Adjust `rider ₹/hr`, `fuel ₹/km`, `re-attempt ₹`, `RTO ₹`, and risk intervention cutoff with instant recalculation (zero VRP re-solve lag).
- **WhatsApp / SMS + Dynamic UPI Preview:** Bilingual EN/HI customer confirmation preview with actual **DIGIPIN** and a `upi://pay?pa=dropwise@upi&...` intent string to convert risky COD orders before dispatch.
- **India Post DIGIPIN Address Intelligence:** Scores completeness, landmark ambiguity, and geocode confidence; snaps poor addresses to 10-char DIGIPIN cells and recomputes predicted `Δp_fail` drop.
- **Emergency Re-Optimisation (`<3s`):** Trigger *2 Riders Absent*, *Vehicle Breakdown*, *+120 Order Surge*, or *Road Blockage* and inspect the exact rerouted diff in **~1.26 s**.
- **CO₂ & Green Logistics Tracker:** Real emissions & fuel savings derived from each route's km and EV vs petrol 2W vehicle type.
- **ONDC Beckn 1.2 JSON Export & CSV / Print PDF:** Standard `nic2004:60232` `on_confirm` schema with DIGIPIN, EV type, and sustainability tags.
- **Rider-Behaviour-Aware Routing & Fairness Mode:** Learned pincode friction multipliers (`Ejipura 560047 ~1.28×`, `HSR 560102 ~1.00×`) plus workload Gini/spread and exact **₹ cost of fairness**.
- **Grounded Ops Copilot:** Answers *"which pincodes cause most failures?"*, *"why was order #X routed last?"*, and *"what if 3 riders call in sick?"* (executes a live disruption!) strictly from computed JSON — zero hallucinated numbers.

---

## 6. Quick Start (< 5 Minutes)

### Option A — One-Command Docker Compose (Recommended)
```bash
git clone https://github.com/auronsta/Dropwise-Last-Mile-Optimisation.git
cd Dropwise-Last-Mile-Optimisation
cp .env.example .env
# Optional: set GEMINI_API_KEY or ANTHROPIC_API_KEY for LLM phrasing in Ops Copilot
docker compose up --build
```
- **Web Portal:** `http://localhost:3000`
- **FastAPI Docs:** `http://localhost:8000/docs`

### Option B — Local Development (`uv` + Node 22)
```bash
# 1. Backend / ML setup (macOS users need `brew install libomp` for LightGBM)
make seed        # Train & calibrate LightGBM (saves ml/artifacts/)
make test        # Run pytest suite (8/8 passing)
make benchmark   # Run 7-day Monte Carlo & regenerate docs/benchmark.md

# 2. Start FastAPI backend (Terminal 1)
PYTHONPATH=.:backend .venv/bin/uvicorn app.main:app --reload --port 8000

# 3. Start Next.js frontend (Terminal 2)
cd frontend && npm install && npm run dev
```

*(Note: Postgres 16 and Redis 7 run in Docker Compose; local dev/pytest automatically falls back to SQLite + in-memory cache when containers aren't running.)*

---

## 7. API Endpoints Reference

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service & cache backend health check |
| `POST` | `/api/pipeline/generate` | Generate seeded Bengaluru delivery day |
| `POST` | `/api/pipeline/predict` | Run calibrated LightGBM + SHAP + address scoring |
| `POST` | `/api/pipeline/consolidate` | Run building/DIGIPIN-8 + DBSCAN consolidation |
| `POST` | `/api/pipeline/optimise` | Solve 4-stage waterfall, VRPTW, fairness & CO₂ |
| `POST` | `/api/recalculate` | Instant cost-slider recalculation (no re-solve) |
| `POST` | `/api/disruption` | Emergency `<3s` re-plan + before/after route diff |
| `GET` | `/api/ml/metrics` | Held-out AUC, PR-AUC, Brier, calibration & global SHAP |
| `POST` | `/api/address/suggest` | DIGIPIN-anchored address correction & `Δp_fail` |
| `POST` | `/api/simulate/montecarlo` | 7-day paired-seed Monte Carlo ± 95% CI (cached) |
| `POST` | `/api/simulate/sensitivity` | One-at-a-time tornado sensitivity sweep (cached) |
| `POST` | `/api/copilot/ask` | Grounded Ops Copilot query / what-if trigger |
| `GET` | `/api/export/ondc` | ONDC Beckn 1.2 `on_confirm` fulfillment JSON |

---

## 8. Repository Structure

```text
dropwise/
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py              # FastAPI routes, CORS, ONDC export
│   │   ├── state.py             # Scenario orchestration, waterfall & CO₂ engine
│   │   ├── copilot.py           # Grounded query engine + optional Gemini/Claude
│   │   ├── db.py / models.py    # SQLAlchemy 2.0 (Postgres; SQLite fallback)
│   │   ├── cache.py             # Redis 7 wrapper (memory fallback)
│   │   └── opt/                 # matrix, consolidate, baseline, vrp, interventions
│   └── tests/                   # pytest: cost model, consolidation, VRP, API (8/8)
├── frontend/
│   ├── Dockerfile
│   └── src/
│       ├── app/                 # Next.js 15 App Router + Gov/DPI Light theme
│       ├── lib/                 # Typed API client & TypeScript contracts
│       └── components/          # HeroKpi, DeliveryMap, WaterfallChart, AddressModal,
│                                # DisruptionPanel, ModelTab, SimulationTab, FairnessTab,
│                                # OndcModal, OpsCopilot
├── ml/                          # features.py, train.py, predict.py, address_intel.py
├── sim/                         # digipin.py, generator.py, cost_model.py, rider_history.py,
│                                # montecarlo.py, sensitivity.py, benchmark.py
├── docs/
│   ├── DropWise_Presentation.pptx
│   ├── DropWise_Idea_Documentation_and_Presentation.html
│   ├── assumptions.md
│   ├── benchmark.md / benchmark.json
│   ├── pitch.md
│   └── demo-script.md
├── docker-compose.yml
├── Makefile
└── .env.example
```

---

## 9. Assumptions, Limitations & Scaling to 1M Orders/Day

### Honest Caveats (see [docs/assumptions.md](docs/assumptions.md))
- **Synthetic dataset:** Bengaluru micro-hub with ~72% society-clustered demand across 35 complexes; sparse rural/suburban areas will observe lower consolidation ratios.
- **Distance engine:** Calibrated Haversine × `1.32` circuity × weather/traffic multipliers unless `OSRM_URL` is configured.
- **Mock integrations:** WhatsApp/SMS sends and UPI intent strings are previews; real intervention uplifts must be calibrated via live A/B testing.
- **Vehicle capacity:** Uses parcel count limits per 2W bag rather than 3D volumetric packing.

### Scaling to 1,000,000 Orders / Day
1. **H3 Resolution-6 Sharding:** Partition each metro into ~250–400 micro-hub shards (`~2,500–4,000` orders each) solved independently in parallel in `<2 s`.
2. **Event-Driven Async Workers:** Run ML scoring, consolidation, and VRPTW on Kafka/Redis Streams + Celery/Ray workers; persist versioned routes in PostGIS.
3. **Warm-Start OR-Tools + LNS:** Seed cached solutions (`ReadAssignmentFromRoutes`) for targeted destroy-and-repair recovery on mid-day disruptions.
4. **Self-Hosted OSRM / Valhalla Cluster:** Serve regional road matrices in memory, updated every 5 min from live GPS pings.
5. **Continuous Retraining:** Stream delivery outcomes into a feature store (Feast/ClickHouse) for weekly LightGBM recalibration and bandit-tuned intervention thresholds.

---

## Authors

- **Anurag Kumar Singh**
- **Prakhar Gupta**

---

*Built for the Supply Chain, Logistics & Operations — Last-Mile Delivery Optimisation track. All benchmark metrics are generated live and reproducibly via `make benchmark`.*
