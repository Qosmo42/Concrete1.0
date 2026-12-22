"""Command line entry point that runs the whole pipeline, step by step.

Example:
    uv run python -m pipeline.run --months 2024-01 2024-02
"""

import argparse
import os
import time
from pathlib import Path

from pipeline import config, extract, load, quality, transform
from pipeline.export_s3 import export_parquet, upload_to_s3


def run(months: list[str], db_path: Path = config.DUCKDB_PATH) -> dict[str, float]:
    """Run extract -> load -> dbt build -> pandera -> export, return measured numbers."""
    stats: dict[str, float] = {}
    t0 = time.perf_counter()

    zones_csv = extract.extract_zones()
    files = {m: extract.extract_month(m) for m in months}
    stats["extract_s"] = time.perf_counter() - t0

    con = load.connect(db_path)
    stats["raw_zones"] = load.load_zones(con, zones_csv)
    stats["raw_trips"] = sum(load.load_trips(con, path, m) for m, path in files.items())
    con.close()  # dbt opens the file itself
    stats["load_s"] = time.perf_counter() - t0 - stats["extract_s"]

    t1 = time.perf_counter()
    if not transform.run_dbt(["build"], db_path):
        raise RuntimeError("dbt build failed (a model or a test failed)")
    stats["dbt_build_s"] = time.perf_counter() - t1

    con = load.connect(db_path)
    trips = con.execute("SELECT * FROM main_marts.fct_trips").df()
    quality.validate_trips(trips)
    stats["fct_trips_rows"] = len(trips)

    out = export_parquet(con, "main_marts.fct_trips", config.EXPORT_DIR / "fct_trips.parquet")
    stats["parquet_mb"] = out.stat().st_size / 1e6
    con.close()

    bucket = os.getenv("S3_BUCKET")
    if bucket:  # only when the user configured a real (or mocked) bucket
        print("Uploaded:", upload_to_s3(out, bucket, "marts/fct_trips.parquet"))
    else:
        print("S3_BUCKET not set: skipped the S3 upload (tests use moto instead).")

    stats["total_s"] = time.perf_counter() - t0
    return stats


def main() -> None:
    """Parse command line arguments and run the pipeline."""
    parser = argparse.ArgumentParser(description="NYC green taxi ELT pipeline")
    parser.add_argument("--months", nargs="+", default=["2024-01"], help="e.g. 2024-01 2024-02")
    args = parser.parse_args()
    for name, value in run(args.months).items():
        print(f"{name:>16}: {value:,.2f}")


if __name__ == "__main__":
    main()
