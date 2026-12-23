import io
import json

from backend.extensions import db
from backend.models import Question, QuizAttempt
from conftest import H, login_as, make_user

PDF = b"%PDF-1.4\n" + b"0" * 64


def _setup(app):
    ids = {n: make_user(app, n, r) for n, r in
           [("prof", "professor"), ("ali", "student"), ("sara", "student"), ("omar", "student")]}
    c = {n: login_as(app, n) for n in ids}
    with app.app_context():
        from backend.models import Chapter, Unit
        u = Unit(slug="u", title="U", domain="biologie", position=1)
        db.session.add(u); db.session.flush()
        ch = Chapter(slug="c", title="Chapitre test", unit_id=u.id, domain="biologie", published=True)
        db.session.add(ch); db.session.flush()
        for i in range(6):
            db.session.add(Question(chapter_id=ch.id, prompt=f"Q{i}", choices_json='["a","b"]', answer_json="[0]",
                                    published=True))
        db.session.commit()
        chapter_id = ch.id
    return ids, c, chapter_id


def test_class_lifecycle_join_code_and_privacy(app):
    ids, c, _ = _setup(app)
    assert c["ali"].post("/api/classes", json={"name": "X"}, headers=H).status_code == 403   # students can't create
    cls = c["prof"].post("/api/classes", json={"name": "2BAC SVT 1"}, headers=H).json["classroom"]
    assert len(cls["code"]) == 6 and cls["my_role"] == "teacher"
    assert c["ali"].post("/api/classes/join", json={"code": "WRONG1"}, headers=H).status_code == 404
    joined = c["ali"].post("/api/classes/join", json={"code": cls["code"].lower()}, headers=H).json["classroom"]
    assert joined["my_role"] == "student" and "code" not in joined                       # code hidden from students
    c["sara"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    # outsiders see nothing
    assert c["omar"].get(f"/api/classes/{cls['id']}").status_code == 404
    # classmates can now message each other (even with no class_name in their profile)
    names = {u["username"] for u in c["ali"].get("/api/messages/contacts").json["contacts"]}
    assert "sara" in names and "omar" not in names
    # the class chat contains everybody
    room = c["sara"].get(f"/api/messages/rooms/{cls['room_id']}").json["room"]
    assert len(room["members"]) == 3
    # teacher closes enrolment; student leaves and loses access to the chat
    c["prof"].patch(f"/api/classes/{cls['id']}", json={"join_open": False}, headers=H)
    assert c["omar"].post("/api/classes/join", json={"code": cls["code"]}, headers=H).status_code == 404
    assert c["sara"].delete(f"/api/classes/{cls['id']}/members/{ids['sara']}", headers=H).status_code == 200
    assert c["sara"].get(f"/api/messages/rooms/{cls['room_id']}").status_code == 404


def test_resources_are_shared_with_members_only(app):
    ids, c, _ = _setup(app)
    cls = c["prof"].post("/api/classes", json={"name": "C"}, headers=H).json["classroom"]
    c["ali"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    assert c["ali"].post(f"/api/classes/{cls['id']}/posts", data={"title": "x"}, headers=H).status_code == 403
    post = c["prof"].post(f"/api/classes/{cls['id']}/posts", headers=H, content_type="multipart/form-data",
                          data={"kind": "resource", "title": "Cours méiose", "file": (io.BytesIO(PDF), "meiose.pdf")}).json["post"]
    assert c["ali"].get(post["file_url"]).status_code == 200
    assert c["omar"].get(post["file_url"]).status_code == 404
    # the class chat got a notice, so students are alerted live
    msgs = c["ali"].get(f"/api/messages/rooms/{cls['room_id']}/messages").json["messages"]
    assert "Cours méiose" in msgs[-1]["body"]


def test_timed_exam_graded_on_20_and_tracked(app):
    ids, c, chapter_id = _setup(app)
    cls = c["prof"].post("/api/classes", json={"name": "C"}, headers=H).json["classroom"]
    for n in ("ali", "sara"):
        c[n].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", headers=H,
                       json={"kind": "exam", "title": "Examen blanc", "chapter_id": chapter_id, "count": 4,
                             "time_limit_min": 20}).json["assignment"]
    assert a["questions"] == 4 and a["time_limit_min"] == 20
    # the paper is hidden until the student starts; answers hidden until submitted
    assert "paper" not in c["ali"].get(f"/api/assignments/{a['id']}").json["assignment"]
    started = c["ali"].post(f"/api/assignments/{a['id']}/start", headers=H).json["assignment"]
    assert started["ends_at"] and all("answer" not in q for q in started["paper"])
    answers = [{"question_id": q["id"], "chosen": [0] if i < 3 else [1]} for i, q in enumerate(started["paper"])]
    done = c["ali"].post(f"/api/assignments/{a['id']}/submit", json={"answers": answers}, headers=H).json["assignment"]
    assert done["mine"]["score"] == 3 and done["mine"]["grade"] == 15.0
    assert c["ali"].post(f"/api/assignments/{a['id']}/submit", json={"answers": answers}, headers=H).status_code == 400
    with app.app_context():
        assert QuizAttempt.query.filter_by(user_id=ids["ali"], mode="exam").count() == 1   # feeds progress
    # teacher sees the roster and the class map; students don't
    detail = c["prof"].get(f"/api/assignments/{a['id']}").json["assignment"]
    roster = {r["student"]: r["submission"] for r in detail["roster"]}
    assert roster["Ali"]["grade"] == 15.0 and roster["Sara"] is None
    prog = c["prof"].get(f"/api/classes/{cls['id']}/progress").json
    ali = next(s for s in prog["students"] if s["student"] == "Ali")
    assert ali["mastery"][str(chapter_id)]["percent"] == 75 and ali["average"] == 15.0
    assert c["ali"].get(f"/api/classes/{cls['id']}/progress").status_code == 403
    # work already started: the assignment can be closed, not deleted
    assert c["prof"].delete(f"/api/assignments/{a['id']}", headers=H).status_code == 400


def test_task_with_file_and_teacher_grade(app):
    ids, c, _ = _setup(app)
    cls = c["prof"].post("/api/classes", json={"name": "C"}, headers=H).json["classroom"]
    c["ali"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    c["sara"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", headers=H,
                       json={"kind": "task", "title": "Schéma du sarcomère", "due_at": "2030-01-01T18:00:00Z"}).json["assignment"]
    mine = c["ali"].get("/api/assignments/mine").json["assignments"]
    assert mine[0]["title"] == "Schéma du sarcomère"
    r = c["ali"].post(f"/api/assignments/{a['id']}/submit", headers=H, content_type="multipart/form-data",
                      data={"text": "Voici mon schéma", "file": (io.BytesIO(PDF), "schema.pdf")})
    sub = r.json["assignment"]["mine"]
    assert sub["status"] == "submitted" and not sub["late"]
    assert c["sara"].get(sub["file_url"]).status_code == 404          # classmates can't see others' work
    assert c["prof"].get(sub["file_url"]).status_code == 200
    g = c["prof"].post(f"/api/submissions/{sub['id']}/grade", json={"grade": "16,5", "feedback": "Bien"}, headers=H)
    assert g.json["submission"]["grade"] == 16.5
    assert c["ali"].post(f"/api/submissions/{sub['id']}/grade", json={"grade": 20}, headers=H).status_code == 403


def test_call_signalling_between_members(app):
    ids, c, _ = _setup(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["prof"]}, headers=H).json["room"]
    assert c["omar"].post(f"/api/calls/rooms/{room['id']}/join", headers=H).status_code == 404
    j1 = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", headers=H).json
    assert j1["call"]["participants"] == [] and j1["ice_servers"]
    j2 = c["prof"].post(f"/api/calls/rooms/{room['id']}/join", headers=H).json
    assert [p["user_id"] for p in j2["call"]["participants"]] == [ids["ali"]]
    call_id = j2["call"]["id"]
    assert c["prof"].post(f"/api/calls/{call_id}/signal", headers=H,
                          json={"to": ids["ali"], "kind": "offer", "payload": {"sdp": "v=0"}}).status_code == 200
    body = c["ali"].get(f"/api/calls/{call_id}/stream?after={j1['cursor']}&seconds=1").get_data(as_text=True)
    events = [json.loads(l[6:]) for l in body.splitlines() if l.startswith("data: ")]
    assert any(e["type"] == "signal" and e["kind"] == "offer" and e["from"] == ids["prof"] for e in events)
    assert any(e["type"] == "participants" for e in events)
    c["ali"].post(f"/api/calls/{call_id}/leave", headers=H)
    c["prof"].post(f"/api/calls/{call_id}/leave", headers=H)
    assert c["ali"].get(f"/api/calls/rooms/{room['id']}").json["call"] is None
