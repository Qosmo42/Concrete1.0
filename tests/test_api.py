"""End-to-end API checks: the server starts, scores, explains, and stays fast."""
import os
import statistics
import time

os.environ.setdefault("ARGUS_WARMUP_DAYS", "1")     # a short warm-up keeps CI quick

import pytest
from fastapi.testclient import TestClient

from api.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_summary(client):
    h = client.get("/api/health").json()
    assert h["ok"] is True and h["loop_errors"] == 0
    s = client.get("/api/live/summary").json()
    assert set(s["thresholds"]) == {"review", "block"}


def test_score_explains_a_classic_scam(client):
    cid = client.get("/api/customers/sample?n=1").json()[0]["customer_id"]
    r = client.post("/api/score", json={"customer_id": cid, "channel": "transfer", "amount": 2500,
                                        "payee_id": "MULE", "cop_result": "no_match", "payee_account_age_days": 20})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["decision"] in {"review", "block"}
    assert body["reasons"] and all(x["text"] for x in body["reasons"])


def test_unknown_customer_is_a_clean_404(client):
    assert client.post("/api/score", json={"customer_id": "NOPE", "channel": "online", "amount": 5}).status_code == 404


def test_scoring_latency_budget(client):
    """One payment, end to end over HTTP (features, model, calibration, SHAP reasons): p99 under 50 ms."""
    cid = client.get("/api/customers/sample?n=1").json()[0]["customer_id"]
    body = {"customer_id": cid, "channel": "online", "amount": 42.0, "category": "electronics"}
    for _ in range(20):
        client.post("/api/score", json=body)
    ms = []
    for _ in range(300):
        t = time.perf_counter()
        client.post("/api/score", json=body)
        ms.append((time.perf_counter() - t) * 1000)
    ms.sort()
    p50, p99 = statistics.median(ms), ms[int(len(ms) * 0.99)]
    print(f"\nscore latency p50 {p50:.1f} ms  p99 {p99:.1f} ms")
    assert p99 < 50
