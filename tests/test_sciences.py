"""v9.1 free science tools: Wikipedia, earthquakes, PDB structures, AI image creator (network mocked)."""
import base64
import io
import json

import pymupdf
import pytest

from backend.services import science
from conftest import login_as, make_user


class Resp:
    def __init__(self, status=200, body=b"", ctype="application/json"):
        self.status_code, self.headers = status, {"Content-Type": ctype}
        self.raw = io.BytesIO(body if isinstance(body, bytes) else json.dumps(body).encode())
        self.raw.read = (lambda f: (lambda n=-1, decode_content=True: f(n)))(self.raw.read)
        self._content = b""

    @property
    def content(self):
        return self._content

    def json(self):
        return json.loads(self._content or self.raw.getvalue())


def _jpeg():
    doc = pymupdf.open()
    page = doc.new_page(width=64, height=48)
    page.draw_rect(page.rect, color=(0.2, 0.6, 0.4), fill=(0.2, 0.6, 0.4))
    return page.get_pixmap().tobytes("jpeg")


@pytest.fixture()
def net(monkeypatch):
    """Route outgoing requests to a dict of url-prefix -> response; records every call."""
    routes, calls = {}, []
    for c in (science._wiki, science._quakes, science._pdb):
        c.data.clear()
    science._poll_last[0] = 0.0

    def fake_get(url, params=None, **kw):
        calls.append(("GET", url, params, kw.get("headers")))
        for prefix, resp in routes.items():
            if url.startswith(prefix):
                return resp() if callable(resp) else resp
        return Resp(404, b"")

    def fake_post(url, json=None, **kw):
        calls.append(("POST", url, json, kw.get("headers")))
        for prefix, resp in routes.items():
            if url.startswith(prefix):
                r = resp() if callable(resp) else resp
                r._content = r.raw.getvalue()
                return r
        return Resp(404, b"")

    monkeypatch.setattr(science.requests, "get", fake_get)
    monkeypatch.setattr(science.requests, "post", fake_post)
    monkeypatch.setattr(science.time, "sleep", lambda s: None)
    return routes, calls


def _student(app):
    make_user(app, "ali", "student")
    make_user(app, "sara", "student")
    return login_as(app, "ali"), login_as(app, "sara")


def test_wiki_summary_is_proxied_and_cached(app, net):
    routes, calls = net
    routes["https://fr.wikipedia.org/w/api.php"] = lambda: Resp(200, ["mito", ["Mitochondrie"], [], []])
    routes["https://fr.wikipedia.org/api/rest_v1/page/summary/"] = lambda: Resp(200, {
        "title": "Mitochondrie", "extract": "La mitochondrie est un organite…", "type": "standard",
        "thumbnail": {"source": "https://upload.wikimedia.org/x/Mito.png"},
        "content_urls": {"desktop": {"page": "https://fr.wikipedia.org/wiki/Mitochondrie"}}})
    ali, _ = _student(app)
    r = ali.get("/api/sciences/wiki?q=mitochondrie&lang=fr")
    assert r.status_code == 200 and r.json["title"] == "Mitochondrie"
    assert r.json["thumb"].startswith("/api/sciences/wiki/thumb?src=https://upload.wikimedia.org/")
    n = len(calls)
    assert ali.get("/api/sciences/wiki?q=Mitochondrie&lang=fr").status_code == 200
    assert len(calls) == n                                            # second answer comes from the cache
    assert calls[0][3]["User-Agent"].startswith("SVT-AI")              # no personal data in the request
    assert ali.get("/api/sciences/wiki?q=x&lang=fr").status_code == 400
    assert ali.get("/api/sciences/wiki?q=adn&lang=en").status_code == 400
    # only Wikimedia's image host can be fetched through the thumbnail proxy (no open proxy)
    assert ali.get("/api/sciences/wiki/thumb?src=http://169.254.169.254/latest").status_code == 400
    routes["https://upload.wikimedia.org/"] = lambda: Resp(200, b"\x89PNG....", "image/png")
    t = ali.get("/api/sciences/wiki/thumb?src=https://upload.wikimedia.org/x/Mito.png")
    assert t.status_code == 200 and t.headers["Content-Type"] == "image/png"
    routes["https://upload.wikimedia.org/"] = lambda: Resp(200, b"<svg onload=alert(1)>", "image/svg+xml")
    assert ali.get("/api/sciences/wiki/thumb?src=https://upload.wikimedia.org/x/evil.svg").status_code == 404


def test_wiki_and_tools_need_login(client):
    for url in ("/api/sciences/wiki?q=adn", "/api/sciences/seismes", "/api/sciences/pdb/1BNA", "/api/sciences/images"):
        assert client.get(url).status_code == 401


def test_quakes_are_trimmed_and_survive_an_outage(app, net):
    routes, _ = net
    feed = {"features": [
        {"id": "us1", "properties": {"mag": 5.234, "place": "Al Hoceima, Maroc", "time": 2000, "url": "https://x",
                                     "tsunami": 0, "extra": "dropped"}, "geometry": {"coordinates": [-3.9, 35.2, 10.0]}},
        {"id": "us2", "properties": {"mag": None}, "geometry": {"coordinates": [0, 0, 0]}},
        {"id": "us3", "properties": {"mag": 6.1, "place": "Japon", "time": 3000}, "geometry": {"coordinates": [140, 36, 30]}}]}
    routes["https://earthquake.usgs.gov/"] = lambda: Resp(200, feed)
    ali, _ = _student(app)
    r = ali.get("/api/sciences/seismes?periode=week&niveau=4.5")
    assert r.status_code == 200
    items = r.json["items"]
    assert [q["id"] for q in items] == ["us3", "us1"] and items[1]["mag"] == 5.2 and "extra" not in items[1]
    assert ali.get("/api/sciences/seismes?periode=year&niveau=1").status_code == 400
    # USGS down: the last good answer is served, marked as stale
    science._quakes.data[("week", "4.5")] = (0, science._quakes.data[("week", "4.5")][1])
    routes["https://earthquake.usgs.gov/"] = lambda: Resp(503, b"")
    r = ali.get("/api/sciences/seismes?periode=week&niveau=4.5")
    assert r.status_code == 200 and r.json["stale"] is True


def test_pdb_ids_are_validated_and_files_filtered(app, net):
    routes, calls = net
    pdb = ("HEADER    DNA\nREMARK <script>alert(1)</script>\n"
           "ATOM      1  P    DC A   1      18.935  34.195  25.617  1.00 64.35           P\nEND\n").encode()
    routes["https://files.rcsb.org/download/1BNA.pdb"] = lambda: Resp(200, pdb, "text/plain")
    ali, _ = _student(app)
    for bad in ("../../etc", "ABCDE", "0BNA", "1B%2F"):
        assert ali.get(f"/api/sciences/pdb/{bad}").status_code in (400, 404)
    r = ali.get("/api/sciences/pdb/1bna")
    assert r.status_code == 200 and r.mimetype == "text/plain"
    assert b"ATOM" in r.data and b"script" not in r.data and b"REMARK" not in r.data
    assert all("rcsb" in c[1] for c in calls)


def test_image_creator_cloudflare_private_and_limited(app, net):
    routes, calls = net
    app.config.update(CLOUDFLARE_ACCOUNT_ID="acc", CLOUDFLARE_API_TOKEN="tok", IMAGE_GEN_DAILY_LIMIT=2)
    routes["https://api.cloudflare.com/"] = lambda: Resp(200, {"result": {"image": base64.b64encode(_jpeg()).decode()},
                                                              "success": True})
    ali, sara = _student(app)
    assert ali.get("/api/sciences/config").json["image_provider"] == "cloudflare"
    r = ali.post("/api/sciences/images", json={"prompt": "une cellule animale avec ses organites", "style": "schema"})
    assert r.status_code == 201, r.json
    item = r.json["item"]
    assert calls[-1][3]["Authorization"] == "Bearer tok" and "cellule animale" in calls[-1][2]["prompt"]
    f = ali.get(item["url"])
    assert f.status_code == 200 and f.data[:3] == b"\xff\xd8\xff" and f.headers["Cache-Control"].startswith("private")
    assert sara.get(item["url"]).status_code == 404                     # owner only
    assert sara.delete(f"/api/sciences/images/{item['id']}").status_code == 404
    assert [i["id"] for i in ali.get("/api/sciences/images").json["items"]] == [item["id"]]
    assert sara.get("/api/sciences/images").json["items"] == []
    # refused prompts never reach the provider
    n = len(calls)
    assert ali.post("/api/sciences/images", json={"prompt": "naked person"}).status_code == 400
    assert ali.post("/api/sciences/images", json={"prompt": "ab"}).status_code == 400
    assert ali.post("/api/sciences/images", json={"prompt": "x" * 401}).status_code == 400
    assert len(calls) == n
    assert ali.post("/api/sciences/images", json={"prompt": "un volcan", "style": "dessin"}).status_code == 201
    assert ali.post("/api/sciences/images", json={"prompt": "un granite"}).status_code == 429   # daily limit
    assert ali.delete(f"/api/sciences/images/{item['id']}").status_code == 200
    assert ali.get(item["url"]).status_code == 404


def test_image_creator_pollinations_fallback_and_off(app, net):
    routes, calls = net
    app.config.update(CLOUDFLARE_ACCOUNT_ID="", CLOUDFLARE_API_TOKEN="")
    routes["https://image.pollinations.ai/prompt/"] = lambda: Resp(200, _jpeg(), "image/jpeg")
    ali, _ = _student(app)
    r = ali.post("/api/sciences/images", json={"prompt": "la double hélice d'ADN", "style": "3d"})
    assert r.status_code == 201 and r.json["item"]["provider"] == "pollinations"
    assert calls[-1][2]["safe"] == "true"
    routes["https://image.pollinations.ai/prompt/"] = lambda: Resp(200, b"<html>not an image</html>", "text/html")
    assert ali.post("/api/sciences/images", json={"prompt": "un neurone"}).status_code == 502
    app.config["IMAGE_GEN_PROVIDER"] = "off"
    assert ali.get("/api/sciences/config").json["image_provider"] is None
    assert ali.post("/api/sciences/images", json={"prompt": "un neurone"}).status_code == 503


def test_cloudflare_refusal_falls_back_to_pollinations(app, net):
    """A wrong Cloudflare key (or quota, or outage) must not block students in "auto" mode."""
    routes, calls = net
    app.config.update(CLOUDFLARE_ACCOUNT_ID=' "acc" ', CLOUDFLARE_API_TOKEN="tok ", IMAGE_GEN_PROVIDER="auto")
    routes["https://api.cloudflare.com/"] = lambda: Resp(403, {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]})
    routes["https://image.pollinations.ai/prompt/"] = lambda: Resp(200, _jpeg(), "image/jpeg")
    make_user(app, "prof", "professor")
    ali, _ = _student(app)
    r = ali.post("/api/sciences/images", json={"prompt": "une cellule animale"})
    assert r.status_code == 201 and r.json["item"]["provider"] == "pollinations"
    assert r.json["notice"] is None                                    # students do not see technical details
    cf = [c for c in calls if "cloudflare" in c[1]]
    assert "/accounts/acc/" in cf[-1][1] and cf[-1][3]["Authorization"] == "Bearer tok"   # quotes and spaces trimmed
    prof = login_as(app, "prof")
    r = prof.post("/api/sciences/images", json={"prompt": "un neurone"})
    assert r.status_code == 201 and "Authentication error" in r.json["notice"]
    # explicit "cloudflare" mode: no silent fallback, a clear message instead
    app.config["IMAGE_GEN_PROVIDER"] = "cloudflare"
    r = ali.post("/api/sciences/images", json={"prompt": "un volcan"})
    assert r.status_code == 502 and "Cloudflare" in r.json["error"]


def test_cloudflare_raw_image_answer_is_accepted(app, net):
    routes, _ = net
    app.config.update(CLOUDFLARE_ACCOUNT_ID="acc", CLOUDFLARE_API_TOKEN="tok", IMAGE_GEN_PROVIDER="auto")
    routes["https://api.cloudflare.com/"] = lambda: Resp(200, _jpeg(), "image/jpeg")
    ali, _ = _student(app)
    r = ali.post("/api/sciences/images", json={"prompt": "une mitochondrie"})
    assert r.status_code == 201 and r.json["item"]["provider"] == "cloudflare"
