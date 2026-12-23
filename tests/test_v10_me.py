"""v10: weekly report, self-assessment, personal data export, new personal item kinds."""
import json

from backend.extensions import db
from backend.models import Chapter, StudyEvent, User
from conftest import login_as, make_user


def _chapter(app):
    with app.app_context():
        c = Chapter(title="Chapitre test", domain="x", position=1, published=True)
        db.session.add(c); db.session.commit()
        return c.id


def test_weekly_report_counts_only_my_activity(app):
    cid = _chapter(app)
    make_user(app, "amal", role="student"); make_user(app, "omar", role="student")
    with app.app_context():
        amal = User.query.filter_by(username="amal").one(); omar = User.query.filter_by(username="omar").one()
        db.session.add_all([StudyEvent(user_id=amal.id, kind="exercise", ref_id=1),
                            StudyEvent(user_id=amal.id, kind="reasoning_ok", ref_id=101),
                            StudyEvent(user_id=omar.id, kind="exercise", ref_id=2)])
        db.session.commit()
    c = login_as(app, "amal")
    r = c.get("/api/me/weekly").json
    assert r["this_week"]["exercises"] == 1 and r["this_week"]["reasoning_ok"] == 1 and r["this_week"]["active_days"] == 1
    assert r["last_week"]["exercises"] == 0
    assert c.get("/api/me/weekly?weeks_ago=1").json["this_week"]["exercises"] == 0

    # self-assessment drives the "à travailler" list
    assert c.put(f"/api/me/selfcheck/{cid}", json={"level": 9}).status_code == 400
    assert c.put(f"/api/me/selfcheck/{cid}", json={"level": 2}).json["level"] == 2
    r = c.get("/api/me/weekly").json
    assert [w["id"] for w in r["weak"]] == [cid] and next(ch for ch in r["chapters"] if ch["id"] == cid)["self"] == 2
    assert c.put(f"/api/me/selfcheck/{cid}", json={"level": 0}).json["level"] is None
    assert c.get("/api/me/weekly").json["weak"] == []
    assert app.test_client().get("/api/me/weekly").status_code == 401


def test_export_is_personal_and_has_no_secrets(app):
    make_user(app, "amal", role="student"); make_user(app, "omar", role="student")
    a, o = login_as(app, "amal"), login_as(app, "omar")
    assert o.post("/api/notes", json={"title": "Note d'Omar", "body": "secret"}).status_code in (200, 201)
    assert a.post("/api/notes", json={"title": "Ma note", "body": "ATP"}).status_code in (200, 201)
    assert a.post("/api/sci-items", json={"kind": "vocab", "title": "Anatexie", "data": {"ar": "الانصهار الجزئي"}}).status_code in (200, 201)
    assert a.post("/api/sci-items", json={"kind": "question", "title": "Pourquoi le plan de Benioff ?", "data": {}}).status_code in (200, 201)
    r = a.get("/api/me/export")
    assert r.status_code == 200 and "attachment" in r.headers["Content-Disposition"]
    data = json.loads(r.data)
    assert data["profile"]["username"] == "amal" and [n["title"] for n in data["notes"]] == ["Ma note"]
    assert {s["kind"] for s in data["saved_work"]} == {"vocab", "question"}
    raw = r.data.decode()
    assert "password" not in raw and "Note d'Omar" not in raw
