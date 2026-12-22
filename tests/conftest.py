"""Shared pytest fixtures for Mini Spinnaker tests."""

from __future__ import annotations

import http.client
import json
import threading
from urllib.parse import urlsplit

import pytest

from mini_spinnaker.cloud import Cloud
from mini_spinnaker.db import Database
from mini_spinnaker.server import MiniSpinnakerServer
from mini_spinnaker.store import Store


class FakeClock:
    """Deterministic, thread-safe clock; sleep() advances virtual time."""

    def __init__(self, start: float = 1_700_000_000.0) -> None:
        self._now = float(start)
        self._lock = threading.Lock()

    def __call__(self) -> float:
        with self._lock:
            return self._now

    def advance(self, seconds: float) -> None:
        with self._lock:
            self._now += float(seconds)

    def sleep(self, seconds: float) -> None:
        self.advance(seconds)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def db(tmp_path) -> Database:
    database = Database(tmp_path / "mini_spinnaker_test.db")
    yield database
    database.close()


@pytest.fixture
def store(db: Database, clock: FakeClock) -> Store:
    return Store(db, clock=clock)


@pytest.fixture
def cloud(store: Store, clock: FakeClock) -> Cloud:
    return Cloud(
        store,
        health_delay=5.0,
        poll_interval=1.0,
        default_health_timeout=20.0,
        sleep=clock.sleep,
    )


class ApiClient:
    """Tiny HTTP JSON client for integration tests."""

    def __init__(self, base_url: str) -> None:
        parsed = urlsplit(base_url)
        self.host = parsed.hostname or "127.0.0.1"
        self.port = parsed.port or 80

    def request(self, method: str, path: str, body=None):
        headers = {}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        return self.request_raw(method, path, data=data, headers=headers)

    def request_raw(self, method: str, path: str, data: bytes | None = None, headers=None):
        conn = http.client.HTTPConnection(self.host, self.port, timeout=20)
        try:
            conn.request(method, path, body=data, headers=headers or {})
            response = conn.getresponse()
            raw = response.read()
            status = response.status
            response_headers = {k.lower(): v for k, v in response.getheaders()}
        finally:
            conn.close()
        try:
            payload = json.loads(raw) if raw else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            payload = raw
        return status, payload, response_headers


@pytest.fixture
def server(tmp_path):
    srv = MiniSpinnakerServer(
        host="127.0.0.1",
        port=0,
        db_path=tmp_path / "server.db",
        health_delay=0.08,
        poll_interval=0.005,
    )
    srv.start_background()
    yield srv
    srv.shutdown()


@pytest.fixture
def api(server):
    client = ApiClient(server.base_url)
    return client
