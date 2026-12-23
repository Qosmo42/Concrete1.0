import base64
from conftest import Api, drain
from shared.s3_store import Store
from shared.transfer import decode


def test_journey(api):
    assert api.call("GET", "/health")["region"] == "ap-south-1"
    api.create()
    r = api.upload()
    assert api.call("GET", api.base + "runs/" + r)["status"] == "SCHEMA_REVIEW_REQUIRED"
    api.approve()
    a = api.start()
    drain()
    base = api.base + "runs/" + a
    result = api.call("GET", base + "/results")
    assert result["quarantined_row_count"] == 1
    for key in ("clean", "quarantine", "certificate", "report"):
        link = api.call("GET", base + "/downloads?artifact=" + key)
        assert link["expires_in"] == 300 and Store().read(decode(link["url"][9:], "GET")["key"])[0]
    other = Api().register("other@test.invalid")
    other.call("GET", base + "/downloads?artifact=report", expect=404)
    assert api.call("GET", "dashboard/summary")["completed"] == 1
    assert len(api.call("GET", "dashboard/trends")["items"]) == 1
    assert api.call("GET", api.base + "schema/history")["items"]
    assert api.call("POST", api.base + "rules/suggestions")["rules"]


def test_rule_preview_is_read_only(api):
    api.create()
    api.upload()
    api.call("POST", api.base + "schema/approve", dict(run_id=api.r))
    rules = [dict(rule_type="unique", column_or_columns=["id"], parameters={})]

    preview = api.call(
        "POST",
        api.base + "rules/preview",
        dict(source_run_id=api.r, rules=rules),
    )

    assert preview["preview"] is True
    assert preview["row_count"] == 2
    assert preview["failed_records"] == 1
    assert preview["rules"][0]["records_failed"] == 1
    assert api.call("GET", api.base + "rules")["rule_version"] == ""
    assert len(api.call("GET", api.base + "runs")["items"]) == 1
    assert Store().get("app/datasets/" + api.user["user_id"] + "/" + api.d + "/runs/" + api.r + "/results/final_report.json") is None


def test_rule_preview_rejects_large_input(api):
    api.create()
    api.upload()
    api.call("POST", api.base + "schema/approve", dict(run_id=api.r))
    key = "app/datasets/" + api.user["user_id"] + "/" + api.d + "/runs/" + api.r + "/run_manifest.json"
    Store().update(key, lambda value: value | dict(file_size_bytes=1_000_001))
    api.call(
        "POST",
        api.base + "rules/preview",
        dict(
            source_run_id=api.r,
            rules=[dict(rule_type="unique", column_or_columns=["id"], parameters={})],
        ),
        413,
    )


def test_rule_preview_rejects_too_many_rows(api):
    api.create()
    api.upload(b"id\n" + b"1\n" * 10_001)
    api.call("POST", api.base + "schema/approve", dict(run_id=api.r))
    api.call(
        "POST",
        api.base + "rules/preview",
        dict(
            source_run_id=api.r,
            rules=[dict(rule_type="unique", column_or_columns=["id"], parameters={})],
        ),
        413,
    )


def test_http(api):
    api.call("OPTIONS", "me", expect=204)
    api.call(
        "POST",
        "datasets",
        body=base64.b64encode(b'{"name":"Q"}').decode(),
        isBase64Encoded=True,
        expect=201,
    )
    api.call("POST", "datasets", body="{}", headers={}, expect=415)
    api.call("GET", "datasets/../../test", expect=404)
    api.call("POST", "datasets", dict(user_id="x"), 400)
    api.call("GET", "datasets?page=-1", expect=400)
