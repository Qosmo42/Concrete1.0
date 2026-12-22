# Interview guide: data-pipeline-dbt-airflow

Plain-English notes for explaining this project. This is a personal learning project,
not job experience. Say "in my project", never "at work".

---

## 1. Each skill in 3 sentences

1. **ETL / ELT.** ETL means Extract, Transform, Load: clean data before it enters the database. ELT means Extract, Load, Transform: load raw data first and clean it inside the database with SQL. ELT is popular now because warehouses are fast and keeping the raw copy lets you rebuild anything.
2. **Python extract (requests, pandas).** `requests` downloads files from a web address. pandas holds a table in memory as a DataFrame. I use them to fetch the public taxi files and to hand the final table to the quality checks.
3. **DuckDB.** DuckDB is a small analytical database that lives in one file, like SQLite but built for big column scans. It reads Parquet and CSV files directly with SQL. It costs nothing and needs no server, so it is perfect for a laptop warehouse.
4. **dbt (data build tool).** dbt lets you write each transformation as one SQL `select` file, and it builds the tables in the right order. `ref()` links models together, so dbt knows the dependency graph and can draw it in its docs site. It also runs tests on the data after every build.
5. **Star schema.** A star schema has one central fact table (events, e.g. trips) and several dimension tables (descriptions, e.g. zones, dates). The fact table holds numbers and keys; dimensions hold names and attributes. It makes reports simple and fast because every question is "fact joined to a few dimensions".
6. **Incremental model.** A normal dbt table is rebuilt from scratch on every run. An incremental model only processes new rows and adds them to the existing table. That saves time when data grows every day or month.
7. **Data tests (dbt + pandera).** dbt tests are small SQL checks: `not_null`, `unique`, `relationships` (every key exists in the other table) and `accepted_values`. pandera checks a pandas DataFrame against rules such as "amount ≥ 0". If a check fails, the pipeline stops instead of publishing wrong numbers.
8. **SQL CTEs and window functions.** A CTE (common table expression, the `with name as (...)` block) gives a sub-query a name so long SQL reads top to bottom. A window function computes over a group of rows without collapsing them, e.g. a rolling average or a rank. I use both in the revenue mart.
9. **Apache Airflow.** Airflow is a scheduler for pipelines: you describe tasks and their order as a DAG (directed acyclic graph) in Python. It runs them on a schedule, retries failures and shows a web UI. Here it runs extract → load → dbt → checks → S3 once a month.
10. **AWS S3 + boto3 + moto.** S3 is Amazon's file storage in the cloud; boto3 is the Python library to talk to it. moto fakes S3 inside the test process. So I can test my upload code with no AWS account and no cost.
11. **Parquet.** Parquet is a column-based file format with compression and data types built in. It is much smaller and faster to read than CSV for analytics. The final mart is exported as Parquet (3.44 MB for 109,688 trips).
12. **Docker + CI (GitHub Actions).** Docker packs the code and its dependencies into an image that runs the same everywhere. GitHub Actions runs scripts on every push. My CI runs lint, tests, the real pipeline, an Airflow DAG import and a Docker build.

---

## 2. How this project uses them (key files)

### `pipeline/extract.py`
- `download(url, dest)`: if the file already exists, return it (no re-download). Otherwise `requests.get` with a timeout, `raise_for_status()` stops on HTTP errors, write to a `.part` file first, then rename, so a half-downloaded file never looks complete.
- `extract_month("2024-01")`: builds the TLC URL and saves `green_tripdata_2024-01.parquet`.

### `pipeline/load.py`
- `read_parquet(..., file_row_number = true)`: DuckDB reads the Parquet file and adds the row number inside the file. I use it later for a stable `trip_id`.
- `CREATE TABLE IF NOT EXISTS raw.green_trips AS ... LIMIT 0`: creates an empty table with the right columns the first time.
- `DELETE ... WHERE source_month = ?` then `INSERT`: loading the same month twice gives the same result (idempotent). The `?` is a parameter, so no string-building for values.

### `dbt_project/models/staging/stg_green_trips.sql`
- CTE `source` → CTE `renamed` → final `select`. Renames `PULocationID` to `pickup_zone_id`, etc.
- `trip_id = source_month || '-' || file_row_number`: unique and the same on every run.
- `coalesce(payment_type, 5)`: missing payment type becomes 5 = "Unknown".
- `where` drops broken rows: pickup outside the file's month, drop-off before pickup, trips over 1 day or 500 miles, negative money. Result: 440 of 110,128 rows dropped (0.40 %).

### `dbt_project/models/intermediate/int_trips_enriched.sql`
- Adds `pickup_date`, `pickup_hour`, `duration_minutes` (with `date_diff`) and `tip_ratio` (`case when fare > 0`, to avoid dividing by zero).

### `dbt_project/models/marts/fct_trips.sql`
- `config(materialized='incremental', unique_key='trip_id', incremental_strategy='delete+insert')`.
- `{% if is_incremental() %} where pickup_at > (select max(pickup_at) from {{ this }})`: on later runs only newer trips are selected. Measured: the February run inserted 53,370 rows; a repeat run inserted 0.

### `dbt_project/models/marts/mart_daily_borough_revenue.sql`
- Joins the fact to `dim_zone`, groups by day and borough.
- `avg(revenue) over (partition by borough order by pickup_date rows between 6 preceding and current row)`: 7-day rolling average.
- `rank() over (partition by pickup_date order by revenue desc)`: which borough earned most that day.
- `revenue / sum(revenue) over (partition by pickup_date)`: share of the day.

### `dbt_project/models/marts/_marts.yml`
- `unique` + `not_null` on keys, `relationships` from `fct_trips` to all three dimensions, `accepted_values` for payment types 1–6. 24 tests in total, all pass.

### `pipeline/quality.py`
- A pandera `DataFrameSchema`: zone ids between 1 and 265, payment type in 1–6, distance 0–500, duration 0–1440 minutes, money ≥ 0, `trip_id` unique. `lazy=True` reports all failures at once.

### `pipeline/export_s3.py`
- `COPY (SELECT ...) TO 'file.parquet' (FORMAT parquet)`: DuckDB writes Parquet directly.
- `upload_to_s3(path, bucket, key, s3_client=None)`: the client can be injected, so the test passes a moto client.

### `dags/nyc_taxi_elt.py`
- `schedule="@monthly"`, `start_date` Jan 2024, `end_date` Feb 2024, `catchup=True`: Airflow backfills both months.
- `MONTH = "{{ logical_date.strftime('%Y-%m') }}"`: a template Airflow fills per run.
- Heavy imports inside the task functions, so the scheduler parses the file fast.
- `max_active_runs=1`: DuckDB allows only one writer.
- `extract >> load_raw >> dbt_build >> quality_check >> export_to_s3` sets the order.

### `tests/`
- `test_load.py`: loading a month twice does not duplicate rows; 265 zones.
- `test_quality.py`: good rows pass; negative amount, zone 999, payment type 9, negative duration, duplicate id all fail.
- `test_export_s3.py`: writes Parquet, uploads to a moto bucket, downloads it back and checks the sum.
- `test_dbt_pipeline.py`: fake data → `dbt build` (all tests pass) → second month → incremental adds exactly the new rows.
- `test_dag.py`: checks task names with `ast` everywhere; real `DagBag` import only where Airflow is installed (CI).

---

## 3. Likely interview questions (model answers)

1. **Walk me through the pipeline.**
   I download two months of NYC green taxi data with Python, load it unchanged into DuckDB, and transform it with dbt into a star schema. dbt tests and pandera check the data, then I export the fact table as Parquet and upload it to S3. Airflow runs these steps monthly.
2. **Why ELT and not ETL?**
   Loading raw first keeps an exact copy of the source, so I can fix a bug in SQL and rebuild everything without downloading again. The transformations live in version-controlled SQL that anyone can read.
3. **What are staging, intermediate and mart models?**
   Staging only cleans and renames one source. Intermediate adds reusable calculations. Marts are the business tables people query. Each layer stays small and testable.
4. **Explain your star schema.**
   `fct_trips` has one row per trip with keys and measures like distance and amount. It joins to `dim_zone`, `dim_date` and `dim_payment_type`. A report is just the fact plus a few joins.
5. **How does your incremental model work?**
   It is materialized as incremental with `trip_id` as unique key. On later runs it only selects trips newer than the latest one already in the table. When I added February, it inserted 53,370 rows; running again inserted 0.
6. **What is a risk with incremental models?**
   Late-arriving data older than the max timestamp is skipped. You can fix it with a lookback window, a merge on the unique key, or a periodic `--full-refresh`.
7. **How did you make `trip_id` unique?**
   The source has no id, so I combined the month of the file with the row number inside the Parquet file. It is deterministic, so re-runs produce the same ids, and dbt's `unique` test confirms it.
8. **What dbt tests did you use?**
   `not_null` and `unique` on keys, `relationships` from the fact to every dimension, and `accepted_values` on payment types and boroughs. 24 tests, all pass.
9. **Why pandera if you already have dbt tests?**
   dbt tests are great for keys and relationships inside the warehouse. pandera checks value ranges on the exact DataFrame I export, right before it leaves the system.
10. **Explain a window function you wrote.**
    For the rolling average I used `avg(revenue) over (partition by borough order by pickup_date rows between 6 preceding and current row)`. It averages the last 7 days per borough while keeping every daily row.
11. **What is the difference between `rank()` and `row_number()`?**
    `row_number()` always gives 1, 2, 3. `rank()` gives ties the same number and then skips, like 1, 1, 3.
12. **How did you test the S3 upload without AWS?**
    With moto, which fakes S3 in memory. The test creates a bucket, uploads the Parquet file through my function, downloads it back and checks the data. No account, no cost.
13. **Why Airflow, and how did you test the DAG on Windows?**
    Airflow gives scheduling, retries, backfills and a UI. It does not run on Windows, so locally I check the task names with Python's `ast` module, and in Linux CI I install Airflow and import the DAG with `DagBag`.
14. **What problems did you hit?**
    DuckDB allows one writer per file: dbt keeps its own connection, so my test had to open the file with the same settings. Also the raw data had trips from 2023 in the January file and one trip of 201,421 miles, which staging now filters out.
15. **What would you do next for production?**
    Move storage to S3 or a cloud warehouse, run dbt in its own container with the Airflow Docker or Kubernetes operator, add alerting on failures, and add freshness checks on the sources.

---

## 4. Say this in 60 seconds

"I built an ELT pipeline on public New York taxi data, about 110,000 trips for January and February 2024. Python downloads the files and loads them raw into DuckDB. Then dbt turns them into a star schema: staging models clean the data, an intermediate model adds duration and tip ratio, and the marts are a trip fact table, three dimensions, and a daily revenue mart that uses window functions for a 7-day rolling average and a daily rank. The fact table is incremental: adding February inserted exactly 53,370 new rows. Twenty-four dbt tests and a pandera schema guard the data, then the table goes out as a 3.4 MB Parquet file to S3 with boto3, tested with moto so it costs nothing. An Airflow DAG runs the steps monthly, and GitHub Actions runs lint, tests, the DAG import and a Docker build. One finding: Manhattan pickups made 55 % of green taxi revenue."

---

## 5. Learn more (free, links checked 20 Dec 2026)

1. dbt Fundamentals, free official course (videos): https://learn.getdbt.com/courses/dbt-fundamentals
2. Airflow tutorial, fundamentals: https://airflow.apache.org/docs/apache-airflow/stable/tutorial/fundamentals.html
3. dbt incremental models guide: https://docs.getdbt.com/docs/build/incremental-models

Extra: DuckDB docs https://duckdb.org/docs/stable/ · moto docs https://docs.getmoto.org/en/latest/ · pandera docs https://pandera.readthedocs.io/en/stable/
