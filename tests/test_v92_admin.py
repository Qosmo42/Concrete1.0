"""v9.2: integrations & API keys, bulk JSON import/export, more document formats."""
import io
import json
import zipfile
from pathlib import Path

from backend.extensions import db
from backend.models import AuditLog, Chapter, Exercise, Lesson, Question, Setting, Term
from backend.services import runtime_settings

from conftest import FakeResponse, login_as, make_user, model, read_sse, sse_lines

PWD = "correct-horse-battery"
EXAMPLE = Path(__file__).resolve().parent.parent / "backend" / "seed" / "import_example.json"


# ----------------------------------------------------------------------------- integrations
def test_secret_saved_encrypted_masked_and_applied(app, admin_client):
    r = admin_client.put("/api/admin/integrations", json={"changes": {"OPENROUTER_API_KEY": "sk-or-v1-abcdefgh12345678"}})
    assert r.status_code == 403                                     # password required for a secret
    r = admin_client.put("/api/admin/integrations", json={"changes": {"OPENROUTER_API_KEY": "sk-or-v1-abcdefgh12345678"},
                                                           "password": PWD})
    assert r.status_code == 200, r.json
    body = r.get_data(as_text=True)
    assert "abcdefgh12345678" not in body                           # never sent back
    field = next(f for f in r.json["fields"] if f["key"] == "OPENROUTER_API_KEY")
    assert field["is_set"] and field["source"] == "admin" and field["preview"].endswith("5678")
    assert app.config["OPENROUTER_API_KEY"] == "sk-or-v1-abcdefgh12345678"
    with app.app_context():
        stored = db.session.get(Setting, "cfg:OPENROUTER_API_KEY").value
        assert stored.startswith("enc:v1:") and "abcdefgh" not in stored
        log = AuditLog.query.filter_by(action="settings.update").one()
        assert "abcdefgh" not in json.dumps(log.to_dict())
    # Reset -> back to the .env value (TestConfig: "test-key")
    r = admin_client.put("/api/admin/integrations", json={"changes": {"OPENROUTER_API_KEY": None}, "password": PWD})
    assert r.status_code == 200 and app.config["OPENROUTER_API_KEY"] == "test-key"


def test_non_secret_settings_validated_and_need_no_password(app, admin_client):
    assert admin_client.put("/api/admin/integrations", json={"changes": {"IMAGE_GEN_DAILY_LIMIT": "abc"}}).status_code == 400
    assert admin_client.put("/api/admin/integrations", json={"changes": {"AI_EXTRA_BASE_URL": "http://evil.example.com/v1"}}).status_code == 400
    assert admin_client.put("/api/admin/integrations", json={"changes": {"AI_EXTRA_BASE_URL": "https://169.254.169.254/x"}}).status_code == 400
    assert admin_client.put("/api/admin/integrations", json={"changes": {"NOT_A_KEY": "1"}}).status_code == 400
    r = admin_client.put("/api/admin/integrations", json={"changes": {
        "IMAGE_GEN_DAILY_LIMIT": "7", "ALLOW_STUDENT_REGISTRATION": False, "TURN_URLS": "turn:a.org:3478, turns:a.org:5349",
        "AI_EXTRA_BASE_URL": "http://localhost:11434/v1/"}})
    assert r.status_code == 200, r.json
    assert app.config["IMAGE_GEN_DAILY_LIMIT"] == 7 and app.config["ALLOW_STUDENT_REGISTRATION"] is False
    assert app.config["TURN_URLS"] == ["turn:a.org:3478", "turns:a.org:5349"]
    assert app.config["AI_EXTRA_BASE_URL"] == "http://localhost:11434/v1"
    assert admin_client.post("/api/auth/register", json={"username": "x", "password": "Passw0rd-ok"}).status_code in (403, 400)


def test_integrations_admin_only(app, client):
    make_user(app, "prof", "professor")
    prof = login_as(app, "prof")
    assert prof.get("/api/admin/integrations").status_code == 403
    assert prof.put("/api/admin/integrations", json={"changes": {"IMAGE_GEN_DAILY_LIMIT": 3}}).status_code == 403


def test_other_process_picks_up_changes(app, admin_client):
    admin_client.put("/api/admin/integrations", json={"changes": {"IMAGE_GEN_DAILY_LIMIT": 9}})
    app.config["IMAGE_GEN_DAILY_LIMIT"] = 15                         # simulate a stale worker
    runtime_settings._state["version"] = "stale"
    runtime_settings._state["checked"] = 0
    admin_client.get("/api/auth/me")
    assert app.config["IMAGE_GEN_DAILY_LIMIT"] == 9


def test_secret_key_change_does_not_crash(app):
    with app.app_context():
        runtime_settings.update(app, {"TURN_SECRET": "s3cret-value-123"})
        db.session.commit()
        app.config["SECRET_KEY"] = "another-secret-key-0123456789-abcdefghij"
        runtime_settings.apply(app)
        info = runtime_settings.describe(app)
        assert "TURN_SECRET" in info["broken"]
        assert next(f for f in info["fields"] if f["key"] == "TURN_SECRET")["source"] == "broken"


def test_extra_provider_used_when_openrouter_fails(app, admin_client, client, fake_openrouter):
    session = fake_openrouter([model("a:free")], [FakeResponse(503, body={}),
                                                    FakeResponse(200, sse_lines("Réponse ", "de secours"))])
    r = admin_client.put("/api/admin/integrations", json={"password": PWD, "changes": {
        "AI_EXTRA_MODE": "fallback", "AI_EXTRA_NAME": "Groq", "AI_EXTRA_BASE_URL": "https://api.groq.com/openai/v1",
        "AI_EXTRA_API_KEY": "gsk_123456789012", "AI_EXTRA_MODELS": "llama-3.3-70b-versatile"}})
    assert r.status_code == 200, r.json
    events = read_sse(client.post("/api/chat", json={"message": "Qu'est-ce que l'ATP ?"}))
    types = [e["type"] for e in events]
    assert "fallback" in types and "error" not in types, events
    assert "".join(e["text"] for e in events if e["type"] == "delta") == "Réponse de secours"
    assert next(e for e in events if e["type"] == "model")["model"].endswith("Groq")
    assert session.posted_models == ["a:free", "llama-3.3-70b-versatile"]


# ----------------------------------------------------------------------------- bulk import
def _prof(app):
    make_user(app, "prof", "professor")
    return login_as(app, "prof")


def test_example_file_previews_then_imports(app, admin_client):
    data = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    r = admin_client.post("/api/admin/import/preview", json={"data": data})
    assert r.status_code == 200, r.json
    p = r.json
    assert p["error_count"] == 0
    assert p["summary"]["chapter"]["create"] == 1 and p["summary"]["lesson"]["create"] == 2
    assert p["summary"]["question"]["create"] == 3 and p["summary"]["exercise"]["create"] == 1
    with app.app_context():
        assert Lesson.query.count() == 0                            # preview writes nothing
    r = admin_client.post("/api/admin/import", json={"data": data})
    assert r.status_code == 201 and r.json["written"] == 8
    with app.app_context():
        lesson = Lesson.query.filter_by(title="Notion d'information génétique").one()
        assert not lesson.verified and not lesson.published and lesson.chapter.title.startswith("Exemple")
        assert lesson.key_points.count("\n") == 2
        qs = {q.prompt: q for q in Question.query.all()}
        assert qs["La réplication de l'ADN est :"].answer == [1]
        assert qs["Quelles bases sont complémentaires dans l'ADN ?"].answer == [0, 2]
        assert qs["L'ADN se trouve uniquement dans le cytoplasme."].answer == [1]
        assert all(q.lesson_id == lesson.id for q in qs.values())
        assert Term.query.filter_by(term_fr="Réplication").one().lesson_id == lesson.id
        assert AuditLog.query.filter_by(action="content.import").count() == 1
    # Same file again: everything is skipped, nothing duplicated
    again = admin_client.post("/api/admin/import/preview", json={"data": data}).json
    assert again["writes"] == 0
    assert admin_client.post("/api/admin/import", json={"data": data}).json["written"] == 0


def test_import_update_and_publish(app, admin_client):
    data = {"chapters": [{"title": "Chap A", "lessons": [{"title": "L1", "content": "v1"}]}]}
    admin_client.post("/api/admin/import", json={"data": data})
    data["chapters"][0]["lessons"][0]["content"] = "v2"
    r = admin_client.post("/api/admin/import", json={"data": data, "on_duplicate": "update", "publish": True})
    assert r.status_code == 201
    with app.app_context():
        lesson = Lesson.query.one()
        assert lesson.content == "v2" and lesson.verified and lesson.published and lesson.verified_by_id
        assert Chapter.query.one().published


def test_import_errors_are_reported_and_block(app, admin_client):
    data = {"lessons": [{"title": "Sans chapitre"}, {"chapter": "Inconnu", "title": "X"}],
            "questions": [{"chapter": "Inconnu", "prompt": "?"}, {"prompt": "Q", "choices": ["a"], "answer": 3}]}
    p = admin_client.post("/api/admin/import/preview", json={"data": data}).json
    assert p["error_count"] == 3
    errs = [i for i in p["items"] if i["action"] == "error"]
    assert any("Inconnu" in e for i in errs for e in i["errors"])
    assert admin_client.post("/api/admin/import", json={"data": data}).status_code == 400
    r = admin_client.post("/api/admin/import", json={"data": data, "skip_invalid": True})
    assert r.status_code == 201 and r.json["written"] == 1


def test_import_bad_json_and_upload_file(app, admin_client):
    r = admin_client.post("/api/admin/import/preview", data={"file": (io.BytesIO(b"{oops"), "x.json")},
                          content_type="multipart/form-data")
    assert r.status_code == 400 and "ligne 1" in r.json["error"]
    raw = json.dumps([{"title": "Leçon fichier", "content": "texte"}]).encode()
    r = admin_client.post("/api/admin/import", data={"file": (io.BytesIO(raw), "l.json"), "publish": "1"},
                          content_type="multipart/form-data")
    assert r.status_code == 201 and r.json["written"] == 1


def test_professor_cannot_create_chapters_but_can_add_lessons(app, admin_client):
    admin_client.post("/api/admin/import", json={"data": {"chapters": [{"title": "Immunologie test"}]}})
    prof = _prof(app)
    p = prof.post("/api/admin/import/preview", json={"data": {"chapters": [{"title": "Nouveau chap"}]}}).json
    assert p["error_count"] == 1 and not p["can_create_chapters"]
    r = prof.post("/api/admin/import", json={"data": {"lessons": [{"chapter": "immunologie TEST", "title": "L prof",
                                                                   "questions": [{"prompt": "Vrai ?", "kind": "vf", "answer": "vrai"}]}]}})
    assert r.status_code == 201 and r.json["written"] == 2


def test_export_round_trip(app, admin_client):
    data = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    admin_client.post("/api/admin/import", json={"data": data})
    r = admin_client.get("/api/admin/export")
    assert r.status_code == 200 and "attachment" in r.headers["Content-Disposition"]
    exported = json.loads(r.get_data(as_text=True))
    chap = next(c for c in exported["chapters"] if c["title"].startswith("Exemple"))
    assert len(chap["lessons"]) == 2 and len(chap["questions"]) == 3
    p = admin_client.post("/api/admin/import/preview", json={"data": exported}).json
    assert p["error_count"] == 0 and p["writes"] == 0                # everything already there


# ----------------------------------------------------------------------------- documents
def _docx(paragraphs):
    xml = ('<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/'
           'wordprocessingml/2006/main"><w:body>'
           + "".join(f'<w:p><w:pPr><w:pStyle w:val="{s}"/></w:pPr><w:r><w:t>{t}</w:t></w:r></w:p>' for s, t in paragraphs)
           + "</w:body></w:document>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def _up(client, data, name, **form):
    return client.post("/api/admin/documents", data={"file": (io.BytesIO(data), name), **form},
                       content_type="multipart/form-data")


def test_word_text_and_markdown_become_indexed_pdfs(app, admin_client):
    body = "La glycolyse produit deux molécules de pyruvate dans le hyaloplasme. " * 3
    r = _up(admin_client, _docx([("Heading1", "Glycolyse"), ("Normal", body), ("Normal", "التنفس الخلوي")]), "cours.docx")
    assert r.status_code == 201, r.json
    d = r.json["document"]
    assert d["status"] == "ready" and d["chunk_count"] >= 1 and d["page_count"] >= 1
    pdf = admin_client.get(f"/api/admin/documents/{d['id']}/file")
    assert pdf.status_code == 200 and pdf.data.startswith(b"%PDF-")
    md = _up(admin_client, ("# Respiration\n\n- Krebs\n- Chaîne respiratoire\n\n" + body).encode(), "notes.md").json["document"]
    assert md["status"] == "ready"
    txt = _up(admin_client, body.encode("utf-8"), "notes.txt", publish="1").json["document"]
    assert txt["published"] and txt["verified"]
    assert _up(admin_client, b"MZ\x90\x00", "virus.exe").status_code == 400
    assert _up(admin_client, b"not a zip", "fake.docx").status_code == 400


def test_bulk_document_actions_and_reextract(app, admin_client):
    ids = [_up(admin_client, f"Texte du document numéro {i} sur la respiration cellulaire et l'ATP.".encode(),
               f"d{i}.txt").json["document"]["id"] for i in range(3)]
    r = admin_client.post("/api/admin/documents/bulk", json={"action": "verify_publish", "ids": ids})
    assert r.json["done"] == 3
    docs = admin_client.get("/api/admin/documents").json["documents"]
    assert all(d["published"] for d in docs)
    assert admin_client.post(f"/api/admin/documents/{ids[0]}/reextract").json["document"]["status"] == "ready"
    r = admin_client.post("/api/admin/documents/bulk", json={"action": "delete", "ids": ids[:2]})
    assert r.json["done"] == 2 and len(admin_client.get("/api/admin/documents").json["documents"]) == 1
    prof = _prof(app)
    r = prof.post("/api/admin/documents/bulk", json={"action": "delete", "ids": [ids[2]]})
    assert r.json["done"] == 0 and r.json["skipped"]


# ----------------------------------------------------------------------------- Gemini + AI generator
def test_gemini_first_then_openrouter(app, admin_client, client, fake_openrouter):
    session = fake_openrouter([model("a:free")], [FakeResponse(429, body={}), FakeResponse(429, body={}),
                                                    FakeResponse(200, sse_lines("OK"))])
    r = admin_client.put("/api/admin/integrations", json={"password": PWD, "changes": {
        "GEMINI_API_KEY": "AIzaSyTEST-1234567890", "GEMINI_MODE": "first"}})
    assert r.status_code == 200
    events = read_sse(client.post("/api/chat", json={"message": "ATP ?"}))
    assert "".join(e["text"] for e in events if e["type"] == "delta") == "OK"
    assert session.posted_models == ["gemini-3.8-flash", "gemini-2.5-flash", "a:free"]


def test_ai_generator_returns_preview(app, admin_client, monkeypatch):
    from backend.services import ai_providers
    draft = {"chapters": [{"title": "Génétique IA", "lessons": [{"title": "Brassage", "content": "texte",
             "questions": [{"prompt": "Q ?", "choices": ["a", "b"], "answer": "A"}]}]}]}
    monkeypatch.setattr(ai_providers, "complete", lambda messages, max_tokens=0: ("```json\n" + json.dumps(draft) + "\n```", "m"))
    r = admin_client.post("/api/admin/import/generate", json={"topic": "brassage", "chapter": "Génétique IA", "questions": 1})
    assert r.status_code == 200, r.json
    assert r.json["preview"]["error_count"] == 0 and r.json["preview"]["writes"] == 3
    with app.app_context():
        assert Lesson.query.count() == 0              # nothing saved before the import
    assert admin_client.post("/api/admin/import/generate", json={"topic": "x"}).status_code == 400
