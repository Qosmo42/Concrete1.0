"""Load the monthly Divvy zip files into one SQLite table (trips_raw).

Usage: python scripts/load_data.py [raw_folder] [database_file]
"""
import csv
import io
import sqlite3
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "raw"
DB = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data" / "cyclistic.db"

COLUMNS = [
    "ride_id", "rideable_type", "started_at", "ended_at",
    "start_station_name", "start_station_id", "end_station_name", "end_station_id",
    "start_lat", "start_lng", "end_lat", "end_lng", "member_casual",
]


def rows(zip_path):
    """Yield rows from every CSV in a zip, with empty text turned into NULL."""
    with zipfile.ZipFile(zip_path) as z:
        for name in z.namelist():
            if not name.endswith(".csv") or name.startswith("__MACOSX"):
                continue
            with z.open(name) as f:
                reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                if reader.fieldnames != COLUMNS:
                    raise SystemExit(f"Unexpected columns in {name}: {reader.fieldnames}")
                for r in reader:
                    yield [zip_path.name] + [r[c] or None for c in COLUMNS]


def main():
    zips = sorted(RAW.glob("*-divvy-tripdata.zip"))
    if not zips:
        raise SystemExit(f"No data files found in {RAW}")
    con = sqlite3.connect(DB)
    con.execute("DROP TABLE IF EXISTS trips_raw")
    con.execute(f"CREATE TABLE trips_raw (source_file TEXT, {', '.join(c + ' TEXT' for c in COLUMNS)})")
    marks = ",".join("?" * (len(COLUMNS) + 1))
    for z in zips:
        n = con.executemany(f"INSERT INTO trips_raw VALUES ({marks})", rows(z)).rowcount
        con.commit()
        print(f"{z.name}: {n:,} rows")
    con.close()


if __name__ == "__main__":
    main()
