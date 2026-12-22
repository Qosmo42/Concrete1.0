"""Load step: copy raw files into DuckDB tables in the `raw` schema, unchanged."""

from pathlib import Path

import duckdb


def connect(db_path: Path) -> duckdb.DuckDBPyConnection:
    """Open (or create) the DuckDB warehouse file."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    return duckdb.connect(str(db_path))


def load_trips(con: duckdb.DuckDBPyConnection, parquet_path: Path, month: str) -> int:
    """Load one month of trips into raw.green_trips and return the row count.

    Re-running the same month first deletes its old rows, so the load is idempotent
    (running it twice gives the same result as running it once).
    """
    con.execute("CREATE SCHEMA IF NOT EXISTS raw")
    source = f"read_parquet('{parquet_path.as_posix()}', file_row_number = true)"
    # Create an empty table with the file's columns + our two bookkeeping columns.
    con.execute(
        f"CREATE TABLE IF NOT EXISTS raw.green_trips AS "
        f"SELECT *, ''::VARCHAR AS source_month FROM {source} LIMIT 0"
    )
    con.execute("DELETE FROM raw.green_trips WHERE source_month = ?", [month])
    con.execute(f"INSERT INTO raw.green_trips BY NAME SELECT *, ? AS source_month FROM {source}",
                [month])
    row = con.execute(
        "SELECT count(*) FROM raw.green_trips WHERE source_month = ?", [month]
    ).fetchone()
    return int(row[0]) if row else 0


def load_zones(con: duckdb.DuckDBPyConnection, csv_path: Path) -> int:
    """Replace raw.taxi_zones with the zone lookup CSV and return the row count."""
    con.execute("CREATE SCHEMA IF NOT EXISTS raw")
    con.execute(
        f"CREATE OR REPLACE TABLE raw.taxi_zones AS "
        f"SELECT * FROM read_csv('{csv_path.as_posix()}', header = true)"
    )
    row = con.execute("SELECT count(*) FROM raw.taxi_zones").fetchone()
    return int(row[0]) if row else 0
