import io

from conftest import H, FakeResponse, make_pdf, model, read_sse, sse_lines

from backend.services import openrouter

PHOTO_TEXT = ("La photosynthèse est un processus réalisé par les cellules chlorophylliennes. "
              "Elle permet la synthèse de matière organique à partir de dioxyde de carbone et d'eau. ") * 3


def upload(client, path, **form):
    with open(path, "rb") as fh:
        data = {"file": (fh, "cours.pdf"), "kind": "cours", **form}
        return client.post("/api/admin/documents", data=data, headers=H, content_type="multipart/form-data")


# ---- auth & permissions -------------------------------------------------------
def test_admin_routes_require_login(client):
    assert client.get("/api/admin/documents").status_code == 401
    assert client.post("/api/admin/lessons", json={"title": "x"}, headers=H).status_code == 401


def test_wrong_password_rejected(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "nope"})
    assert r.status_code == 401


def test_mutation_requires_csrf_header(admin_client):
    assert admin_client.post("/api/admin/lessons", json={"title": "x"}, headers={"X-SVT-Request": None}).status_code == 403


def test_logout_revokes_access(admin_client):
    admin_client.post("/api/auth/logout")
    assert admin_client.get("/api/admin/documents").status_code == 401


# ---- documents & retrieval ------------------------------------------------------
def test_upload_extract_and_publish_flow(admin_client, tmp_path):
    pdf = make_pdf(tmp_path / "c.pdf", [PHOTO_TEXT, "Page deux : la respiration cellulaire " * 5])
    r = upload(admin_client, pdf, title="Cours test")
    assert r.status_code == 201, r.json
    doc = r.json["document"]
    assert doc["status"] == "ready" and doc["page_count"] == 2 and doc["chunk_count"] >= 2

    # Not published yet -> invisible to students and to retrieval.
    assert admin_client.get("/api/documents").json["documents"] == []

    # Publishing requires verification.
    r = admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"published": True}, headers=H)
    assert r.status_code == 400
    r = admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"verified": True, "published": True}, headers=H)
    assert r.status_code == 200 and r.json["document"]["published"]
    assert len(admin_client.get("/api/documents").json["documents"]) == 1


def test_rejects_non_pdf(admin_client):
    data = {"file": (io.BytesIO(b"hello"), "x.pdf")}
    r = admin_client.post("/api/admin/documents", data=data, headers=H, content_type="multipart/form-data")
    assert r.status_code == 400


def test_scanned_pdf_flagged(admin_client, tmp_path):
    pdf = make_pdf(tmp_path / "blank.pdf", [""])
    r = upload(admin_client, pdf)
    assert r.json["document"]["status"] == "failed"
    assert "OCR" in r.json["document"]["error"]


def test_edit_chunk_reindexes(app, admin_client, tmp_path):
    pdf = make_pdf(tmp_path / "c.pdf", [PHOTO_TEXT])
    doc = upload(admin_client, pdf).json["document"]
    admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"verified": True, "published": True}, headers=H)
    chunk = admin_client.get(f"/api/admin/documents/{doc['id']}").json["chunks"][0]
    admin_client.patch(f"/api/admin/chunks/{chunk['id']}", json={"text": "La méiose produit des gamètes haploïdes."}, headers=H)
    from backend.services import retrieval
    with app.app_context():
        assert retrieval.search("méiose gamètes").sources
        assert not retrieval.search("photosynthèse chlorophylliennes").sources


def test_retrieval_accent_insensitive_and_published_only(app, admin_client):
    r = admin_client.post("/api/admin/lessons", json={"title": "Leçon brouillon", "content": "La glycémie est régulée par l'insuline."}, headers=H)
    lesson_id = r.json["lesson"]["id"]
    from backend.services import retrieval
    with app.app_context():
        assert retrieval.search("glycemie insuline").sources == []  # draft: hidden
    admin_client.patch(f"/api/admin/lessons/{lesson_id}", json={"verified": True, "published": True}, headers=H)
    with app.app_context():
        res = retrieval.search("Comment la glycemie est-elle régulée ?")
        assert res.sources and res.sources[0].title == "Leçon brouillon" and res.sufficient


def test_editing_verified_lesson_resets_verification(admin_client):
    lid = admin_client.post("/api/admin/lessons", json={"title": "L", "content": "a", "verified": True, "published": True}, headers=H).json["lesson"]["id"]
    r = admin_client.patch(f"/api/admin/lessons/{lid}", json={"content": "b"}, headers=H)
    assert r.json["lesson"]["verified"] is False and r.json["lesson"]["published"] is False


def test_arabic_term_search(admin_client, client):
    admin_client.post("/api/admin/terms", json={"term_fr": "Méiose", "term_ar": "الانقسام الاختزالي", "verified": True, "published": True}, headers=H)
    admin_client.post("/api/admin/terms", json={"term_fr": "Brouillon", "verified": False}, headers=H)
    assert [t["term_fr"] for t in client.get("/api/terms?q=meiose").json["terms"]] == ["Méiose"]
    assert len(client.get("/api/terms?q=الاختزالي").json["terms"]) == 1
    assert len(client.get("/api/terms").json["terms"]) == 1


def test_stats_are_real_counts(client):
    assert client.get("/api/stats").json == {"lessons": 0, "documents": 0, "terms": 0, "chapters": 0}


# ---- OpenRouter: free models only, fallback, streaming ----------------------------
def test_candidates_never_include_paid_models(app, fake_openrouter):
    fake_openrouter([model("paid/big", free=False, ctx=99999), model("a/free:free", ctx=16000)], [])
    with app.app_context():
        c = openrouter.OpenRouterClient.from_config(app.config)
        assert c.candidates(["paid/big"]) == ["a/free:free"]


def test_no_free_model_is_explained(app, fake_openrouter):
    fake_openrouter([model("paid/big", free=False)], [])
    with app.app_context():
        c = openrouter.OpenRouterClient.from_config(app.config)
        try:
            c.candidates([])
            assert False
        except openrouter.NoFreeModelError as exc:
            assert "payant" in str(exc)


def test_chat_streams_with_fallback_on_rate_limit(admin_client, client, fake_openrouter):
    admin_client.post("/api/admin/lessons", json={"title": "Glycémie", "content": "L'insuline est une hormone hypoglycémiante sécrétée par le pancréas.", "verified": True, "published": True}, headers=H)
    session = fake_openrouter(
        [model("first:free", ctx=90000), model("second:free", ctx=80000)],
        [FakeResponse(429, body={"error": {"message": "rate limited"}}), FakeResponse(200, sse_lines("L'insuline ", "[S1]."))],
    )
    r = client.post("/api/chat", json={"message": "Quel est le rôle de l'insuline ?", "mode": "bac"})
    events = read_sse(r)
    types = [e["type"] for e in events]
    assert types[0] == "sources" and events[0]["sources"][0]["label"] == "S1"
    assert "fallback" in types and {"type": "model", "model": "second:free"} in events
    assert "".join(e["text"] for e in events if e["type"] == "delta") == "L'insuline [S1]."
    assert types[-1] == "done"
    assert session.posted_models == ["first:free", "second:free"]

    usage = admin_client.get("/api/admin/usage").json
    assert usage["requests"] == 1 and usage["prompt_tokens"] == 10 and usage["by_status"] == {"fallback": 1}


def test_chat_reports_insufficient_sources(client, fake_openrouter):
    fake_openrouter([model("m:free")], [FakeResponse(200, sse_lines("⚠️ ..."))])
    events = read_sse(client.post("/api/chat", json={"message": "Explique la tectonique des plaques"}))
    assert events[0] == {"type": "sources", "sources": [], "sufficient": False, "coverage": 0.0}


def test_chat_all_models_fail(client, fake_openrouter):
    fake_openrouter([model("a:free"), model("b:free")],
                    [openrouter.requests.Timeout(), FakeResponse(503, body={})])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert events[-1]["type"] == "error" and events[-1]["code"] == 503
    assert "attempts" not in events[-1]


def test_invalid_key_does_not_fallback(client, fake_openrouter):
    session = fake_openrouter([model("a:free"), model("b:free")], [FakeResponse(401, body={})])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert events[-1]["code"] == 401 and session.posted_models == ["a:free"]


def test_chat_without_key(app):
    app.config["OPENROUTER_API_KEY"] = ""
    events = read_sse(app.test_client().post("/api/chat", json={"message": "méiose"}))
    assert events[-1]["type"] == "error" and "clé" in events[-1]["message"]


def test_api_key_never_leaks(admin_client, fake_openrouter):
    fake_openrouter([model("a:free")], [])
    for url in ("/api/chat/status", "/api/admin/ai"):
        assert "test-key" not in admin_client.get(url).get_data(as_text=True)


def test_empty_question_rejected(client):
    assert client.post("/api/chat", json={"message": "  "}).status_code == 400


def test_login_is_rate_limited(client):
    # v8: the ACCOUNT is paused after 5 failures (even from many IPs); the IP limit (10/min) stays.
    codes = [client.post("/api/auth/login", json={"username": "admin", "password": "x"}).status_code for _ in range(7)]
    assert codes[:5] == [401] * 5 and codes[5:] == [429, 429]
    # even the right password is refused while the account is paused
    assert client.post("/api/auth/login", json={"username": "admin", "password": "correct-horse-battery"}).status_code == 429
    # and an unknown username behaves the same way per IP (10/min), so it reveals nothing
    codes = [client.post("/api/auth/login", json={"username": f"ghost{i}", "password": "x"}).status_code for i in range(4)]
    assert codes[-1] == 429


# ---- slow / unstable free models ---------------------------------------------------
def _deltas(events):
    return "".join(e["text"] for e in events if e["type"] == "delta")


def test_connection_dropped_before_first_token_falls_back(client, fake_openrouter):
    broken = [": OPENROUTER PROCESSING", openrouter.requests.exceptions.ChunkedEncodingError("reset")]
    session = fake_openrouter([model("slow:free", ctx=90000), model("ok:free", ctx=80000)],
                              [FakeResponse(200, broken), FakeResponse(200, sse_lines("Bonjour"))])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert session.posted_models == ["slow:free", "ok:free"]
    assert {"type": "model", "model": "ok:free"} in events
    assert {"type": "model", "model": "slow:free"} not in events
    assert _deltas(events) == "Bonjour" and events[-1]["type"] == "done"


def test_read_timeout_before_first_token_falls_back(client, fake_openrouter):
    stalled = [openrouter.requests.exceptions.ReadTimeout("slow")]
    fake_openrouter([model("a:free", ctx=90000), model("b:free", ctx=80000)],
                    [FakeResponse(200, stalled), FakeResponse(200, sse_lines("OK"))])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert _deltas(events) == "OK"


def test_first_token_deadline_falls_back(app, client, fake_openrouter):
    app.config["OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS"] = 0  # any keepalive is already "too late"
    only_pings = [": OPENROUTER PROCESSING"] * 3 + sse_lines("trop tard")[1:]
    session = fake_openrouter([model("a:free", ctx=90000), model("b:free", ctx=80000)],
                              [FakeResponse(200, only_pings), FakeResponse(200, ["data: " + __import__("json").dumps({"choices": [{"delta": {"content": "vite"}}]}), "data: [DONE]"])])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert session.posted_models == ["a:free", "b:free"]
    assert _deltas(events) == "vite"


def test_empty_answer_falls_back(client, fake_openrouter):
    fake_openrouter([model("a:free", ctx=90000), model("b:free", ctx=80000)],
                    [FakeResponse(200, ["data: [DONE]"]), FakeResponse(200, sse_lines("OK"))])
    assert _deltas(read_sse(client.post("/api/chat", json={"message": "méiose"}))) == "OK"


def test_drop_after_text_reports_french_error_without_mixing_models(client, fake_openrouter):
    lines = sse_lines("Début de réponse")[:2] + [openrouter.requests.exceptions.ChunkedEncodingError("reset")]
    session = fake_openrouter([model("a:free", ctx=90000), model("b:free", ctx=80000)], [FakeResponse(200, lines)])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert session.posted_models == ["a:free"]
    assert _deltas(events) == "Début de réponse"
    assert events[-1]["type"] == "error" and "interrompue" in events[-1]["message"]


def test_keepalives_are_forwarded_to_browser(client, fake_openrouter):
    fake_openrouter([model("a:free")], [FakeResponse(200, sse_lines("OK"))])
    body = client.post("/api/chat", json={"message": "méiose"}).get_data(as_text=True)
    assert ": keepalive" in body


# ---- router aliases & reasoning models ---------------------------------------------
def test_router_alias_skipped_unless_admin_prefers_it(app, fake_openrouter):
    fake_openrouter([model("openrouter/free", ctx=200000), model("real/a:free", ctx=32000),
                     model("tiny/b:free", ctx=4096)], [])
    with app.app_context():
        c = openrouter.OpenRouterClient.from_config(app.config)
        assert c.candidates([]) == ["real/a:free"]               # no router, no tiny context
        assert c.candidates(["openrouter/free"])[0] == "openrouter/free"


def test_reasoning_only_answer_falls_back_and_reason_is_logged(admin_client, client, fake_openrouter):
    import json as _j
    thinking = ["data: " + _j.dumps({"model": "think/x:free", "choices": [{"delta": {"content": "", "reasoning": "hmm"}}]}),
                "data: " + _j.dumps({"choices": [{"delta": {}, "finish_reason": "length"}]}), "data: [DONE]"]
    session = fake_openrouter([model("think/x:free", ctx=90000), model("ok:free", ctx=80000)],
                              [FakeResponse(200, thinking), FakeResponse(200, sse_lines("Réponse"))])
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert session.posted_models == ["think/x:free", "ok:free"]
    assert _deltas(events) == "Réponse" and "hmm" not in _deltas(events)
    log = admin_client.get("/api/admin/usage").json["recent"][0]
    assert log["status"] == "fallback" and "think/x:free: empty_answer (token limit" in log["error"]


def test_router_reports_concrete_model(client, fake_openrouter):
    import json as _j
    lines = ["data: " + _j.dumps({"model": "google/gemma:free", "choices": [{"delta": {"content": "Salut"}}]}), "data: [DONE]"]
    fake_openrouter([model("openrouter/free", ctx=90000)], [FakeResponse(200, lines)])
    from backend.models import Setting
    from backend.extensions import db
    with client.application.app_context():
        Setting.put("preferred_models", "openrouter/free"); db.session.commit()
    events = read_sse(client.post("/api/chat", json={"message": "méiose"}))
    assert {"type": "model", "model": "google/gemma:free (via openrouter/free)"} in events


def test_utf8_accents_arabic_and_emoji_survive_streaming(client, fake_openrouter):
    text = ["⚠️ Cette information ne figure pas", " dans les cours vérifiés. ", "النواة · CO₂ + H₂O → ATP"]
    fake_openrouter([model("a:free")], [FakeResponse(200, sse_lines(*text))])
    resp = client.post("/api/chat", json={"message": "méiose"})
    assert "charset=utf-8" in resp.headers["Content-Type"].lower()
    out = _deltas(read_sse(resp))
    assert out == "".join(text) and "Ã" not in out


# ---- lesson content actually reaches the model -----------------------------------
def test_title_only_lesson_is_not_indexed_and_flagged(admin_client):
    lid = admin_client.post("/api/admin/lessons", json={"title": "Chapitre 1 : énergie", "verified": True, "published": True}, headers=H).json["lesson"]["id"]
    data = admin_client.get("/api/admin/chapters").json
    report = next(l for l in data["unassigned_lessons"] if l["id"] == lid)["index"]
    assert report["lesson_chunks"] == 0 and report["usable"] is False


def test_lesson_summary_reads_linked_pdf_in_order(admin_client, client, fake_openrouter, tmp_path):
    lid = admin_client.post("/api/admin/lessons", json={"title": "Chapitre 1 : énergie", "verified": True, "published": True}, headers=H).json["lesson"]["id"]
    pdf = make_pdf(tmp_path / "c.pdf", ["La glycolyse se déroule dans le cytoplasme. " * 10, "Le cycle de Krebs a lieu dans la matrice. " * 10])
    doc = upload(admin_client, pdf, lesson_id=str(lid)).json["document"]
    admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"verified": True, "published": True}, headers=H)
    session = fake_openrouter([model("a:free")], [FakeResponse(200, sse_lines("Résumé"))])
    events = read_sse(client.post("/api/chat", json={"message": "Résume la leçon « Chapitre 1 : énergie »", "mode": "resume", "lesson_id": lid}))
    pages = [s["page"] for s in events[0]["sources"]]
    assert pages == sorted(pages) and 1 in pages and 2 in pages and events[0]["sufficient"]


# ---- student attachments --------------------------------------------------------------
import pymupdf as _pm


def _attach(client, data, name):
    return client.post("/api/chat/attachments", data={"file": (io.BytesIO(data), name)}, content_type="multipart/form-data")


def _png():
    pix = _pm.Pixmap(_pm.csRGB, _pm.IRect(0, 0, 320, 200), False)
    pix.clear_with(180)
    return pix.tobytes("png")


def test_text_pdf_attachment_goes_to_any_model_as_text(client, fake_openrouter, tmp_path):
    pdf = open(make_pdf(tmp_path / "e.pdf", ["Document 1 : la glycémie passe de 1 g/L à 1,8 g/L après le repas. " * 3]), "rb").read()
    r = _attach(client, pdf, "exercice.pdf")
    assert r.status_code == 201 and r.json["attachment"]["method"] == "pdf_text"
    session = fake_openrouter([model("text:free")], [FakeResponse(200, sse_lines("OK"))])
    captured = {}
    orig = session.post
    session.post = lambda url, json=None, **kw: (captured.setdefault("p", json), orig(url, json=json, **kw))[1]
    events = read_sse(client.post("/api/chat", json={"message": "", "attachments": [r.json["attachment"]["id"]]}))
    user = captured["p"]["messages"][-1]["content"]
    assert isinstance(user, str) and "[D1] « exercice.pdf »" in user and "1,8 g/L" in user
    assert _deltas(events) == "OK"


def test_image_uses_free_vision_model_only(client, fake_openrouter):
    r = _attach(client, _png(), "graphe.png")
    assert r.json["attachment"]["kind"] == "image" and r.json["attachment"]["preview"].startswith("data:image/jpeg")
    session = fake_openrouter([model("text:free", ctx=90000), model("vision:free", ctx=20000, images=True),
                               model("paidvision", free=False, images=True)], [FakeResponse(200, sse_lines("Je vois"))])
    captured = {}
    orig = session.post
    session.post = lambda url, json=None, **kw: (captured.setdefault("p", json), orig(url, json=json, **kw))[1]
    read_sse(client.post("/api/chat", json={"message": "Analyse ce graphe", "attachments": [r.json["attachment"]["id"]]}))
    assert session.posted_models == ["vision:free"]
    parts = captured["p"]["messages"][-1]["content"]
    assert parts[0]["type"] == "text" and parts[1]["type"] == "image_url"


def test_image_without_vision_or_ocr_is_explained(client, fake_openrouter, monkeypatch):
    from backend.services import attachments
    monkeypatch.setattr(attachments, "tesseract_available", lambda: False)
    r = _attach(client, _png(), "graphe.png")
    fake_openrouter([model("text:free")], [])
    events = read_sse(client.post("/api/chat", json={"message": "?", "attachments": [r.json["attachment"]["id"]]}))
    assert events[-1]["type"] == "error" and "OCR" in events[-1]["message"]


def test_image_falls_back_to_ocr_text_when_no_vision_model(client, fake_openrouter, monkeypatch):
    from backend.services import attachments
    monkeypatch.setattr(attachments, "tesseract_available", lambda: True)
    monkeypatch.setattr(attachments, "_ocr", lambda urls: "Tableau : taux d'insuline")
    r = _attach(client, _png(), "tableau.jpg")
    session = fake_openrouter([model("text:free")], [FakeResponse(200, sse_lines("OK"))])
    events = read_sse(client.post("/api/chat", json={"message": "?", "attachments": [r.json["attachment"]["id"]]}))
    assert any(e["type"] == "notice" for e in events) and _deltas(events) == "OK"
    assert session.posted_models == ["text:free"]


def test_attachment_rejects_unknown_format_and_bad_ids(client):
    assert _attach(client, b"GIF89a....", "x.gif").status_code == 400
    r = client.post("/api/chat", json={"message": "x", "attachments": ["../../etc/passwd"]})
    assert r.status_code == 400


def test_notice_names_unreadable_image_when_pdf_text_is_used(client, fake_openrouter, monkeypatch, tmp_path):
    from backend.services import attachments
    monkeypatch.setattr(attachments, "tesseract_available", lambda: False)
    img = _attach(client, _png(), "graphe.png").json["attachment"]["id"]
    pdf = _attach(client, open(make_pdf(tmp_path / "e.pdf", ["Texte de l'exercice sur la glycémie. " * 5]), "rb").read(), "ex.pdf").json["attachment"]["id"]
    fake_openrouter([model("text:free")], [FakeResponse(200, sse_lines("OK"))])
    events = read_sse(client.post("/api/chat", json={"message": "?", "attachments": [img, pdf]}))
    notice = next(e for e in events if e["type"] == "notice")["message"]
    assert "graphe.png n'a pas pu être lu" in notice and _deltas(events) == "OK"
