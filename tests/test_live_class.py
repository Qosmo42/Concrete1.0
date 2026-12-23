from datetime import datetime, timedelta, timezone

from backend.extensions import db
from backend.models import Board, CallParticipant, LiveSession, Notification
from conftest import login_as, make_user


def _setup(app):
    ids = {n: make_user(app, n, r) for n, r in
           [("prof", "professor"), ("ali", "student"), ("sara", "student"), ("omar", "student")]}
    c = {n: login_as(app, n) for n in ids}
    cls = c["prof"].post("/api/classes", json={"name": "2BAC SVT 1"}).json["classroom"]
    for n in ("ali", "sara"):
        assert c[n].post("/api/classes/join", json={"code": cls["code"]}).status_code in (200, 201)
    return ids, c, cls


def test_start_now_waiting_room_and_call_gate(app):
    ids, c, cls = _setup(app)
    # students cannot create sessions; outsiders do not see them
    assert c["ali"].post(f"/api/classes/{cls['id']}/live-sessions", json={"title": "x"}).status_code == 403
    r = c["prof"].post(f"/api/classes/{cls['id']}/live-sessions", json={"title": "La mitose", "start_now": True})
    assert r.status_code == 201
    s = r.json["session"]
    assert s["status"] == "live" and s["board_id"] and s["settings"]["waiting_room"]
    assert c["omar"].get(f"/api/live-sessions/{s['id']}").status_code == 404
    assert c["prof"].post(f"/api/classes/{cls['id']}/live-sessions", json={"start_now": True}).status_code == 400   # one at a time
    with app.app_context():
        assert Notification.query.filter_by(user_id=ids["ali"], kind="live").count() == 1
        b = db.session.get(Board, s["board_id"])
        assert b.class_id == cls["id"] and b.room_id == cls["room_id"]
    room = cls["room_id"]
    # the teacher opens the call; a student who was not admitted is refused by the CALL itself
    j = c["prof"].post(f"/api/calls/rooms/{room}/join", json={"kind": "video"}).json
    assert j["live"]["id"] == s["id"] and j["live"]["role"] == "teacher"
    r = c["ali"].post(f"/api/calls/rooms/{room}/join", json={})
    assert r.status_code == 403 and r.json["live_waiting"]
    # waiting room
    assert c["ali"].post(f"/api/live-sessions/{s['id']}/request").json["status"] == "waiting"
    assert c["sara"].post(f"/api/live-sessions/{s['id']}/request").json["status"] == "waiting"
    st = c["prof"].get(f"/api/live-sessions/{s['id']}").json["session"]
    assert st["waiting"] == 2
    seen = c["ali"].get(f"/api/live-sessions/{s['id']}").json["session"]
    assert seen["waiting"] is None and all(p["status"] in ("admitted", "teacher") for p in seen["people"])
    assert c["ali"].post(f"/api/live-sessions/{s['id']}/admit", json={"all": True}).status_code == 403
    c["prof"].post(f"/api/live-sessions/{s['id']}/admit", json={"user_ids": [ids["ali"]]})
    c["prof"].post(f"/api/live-sessions/{s['id']}/admit", json={"user_ids": [ids["sara"]], "refuse": True})
    j2 = c["ali"].post(f"/api/calls/rooms/{room}/join", json={})
    assert j2.status_code == 200 and j2.json["live"]["role"] == "student" and j2.json["call"]["id"] == j["call"]["id"]
    assert c["sara"].post(f"/api/calls/rooms/{room}/join", json={}).status_code == 403
    with app.app_context():
        assert db.session.get(LiveSession, s["id"]).call_id == j["call"]["id"]


def test_hands_chat_mute_remove_and_end(app):
    ids, c, cls = _setup(app)
    s = c["prof"].post(f"/api/classes/{cls['id']}/live-sessions", json={"title": "Génétique", "start_now": True}).json["session"]
    sid, room = s["id"], cls["room_id"]
    j = c["prof"].post(f"/api/calls/rooms/{room}/join", json={}).json
    c["ali"].post(f"/api/live-sessions/{sid}/request")
    # a student cannot raise a hand or chat before being admitted
    assert c["ali"].post(f"/api/live-sessions/{sid}/hand", json={"up": True}).status_code == 403
    assert c["ali"].post(f"/api/live-sessions/{sid}/messages", json={"body": "hi"}).status_code == 403
    c["prof"].post(f"/api/live-sessions/{sid}/admit", json={"all": True})
    a = c["ali"].post(f"/api/calls/rooms/{room}/join", json={}).json
    st = c["ali"].post(f"/api/live-sessions/{sid}/hand", json={"up": True}).json["session"]
    assert st["me"]["hand"] and st["hands"] == 1
    st = c["ali"].post(f"/api/live-sessions/{sid}/messages", json={"body": "Pourquoi 2n ?", "question": True}).json["session"]
    msg = st["messages"][-1]
    assert msg["question"] and msg["name"] == "Ali"
    assert c["ali"].patch(f"/api/live-sessions/{sid}/messages/{msg['id']}", json={"answered": True}).status_code == 403
    c["prof"].patch(f"/api/live-sessions/{sid}/messages/{msg['id']}", json={"answered": True})
    c["prof"].post(f"/api/live-sessions/{sid}/hand", json={"all": True})
    st = c["ali"].get(f"/api/live-sessions/{sid}").json["session"]
    assert st["messages"][-1]["answered"] and not st["me"]["hand"]
    # chat closed by the teacher
    c["prof"].patch(f"/api/live-sessions/{sid}", json={"settings": {"chat": False}})
    assert c["ali"].post(f"/api/live-sessions/{sid}/messages", json={"body": "x"}).status_code == 403
    # mute all: a server-made "control" signal reaches the student's call stream
    assert c["prof"].post(f"/api/live-sessions/{sid}/mute", json={"all": True}).json["muted"] == 1
    body = c["ali"].get(f"/api/calls/{a['call']['id']}/stream?seconds=0&after={a['cursor']}").get_data(as_text=True)
    assert '"kind": "control"' in body and '"action": "mute"' in body
    # clients cannot forge a control signal
    assert c["ali"].post(f"/api/calls/{a['call']['id']}/signal", json={"to": ids["prof"], "kind": "control", "payload": {}}).status_code == 400
    # removal is enforced: out of the call, cannot come back
    c["prof"].post(f"/api/live-sessions/{sid}/remove", json={"user_id": ids["ali"]})
    with app.app_context():
        assert CallParticipant.query.filter_by(call_id=j["call"]["id"], user_id=ids["ali"], left_at=None).count() == 0
    with app.app_context():                     # the open call stream delivers it before "ended"
        from backend.models import CallSignal
        assert CallSignal.query.filter_by(to_id=ids["ali"], kind="control").filter(CallSignal.payload.contains("kick")).count() == 1
    assert c["ali"].post(f"/api/calls/rooms/{room}/join", json={}).status_code == 403
    assert c["ali"].post(f"/api/live-sessions/{sid}/request").status_code == 403
    # end for everybody
    st = c["prof"].post(f"/api/live-sessions/{sid}/end").json["session"]
    assert st["status"] == "ended"
    # after the session the class call is an ordinary call again
    assert c["sara"].post(f"/api/calls/rooms/{room}/join", json={}).status_code == 200


def test_schedule_reminder_report_and_csv(app):
    from backend.services import scheduler
    ids, c, cls = _setup(app)
    when = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
    s = c["prof"].post(f"/api/classes/{cls['id']}/live-sessions", json={"title": "Immunologie", "scheduled_at": when}).json["session"]
    assert s["status"] == "scheduled"
    assert c["ali"].post(f"/api/live-sessions/{s['id']}/request").status_code == 400      # not started
    with app.app_context():
        assert scheduler.run_due()["live_class"] == 1
        assert scheduler.run_due()["live_class"] == 0                                    # once
        assert Notification.query.filter_by(user_id=ids["sara"], kind="live").count() >= 1
    lst = c["sara"].get(f"/api/classes/{cls['id']}/live-sessions").json["sessions"]
    assert lst[0]["id"] == s["id"]
    c["prof"].post(f"/api/live-sessions/{s['id']}/start")
    c["prof"].patch(f"/api/live-sessions/{s['id']}", json={"settings": {"waiting_room": False}})
    room = cls["room_id"]
    c["prof"].post(f"/api/calls/rooms/{room}/join", json={})
    assert c["ali"].post(f"/api/calls/rooms/{room}/join", json={}).status_code == 200     # no waiting room
    rep = c["prof"].get(f"/api/live-sessions/{s['id']}/report").json
    statuses = {r["name"]: r["status"] for r in rep["rows"]}
    assert statuses == {"Ali": "présent", "Sara": "absent"} and rep["summary"]["present"] == 1
    assert c["ali"].get(f"/api/live-sessions/{s['id']}/report").status_code == 403
    csv = c["prof"].get(f"/api/live-sessions/{s['id']}/report?format=csv")
    assert csv.mimetype == "text/csv" and "Ali;présent" in csv.get_data(as_text=True)
    # cancelling only works for a scheduled one
    assert c["prof"].post(f"/api/live-sessions/{s['id']}/cancel").status_code == 400
