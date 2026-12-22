"""Test the S3 upload against moto: a fake, in-memory S3 (no AWS account, no cost)."""

import boto3
import duckdb
import pandas as pd
from moto import mock_aws

from pipeline.export_s3 import export_parquet, upload_to_s3


def test_export_and_upload_to_mocked_s3(tmp_path, monkeypatch):
    for var in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"):
        monkeypatch.setenv(var, "testing")  # fake keys, never real ones
    con = duckdb.connect()
    con.execute("CREATE TABLE t AS SELECT range AS id, range * 2.5 AS amount FROM range(100)")
    path = export_parquet(con, "t", tmp_path / "t.parquet")

    with mock_aws():
        s3 = boto3.client("s3", region_name="eu-central-1")
        s3.create_bucket(Bucket="demo-bucket",
                         CreateBucketConfiguration={"LocationConstraint": "eu-central-1"})
        uri = upload_to_s3(path, "demo-bucket", "marts/t.parquet", s3_client=s3)

        assert uri == "s3://demo-bucket/marts/t.parquet"
        downloaded = tmp_path / "back.parquet"
        s3.download_file("demo-bucket", "marts/t.parquet", str(downloaded))
        back = pd.read_parquet(downloaded)
        assert len(back) == 100 and back["amount"].sum() == 12375.0
