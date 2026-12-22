"""Export step: write a mart table to Parquet and upload it to Amazon S3 with boto3."""

from pathlib import Path
from typing import Any

import boto3
import duckdb


def export_parquet(con: duckdb.DuckDBPyConnection, table: str, dest: Path) -> Path:
    """Write a DuckDB table to a Parquet file and return its path."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    con.execute(f"COPY (SELECT * FROM {table}) TO '{dest.as_posix()}' (FORMAT parquet)")
    return dest


def upload_to_s3(path: Path, bucket: str, key: str, s3_client: Any | None = None) -> str:
    """Upload a local file to s3://bucket/key and return the S3 URI.

    Pass `s3_client` in tests (a moto-mocked client); by default boto3 reads
    credentials from the normal AWS environment variables.
    """
    client = s3_client or boto3.client("s3")
    client.upload_file(str(path), bucket, key)
    return f"s3://{bucket}/{key}"
