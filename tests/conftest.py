import json

import pymupdf
import pytest
from flask.testing import FlaskClient

from backend import create_app
from backend.config import TestConfig
from backend.extensions import db
from backend.models import User
from backend.services import openrouter
from backend.security import limiter


class SvtClient(FlaskClient):
    """Behaves like the real front-end: every request carries the X-SVT-Request header,
    unless a test passes it explicitly (e.g. empty, to prove CSRF protection)."""
    def open(self, *args, **kwargs):
        headers = dict(kwargs.get("headers") or {})
        headers.setdefault("X-SVT-Request", "1")
        if headers["X-SVT-Request"] is None:
            del headers["X-SVT-Request"]
        kwargs["headers"] = headers
        return super().open(*args, **kwargs)


NO_CSRF = {"X-SVT-Request": None}
from flask import Flask  # noqa: E402
Flask.test_client_class = SvtClient   # every app built in a test, not only the fixture


@pytest.fixture()
def app(tmp_path):
    class Cfg(TestConfig):
        UPLOAD_DIR = str(tmp_path / "uploads")
    app = create_app(Cfg)
    app.test_client_class = SvtClient
    with app.app_context():
        admin = User(username="admin", full_name="Super Admin", role="super_admin", email="admin@example.com")
        admin.set_password("correct-horse-battery")
        db.session.add(admin)
        db.session.commit()
    limiter._hits.clear()
    from backend import security as _sec
    _sec._event_throttle._hits.clear()
    openrouter._cache.models, openrouter._cache.fetched_at, openrouter._cache.error = [], 0.0, None
    yield app


@pytest.fixture()
def client(app):
    return app.test_client()


H = {"X-SVT-Request": "1"}


@pytest.fixture()
def admin_client(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "correct-horse-battery"})
    assert r.status_code == 200
    return client


def make_pdf(path, pages):
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_textbox(pymupdf.Rect(50, 50, 550, 800), text, fontsize=11)
    doc.save(path)
    doc.close()
    return path


class FakeResponse:
    def __init__(self, status=200, lines=None, body=None):
        self.status_code = status
        self._lines = lines or []
        self._body = body or {}
        self.reason = "ERR"

    def json(self):
        return self._body

    def iter_lines(self, decode_unicode=False):
        # Mimic requests: bytes by default; with decode_unicode=True and no charset in the
        # Content-Type, requests decodes as ISO-8859-1 (the mojibake bug).
        for line in self._lines:
            if isinstance(line, Exception):
                raise line
            data = line.encode("utf-8")
            yield data.decode("latin-1") if decode_unicode else data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise openrouter.requests.HTTPError(self.status_code)

    def close(self):
        pass


def sse_lines(*texts, usage=(10, 5)):
    lines = [": OPENROUTER PROCESSING"]
    lines += ["data: " + json.dumps({"choices": [{"delta": {"content": t}}]}, ensure_ascii=False) for t in texts]
    lines.append("data: " + json.dumps({"choices": [], "usage": {"prompt_tokens": usage[0], "completion_tokens": usage[1]}}))
    lines.append("data: [DONE]")
    return lines


class FakeSession:
    """Scriptable stand-in for requests.Session."""

    def __init__(self, models, chat_responses):
        self.models = models
        self.chat_responses = list(chat_responses)
        self.posted_models = []

    def get(self, url, **kw):
        return FakeResponse(body={"data": self.models})

    def post(self, url, json=None, **kw):
        self.posted_models.append(json["model"])
        nxt = self.chat_responses.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt


FREE = {"pricing": {"prompt": "0", "completion": "0"}}
PAID = {"pricing": {"prompt": "0.000001", "completion": "0.000002"}}


def model(mid, free=True, ctx=16000, images=False):
    return {"id": mid, "name": mid, "context_length": ctx,
            "architecture": {"input_modalities": ["text", "image"] if images else ["text"]},
            **(FREE if free else PAID)}


@pytest.fixture()
def fake_openrouter(monkeypatch):
    holder = {}

    def install(models, responses):
        session = FakeSession(models, responses)
        holder["session"] = session
        original = openrouter.OpenRouterClient.__init__

        def patched(self, *a, **kw):
            kw["session"] = session
            original(self, *a, **kw)
        monkeypatch.setattr(openrouter.OpenRouterClient, "__init__", patched)
        return session
    return install


def read_sse(resp):
    events = []
    for block in resp.get_data(as_text=True).split("\n\n"):
        if block.startswith("data: "):
            events.append(json.loads(block[6:]))
    return events


def make_user(app, username, role, password="Passw0rd-ok", **kw):
    with app.app_context():
        u = User(username=username, role=role, full_name=username.title(), **kw)
        u.set_password(password)
        db.session.add(u)
        db.session.commit()
        return u.id


def login_as(app, username, password="Passw0rd-ok"):
    c = app.test_client()
    r = c.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.json
    return c
