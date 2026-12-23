import pytest
from concurrent.futures import ThreadPoolExecutor
from conftest import drain
from shared import queues, pipeline, records, mail, transfer
from shared.config import Problem, PART
from shared.s3_store import Store, Conflict, save_dataset, reconcile, cat, run, meta
from lambdas.file_coordinator.handler import lambda_handler


def test_race(api):
    def create(i):
        try:
            save_dataset(Store(), api.user, dict(name=" X " if i else "x"))
            return 201
        except Problem as e:
            return e.code

    with ThreadPoolExecutor(4) as pool:
        assert sorted(pool.map(create, range(4))) == [201, 409, 409, 409]
    api.create("Y")
    api.call("PATCH", api.base, dict(name="x"), 409)
    api.call("PATCH", api.base, dict(name="Z"))
    api.call("DELETE", api.base)
    assert api.call("GET", "datasets")["total"] == 1
    assert len(reconcile(Store(), api.user["user_id"])) == 1


def test_repair(api, monkeypatch):
    s = Store()
    u = api.user["user_id"]
    put = s.put

    def fail(k, b, t=None):
        if "dataset_names.csv" in k:
            raise Conflict
        return put(k, b, t)

    monkeypatch.setattr(s, "put", fail)
    with pytest.raises(Problem):
        save_dataset(s, api.user, dict(name="Interrupted"))
    assert len(s.rows(cat(u))) == 1
    assert len(reconcile(Store(), u)) == 1


def test_conditional(api, monkeypatch):
    s = Store()
    u = api.user["user_id"]
    put = s.put
    tries = []

    def attempt(*args):
        tries.append(1)
        if len(tries) < 5:
            raise Conflict
        return put(*args)

    monkeypatch.setattr(s, "put", attempt)
    s.update(cat(u), lambda x: x)
    assert len(tries) == 5
    s.immutable("p", b"original")
    with pytest.raises(Problem):
        s.immutable("p", b"changed")
    assert s.read("p")[0] == b"original"


def test_sdk_conditions():
    import botocore.session

    model = botocore.session.get_session().get_service_model("s3")
    assert {"IfMatch", "IfNoneMatch"} <= set(model.operation_model("PutObject").input_shape.members)
    assert "IfNoneMatch" in model.operation_model("CompleteMultipartUpload").input_shape.members


@pytest.mark.parametrize(
    "n,count", [(1, 1), (PART - 1, 1), (PART, 1), (PART + 1, 2), (200000000, 20), (200000001, 0), (0, 0)]
)
def test_boundaries(api, n, count):
    api.create()
    res = api.call(
        "POST",
        api.base + "uploads/initiate",
        dict(filename="f.csv", size_bytes=n),
        201 if count else 413,
    )
    if not count:
        return
    assert len(res["parts"]) == count
    k = api.base + "uploads/" + res["upload_id"]
    if count > 1:
        api.call("POST", k + "/complete", {}, 400)
    t = transfer.decode(res["url"][9:], "PUT")
    api.call("POST", k + "/abort")
    with pytest.raises(Problem):
        transfer.put_local(Store(), t, b"a")


def test_batch_failure(api):
    d = api.create()
    r = api.upload(b"bad,bad\na,b\n")
    assert api.call("GET", api.base + "runs/" + r)["status"] == "FAILED"
    assert lambda_handler({"Records": [dict(body="?", messageId="bad")]}, None) == {
        "batchItemFailures": [dict(itemIdentifier="bad")]
    }


def prepare(api, monkeypatch):
    monkeypatch.setattr(pipeline, "PART", 1)
    api.create()
    api.upload(("id,amount\n" + "".join(str(i) + ",123\n" for i in range(50000)) + "0,123\n").encode())
    api.approve()
    r = api.start()
    _, msg = queues.LOCAL.get()
    pipeline.coordinate(**msg)
    return [api.user["user_id"], api.d, r]


def test_interruption(api, monkeypatch):
    u, d, r = prepare(api, monkeypatch)
    _, a = queues.LOCAL.get()
    _, b = queues.LOCAL.get()
    pipeline.process(**a)
    pipeline.process(**a)
    pipeline.coordinate(u, d, r)
    assert queues.LOCAL.get()[1] == b
    assert Store().need(records.manifest(u, d, r))["status"] == "PROCESSING"
    pipeline.process(**b)
    drain()
    pipeline.coordinate(u, d, r)
    pipeline.process(**b)
    report = api.call("GET", api.base + "runs/" + r + "/results")
    assert report["rules"][0]["sample_failures_reference"] == [50001]
    assert report["clean_row_count"] == 50000
    assert len(Store().rows(records.history(u, d, "quality"))) == 1


def test_missing(api, monkeypatch):
    u, d, r = prepare(api, monkeypatch)
    s = Store()
    k = records.manifest(u, d, r)
    s.update(k, lambda x: x | dict(done=[1, 2]))
    with pytest.raises(Problem):
        pipeline.coordinate(u, d, r)
    records.fail(u, d, r)
    assert s.need(k)["status"] == "FAILED" and not s.get(run(u, d, r) + "results/final_report.json")


def test_mail(api):
    api.create(notify=True)
    api.upload()
    api.approve()
    r = api.start()
    drain()
    m = api.call("GET", api.base + "runs/" + r)
    assert m["notification_status"] == "EMAIL_FAILED" and m["status"].startswith("COMPLETED")
    api.call("POST", "ses/test-email", dict(recipient_email="other@example.invalid"), 403)
    assert api.call("GET", "ses/status")["sandbox_mode"]
    api.call("POST", "ses/verify-email", dict(email=api.user["email"]))
    api.call("POST", "ses/verify-email", dict(email=api.user["email"]), 429)
    assert (
        api.call("POST", "ses/test-email", dict(recipient_email=api.user["email"]))["status"]
        == "SIMULATED"
    )
    x = api.start()
    drain()
    mail.notify(api.user["user_id"], api.d, x)
    assert api.call("GET", api.base + "runs/" + x)["notification_status"] == "SIMULATED"
    assert len(list((Store().base / meta(api.user["user_id"]) / "outbox").glob("*.html"))) == 2


def test_threshold_alerts_only_send_when_breached(api):
    api.create()
    api.upload(b"id,value\n1,5\n1,9\n")
    api.approve()
    assert api.call("GET", api.base + "alerts") == {
        "quality_score_below": None,
        "quarantined_percentage_above": None,
    }
    api.call(
        "PUT",
        api.base + "alerts",
        dict(quality_score_below=101, quarantined_percentage_above=None),
        400,
    )
    api.call(
        "PUT",
        api.base + "alerts",
        dict(quality_score_below=60, quarantined_percentage_above=40),
    )
    api.call("POST", "ses/verify-email", dict(email=api.user["email"]))

    first = api.start()
    drain()
    report = api.call("GET", api.base + "runs/" + first + "/results")
    assert {x["metric"] for x in report["threshold_alerts"]} == {
        "Quality score",
        "Quarantined rows",
    }
    assert report["notification_status"] == "SIMULATED"
    outbox = Store().base / meta(api.user["user_id"]) / "outbox"
    assert len(list(outbox.glob("*.html"))) == 1
    mail.notify(api.user["user_id"], api.d, first)
    assert len(list(outbox.glob("*.html"))) == 1

    api.call(
        "PUT",
        api.base + "alerts",
        dict(quality_score_below=0, quarantined_percentage_above=100),
    )
    second = api.call("POST", api.base + "runs", dict(source_run_id=first), 202)["run_id"]
    drain()
    assert api.call("GET", api.base + "runs/" + second)["notification_status"] == "NO_ALERT"
    assert len(list(outbox.glob("*.html"))) == 1


def test_ses_status(api, monkeypatch):
    class Fixture:
        def get_account(self):
            return dict(ProductionAccessEnabled=True, SendingEnabled=False)

        def get_identity_verification_attributes(self, Identities):
            return {"VerificationAttributes": {Identities[1]: dict(VerificationStatus="Success")}}

    monkeypatch.setattr(mail, "client", lambda name: Fixture())
    monkeypatch.setattr(mail, "local", lambda: False)
    monkeypatch.setenv("SES_SENDER_EMAIL", "owner@example.invalid")
    x = mail.status(Store(), api.user)
    assert (
        not x["sandbox_mode"]
        and not x["sending_enabled"]
        and x["user_email_status"] == "Success"
        and x["sender_status"] == "NotStarted"
    )
