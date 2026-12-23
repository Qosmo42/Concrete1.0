"""Phase 4: private notebook, revision calendar, today's agenda, daily challenge, BAC archive."""
from datetime import date, timedelta

from backend.extensions import db
from backend.models import BacExam, Note, PlanItem
from backend.seed import load_library
from conftest import H, login_as, make_user


def _seed(app):
    with app.app_context():
        load_library()


def test_notes_are_private(app):
    make_user(app, "amal", "student")
    make_user(app, "omar", "student")
    amal, omar = login_as(app, "amal"), login_as(app, "omar")
    r = amal.post("/api/notes", json={"title": "Méiose", "body": "brassage inter + intra"}, headers=H)
    assert r.status_code == 201
    nid = r.json["note"]["id"]
    assert [n["id"] for n in amal.get("/api/notes").json["notes"]] == [nid]
    assert omar.get("/api/notes").json["notes"] == []
    assert omar.patch(f"/api/notes/{nid}", json={"body": "x"}, headers=H).status_code == 404
    assert omar.delete(f"/api/notes/{nid}", headers=H).status_code == 404
    assert amal.post("/api/notes", json={"title": " ", "body": ""}, headers=H).status_code == 400
    assert amal.patch(f"/api/notes/{nid}", json={"pinned": True}, headers=H).json["note"]["pinned"]
    assert amal.get("/api/notes?q=brassage").json["notes"]
    assert app.test_client().get("/api/notes").status_code == 401
    assert amal.post("/api/notes", json={"title": "sans csrf"}, headers={"X-SVT-Request": None}).status_code == 403


def test_plan_generation_fills_only_empty_days(app):
    _seed(app)
    make_user(app, "salma", "student")
    c = login_as(app, "salma")
    assert c.post("/api/plan/generate", headers=H).status_code == 400          # no BAC date yet
    assert c.put("/api/plan/settings", json={"bac_date": "2000-01-01"}, headers=H).status_code == 400
    bac = date.today() + timedelta(days=40)
    assert c.put("/api/plan/settings", json={"bac_date": bac.isoformat(), "days_per_week": 7}, headers=H).status_code == 200
    mine = c.post("/api/plan/items", json={"day": date.today().isoformat(), "kind": "autre", "title": "Mon propre plan"}, headers=H)
    assert mine.status_code == 201
    r = c.post("/api/plan/generate", headers=H)
    assert r.status_code == 200 and r.json["created"] > 40
    with app.app_context():
        today_items = PlanItem.query.filter_by(day=date.today()).all()
        assert [i.title for i in today_items] == ["Mon propre plan"]            # user's day untouched
        last = PlanItem.query.filter(PlanItem.day >= bac - timedelta(days=7)).all()
        assert last and all("Examen blanc" in i.title for i in last)
    week = c.get(f"/api/plan?from={date.today().isoformat()}&to={(date.today() + timedelta(days=6)).isoformat()}").json
    assert week["bac_date"] == bac.isoformat() and len(week["items"]) >= 7
    item = week["items"][-1]
    assert c.patch(f"/api/plan/items/{item['id']}", json={"done": True}, headers=H).json["item"]["done"]
    make_user(app, "other", "student")
    assert login_as(app, "other").patch(f"/api/plan/items/{item['id']}", json={"done": False}, headers=H).status_code == 404
    today = c.get("/api/today").json
    assert today["bac_days_left"] == 40 and today["items"][0]["title"] == "Mon propre plan"


def test_daily_challenge_same_for_everyone_and_tracked(app):
    _seed(app)
    make_user(app, "a1", "student")
    make_user(app, "a2", "student")
    c1, c2 = login_as(app, "a1"), login_as(app, "a2")
    q1 = c1.get("/api/quiz?mode=daily").json["questions"]
    q2 = c2.get("/api/quiz?mode=daily").json["questions"]
    assert len(q1) == 5 and [q["id"] for q in q1] == [q["id"] for q in q2]
    assert "answer" not in q1[0]
    assert c1.get("/api/today").json["daily"]["done"] is False
    r = c1.post("/api/quiz/submit", json={"mode": "daily", "answers": [{"question_id": q["id"], "chosen": [0]} for q in q1]}, headers=H)
    assert r.status_code == 200
    daily = c1.get("/api/today").json["daily"]
    assert daily["done"] and daily["streak"] == 1 and daily["total"] == 5


def test_bac_archive_official_needs_admin_and_official_source(app, admin_client):
    make_user(app, "prof", "professor")
    prof = login_as(app, "prof")
    r = prof.post("/api/admin/bac-exams", json={"year": 2023, "title": "BAC SVT 2023 session normale", "session": "normale",
                                                "source_url": "https://www.men.gov.ma/exemple.pdf", "published": True}, headers=H)
    assert r.status_code == 201 and r.json["exam"]["official"] is False
    eid = r.json["exam"]["id"]
    assert prof.patch(f"/api/admin/bac-exams/{eid}", json={"official": True}, headers=H).status_code == 400   # not admin
    bad = admin_client.post("/api/admin/bac-exams", json={"year": 2022, "title": "Sujet d'un site", "source_url": "https://exemple-site.com/bac.pdf",
                                                         "official": True}, headers=H)
    assert bad.status_code == 400                                                                            # unofficial domain
    ok = admin_client.patch(f"/api/admin/bac-exams/{eid}", json={"official": True}, headers=H)
    assert ok.status_code == 200 and ok.json["exam"]["official"] and ok.json["exam"]["verified_by"]
    # changing the source to a non-official domain drops the label
    moved = admin_client.patch(f"/api/admin/bac-exams/{eid}", json={"source_url": "https://autre.com/x.pdf"}, headers=H)
    assert moved.json["exam"]["official"] is False
    public = app.test_client().get("/api/bac-exams").json
    assert [e["id"] for e in public["exams"]] == [eid] and public["years"] == [2023]
    assert app.test_client().get("/api/bac-exams?official=1").json["exams"] == []
    assert prof.delete(f"/api/admin/bac-exams/{eid}", headers=H).status_code == 403
    assert admin_client.delete(f"/api/admin/bac-exams/{eid}", headers=H).status_code == 200


def test_document_file_only_when_published(app, admin_client, tmp_path):
    from conftest import make_pdf
    from test_api import PHOTO_TEXT, upload
    pdf = make_pdf(tmp_path / "s.pdf", [PHOTO_TEXT])
    doc = upload(admin_client, pdf, title="Sujet").json["document"]
    anon = app.test_client()
    assert anon.get(f"/api/documents/{doc['id']}/file").status_code == 404           # unpublished
    admin_client.patch(f"/api/admin/documents/{doc['id']}", json={"verified": True, "published": True}, headers=H)
    r = anon.get(f"/api/documents/{doc['id']}/file")
    assert r.status_code == 200 and r.mimetype == "application/pdf" and r.data[:4] == b"%PDF"
    assert "attachment" in anon.get(f"/api/documents/{doc['id']}/file?download=1").headers["Content-Disposition"]
