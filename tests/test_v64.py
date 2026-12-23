"""v6.4: chat reactions and typing, 'bye' when leaving a call, teacher attendance and most-missed questions."""
import json

from backend.extensions import db
from backend.models import MessageReaction, RoomEvent
from conftest import H, login_as, make_user
from test_classes import _setup


def test_reactions_toggle_and_privacy(app):
    ids = {n: make_user(app, n, r, class_name="2BAC SVT 1", school="L") for n, r in
           [("ali", "student"), ("sara", "student"), ("omar", "student")]}
    make_user(app, "out", "student", class_name="2BAC SVT 9", school="Z")
    c = {n: login_as(app, n) for n in list(ids) + ["out"]}
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}, headers=H).json["room"]
    m = c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "Salam"}, headers=H).json["message"]
    assert m["reactions"] == []
    r = c["sara"].post(f"/api/messages/{m['id']}/react", json={"emoji": "👍"}, headers=H).json["message"]
    assert r["reactions"] == [{"emoji": "👍", "user_ids": [ids["sara"]]}]
    r = c["sara"].post(f"/api/messages/{m['id']}/react", json={"emoji": "❤️"}, headers=H).json["message"]
    assert r["reactions"] == [{"emoji": "❤️", "user_ids": [ids["sara"]]}]          # one reaction per person
    r = c["sara"].post(f"/api/messages/{m['id']}/react", json={"emoji": "❤️"}, headers=H).json["message"]
    assert r["reactions"] == []                                                       # same emoji again removes it
    assert c["sara"].post(f"/api/messages/{m['id']}/react", json={"emoji": "💩"}, headers=H).status_code == 400
    assert c["out"].post(f"/api/messages/{m['id']}/react", json={"emoji": "👍"}, headers=H).status_code == 404
    assert c["sara"].post(f"/api/messages/{m['id']}/react", json={"emoji": "👍"}, headers={"X-SVT-Request": None}).status_code == 403   # CSRF header
    # typing: members only, throttled
    assert c["out"].post(f"/api/messages/rooms/{room['id']}/typing", headers=H).status_code == 404
    for _ in range(3):
        assert c["ali"].post(f"/api/messages/rooms/{room['id']}/typing", headers=H).status_code == 200
    with app.app_context():
        assert RoomEvent.query.filter_by(kind="typing").count() == 1
        assert RoomEvent.query.filter_by(kind="react").count() == 3
        assert MessageReaction.query.count() == 0


def test_leave_sends_bye_and_attendance_and_missed(app):
    ids, c, chapter_id = _setup(app)
    cls = c["prof"].post("/api/classes", json={"name": "C"}, headers=H).json["classroom"]
    for n in ("ali", "sara"):
        c[n].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    detail = c["prof"].get(f"/api/classes/{cls['id']}").json["classroom"]
    room_id = detail["room_id"]
    j1 = c["ali"].post(f"/api/calls/rooms/{room_id}/join", headers=H).json
    j2 = c["prof"].post(f"/api/calls/rooms/{room_id}/join", headers=H).json
    call_id = j2["call"]["id"]
    c["ali"].post(f"/api/calls/{call_id}/leave", headers=H)
    body = c["prof"].get(f"/api/calls/{call_id}/stream?after={j2['cursor']}&seconds=1").get_data(as_text=True)
    events = [json.loads(l[6:]) for l in body.splitlines() if l.startswith("data: ")]
    assert any(e["type"] == "signal" and e["kind"] == "bye" and e["from"] == ids["ali"] for e in events)
    assert j1["cursor"] >= 0
    att = c["prof"].get(f"/api/classes/{cls['id']}/attendance").json
    assert [s["name"] for s in att["students"]] == ["Ali", "Sara"]
    assert str(ids["ali"]) in att["calls"][-1]["minutes"] and str(ids["sara"]) not in att["calls"][-1]["minutes"]
    assert c["ali"].get(f"/api/classes/{cls['id']}/attendance").status_code == 403
    c["prof"].post(f"/api/calls/{call_id}/leave", headers=H)

    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", headers=H,
                       json={"kind": "qcm", "title": "QCM", "chapter_id": chapter_id, "count": 3}).json["assignment"]
    for n, right in (("ali", 1), ("sara", 2)):
        paper = c[n].post(f"/api/assignments/{a['id']}/start", headers=H).json["assignment"]["paper"]
        ans = [{"question_id": q["id"], "chosen": [0] if i < right else [1]} for i, q in enumerate(paper)]
        c[n].post(f"/api/assignments/{a['id']}/submit", json={"answers": ans}, headers=H)
    missed = c["prof"].get(f"/api/classes/{cls['id']}/missed").json["questions"]
    assert missed[0]["percent_wrong"] == 100 and missed[0]["answers"] == 2
    assert missed[0]["answer"] == [0] and "prompt" in missed[0]
    assert c["sara"].get(f"/api/classes/{cls['id']}/missed").status_code == 403
