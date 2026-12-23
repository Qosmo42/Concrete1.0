"""v13: roles & permissions, PDF library, reports, saved items, search, analytics, AI control centre,
programme structure, site branding."""
import io
import json
import os

import pymupdf
import pytest

from backend.extensions import db
from backend.models import ContentReport, Document, DocumentVersion, Lesson, UsageLog, User
from tests.conftest import H, login_as, make_pdf, make_user


@pytest.fixture()
def world(app):
    ids = {}
    for name, role in (("prof", "professor"), ("editor", "content_editor"), ("modo", "moderator"),
                       ("eleve", "student"), ("adm", "admin")):
        ids[name] = make_user(app, name, role)
    clients = {name: login_as(app, name) for name in ids}
    clients["super"] = login_as(app, "admin", "correct-horse-battery")
    return ids, clients


def _pdf_bytes(pages=("Page un : la glycolyse produit deux molécules de pyruvate dans le hyaloplasme de la cellule.",
                      "Page deux : le cycle de Krebs se déroule dans la matrice de la mitochondrie et libère du CO2.")):
    doc = pymupdf.open()
    for t in pages:
        doc.new_page().insert_textbox(pymupdf.Rect(50, 50, 550, 800), t, fontsize=12)
    data = doc.tobytes()
    doc.close()
    return data


def _upload(client, **form):
    data = {"file": (io.BytesIO(_pdf_bytes()), "cours.pdf"), "kind": "cours", "subject": "svt", **form}
    return client.post("/api/admin/documents", data=data, content_type="multipart/form-data", headers=H)


# --------------------------------------------------------------------------- roles
def test_roles_have_explicit_permissions(app, world):
    ids, c = world
    assert c["editor"].get("/api/admin/exam-papers").status_code == 200
    assert c["editor"].get("/api/admin/philo/overview").status_code == 200
    assert c["editor"].get("/api/admin/users").status_code == 403           # no people management
    assert c["editor"].get("/api/admin/backups").status_code == 403
    assert c["modo"].get("/api/admin/reports").status_code == 200
    assert c["modo"].get("/api/admin/documents").status_code == 403         # moderators do not edit content
    assert c["modo"].post("/api/classes", json={"name": "X"}).status_code == 403   # nor run classes
    assert c["prof"].get("/api/admin/reports").status_code == 403
    assert c["eleve"].get("/api/admin/overview").status_code == 403
    me = c["editor"].get("/api/auth/me").json
    assert "content.manage_all" in me["permissions"] and "users.manage" not in me["permissions"]
    matrix = c["super"].get("/api/admin/permissions").json
    assert {r["id"] for r in matrix["roles"]} >= {"moderator", "content_editor", "super_admin"}


def test_permission_overrides_and_publication_approval(app, world):
    ids, c = world
    # revoke "publish" for the professor: publication then needs an editor
    r = c["super"].put(f"/api/admin/users/{ids['prof']}/permissions", json={"grant": [], "revoke": ["content.publish"]})
    assert r.status_code == 200 and "content.publish" not in r.json["permissions"]
    lesson = c["prof"].post("/api/admin/lessons", json={"title": "Glycolyse", "content": "Texte de la leçon"}).json["lesson"]
    r = c["prof"].patch(f"/api/admin/lessons/{lesson['id']}", json={"verified": True, "published": True})
    assert r.status_code == 400 and "Demander la publication" in r.json["error"]
    r = c["prof"].post("/api/admin/publication-requests", json={"target_type": "lesson", "target_id": lesson["id"], "target_label": "Glycolyse"})
    assert r.status_code == 201
    assert c["editor"].patch(f"/api/admin/lessons/{lesson['id']}", json={"verified": True, "published": True}).status_code == 200
    # platform powers cannot be granted per account; an admin cannot grant what it does not have
    assert c["super"].put(f"/api/admin/users/{ids['prof']}/permissions", json={"grant": ["system.backup"]}).status_code == 400
    assert c["adm"].put(f"/api/admin/users/{ids['adm']}/permissions", json={"grant": []}).status_code == 403   # not yourself
    # a super admin's rights are never reduced
    sid = User.query.filter_by(username="admin").first().id if False else None
    with app.app_context():
        sid = User.query.filter_by(username="admin").first().id
    assert c["adm"].put(f"/api/admin/users/{sid}/permissions", json={"revoke": ["users.view"]}).status_code == 403


def test_suspension_logs_out_and_blocks_login(app, world):
    ids, c = world
    r = c["adm"].post(f"/api/admin/users/{ids['eleve']}/suspend", json={"days": 2, "reason": "Comportement"})
    assert r.status_code == 200 and r.json["user"]["suspended_until"]
    assert c["eleve"].get("/api/me/saved").status_code == 401                # session ended
    r = app.test_client().post("/api/auth/login", json={"username": "eleve", "password": "Passw0rd-ok"})
    assert r.status_code == 403 and "suspendu" in r.json["error"]
    assert c["adm"].delete(f"/api/admin/users/{ids['eleve']}/suspend").status_code == 200
    assert app.test_client().post("/api/auth/login", json={"username": "eleve", "password": "Passw0rd-ok"}).status_code == 200


def test_users_csv_never_contains_secrets(app, world):
    ids, c = world
    r = c["adm"].get("/api/admin/users/export.csv")
    body = r.get_data(as_text=True)
    assert r.status_code == 200 and body.startswith("﻿") and "eleve" in body
    assert "argon2" not in body and "password" not in body.lower()
    assert c["eleve"].get("/api/admin/users/export.csv").status_code == 403


# --------------------------------------------------------------------------- PDF library
def test_pdf_library_cover_visibility_reader_versions(app, world):
    ids, c = world
    r = _upload(c["prof"], title="Cours glycolyse", language="ar", visibility="members", description="Cours complet",
                level="2BAC", publish="1")
    assert r.status_code == 201, r.json
    doc = r.json["document"]
    assert doc["cover_url"] and doc["file_size"] > 0 and doc["language"] == "ar" and doc["published"]
    did = doc["id"]
    anon = app.test_client()
    assert anon.get(f"/api/documents/{did}/file").status_code == 401        # members only
    assert all(d["id"] != did for d in anon.get("/api/library/documents").json["documents"])
    assert c["eleve"].get(f"/api/documents/{did}/cover").status_code == 200
    info = c["eleve"].get(f"/api/documents/{did}/info").json
    assert info["document"]["page_count"] == 2 and info["reading"] is None
    # reading state and bookmarks
    r = c["eleve"].put(f"/api/documents/{did}/reading", json={"last_page": 2, "bookmarks": [{"page": 2, "label": "Krebs"}, {"page": 9}]})
    assert r.json["reading"]["last_page"] == 2 and r.json["reading"]["bookmarks"] == [{"page": 2, "label": "Krebs"}]
    assert r.json["reading"]["progress"] == 100
    # search inside the PDF
    res = c["eleve"].get(f"/api/documents/{did}/search?q=krebs").json["results"]
    assert res and res[0]["page"] == 2
    # views (deduplicated) and downloads (counted)
    assert c["eleve"].post("/api/content/view", json={"type": "document", "id": did}).json["counted"] is True
    assert c["eleve"].post("/api/content/view", json={"type": "document", "id": did}).json["counted"] is False
    c["eleve"].get(f"/api/documents/{did}/file?download=1")
    with app.app_context():
        d = db.session.get(Document, did)
        assert d.view_count == 1 and d.download_count == 1
        old_file = d.stored_filename
    # replace: the original file is kept as a version, then restored
    r = c["prof"].post(f"/api/admin/documents/{did}/replace", data={"file": (io.BytesIO(_pdf_bytes(("Nouvelle version du cours de respiration cellulaire, corrigée par le professeur.",))), "v2.pdf"),
                                                                    "note": "corrections"}, content_type="multipart/form-data")
    assert r.status_code == 200 and r.json["document"]["page_count"] == 1
    versions = c["prof"].get(f"/api/admin/documents/{did}/versions").json["versions"]
    assert len(versions) == 1 and versions[0]["page_count"] == 2
    with app.app_context():
        v = DocumentVersion.query.first()
        assert os.path.exists(os.path.join(app.config["UPLOAD_DIR"], "versions", v.stored_filename))
        assert not os.path.exists(os.path.join(app.config["UPLOAD_DIR"], old_file))
    assert c["prof"].get(f"/api/admin/documents/{did}/versions/{versions[0]['id']}/file").status_code == 200
    r = c["prof"].post(f"/api/admin/documents/{did}/versions/{versions[0]['id']}/restore")
    assert r.status_code == 200 and r.json["document"]["page_count"] == 2
    assert len(c["prof"].get(f"/api/admin/documents/{did}/versions").json["versions"]) == 1
    # another professor cannot replace it
    make_user(app, "prof2", "professor")
    p2 = login_as(app, "prof2")
    assert p2.post(f"/api/admin/documents/{did}/replace", data={"file": (io.BytesIO(_pdf_bytes()), "x.pdf")},
                   content_type="multipart/form-data").status_code == 403


def test_saved_items_search_and_reports(app, world):
    ids, c = world
    did = _upload(c["prof"], title="Respiration cellulaire", publish="1").json["document"]["id"]
    assert c["eleve"].post("/api/me/saved", json={"type": "document", "id": did}).status_code == 201
    assert c["eleve"].post("/api/me/saved", json={"type": "document", "id": 999}).status_code == 404
    items = c["eleve"].get("/api/me/saved").json["items"]
    assert items[0]["title"] == "Respiration cellulaire" and items[0]["link"] == f"/app/lecteur/{did}"
    res = c["eleve"].get("/api/search?q=respiration").json
    assert any(r["type"] == "document" and r["id"] == did for r in res["results"])
    res = c["eleve"].get("/api/search?q=kant&type=philosopher").json
    assert res["results"] and res["results"][0]["type"] == "philosopher"
    assert c["eleve"].delete(f"/api/me/saved/document/{did}").json["saved"] is False
    # reports
    r = c["eleve"].post("/api/reports", json={"target_type": "document", "target_id": did, "category": "broken_pdf",
                                              "message": "La page 2 est blanche", "target_label": "Respiration"})
    assert r.status_code == 201
    assert c["eleve"].post("/api/reports", json={"target_type": "document", "category": "publication_request",
                                                 "message": "xxxxxxxx"}).status_code == 400
    rid = r.json["report"]["id"]
    rows = c["modo"].get("/api/admin/reports?status=open").json["reports"]
    assert rows[0]["reporter"] == "Eleve"
    assert c["modo"].patch(f"/api/admin/reports/{rid}", json={"status": "resolved", "resolution": "PDF remplacé"}).status_code == 200
    assert c["eleve"].get("/api/me/reports").json["reports"][0]["status"] == "resolved"
    notes = c["eleve"].get("/api/notifications").json
    assert any("traité" in n["title"] for n in notes.get("items", notes.get("notifications", [])))


# --------------------------------------------------------------------------- analytics & overview
def test_overview_and_analytics_are_real_and_exportable(app, world):
    ids, c = world
    lesson = c["super"].post("/api/admin/lessons", json={"title": "Leçon vue", "content": "Contenu"}).json["lesson"]
    c["super"].patch(f"/api/admin/lessons/{lesson['id']}", json={"verified": True, "published": True})
    c["eleve"].get(f"/api/lessons/{lesson['id']}")
    c["eleve"].get(f"/api/lessons/{lesson['id']}")          # deduplicated
    ov = c["adm"].get("/api/admin/overview").json
    assert ov["counts"]["students"] == 1 and ov["counts"]["teachers"] == 1
    assert ov["top_lessons"] == [{"id": lesson["id"], "title": "Leçon vue", "count": 1}]
    assert {h["name"] for h in ov["health"]} >= {"Base de données", "Fournisseur IA"}
    from backend.models import BacExam, ExamAttempt
    with app.app_context():
        ex = BacExam(year=2026, title="Examen analytique")
        db.session.add(ex); db.session.flush()
        db.session.add(ExamAttempt(user_id=ids["eleve"], exam_id=ex.id, status="submitted", score=12, max_score=20))
        db.session.commit()
    an = c["adm"].get("/api/admin/analytics/center").json
    assert an["exam_performance"][0]["average_20"] == 12.0    # regression: crashed with a submitted attempt
    assert an["totals"]["content_views"] == 1 and an["top_lessons"][0]["count"] == 1
    assert an["totals"]["registrations"] >= 5
    r = c["adm"].get("/api/admin/analytics/export.csv?section=top_lessons")
    assert r.status_code == 200 and "Leçon vue" in r.get_data(as_text=True)
    assert c["adm"].get("/api/admin/analytics/center?from=2026-02-01&to=2026-01-01").status_code == 400
    assert c["modo"].get("/api/admin/analytics/center").status_code == 403


# --------------------------------------------------------------------------- AI control
def test_ai_control_switches_quota_prompts_logs(app, world, monkeypatch):
    ids, c = world
    from backend.services import ai_providers
    monkeypatch.setattr(ai_providers, "configured", lambda: True)
    assert c["eleve"].get("/api/admin/ai/control").status_code == 403
    ctl = c["super"].get("/api/admin/ai/control").json
    assert "tutor" in ctl["features"] and "OPENROUTER_API_KEY" not in json.dumps(ctl["control"])
    c["super"].put("/api/admin/ai/control", json={"features": {"tutor": False}})
    r = c["eleve"].post("/api/chat", json={"message": "Qu'est-ce que l'ATP ?"})
    assert r.status_code == 503 and "désactivée" in r.json["error"]
    c["super"].put("/api/admin/ai/control", json={"features": {"tutor": True}, "daily_limits": {"student": 1}})
    with app.app_context():
        db.session.add(UsageLog(status="ok", user_id=ids["eleve"], feature="tutor"))
        db.session.commit()
    r = c["eleve"].post("/api/chat", json={"message": "Qu'est-ce que l'ATP ?"})
    assert r.status_code == 429
    # prompts: placeholders the code needs must stay
    r = c["super"].put("/api/admin/ai/prompts/lesson_section", json={"text": "Rédige la section."})
    assert r.status_code == 400 and "{title}" in r.json["error"]
    p = c["super"].get("/api/admin/ai/prompts").json["prompts"]
    default = next(x for x in p if x["key"] == "exam_correction")["default"]
    r = c["super"].put("/api/admin/ai/prompts/exam_correction", json={"text": default + "\nSois précis."})
    assert r.json["prompt"]["customized"] is True
    logs = c["super"].get("/api/admin/ai/logs").json
    assert logs["total"] == 1 and logs["items"][0]["user"] == "eleve"
    assert c["super"].put("/api/admin/ai/control", json={"daily_limits": {"student": "x"}}).status_code == 400


# --------------------------------------------------------------------------- structure & site
def test_subjects_units_lessons_structure(app, world):
    ids, c = world
    from backend.services import subjects as subj
    with app.app_context():
        subj.ensure_catalog()
        db.session.commit()
    r = c["editor"].post("/api/admin/subjects", json={"slug": "histoire-geo", "name": "Histoire-Géographie", "color": "#0EA5A4",
                                                      "description": "Nouvelle matière", "branches": ["lettres"]})
    assert r.status_code == 201
    assert any(s["slug"] == "histoire-geo" for s in app.test_client().get("/api/subjects").json["subjects"])
    assert c["editor"].post("/api/admin/subjects", json={"slug": "Bad Slug", "name": "x"}).status_code == 400
    u = c["editor"].post("/api/admin/units", json={"title": "Unité 1", "subject": "histoire-geo", "semester": 1}).json["unit"]
    assert u["semester"] == 1
    assert c["editor"].post("/api/admin/units", json={"title": "U", "subject": "histoire-geo", "semester": 3}).status_code == 400
    ch = c["editor"].post("/api/admin/chapters", json={"title": "Chapitre A", "unit_id": u["id"], "subject": "histoire-geo"})
    assert ch.status_code in (200, 201), ch.json
    # a subject with content is hidden, never deleted
    r = c["editor"].delete("/api/admin/subjects/histoire-geo", json={"confirm": "histoire-geo"})
    assert r.json["deleted"] is False and r.json["hidden"] is True
    r = c["editor"].post("/api/admin/subjects", json={"slug": "vide", "name": "Vide"})
    assert c["editor"].delete("/api/admin/subjects/vide", json={"confirm": "non"}).status_code == 400
    assert c["editor"].delete("/api/admin/subjects/vide", json={"confirm": "vide"}).json["deleted"] is True
    # lessons: duplicate (draft copy) and move
    lesson = c["editor"].post("/api/admin/lessons", json={"title": "Original", "content": "Texte", "chapter_id": ch.json["chapter"]["id"]}).json["lesson"]
    dup = c["editor"].post(f"/api/admin/lessons/{lesson['id']}/duplicate").json["lesson"]
    assert dup["title"] == "Original (copie)" and dup["published"] is False
    other = c["editor"].post("/api/admin/chapters", json={"title": "Chapitre B", "unit_id": u["id"], "subject": "histoire-geo"}).json["chapter"]
    assert c["editor"].post(f"/api/admin/lessons/{dup['id']}/move", json={"chapter_id": other["id"]}).json["lesson"]["chapter_id"] == other["id"]
    r = c["editor"].post("/api/admin/branches", json={"slug": "arts", "name": "Arts appliqués", "subjects": ["anglais", "nope"]})
    assert r.status_code == 201 and r.json["branch"]["subjects"] == ["anglais"]
    assert any(b["slug"] == "arts" for b in app.test_client().get("/api/branches").json["branches"])
    assert c["editor"].put("/api/admin/levels", json={"levels": ["TC", "1BAC", "2BAC", "2BAC"]}).json["levels"] == ["TC", "1BAC", "2BAC"]


def test_site_branding_assets_and_validation(app, world):
    ids, c = world
    assert c["super"].put("/api/admin/site", json={"social_facebook": "javascript:alert(1)"}).status_code == 400
    r = c["super"].put("/api/admin/site", json={"social_facebook": "https://facebook.com/ilmova", "footer_text": "© Ilmova",
                                               "home_banner_on": True, "home_banner_title": "Bac blanc samedi",
                                               "featured_subjects": ["svt", "philo"]})
    assert r.status_code == 200 and r.json["site"]["footer_text"] == "© Ilmova"
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 64, 64), False)
    png = pix.tobytes("png")
    r = c["super"].post("/api/admin/site/assets/logo", data={"file": (io.BytesIO(png), "logo.png")}, content_type="multipart/form-data")
    assert r.status_code == 200
    assert app.test_client().get("/api/site/logo").mimetype == "image/png"
    assert app.test_client().get("/api/site").json["site"]["logo_version"]
    svg = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
    assert c["super"].post("/api/admin/site/assets/logo", data={"file": (io.BytesIO(svg), "x.svg")},
                           content_type="multipart/form-data").status_code == 400
    assert c["prof"].post("/api/admin/site/assets/logo", data={"file": (io.BytesIO(png), "logo.png")},
                          content_type="multipart/form-data").status_code == 403
    ps = c["super"].get("/api/admin/platform-settings").json
    assert ps["settings"]["content_default_visibility"] == "public"
    assert c["super"].put("/api/admin/platform-settings", json={"content_default_visibility": "members"}).json["settings"]["content_default_visibility"] == "members"
    assert c["super"].put("/api/admin/platform-settings", json={"content_default_visibility": "secret"}).status_code == 400
    assert c["super"].put("/api/admin/platform-settings", json={"max_pdf_mb": "x"}).status_code == 400
    # the setting is enforced: a PDF uploaded without an explicit visibility follows it
    pdf = pymupdf.open()
    pdf.new_page().insert_text((72, 72), "Cours test " * 40)
    r = c["super"].post("/api/admin/documents", data={"file": (io.BytesIO(pdf.tobytes()), "cours.pdf"), "subject": "svt"},
                        content_type="multipart/form-data")
    assert r.status_code == 201 and r.json["document"]["visibility"] == "members"
