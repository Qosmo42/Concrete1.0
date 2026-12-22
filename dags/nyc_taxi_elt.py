"""Airflow DAG: run the NYC green taxi ELT pipeline once a month.

extract -> load_raw -> dbt_build (models + tests) -> quality_check -> export_to_s3

Heavy imports (duckdb, dbt, pandas) happen inside the task functions, so the
scheduler can parse this file quickly.
"""

from datetime import datetime

try:  # Airflow 3 public SDK; fall back for Airflow 2
    from airflow.sdk import DAG
except ImportError:  # pragma: no cover
    from airflow import DAG

try:  # Airflow 3 ships the "standard" provider; Airflow 2 has the old paths
    from airflow.providers.standard.operators.bash import BashOperator
    from airflow.providers.standard.operators.python import PythonOperator
except ImportError:  # pragma: no cover
    from airflow.operators.bash import BashOperator
    from airflow.operators.python import PythonOperator

# The month to process comes from the run's logical date, e.g. "2024-01".
MONTH = "{{ logical_date.strftime('%Y-%m') }}"


def _extract(month: str) -> None:
    """Download the month's trips and the zone table."""
    from pipeline import extract

    extract.extract_zones()
    extract.extract_month(month)


def _load(month: str) -> None:
    """Load the raw files into DuckDB."""
    from pipeline import config, extract, load

    con = load.connect(config.DUCKDB_PATH)
    load.load_zones(con, extract.extract_zones())
    load.load_trips(con, extract.extract_month(month), month)
    con.close()


def _quality() -> None:
    """Validate the fact table with pandera."""
    from pipeline import config, load, quality

    con = load.connect(config.DUCKDB_PATH)
    quality.validate_trips(con.execute("SELECT * FROM main_marts.fct_trips").df())
    con.close()


def _export() -> None:
    """Write the fact table to Parquet and upload it to S3 (bucket from S3_BUCKET)."""
    import os

    from pipeline import config, load
    from pipeline.export_s3 import export_parquet, upload_to_s3

    con = load.connect(config.DUCKDB_PATH)
    path = export_parquet(con, "main_marts.fct_trips", config.EXPORT_DIR / "fct_trips.parquet")
    con.close()
    upload_to_s3(path, os.environ["S3_BUCKET"], "marts/fct_trips.parquet")


with DAG(
    dag_id="nyc_taxi_elt",
    description="NYC green taxi: extract -> DuckDB -> dbt -> checks -> S3",
    schedule="@monthly",
    start_date=datetime(2024, 1, 1),
    end_date=datetime(2024, 2, 1),
    catchup=True,  # backfill Jan and Feb 2024
    max_active_runs=1,  # one DuckDB writer at a time
    default_args={"retries": 1},
    tags=["elt", "dbt", "duckdb"],
) as dag:
    extract_task = PythonOperator(task_id="extract", python_callable=_extract,
                                  op_kwargs={"month": MONTH})
    load_task = PythonOperator(task_id="load_raw", python_callable=_load,
                               op_kwargs={"month": MONTH})
    dbt_task = BashOperator(
        task_id="dbt_build",
        bash_command="cd /opt/project && dbt build --project-dir dbt_project "
                     "--profiles-dir dbt_project",
    )
    quality_task = PythonOperator(task_id="quality_check", python_callable=_quality)
    export_task = PythonOperator(task_id="export_to_s3", python_callable=_export)

    extract_task >> load_task >> dbt_task >> quality_task >> export_task
