"""SVT Points (phase 9): points are decided on the server, once per achievement, with caps."""
import json
from datetime import timedelta

from backend.extensions import db
from backend.models import (Chapter, Lesson, PointsLedger, PointsMark, Question, Unit, User, UserBadge, utcnow)
from backend.services import points
from conftest import login_as, make_user


def _world(app, n_questions=6):
    ids = {n: make_user(app, n, r) for n, r in [("admin1", "admin"), ("prof", "professor"), ("ali", "student"),
                                                 ("sara", "student")]}
    c = {n: login_as(app, n) for n in ids}
    with app.app_context():
        u = Unit(slug="u1-energie", title="Énergie", domain="biologie", position=1)
        db.session.add(u); db.session.flush()
        ch = Chapter(slug="resp", title="Respiration", unit_id=u.id, domain="biologie", published=True)
        db.session.add(ch); db.session.flush()
        le = Lesson(title="La glycolyse", chapter_id=ch.id, published=True, slug="glyco")
        db.session.add(le); db.session.flush()
        qs = []
        for i in range(n_questions):
            q = Question(chapter_id=ch.id, prompt=f"Q{i}", choices_json=json.dumps(["a", "b"]),
                         answer_json=json.dumps([0]), published=True)
            db.session.add(q); db.session.flush()
            qs.append(q.id)
        db.session.commit()
        return ids, c, le.id, qs


def _age_mark(app, user_id, key, seconds):
    with app.app_context():
        m = PointsMark.query.filter_by(user_id=user_id, key=key).first()
        m.created_at = utcnow() - timedelta(seconds=seconds)
        db.session.commit()


def _ledger(app, user_id):
    with app.app_context():
        return [(r.kind, r.amount, r.key) for r in PointsLedger.query.filter_by(user_id=user_id).order_by(PointsLedger.id)]


def test_lesson_pays_once_only_after_really_opening_it(app):
    ids, c, lesson_id, _ = _world(app)
    ali = c["ali"]
    # completing without opening the lesson: no points (a script cannot farm by calling /complete)
    r = ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": True})
    assert r.status_code == 200 and r.json["points"] == 0
    ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": False})
    # opening then completing at once: still nothing (45 s minimum on the server clock)
    assert ali.get(f"/api/lessons/{lesson_id}").status_code == 200
    assert ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": True}).json["points"] == 0
    ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": False})
    # reloading the page does not reset the timer nor give points
    for _ in range(3):
        ali.get(f"/api/lessons/{lesson_id}")
    _age_mark(app, ids["ali"], f"open:lesson:{lesson_id}", 60)
    assert ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": True}).json["points"] == 10 + 5 + 50
    # undo / redo does not pay twice
    ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": False})
    assert ali.post(f"/api/lessons/{lesson_id}/complete", json={"done": True}).json["points"] == 0
    kinds = [k for k, _, _ in _ledger(app, ids["ali"])]
    assert kinds.count("lesson") == 1 and kinds.count("study_day") == 1
    me = ali.get("/api/points/me").json
    assert me["eligible"] and me["balance"] >= 15
    assert any(b["id"] == "first_lesson" and b["earned"] for b in me["badges"])   # first lesson badge (+50)
    assert me["balance"] == 10 + 5 + 50


def test_quiz_first_answer_only_and_staff_get_nothing(app):
    ids, c, _, qs = _world(app)
    answers = [{"question_id": q, "chosen": [0]} for q in qs]
    r = c["ali"].post("/api/quiz/submit", json={"answers": answers, "mode": "practice"})
    # 6 right first answers x2 + QCM passed 10 + study day 5 + badge first_quiz 50: all shown to the student
    assert r.json["points"] == 6 * 2 + 10 + 5 + 50
    # same questions again: answers already seen, no more per-question points
    r = c["ali"].post("/api/quiz/submit", json={"answers": answers, "mode": "practice"})
    assert r.json["points"] == 10                       # only another "QCM réussi" (max 3 a day)
    for _ in range(3):
        c["ali"].post("/api/quiz/submit", json={"answers": answers, "mode": "practice"})
    kinds = [k for k, _, _ in _ledger(app, ids["ali"])]
    assert kinds.count("quiz_pass") == 3 and kinds.count("quiz_question") == 6
    # a wrong first answer never pays later for that question
    c["sara"].post("/api/quiz/submit", json={"answers": [{"question_id": qs[0], "chosen": [1]}]})
    c["sara"].post("/api/quiz/submit", json={"answers": [{"question_id": qs[0], "chosen": [0]}]})
    assert "quiz_question" not in [k for k, _, _ in _ledger(app, ids["sara"])]
    # teachers test content, they don't compete
    c["prof"].post("/api/quiz/submit", json={"answers": answers})
    assert _ledger(app, ids["prof"]) == []
    assert c["prof"].get("/api/points/me").json["eligible"] is False


def test_daily_cap_and_per_kind_cap(app):
    ids, _, _, _ = _world(app)
    with app.app_context():
        u = db.session.get(User, ids["ali"])
        got = [points.award(u, "flashcard", f"fc:{i}", _badges=False) for i in range(30)]
        assert sum(r is not None for r in got) == 20          # 20 flashcards a day
        for i in range(60):
            points.award(u, "assignment", f"a:{i}", amount=15, _badges=False)
            points.award(u, "video", f"v:{i}", _badges=False)
            points.award(u, "exercise", f"e:{i}", _badges=False)
            points.award(u, "lesson", f"l:{i}", _badges=False)
        db.session.commit()
        today, _ = points._earned_today(u.id)
        assert today == points.DAILY_CAP
        assert points.award(u, "live_class", "live:x") is None    # cap reached
        assert points.award(u, "flashcard", "fc:0") is None    # same key never pays twice


def test_leaderboard_hide_and_class_scope(app):
    ids, c, _, qs = _world(app)
    answers = [{"question_id": q, "chosen": [0]} for q in qs]
    c["ali"].post("/api/quiz/submit", json={"answers": answers})
    c["sara"].post("/api/quiz/submit", json={"answers": answers[:2]})
    rows = c["sara"].get("/api/points/leaderboard?period=week").json["rows"]
    assert [r["username"] for r in rows] == ["ali", "sara"] and rows[1]["me"]
    # ali hides himself: others no longer see him, he still sees his own rank
    assert c["ali"].post("/api/points/settings", json={"leaderboard_hidden": True}).json["hidden"] is True
    assert [r["username"] for r in c["sara"].get("/api/points/leaderboard").json["rows"]] == ["sara"]
    assert "ali" in [r["username"] for r in c["ali"].get("/api/points/leaderboard").json["rows"]]
    assert c["ali"].get("/api/points/leaderboard?period=bogus").json["period"] == "week"
    # class ranking only for members; a teacher of the class sees everyone (hidden included)
    cls = c["prof"].post("/api/classes", json={"name": "2BAC 1"}).json["classroom"]
    cid, code = cls["id"], cls["code"]
    c["ali"].post("/api/classes/join", json={"code": code})
    assert c["sara"].get(f"/api/points/leaderboard?class_id={cid}").status_code == 404
    rows = c["prof"].get(f"/api/points/leaderboard?class_id={cid}").json["rows"]
    assert [r["username"] for r in rows] == ["ali"] and rows[0]["hidden"]


def test_rewards_shop_and_profile_lock(app):
    ids, c, _, _ = _world(app)
    ali = c["ali"]
    # premium frame refused before buying
    assert ali.patch("/api/profile/customization", json={"frame": "gold"}).status_code == 400
    assert ali.post("/api/points/rewards", json={"kind": "frame", "item": "gold"}).status_code == 400   # no points
    with app.app_context():
        u = db.session.get(User, ids["ali"])
        for i in range(30):
            points.award(u, "video", f"v:{i}", amount=10, _badges=False)
        db.session.add(PointsLedger(user_id=u.id, amount=500, kind="admin", key="admin:test", ref="test"))
        db.session.commit()
    bal = ali.get("/api/points/rewards").json["balance"]
    r = ali.post("/api/points/rewards", json={"kind": "frame", "item": "gold"})
    assert r.status_code == 200 and r.json["balance"] == bal - 250
    assert ali.post("/api/points/rewards", json={"kind": "frame", "item": "gold"}).status_code == 400   # once
    assert ali.post("/api/points/rewards", json={"kind": "frame", "item": "nope"}).status_code == 400
    assert ali.patch("/api/profile/customization", json={"frame": "gold"}).status_code == 200
    cat = ali.get("/api/profile/catalog").json
    assert next(f for f in cat["frames"] if f["id"] == "gold")["owned"] is True
    assert next(f for f in cat["frames"] if f["id"] == "neuron")["owned"] is False
    assert ali.patch("/api/profile/customization", json={"decoration": "crown"}).status_code == 400
    # staff: everything open, nothing to buy
    assert c["prof"].patch("/api/profile/customization", json={"frame": "neuron", "decoration": "crown"}).status_code == 200
    assert c["prof"].post("/api/points/rewards", json={"kind": "frame", "item": "gold"}).status_code == 400
    # earned total (levels, rankings) is not reduced by spending
    me = ali.get("/api/points/me").json
    assert me["earned"] == me["balance"] + 250


def test_admin_adjust_is_permissioned_audited_and_bounded(app):
    ids, c, _, _ = _world(app)
    url = "/api/admin/points/adjust"
    assert c["prof"].post(url, json={"user_id": ids["ali"], "amount": 100, "reason": "bravo"}).status_code == 403
    assert c["ali"].post(url, json={"user_id": ids["ali"], "amount": 100, "reason": "moi moi"}).status_code == 403
    assert c["ali"].post("/api/points/settings", json={"balance": 99999}).status_code == 200   # ignored field
    assert c["ali"].get("/api/points/me").json["balance"] == 0
    a = c["admin1"]
    assert a.post(url, json={"user_id": ids["ali"], "amount": 100}).status_code == 400            # reason
    assert a.post(url, json={"user_id": ids["ali"], "amount": 99999, "reason": "trop"}).status_code == 400
    assert a.post(url, json={"user_id": ids["ali"], "amount": "x", "reason": "texte"}).status_code == 400
    r = a.post(url, json={"user_id": ids["ali"], "amount": 120, "reason": "Concours de dessin SVT"})
    assert r.status_code == 200 and r.json["balance"] == 120
    with app.app_context():
        assert points._earned_today(ids["ali"])[0] == 0      # an admin gift does not eat the daily cap
    a.post(url, json={"user_id": ids["ali"], "amount": -20, "reason": "Points retirés : triche"})
    lst = a.get("/api/admin/points?q=ali").json
    assert lst["users"][0]["balance"] == 100 and len(lst["adjustments"]) == 2
    assert c["prof"].get("/api/admin/points").status_code == 403
    hist = c["ali"].get("/api/points/me").json["history"]
    assert hist[0]["label"].startswith("Ajustement") and hist[0]["ref"] == "Points retirés : triche"
    notes = c["ali"].get("/api/notifications").json
    assert any("points" in (n.get("title") or "") for n in notes.get("notifications", notes.get("items", [])))


def test_badges_and_levels(app):
    ids, c, _, qs = _world(app, n_questions=20)
    assert points.level_of(0)["level"] == 1 and points.level_of(100)["level"] == 2 and points.level_of(299)["level"] == 2
    assert points.level_of(300)["level"] == 3
    answers = [{"question_id": q, "chosen": [0]} for q in qs]
    c["ali"].post("/api/quiz/submit", json={"answers": answers})
    with app.app_context():
        have = {b.badge for b in UserBadge.query.filter_by(user_id=ids["ali"])}
    assert {"first_quiz", "chemistry_master"} <= have
    prof = c["sara"].get("/api/profile/me").json["profile"]
    assert prof["points"]["earned"] == 0
    pub = c["sara"].get("/api/u/ali").json if c["sara"].get("/api/u/ali").status_code == 200 else None
    if pub is not None:
        assert any(b["id"] == "first_quiz" for b in pub["profile"]["points"]["badges"])


def test_live_class_points_need_ten_minutes(app, monkeypatch):
    ids, _, _, _ = _world(app)
    from backend.api import live_class
    from backend.models import LiveSession

    class S:  # minimal stand-in: _live_points only reads id/title and _minutes()
        id, title = 77, "Immunologie en direct"
    monkeypatch.setattr(live_class, "_minutes", lambda s: {ids["ali"]: {"minutes": 12.0}, ids["sara"]: {"minutes": 4.0},
                                                           ids["prof"]: {"minutes": 40.0}})
    with app.app_context():
        live_class._live_points(S())
        live_class._live_points(S())                    # ending twice never pays twice
        db.session.commit()
    assert [k for k, _, _ in _ledger(app, ids["ali"])].count("live_class") == 1
    assert "live_class" not in [k for k, _, _ in _ledger(app, ids["sara"])]
    assert _ledger(app, ids["prof"]) == []
    assert LiveSession is not None
