"""Central settings: where data comes from and where it goes."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
EXPORT_DIR = ROOT / "data" / "export"
DBT_DIR = ROOT / "dbt_project"
DUCKDB_PATH = Path(os.getenv("DUCKDB_PATH", ROOT / "data" / "warehouse.duckdb"))

# NYC Taxi & Limousine Commission open data (free, no key needed).
TLC_BASE = "https://d37ci6vzurychx.cloudfront.net"
ZONES_URL = f"{TLC_BASE}/misc/taxi_zone_lookup.csv"


def trips_url(month: str) -> str:
    """Return the download URL of one month of green taxi trips, e.g. month='2024-01'."""
    return f"{TLC_BASE}/trip-data/green_tripdata_{month}.parquet"
