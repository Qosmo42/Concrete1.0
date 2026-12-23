import io
from datetime import datetime, timedelta, timezone

from backend.extensions import db
from backend.models import User
from conftest import H, login_as, make_user

PDF = b"%PDF-1.4\n" + b"0" * 64


def _setup(app):
    ids = {"prof": make_user(app, "prof", "professor"),
           "ali": make_user(app, "ali", "student", class_name="2BAC 1", school="L"),
           "sara": make_user(app, "sara", "student", class_name="2BAC 1", school="L"),
           "omar": make_user(app, "omar", "student", class_name="2BAC 9", school="Z")}
    c = {n: login_as(app, n) for n in ids}
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}).json["room"]
    room2 = c["ali"].post("/api/messages/rooms", json={"user_id": ids["prof"]}).json["room"]
    return ids, c, room, room2


def test_prefs_are_personal_and_validated(app):
    ids, c, room, _ = _setup(app)
    r = c["ali"].patch(f"/api/messages/rooms/{room['id']}/prefs",
                       json={"pinned": True, "archived": True, "mute_hours": 8, "wallpaper": "dna",
                             "bubble_color": "#7c3aed", "sound": "chime", "notify": "none"}).json["prefs"]
    assert r["pinned"] and r["archived"] and r["muted"] and r["wallpaper"] == "dna" and r["sound"] == "chime"
    other = c["sara"].get(f"/api/messages/rooms/{room['id']}").json["room"]["prefs"]
    assert not other["pinned"] and not other["muted"] and other["wallpaper"] == "default"
    for bad in ({"wallpaper": "url(x)"}, {"bubble_color": "red"}, {"sound": "../x"}, {"mute_hours": 99999}, {"notify": "x"}):
        assert c["ali"].patch(f"/api/messages/rooms/{room['id']}/prefs", json=bad).status_code == 400
    assert c["omar"].patch(f"/api/messages/rooms/{room['id']}/prefs", json={"pinned": True}).status_code == 404


def test_forward_copies_text_and_file_only_to_my_rooms(app):
    ids, c, room, room2 = _setup(app)
    m = c["sara"].post(f"/api/messages/rooms/{room['id']}/messages", headers=H, content_type="multipart/form-data",
                       data={"body": "cours", "file": (io.BytesIO(PDF), "cours.pdf")}).json["message"]
    fw = c["ali"].post(f"/api/messages/{m['id']}/forward", json={"room_ids": [room2["id"]]})
    assert fw.status_code == 201
    msgs = c["prof"].get(f"/api/messages/rooms/{room2['id']}/messages").json["messages"]
    assert msgs[-1]["forwarded"] and msgs[-1]["body"] == "cours"
    assert c["prof"].get(msgs[-1]["file_url"]).status_code == 200
    # cannot forward into a room I'm not in, nor a message I can't read
    assert c["sara"].post(f"/api/messages/{m['id']}/forward", json={"room_ids": [room2["id"]]}).status_code == 404
    assert c["omar"].post(f"/api/messages/{m['id']}/forward", json={"room_ids": [room2["id"]]}).status_code == 404


def test_search_only_my_conversations(app):
    ids, c, room, room2 = _setup(app)
    c["sara"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "La méiose réductionnelle 100%"})
    assert len(c["ali"].get("/api/messages/search?q=méiose").json["results"]) == 1
    assert c["ali"].get("/api/messages/search?q=100%").json["results"][0]["room_title"]
    assert c["omar"].get("/api/messages/search?q=méiose").json["results"] == []
    assert c["prof"].get(f"/api/messages/search?q=méiose&room_id={room['id']}").json["results"] == []


def test_presence_respects_privacy(app):
    ids, c, room, _ = _setup(app)
    r = c["ali"].get(f"/api/messages/rooms/{room['id']}").json["room"]
    assert r["presence"]["online"] is True                     # sara logged in just now, contacts can see
    c["sara"].put("/api/messages/settings", json={"last_seen_visibility": "nobody"})
    r = c["ali"].get(f"/api/messages/rooms/{room['id']}").json["room"]
    assert r["presence"] == {"online": None, "last_seen": None}
    c["sara"].put("/api/messages/settings", json={"last_seen_visibility": "everyone"})
    with app.app_context():
        u = db.session.get(User, ids["sara"])
        u.last_seen_at = datetime.now(timezone.utc) - timedelta(hours=3)
        db.session.commit()
    r = c["ali"].get(f"/api/messages/rooms/{room['id']}").json["room"]
    assert r["presence"]["online"] is False and r["presence"]["last_seen"]
    assert c["ali"].put("/api/messages/settings", json={"last_seen_visibility": "all"}).status_code == 400
