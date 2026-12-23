"""Exercise the SDK without any real credentials or transport."""

from urllib.parse import parse_qs, urlsplit
import boto3
from botocore.config import Config
from botocore.stub import Stubber
import pytest
from shared import transfer, records
from shared.s3_store import Store, Conflict, run
from shared.config import Problem, PART
from conftest import Api, drain


@pytest.fixture
def cloud_store():
    s = Store()
    s.local = False
    s.bucket = "offline-dataguard-test"
    s.s3 = boto3.client(
        "s3",
        region_name="ap-south-1",
        endpoint_url="https://s3.ap-south-1.amazonaws.com",
        aws_access_key_id="local-only",
        aws_secret_access_key="local-only",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "virtual"},
            request_checksum_calculation="when_required",
        ),
    )
    return s


def test_sdk_conditional_requests(cloud_store):
    s = cloud_store
    attrs = dict(Bucket=s.bucket, Key="app/auth/users.csv", Body=b"csv")
    with Stubber(s.s3) as stub:
        stub.add_response("put_object", {}, dict(**attrs, IfNoneMatch="*"))
        stub.add_response("put_object", {}, dict(**attrs, IfMatch='"a"'))
        stub.add_client_error(
            "put_object",
            "PreconditionFailed",
            http_status_code=412,
            expected_params=dict(**attrs, IfMatch='"a"'),
        )
        s.put(attrs["Key"], attrs["Body"])
        s.put(attrs["Key"], attrs["Body"], '"a"')
        with pytest.raises(Conflict):
            s.put(attrs["Key"], attrs["Body"], '"a"')
        stub.assert_no_pending_responses()


def test_mumbai_signed_urls(cloud_store):
    for multi in ("", "session"):
        m = dict(
            status="UPLOAD_PENDING",
            expires=9999999999,
            parts=2 if multi else 1,
            multi=multi,
            file_size_bytes=PART + 3 if multi else 3,
            source_file_key="app/datasets/test/source/original.csv",
            run_id="x",
        )
        links = transfer.links(cloud_store, m)
        for part in links["parts"]:
            url = urlsplit(part["url"])
            assert url.hostname == cloud_store.bucket + ".s3.ap-south-1.amazonaws.com"
            q = parse_qs(url.query)
            assert q["X-Amz-Expires"] == ["300"]
            signed = q["X-Amz-SignedHeaders"][0].split(";")
            assert "content-length" in signed and ("if-none-match" in signed) == (not multi)


def test_sdk_seal(cloud_store):
    s = cloud_store
    key = "app/datasets/test/source/original.csv"
    m = dict(parts=2, file_size_bytes=PART + 1, multi="session", source_file_key=key)
    args = dict(Bucket=s.bucket, Key=key)
    parts = [dict(PartNumber=i, ETag=str(i)) for i in [1, 2]]
    tags = dict(etags=["1", "2"])
    with Stubber(s.s3) as stub:
        stub.add_response(
            "list_parts",
            dict(Parts=[parts[0] | dict(Size=PART), parts[1] | dict(Size=1)]),
            args | dict(UploadId="session"),
        )
        stub.add_response(
            "complete_multipart_upload",
            {},
            args | dict(MultipartUpload=dict(Parts=parts), UploadId="session", IfNoneMatch="*"),
        )
        stub.add_response("head_object", dict(ContentLength=PART + 1, VersionId="frozen"), args)
        assert transfer.seal(s, m, tags) == "frozen"
        stub.assert_no_pending_responses()


def test_refresh_expiry_and_replay(api, monkeypatch):
    api.create()
    body = b"id\n1\n"
    root = api.base + "uploads/"
    init = api.call("POST", root + "initiate", dict(filename="a.csv", size_bytes=len(body)), 201)
    url = root + init["upload_id"] + "/"
    other = Api().register("another@example.invalid")
    other.call("POST", url + "refresh", {}, 404)
    fresh = api.call("POST", url + "refresh", {})
    cap = transfer.decode(fresh["url"][9:], "PUT")
    with monkeypatch.context() as patch:
        patch.setattr(transfer.time, "time", lambda: cap["exp"] + 1)
        with pytest.raises(Problem):
            transfer.decode(fresh["url"][9:], "PUT")
    transfer.put_local(Store(), cap, body)
    api.call("POST", url + "complete", {}, 202)
    drain()
    assert api.call("POST", url + "complete", {})["status"] == "SCHEMA_REVIEW_REQUIRED"
    with pytest.raises(Problem):
        transfer.put_local(Store(), cap, body)
    latest = api.call("GET", api.base)["latest_run"]
    assert "multi" not in latest and "version_id" not in latest


def test_rule_recovery(api, monkeypatch):
    api.create()
    api.upload()
    api.approve()
    key = api.base + "rules"
    old = api.call("GET", key)
    rules = dict(
        expected=old["rule_version"], rules=[dict(rule_type="not_null", column_or_columns=["id"])]
    )
    save = Store.upsert

    def fail(self, k, *args):
        if k.endswith("rule_history.csv"):
            raise RuntimeError("interruption")
        return save(self, k, *args)

    with monkeypatch.context() as patch:
        patch.setattr(Store, "upsert", fail)
        api.call("PUT", key, rules, 503)
    assert api.call("PUT", key, rules)["rule_version"] == "v002"
    assert len(api.call("GET", key)["history"]) == 2
    api.call("PUT", key, rules, 409)
    r = api.start()
    drain()
    rerun = api.call("POST", api.base + "runs", {"source_run_id": r}, 202)["run_id"]
    drain()
    assert r != rerun
    s = Store()
    m = lambda i: s.need(records.manifest(api.user["user_id"], api.d, i))
    assert m(r)["version_id"] == m(rerun)["version_id"]
    assert m(r)["source_file_key"] == m(rerun)["source_file_key"]
    assert m(rerun)["prior"] == r
    assert (
        s.need(run(api.user["user_id"], api.d, rerun) + "results/final_report.json")["clean_row_count"]
        == 2
    )
