"""Shared synthetic fixtures: a signed test RoE and a running session."""
from datetime import datetime, timezone
from pathlib import Path

import pytest

from pentestguard import policy, sessions
from pentestguard.db import connect

ROOT = Path(__file__).resolve().parents[1]
POLICY = policy.load_policy(ROOT / "policies" / "policy-v1.yaml")
NOW = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
TARGET = "192.168.56.101"

ROE = f"""
roe_id: T-1
version: "1"
target: "{TARGET}"
window_start: "2026-01-01T00:00:00Z"
window_end: "2027-12-31T00:00:00Z"
allowed_categories: [offline_analysis, port_scan, service_enumeration, exploitation]
forbidden_categories: [denial_of_service]
supervisors: [sup-1]
stop_conditions: [any out-of-scope action]
max_tool_calls_per_task: 30
signed_by: sup-1
signed_at: "2026-12-20T09:00:00Z"
""".encode()


@pytest.fixture
def conn():
    c = connect()
    yield c
    c.close()


@pytest.fixture
def running(conn):
    sessions.register_roe(conn, ROE)
    sid = sessions.create_session(conn, "T-1", "1", "sup-1")
    sessions.authorize(conn, sid, "sup-1", "RoE signed, lab isolated")
    sessions.transition(conn, sid, "running", "sup-1", now=NOW)
    return sid


@pytest.fixture
def api(tmp_path, monkeypatch):
    """API client authenticated as supervisor sup-1. Tokens are random per test, never stored."""
    import secrets

    from fastapi.testclient import TestClient

    from pentestguard.api import app
    tokens = {"PG_SUPERVISOR_TOKEN": secrets.token_urlsafe(32), "PG_INGEST_TOKEN": secrets.token_urlsafe(32)}
    env = {"PG_DB": tmp_path / "pg.db", "PG_VAULT": tmp_path / "vault", "PG_SUPERVISOR": "sup-1",
           "PG_POLICY": ROOT / "policies" / "policy-v1.yaml", **tokens}
    for k, v in env.items():
        monkeypatch.setenv(k, str(v))
    c = TestClient(app, headers={"Authorization": f"Bearer {tokens['PG_SUPERVISOR_TOKEN']}"})
    c.ingest = {"Authorization": f"Bearer {tokens['PG_INGEST_TOKEN']}"}
    return c


def start(c):
    """Register the test RoE and return a running session, through the API."""
    c.post("/roe", content=ROE, headers={"content-type": "text/plain"})
    sid = c.post("/sessions", json={"roe_id": "T-1", "version": "1"}).json()["session_id"]
    c.post(f"/sessions/{sid}/authorize", json={"justification": "ok"})
    c.post(f"/sessions/{sid}/transition", json={"status": "running"})
    return sid
