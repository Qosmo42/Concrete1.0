import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

from backend.extensions import db
from backend.models import CallInvite, Notification, User
from conftest import login_as, make_user


def _setup(app):
    ids = {"ali": make_user(app, "ali", "student", class_name="2BAC 1", school="L"),
           "sara": make_user(app, "sara", "student", class_name="2BAC 1", school="L"),
           "omar": make_user(app, "omar", "student", class_name="2BAC 9", school="Z")}
    c = {n: login_as(app, n) for n in ids}
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}).json["room"]
    return ids, c, room


def test_audio_call_rings_the_other_member_only(app):
    ids, c, room = _setup(app)
    j = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={"kind": "audio"}).json
    assert j["call"]["kind"] == "audio" and [r["user_id"] for r in j["ringing"]] == [ids["sara"]]
    inc = c["sara"].get("/api/calls/incoming").json["calls"]
    assert len(inc) == 1 and inc[0]["caller"]["name"] == "Ali" and inc[0]["kind"] == "audio" and not inc[0]["is_group"]
    assert c["ali"].get("/api/calls/incoming").json["calls"] == []          # the caller is not rung
    assert c["omar"].get("/api/calls/incoming").json["calls"] == []
    assert c["omar"].post(f"/api/calls/{j['call']['id']}/decline").status_code == 404
    # the ring is announced in the live stream
    body = c["sara"].get("/api/messages/stream?seconds=0&after=0.0").get_data(as_text=True)
    assert '"type": "ring"' in body
    # answering = joining: invite accepted, call answered, not ringing any more
    c["sara"].post(f"/api/calls/rooms/{room['id']}/join", json={})
    assert c["sara"].get("/api/calls/incoming").json["calls"] == []
    with app.app_context():
        assert CallInvite.query.filter_by(user_id=ids["sara"]).first().status == "accepted"


def test_decline_tells_the_caller(app):
    ids, c, room = _setup(app)
    j = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={"kind": "video"}).json
    assert c["sara"].post(f"/api/calls/{j['call']['id']}/decline").json["status"] == "declined"
    body = c["ali"].get(f"/api/calls/{j['call']['id']}/stream?seconds=0&after={j['cursor']}").get_data(as_text=True)
    assert '"kind": "decline"' in body and "Sara" in body
    hist = c["sara"].get("/api/calls/history").json["calls"]
    assert hist[0]["status"] == "declined" and hist[0]["direction"] == "incoming" and hist[0]["title"] == "Ali"


def test_unanswered_call_becomes_missed_with_notification(app):
    from backend.services import scheduler
    ids, c, room = _setup(app)
    j = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={"kind": "video"}).json
    with app.app_context():
        inv = CallInvite.query.filter_by(user_id=ids["sara"]).first()
        inv.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
        db.session.commit()
        out = scheduler.run_due()
        assert out["missed_calls"] == 1
        n = Notification.query.filter_by(user_id=ids["sara"], kind="call").all()
        assert len(n) == 1 and n[0].title == "📞 Appel vidéo manqué" and "Ali" in n[0].body
    hs = c["sara"].get("/api/calls/history").json
    assert hs["missed"] == 1 and hs["calls"][0]["status"] == "missed"
    assert c["sara"].get("/api/calls/history?filter=missed").json["calls"][0]["kind"] == "video"
    ha = c["ali"].get("/api/calls/history").json["calls"][0]
    assert ha["direction"] == "outgoing" and ha["status"] == "ongoing"
    c["ali"].post(f"/api/calls/{j['call']['id']}/leave")
    assert c["ali"].get("/api/calls/history").json["calls"][0]["status"] == "no_answer"
    assert c["omar"].get("/api/calls/history").json["calls"] == []


def test_answered_call_has_a_duration(app):
    ids, c, room = _setup(app)
    j = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={}).json
    c["sara"].post(f"/api/calls/rooms/{room['id']}/join", json={})
    c["sara"].post(f"/api/calls/{j['call']['id']}/leave")
    c["ali"].post(f"/api/calls/{j['call']['id']}/leave")
    h = c["ali"].get("/api/calls/history").json["calls"][0]
    assert h["status"] == "answered" and h["duration"] is not None and h["participants"] == 2
    with app.app_context():                     # ending the call did not create a "missed" for anyone
        assert Notification.query.filter(Notification.title.like("%manqué%")).count() == 0


def test_turn_credentials_are_short_lived_and_signed(app):
    app.config.update(TURN_URLS=["turn:turn.example.org:3478"], TURN_SECRET="s3cr3t", TURN_TTL_SECONDS=3600)
    ids, c, room = _setup(app)
    servers = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={}).json["ice_servers"]
    turn = [s for s in servers if s.get("username")][0]
    expiry, uid = turn["username"].split(":")
    assert int(uid) == ids["ali"] and 3500 < int(expiry) - datetime.now(timezone.utc).timestamp() <= 3600
    expected = base64.b64encode(hmac.new(b"s3cr3t", turn["username"].encode(), hashlib.sha1).digest()).decode()
    assert turn["credential"] == expected and "s3cr3t" not in json.dumps(servers)


def test_class_size_rooms_do_not_ring(app):
    ids, c, _ = _setup(app)
    make_user(app, "prof", "professor")
    p = login_as(app, "prof")
    extra = [make_user(app, f"e{i}", "student") for i in range(14)]
    g = p.post("/api/messages/rooms", json={"kind": "group", "title": "Grand groupe", "member_ids": [ids["ali"]] + extra})
    assert g.status_code == 201, g.json
    room = g.json["room"]
    p.post(f"/api/calls/rooms/{room['id']}/join", json={})
    assert c["ali"].get("/api/calls/incoming").json["calls"] == []


def test_board_signal_only_for_the_conversation_board(app):
    ids, c, room = _setup(app)
    j = c["ali"].post(f"/api/calls/rooms/{room['id']}/join", json={"kind": "video"}).json
    c["sara"].post(f"/api/calls/rooms/{room['id']}/join", json={})
    call_id = j["call"]["id"]
    room_board = c["ali"].post("/api/boards", json={"room_id": room["id"], "title": "Schéma"}).json["board"]
    other = c["ali"].post("/api/boards", json={"title": "Perso"}).json["board"]
    assert c["sara"].get(f"/api/boards/room/{room['id']}").json["board"]["id"] == room_board["id"]
    assert c["omar"].get(f"/api/boards/room/{room['id']}").status_code == 404
    # a board outside the conversation cannot be pushed to the call
    r = c["ali"].post(f"/api/calls/{call_id}/signal", json={"to": ids["sara"], "kind": "board", "payload": {"id": other["id"]}})
    assert r.status_code == 404
    r = c["ali"].post(f"/api/calls/{call_id}/signal", json={"to": ids["sara"], "kind": "board", "payload": {"id": room_board["id"]}})
    assert r.status_code == 200
    body = c["sara"].get(f"/api/calls/{call_id}/stream?seconds=0&after=0").get_data(as_text=True)
    assert '"kind": "board"' in body and "Schéma" in body
