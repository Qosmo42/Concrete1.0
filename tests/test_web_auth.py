import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import init_db, make_engine
from app.notify import Notifier
from app.web.main import create_app

LAN = ("192.0.2.50", 40000)
TAILNET = ("100.64.0.1", 40000)
OUTSIDE = ("8.8.8.8", 40000)


@pytest.fixture
def app(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    settings.uploads_dir.mkdir(parents=True)
    return create_app(settings, engine, Notifier(settings, transport=httpx.MockTransport(lambda r: httpx.Response(200))))


def login(client: TestClient, code="1234"):
    return client.post("/login", data={"passcode": code}, follow_redirects=False)


def test_healthz_open_from_lan_and_tailnet(app):
    assert TestClient(app, client=LAN).get("/healthz").text == "ok"
    assert TestClient(app, client=TAILNET).get("/healthz").status_code == 200


def test_outside_cidr_gets_empty_404(app):
    r = TestClient(app, client=OUTSIDE).get("/healthz")
    assert r.status_code == 404 and r.text == ""


def test_unauthenticated_redirects_to_login(app):
    r = TestClient(app, client=LAN).get("/", follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"] == "/login"


def test_login_flow_and_rate_limit(app):
    c = TestClient(app, client=LAN)
    assert c.get("/login").status_code == 200
    for _ in range(5):
        assert login(c, "0000").status_code == 401
    assert login(c, "1234").status_code == 429  # locked out even with the right code
    c2 = TestClient(app, client=("192.0.2.51", 1))
    r = login(c2)
    assert r.status_code == 303 and r.headers["location"] == "/" and "ia_session" in r.cookies
    assert c2.get("/", follow_redirects=False).status_code == 200
    assert c2.post("/logout", follow_redirects=False).status_code == 303
    assert c2.get("/", follow_redirects=False).status_code == 303


def test_tampered_cookie_rejected(app):
    c = TestClient(app, client=LAN)
    c.cookies.set("ia_session", "ok.garbage")
    assert c.get("/", follow_redirects=False).status_code == 303
