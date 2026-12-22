"""Extract step: download raw files from the public NYC TLC website."""

from pathlib import Path

import requests

from pipeline.config import RAW_DIR, ZONES_URL, trips_url


def download(url: str, dest: Path, timeout: int = 60) -> Path:
    """Download `url` to `dest`. Skip the download if the file is already there."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    tmp = dest.with_suffix(dest.suffix + ".part")
    tmp.write_bytes(response.content)
    tmp.replace(dest)  # only a complete file gets the real name
    return dest


def extract_month(month: str, raw_dir: Path = RAW_DIR) -> Path:
    """Download one month of green taxi trips (Parquet) and return the local path."""
    return download(trips_url(month), raw_dir / f"green_tripdata_{month}.parquet")


def extract_zones(raw_dir: Path = RAW_DIR) -> Path:
    """Download the taxi zone lookup table (CSV) and return the local path."""
    return download(ZONES_URL, raw_dir / "taxi_zone_lookup.csv")
