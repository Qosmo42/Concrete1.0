"""Shared test fixtures: a tiny fake month of trips, so tests need no internet."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    import pandas as pd

ROOT = Path(__file__).resolve().parent.parent


def make_trips(month: str, n: int = 6) -> pd.DataFrame:
    """Build `n` fake green taxi trips in the raw TLC column layout."""
    import pandas as pd  # imported here so the Airflow CI job does not need pandas

    start = pd.Timestamp(f"{month}-05 08:00")
    pickups = [start + pd.Timedelta(hours=i) for i in range(n)]
    return pd.DataFrame({
        "VendorID": [2] * n,
        "lpep_pickup_datetime": pickups,
        "lpep_dropoff_datetime": [p + pd.Timedelta(minutes=12) for p in pickups],
        "store_and_fwd_flag": ["N"] * n,
        "RatecodeID": [1] * n,
        "PULocationID": [74, 75, 41, 74, 166, 1][:n],
        "DOLocationID": [75, 74, 42, 236, 41, 1][:n],
        "passenger_count": [1] * n,
        "trip_distance": [1.5, 2.0, 0.8, 3.1, 1.0, 12.0][:n],
        "fare_amount": [10.0, 12.0, 7.0, 18.0, 8.0, 50.0][:n],
        "extra": [0.0] * n, "mta_tax": [0.5] * n,
        "tip_amount": [2.0, 0.0, 1.0, 4.0, 0.0, 10.0][:n],
        "tolls_amount": [0.0] * n, "ehail_fee": [None] * n,
        "improvement_surcharge": [1.0] * n,
        "total_amount": [13.5, 13.5, 9.5, 23.5, 9.5, 61.5][:n],
        "payment_type": [1, 2, 1, 1, None, 1][:n],
        "trip_type": [1] * n, "congestion_surcharge": [0.0] * n,
    })


@pytest.fixture()
def raw_files(tmp_path: Path) -> dict[str, Path]:
    """Write two fake months (Parquet) and a 3-zone lookup CSV into tmp_path."""
    files: dict[str, Path] = {}
    for month in ("2024-01", "2024-02"):
        path = tmp_path / f"green_tripdata_{month}.parquet"
        make_trips(month).to_parquet(path)
        files[month] = path
    zones = tmp_path / "taxi_zone_lookup.csv"
    real = ROOT / "data" / "raw" / "taxi_zone_lookup.csv"
    if real.exists():  # use the real 265 zones when downloaded
        zones.write_bytes(real.read_bytes())
    else:  # CI without internet: build a complete fake lookup
        rows = ["LocationID,Borough,Zone,service_zone"]
        rows += [f"{i},Manhattan,Zone {i},Yellow Zone" for i in range(1, 266)]
        zones.write_text("\n".join(rows) + "\n", encoding="utf-8")
    files["zones"] = zones
    return files
