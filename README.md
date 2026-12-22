# data-pipeline-dbt-airflow

[![CI](https://github.com/veerankyvijay/data-pipeline-dbt-airflow/actions/workflows/ci.yml/badge.svg)](https://github.com/veerankyvijay/data-pipeline-dbt-airflow/actions/workflows/ci.yml)

An ELT data pipeline on free NYC taxi open data:
**Python extract → DuckDB raw layer → dbt star schema (staging, intermediate, marts,
incremental fact) → dbt tests + pandera checks → Parquet on Amazon S3 (boto3, tested with moto)**,
orchestrated by an **Apache Airflow** DAG. Runs on a laptop in about 15 seconds.

## Why

Most analytics work is "get messy data in, make it trustworthy, publish a clean table".
This project shows that whole path with the tools data teams use (dbt, Airflow, S3),
small enough to run on a low-RAM PC with no cloud account and no cost.

## Data

[NYC Taxi & Limousine Commission trip records](https://www.nyc.gov/site/tlc/about/tlc-trip-record-data.page),
**green taxis, January + February 2024** (two Parquet files, 1.3 MB each, 110,128 trips)
plus the taxi zone lookup (265 zones). Free, no API key.

## Architecture

```mermaid
flowchart LR
    A[NYC TLC website<br/>Parquet + CSV] -->|extract.py<br/>requests| B[(DuckDB<br/>raw schema)]
    B -->|dbt staging<br/>clean + rename| C[stg_green_trips<br/>stg_taxi_zones]
    C -->|dbt intermediate| D[int_trips_enriched]
    D -->|dbt marts| E[fct_trips<br/>incremental]
    S[seed: payment_types.csv] --> F
    C --> F[dim_zone · dim_date<br/>dim_payment_type]
    E --> G[mart_daily_borough_revenue<br/>window functions]
    F --> G
    E -->|pandera checks| H[fct_trips.parquet]
    H -->|boto3| I[(Amazon S3<br/>moto in tests)]
    subgraph Airflow DAG nyc_taxi_elt
      direction LR
      t1[extract] --> t2[load_raw] --> t3[dbt_build] --> t4[quality_check] --> t5[export_to_s3]
    end
```

**Star schema:** `fct_trips` (one row per trip) joins to `dim_zone` (pickup and drop-off),
`dim_date` and `dim_payment_type`.

## Project layout

| Path | What it does |
|---|---|
| `pipeline/extract.py` | Downloads the files (skips if already downloaded) |
| `pipeline/load.py` | Loads raw files into DuckDB `raw.*`; re-loading a month is idempotent |
| `dbt_project/models/staging` | Renames, casts, drops broken rows (wrong month, negative money, >500 miles) |
| `dbt_project/models/intermediate` | Adds duration, pickup hour, tip ratio |
| `dbt_project/models/marts` | Star schema + `mart_daily_borough_revenue` (CTEs, 7-day rolling average, `rank()`, share of day) |
| `pipeline/quality.py` | pandera rules on the final DataFrame (ranges, allowed values, unique ids) |
| `pipeline/export_s3.py` | DuckDB → Parquet → S3 with boto3 |
| `dags/nyc_taxi_elt.py` | Airflow DAG, monthly schedule, backfills Jan–Feb 2024 |
| `tests/` | pytest: load, pandera, moto S3, full dbt build + incremental, DAG |

## How to run

```bash
uv sync                                                  # Python 3.12 env
uv run python -m pipeline.run --months 2024-01 2024-02   # whole pipeline
uv run python -m pipeline.summary                        # numbers + docs/revenue_by_borough.png
uv run pytest -q                                         # tests
uv run ruff check .                                      # lint

# dbt docs (lineage graph in the browser)
export DUCKDB_PATH=$PWD/data/warehouse.duckdb
uv run dbt docs generate --project-dir dbt_project --profiles-dir dbt_project
uv run dbt docs serve    --project-dir dbt_project --profiles-dir dbt_project
```

Docker (no Python needed): `docker compose up pipeline`.
Airflow UI: `docker compose --profile airflow up` → http://localhost:8080.
A real S3 upload only happens if you set `S3_BUCKET` and AWS keys in `.env` (see `.env.example`).

**CI** (`.github/workflows/ci.yml`): ruff + pytest + the real pipeline + dbt docs;
a separate job installs Airflow 3.4.1 and imports the DAG with `DagBag`; a third job
builds the Docker image and runs the pipeline inside it.

## Results (measured on my laptop, 20 Dec 2026)

| Measure | Value |
|---|---|
| Raw trips loaded (Jan + Feb 2024) | **110,128** |
| Trips after cleaning (`fct_trips`) | **109,688** (440 rows = 0.40 % dropped) |
| Incremental run adding February | inserted **53,370** rows; re-run inserts **0** |
| dbt nodes per build | **33** (8 models, 1 seed, 24 tests): all pass |
| Pipeline wall time, Jan + Feb (warm) | **14.6 s** (load 0.7 s, dbt build 13.4 s incl. dbt start-up) |
| Exported Parquet | **3.44 MB** |
| pytest | **11 passed, 1 skipped** (Airflow DagBag test runs in CI only) |

What the mart says (Jan–Feb 2024, green taxis):

- Total revenue **$2,480,888**, average trip **$22.62**, **2.64 miles**, median **11.4 minutes**.
- Card payers tip on average **22.6 %** of the fare.
- **Manhattan** pickups bring **55 %** of revenue ($1.36M) and rank #1 on **59 of 60** days.
- Busiest pickup hour: **17:00** (8,880 trips).

![Revenue by borough](docs/revenue_by_borough.png)

## What I learned

1. **ELT vs ETL:** load raw data first, transform inside the warehouse with SQL; the raw
   layer stays a faithful copy, so you can always rebuild.
2. **dbt layering:** staging (clean) → intermediate (derive) → marts (business tables)
   keeps each SQL file small; `ref()` builds the dependency graph and the docs lineage.
3. **Incremental models** need a stable unique key; I built `trip_id` from the source
   month + the row number inside the Parquet file, so re-runs are deterministic.
4. **Two kinds of checks:** dbt tests guard keys and relationships; pandera guards value ranges
   of the exported DataFrame.
5. **moto** lets me test S3 code with zero cost and no account.
6. **DuckDB** allows one writer per file: the DAG uses `max_active_runs=1`, and in tests I open
   the file with the same settings as dbt's own connection.
7. Airflow does not run on Windows, so I test the DAG shape with `ast` locally and the real
   import in Linux CI.

## Not done / limits

- Airflow and Docker were not run on my PC (Windows, no Docker). CI jobs are written for them but have not run yet (repo not pushed).
- No real AWS upload was made (moto only).
