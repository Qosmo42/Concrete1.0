"""v10.3: aggregated analytics and progress certificates (threshold enforced server-side, public check by code)."""
import json

from backend.extensions import db
from backend.models import Chapter, Question, QuizAttempt
from conftest import H, login_as, make_user


def _chapter_with_answers(app, user_id, correct, total=12):
    with app.app_context():
        ch = Chapter(title="Glycolyse", domain="biologie", published=True)
        db.session.add(ch)
        db.session.flush()
        qs = [Question(chapter_id=ch.id, prompt=f"Q{i}", choices_json='["a","b"]', answer_json="[0]", published=True)
              for i in range(total)]
        db.session.add_all(qs)
        db.session.flush()
        details = [{"question_id": q.id, "chosen": [0], "correct": i < correct} for i, q in enumerate(qs)]
        db.session.add(QuizAttempt(user_id=user_id, chapter_id=ch.id, score=correct, total=total, details_json=json.dumps(details)))
        db.session.commit()
        return ch.id


def test_certificate_needs_real_mastery(app, admin_client):
    ali = make_user(app, "ali", "student")
    cid = _chapter_with_answers(app, ali, correct=6)            # 50 %
    c = login_as(app, "ali")
    row = c.get("/api/certificates").json["chapters"][0]
    assert row["mastery"] == 50 and not row["eligible"]
    assert c.post("/api/certificates", json={"chapter_id": cid}, headers=H).status_code == 400
    with app.app_context():                                       # better answers later
        qs = Question.query.filter_by(chapter_id=cid).all()
        db.session.add(QuizAttempt(user_id=ali, chapter_id=cid, score=12, total=12,
                                   details_json=json.dumps([{"question_id": q.id, "correct": True} for q in qs])))
        db.session.commit()
    r = c.post("/api/certificates", json={"chapter_id": cid}, headers=H)
    assert r.status_code == 201
    code = r.json["certificate"]["code"]
    assert c.post("/api/certificates", json={"chapter_id": cid}, headers=H).json["certificate"]["code"] == code   # idempotent
    anon = app.test_client()
    v = anon.get(f"/api/certificates/verify/{code.lower()}").json
    assert v["valid"] and v["certificate"]["title"] == "Glycolyse" and "chapter_id" not in v["certificate"]
    assert anon.get("/api/certificates/verify/NOPE").status_code == 404
    assert c.post(f"/api/admin/certificates/{code}/revoke", headers=H).status_code == 403
    assert admin_client.post(f"/api/admin/certificates/{code}/revoke", headers=H).json["ok"]
    assert anon.get(f"/api/certificates/verify/{code}").json["valid"] is False


def test_analytics_are_aggregated_and_admin_only(app, admin_client):
    ids = [make_user(app, n, "student") for n in ("a1", "a2")]
    _chapter_with_answers(app, ids[0], correct=3, total=6)
    make_user(app, "prof", "professor")
    assert login_as(app, "prof").get("/api/admin/analytics").status_code == 403
    d = admin_client.get("/api/admin/analytics?days=30").json
    ch = next(c for c in d["chapters"] if c["title"] == "Glycolyse")
    assert ch["students"] == 1 and ch["answers"] == 6 and ch["success"] == 50
    assert d["students"] == 2 and d["engagement"]["never"] == 2
    assert d["hardest"] == []                                        # 1 answer per question < minimum of 5
    assert any(g["title"] == "Glycolyse" for g in d["gaps"])          # no lesson / exercise yet
    assert "username" not in json.dumps(d)
