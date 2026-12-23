"""Shared pytest fixtures: isolated data dir, database connection and API client."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Iterator
from urllib.parse import parse_qs, urlsplit

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = REPO_ROOT / "examples"


@pytest.fixture()
def data_dir(tmp_path, monkeypatch) -> Path:
    """Point the application at a throwaway SQLite database for each test."""
    monkeypatch.setenv("APIXTRACT_DATA_DIR", str(tmp_path / "data"))
    from backend.core.database import init_db

    init_db()
    return tmp_path / "data"


@pytest.fixture()
def conn(data_dir):
    from backend.core.database import get_conn

    with get_conn() as connection:
        yield connection


@pytest.fixture()
def client(data_dir):
    from fastapi.testclient import TestClient

    from backend.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def example():
    """Return a callable that reads a bundled example file as text."""

    def _read(name: str) -> str:
        return (EXAMPLES / name).read_text(encoding="utf-8")

    return _read


def import_example(conn, filename: str) -> dict:
    """Import one of the bundled example files through the real pipeline."""
    from backend.services.importer import import_document

    content = (EXAMPLES / filename).read_text(encoding="utf-8")
    return import_document(conn, "auto", filename, content)


# ---------------------------------------------------------------------------
# Local HTTP server used by request execution tests (no internet needed)
# ---------------------------------------------------------------------------


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # keep test output quiet
        return

    def _send(self, status: int, payload: dict | str, content_type: str = "application/json", extra: dict | None = None):
        body = payload if isinstance(payload, str) else json.dumps(payload)
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _echo(self, status: int = 200):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length).decode("utf-8") if length else ""
        payload = {
            "method": self.command,
            "path": self.path,
            "headers": {key.lower(): value for key, value in self.headers.items()},
            "body": raw,
        }
        self._send(status, payload)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/json":
            self._send(200, {"ok": True, "items": [1, 2, 3]}, extra={"X-Test": "yes"})
        elif path == "/big":
            self._send(200, "x" * 10000, content_type="text/plain")
        elif path == "/slow":
            import time

            time.sleep(1.5)
            self._send(200, {"slow": True})
        elif path == "/latin":
            self._send(200, "café".encode("latin-1").decode("latin-1"), content_type="text/plain; charset=latin-1")
        else:
            self._echo()

    def do_POST(self):
        self._echo(201 if urlsplit(self.path).path == "/created" else 200)

    do_PUT = do_POST
    do_PATCH = do_POST

    def do_DELETE(self):
        self._echo(204)

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()


@pytest.fixture()
def local_server() -> Iterator[str]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)
