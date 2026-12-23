import io
import json
import os

from backend.extensions import db
from backend.models import RoomEvent, RoomMessage
from conftest import H, login_as, make_user

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 64


def _people(app):
    ids = {
        "prof": make_user(app, "prof", "professor"),
        "ali": make_user(app, "ali", "student", class_name="2BAC SVT 1", school="Lycée A"),
        "sara": make_user(app, "sara", "student", class_name="2bac svt 1", school="Lycée A"),
        "omar": make_user(app, "omar", "student", class_name="2BAC SVT 3", school="Lycée A"),
    }
    return ids, {n: login_as(app, n) for n in ids}


def test_contacts_follow_class_rules(app):
    ids, c = _people(app)
    names = {u["username"] for u in c["ali"].get("/api/messages/contacts").json["contacts"]}
    assert {"prof", "sara"} <= names and "omar" not in names
    assert c["ali"].post("/api/messages/rooms", json={"user_id": ids["omar"]}, headers=H).status_code == 403
    # a professor can reach any student
    assert c["prof"].post("/api/messages/rooms", json={"user_id": ids["omar"]}, headers=H).status_code == 200


def test_direct_chat_send_edit_delete_and_privacy(app):
    ids, c = _people(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}, headers=H).json["room"]
    again = c["sara"].post("/api/messages/rooms", json={"user_id": ids["ali"]}, headers=H).json["room"]
    assert room["id"] == again["id"]                       # one direct room per pair

    m = c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "Salam"}, headers=H).json["message"]
    assert c["sara"].get("/api/messages/unread").json["unread"] == 1
    assert c["sara"].get(f"/api/messages/rooms/{room['id']}/messages").json["messages"][0]["body"] == "Salam"

    # outsiders (even admins) cannot read it; CSRF header required for writes
    admin = login_as(app, "admin", "correct-horse-battery")
    assert admin.get(f"/api/messages/rooms/{room['id']}/messages").status_code == 404
    assert c["omar"].get(f"/api/messages/rooms/{room['id']}").status_code == 404
    assert c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "x"}, headers={"X-SVT-Request": None}).status_code == 403

    # only the author edits; the other side cannot edit or delete it
    assert c["sara"].patch(f"/api/messages/{m['id']}", json={"body": "hack"}, headers=H).status_code == 403
    assert c["sara"].delete(f"/api/messages/{m['id']}", headers=H).status_code == 403
    edited = c["ali"].patch(f"/api/messages/{m['id']}", json={"body": "Salam 3likom"}, headers=H).json["message"]
    assert edited["body"] == "Salam 3likom" and edited["edited_at"]
    gone = c["ali"].delete(f"/api/messages/{m['id']}", headers=H).json["message"]
    assert gone["deleted"] and gone["body"] == ""
    with app.app_context():
        assert db.session.get(RoomMessage, m["id"]) is not None        # soft delete keeps the row
        kinds = [e.kind for e in RoomEvent.query.order_by(RoomEvent.id)]
    assert kinds[-3:] == ["message", "edit", "delete"]


def test_attachments_are_sniffed_and_private(app):
    ids, c = _people(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["prof"]}, headers=H).json["room"]
    url = f"/api/messages/rooms/{room['id']}/messages"
    img = c["ali"].post(url, data={"file": (io.BytesIO(PNG), "photo.png"), "body": "voilà"}, headers=H,
                        content_type="multipart/form-data").json["message"]
    assert img["kind"] == "image" and img["file_url"]
    voice = c["ali"].post(url, data={"file": (io.BytesIO(WEBM), "vocal.webm", "audio/webm"), "duration": "3.2"},
                          headers=H, content_type="multipart/form-data").json["message"]
    assert voice["kind"] == "audio" and voice["duration"] == 3.2
    bad = c["ali"].post(url, data={"file": (io.BytesIO(b"<svg onload=alert(1)>"), "x.svg")}, headers=H,
                        content_type="multipart/form-data")
    assert bad.status_code == 400

    r = c["prof"].get(img["file_url"])
    assert r.status_code == 200 and r.headers["X-Content-Type-Options"] == "nosniff" and r.mimetype == "image/png"
    assert c["sara"].get(img["file_url"]).status_code == 404

    c["ali"].delete(f"/api/messages/{img['id']}", headers=H)
    assert c["prof"].get(img["file_url"]).status_code == 404
    folder = os.path.join(app.config["UPLOAD_DIR"], "messages", str(room["id"]))
    assert len(os.listdir(folder)) == 1                   # only the voice note is left on disk


def test_groups_membership_and_moderation(app):
    ids, c = _people(app)
    bad = c["ali"].post("/api/messages/rooms", json={"kind": "group", "title": "Révisions",
                                                      "member_ids": [ids["sara"], ids["omar"]]}, headers=H)
    assert bad.status_code == 403                         # omar is not in ali's class
    room = c["ali"].post("/api/messages/rooms", json={"kind": "group", "title": "Révisions",
                                                       "member_ids": [ids["sara"], ids["prof"]]}, headers=H).json["room"]
    assert room["is_admin"] and len(room["members"]) == 3
    m = c["sara"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "hi"}, headers=H).json["message"]
    # group admin may moderate; a plain member may not rename
    assert c["sara"].patch(f"/api/messages/rooms/{room['id']}", json={"title": "x"}, headers=H).status_code == 403
    assert c["ali"].delete(f"/api/messages/{m['id']}", headers=H).json["message"]["deleted"]
    # leaving: the creator leaves, someone else becomes admin
    assert c["ali"].delete(f"/api/messages/rooms/{room['id']}/members/{ids['ali']}", headers=H).status_code == 200
    assert c["ali"].get(f"/api/messages/rooms/{room['id']}").status_code == 404
    detail = c["sara"].get(f"/api/messages/rooms/{room['id']}").json["room"]
    assert any(mb["is_admin"] for mb in detail["members"])


def test_stream_delivers_new_messages(app):
    ids, c = _people(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}, headers=H).json["room"]
    cursor = c["sara"].get("/api/messages/rooms").json["cursor"]
    c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "live"}, headers=H)
    r = c["sara"].get(f"/api/messages/stream?after={cursor}&seconds=1")
    events = [json.loads(line[6:]) for line in r.get_data(as_text=True).splitlines() if line.startswith("data: ")]
    assert any(e["type"] == "message" and e["message"]["body"] == "live" for e in events)
    # omar's stream never sees that room
    r = c["omar"].get(f"/api/messages/stream?after={cursor}&seconds=1")
    assert "live" not in r.get_data(as_text=True)
