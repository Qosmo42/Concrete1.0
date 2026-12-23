import base64
import json
from datetime import datetime, timedelta, timezone

import pytest

from backend.extensions import db
from backend.models import Notification, PushSubscription, User
from backend.services import notify
from conftest import H, login_as, make_user

FCM = "https://fcm.googleapis.com/fcm/send/abc123"


def _away(app, *names):
    """Simulate users with no tab open (pushes and 'while you were away' rows only go to them)."""
    with app.app_context():
        for n in names:
            User.query.filter_by(username=n).first().last_seen_at = datetime.now(timezone.utc) - timedelta(hours=2)
        db.session.commit()


def _rows(app, name, **filters):
    with app.app_context():
        uid = User.query.filter_by(username=name).first().id
        return [r.to_dict() for r in Notification.query.filter_by(user_id=uid, **filters).order_by(Notification.id)]


def _world(app):
    ids = {"prof": make_user(app, "prof", "professor"),
           "ali": make_user(app, "ali", "student", class_name="2BAC 1", school="L"),
           "sara": make_user(app, "sara", "student", class_name="2BAC 1", school="L")}
    c = {n: login_as(app, n) for n in ids}
    return ids, c


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _browser_keys():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    import os
    priv = ec.generate_private_key(ec.SECP256R1())
    pub = priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    auth = os.urandom(16)
    return priv, {"p256dh": _b64(pub), "auth": _b64(auth)}, auth


# --------------------------------------------------------------------------- messages
def test_message_rows_collapse_only_for_away_members_and_respect_mute(app):
    ids, c = _world(app)
    room = c["ali"].post("/api/messages/rooms", json={"user_id": ids["sara"]}).json["room"]
    c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "salut"})
    assert _rows(app, "sara") == []                      # sara has the site open: the live chat shows it
    _away(app, "sara")
    c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "tu es là ?"})
    c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "réponds stp"})
    rows = _rows(app, "sara")
    assert len(rows) == 1 and rows[0]["count"] == 2 and rows[0]["kind"] == "message"
    assert rows[0]["body"] == "réponds stp" and rows[0]["link"] == f"/app/messages/{room['id']}"
    c["sara"].post(f"/api/messages/rooms/{room['id']}/read", json={})
    assert _rows(app, "sara")[0]["read"] is True        # reading the conversation clears the bell
    c["sara"].patch(f"/api/messages/rooms/{room['id']}/prefs", json={"mute_hours": -1})
    _away(app, "sara")
    c["ali"].post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "encore"})
    assert len(_rows(app, "sara")) == 1                  # muted: nothing new


def test_centre_is_private_and_actions_work(app):
    ids, c = _world(app)
    with app.app_context():
        for i in range(3):
            notify.send([ids["ali"]], "system", f"Annonce {i}", "texte", "/app")
        notify.send([ids["sara"]], "system", "Pour Sara", "", "/app")
        db.session.commit()
    lst = c["ali"].get("/api/notifications").json
    assert lst["unread"] == 3 and [n["title"] for n in lst["items"]] == ["Annonce 2", "Annonce 1", "Annonce 0"]
    sara_id = _rows(app, "sara")[0]["id"]
    assert c["ali"].post(f"/api/notifications/{sara_id}/read").status_code == 404      # IDOR
    assert c["ali"].delete(f"/api/notifications/{sara_id}").status_code == 404
    first = lst["items"][0]["id"]
    assert c["ali"].post(f"/api/notifications/{first}/read").json["unread"] == 2
    assert c["ali"].get("/api/notifications?unread=1").json["items"][0]["title"] == "Annonce 1"
    assert c["ali"].post("/api/notifications/read-all", json={}).json["unread"] == 0
    assert c["ali"].delete("/api/notifications").json["deleted"] == 3
    assert _rows(app, "sara")[0]["read"] is False
    assert c["ali"].get("/api/notifications?kind=nope").status_code == 400
    assert c["ali"].post(f"/api/notifications/{first}/read", headers={"X-SVT-Request": None}).status_code == 403


def test_external_links_are_dropped(app):
    ids, _ = _world(app)
    with app.app_context():
        r = notify.send([ids["ali"]], "system", "x", "", "https://evil.example/phish")[0]
        assert r.link == ""


# --------------------------------------------------------------------------- preferences
def test_prefs_validated_and_applied(app):
    ids, c = _world(app)
    p = c["ali"].get("/api/notifications/prefs").json
    assert {k["id"] for k in p["kinds"]} >= {"message", "assignment", "security", "system"}
    r = c["ali"].put("/api/notifications/prefs", json={
        "kinds": {"system": {"inapp": False, "push": False}, "security": {"inapp": False}, "bogus": {"inapp": False}},
        "quiet": {"enabled": True, "start": "25:99", "end": "07:30"}}).json["prefs"]
    assert r["kinds"]["system"] == {"inapp": False, "push": False}
    assert r["kinds"]["security"]["inapp"] is True       # security notices cannot be switched off
    assert "bogus" not in r["kinds"] and r["quiet"] == {"enabled": True, "start": "23:59", "end": "07:30"}
    with app.app_context():
        notify.send([ids["ali"]], "system", "silence", "", "")
        db.session.commit()
    assert _rows(app, "ali") == []
    assert c["ali"].put("/api/notifications/prefs", data="x", content_type="application/json").status_code in (200, 400)


def test_quiet_hours_cross_midnight(app):
    with app.app_context():
        p = {"quiet": {"enabled": True, "start": "22:00", "end": "07:00"}}
        tz = notify._tz()
        at = lambda h: datetime(2026, 12, 6, h, 30, tzinfo=tz)   # noqa: E731
        assert notify.in_quiet_hours(p, at(23)) and notify.in_quiet_hours(p, at(3))
        assert not notify.in_quiet_hours(p, at(12)) and not notify.in_quiet_hours(p, at(21))
        assert not notify.in_quiet_hours({"quiet": {"enabled": False, "start": "00:00", "end": "23:59"}}, at(3))


# --------------------------------------------------------------------------- classes
def test_class_events_notify_the_right_people(app):
    ids, c = _world(app)
    cls = c["prof"].post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    c["ali"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    assert _rows(app, "prof")[0]["kind"] == "class"                       # new student
    c["prof"].post(f"/api/classes/{cls['id']}/posts", json={"title": "Contrôle lundi"}, headers=H)
    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", json={"kind": "task", "title": "Schéma de la synapse"},
                       headers=H).json["assignment"]
    kinds = [(r["kind"], r["link"]) for r in _rows(app, "ali")]
    assert ("class", f"/app/classes/{cls['id']}") in kinds and ("assignment", f"/app/devoirs/{a['id']}") in kinds
    assert _rows(app, "sara") == []                                      # not in the class
    c["ali"].post(f"/api/assignments/{a['id']}/start", headers=H)
    sub_id = c["ali"].post(f"/api/assignments/{a['id']}/submit", data={"text": "ma réponse"}, headers=H,
                           content_type="multipart/form-data").json["assignment"]["mine"]["id"]
    assert any(r["title"].startswith("Copie rendue") for r in _rows(app, "prof"))
    c["prof"].post(f"/api/submissions/{sub_id}/grade", json={"grade": 16.5}, headers=H)
    graded = [r for r in _rows(app, "ali") if r["title"].startswith("✅")]
    assert graded and "16.5/20" in graded[0]["body"]


def test_broadcast_admin_only(app, admin_client):
    ids, c = _world(app)
    assert c["prof"].post("/api/notifications/broadcast", json={"title": "Hello"}).status_code == 403
    assert admin_client.post("/api/notifications/broadcast", json={"title": "Hey", "link": "https://x"}).status_code == 400
    r = admin_client.post("/api/notifications/broadcast", json={"title": "Bac blanc samedi", "audience": "students"})
    assert r.status_code == 200 and r.json["recipients"] == 2
    assert _rows(app, "ali")[0]["kind"] == "system" and _rows(app, "prof") == []


# --------------------------------------------------------------------------- live stream
def test_stream_delivers_notifications(app):
    ids, c = _world(app)
    with app.app_context():
        notify.send([ids["ali"]], "system", "Live !", "", "/app")
        db.session.commit()
    body = c["ali"].get("/api/messages/stream?seconds=0&after=0.0").get_data(as_text=True)
    events = [json.loads(line[6:]) for line in body.splitlines() if line.startswith("data: ")]
    got = [e for e in events if e["type"] == "notification"]
    assert got and got[0]["notification"]["title"] == "Live !" and got[0]["unread"] == 1
    ids_line = [line for line in body.splitlines() if line.startswith("id: ")]
    assert all("." in line for line in ids_line)
    assert "Live" not in c["sara"].get("/api/messages/stream?seconds=0&after=0.0").get_data(as_text=True)


# --------------------------------------------------------------------------- Web Push
def test_push_subscription_rules(app):
    ids, c = _world(app)
    cfg = c["ali"].get("/api/notifications/push/config").json
    assert cfg["enabled"] and len(cfg["public_key"]) > 80
    _, keys, _ = _browser_keys()
    for bad in ("http://fcm.googleapis.com/x", "https://evil.example/x", "https://user:pw@fcm.googleapis.com/x",
                "https://127.0.0.1/x", "https://fcm.googleapis.com.evil.example/x", "javascript:alert(1)"):
        assert c["ali"].post("/api/notifications/push/subscribe", json={"endpoint": bad, "keys": keys}).status_code == 400, bad
    assert c["ali"].post("/api/notifications/push/subscribe", json={"endpoint": FCM, "keys": {"p256dh": "x"}}).status_code == 400
    assert c["ali"].post("/api/notifications/push/subscribe", json={"endpoint": FCM, "keys": keys}).status_code == 201
    ok = c["ali"].post("/api/notifications/push/subscribe",
                       json={"endpoint": "https://abc.notify.windows.com/w/?token=1", "keys": keys})
    assert ok.status_code == 201
    devs = c["ali"].get("/api/notifications/push/devices").json["devices"]
    assert len(devs) == 2 and all(d["current"] for d in devs) and "endpoint" not in devs[0]
    assert c["sara"].delete(f"/api/notifications/push/devices/{devs[0]['id']}").status_code == 404
    # same browser, another account signs in: the subscription moves to that account
    assert c["sara"].post("/api/notifications/push/subscribe", json={"endpoint": FCM, "keys": keys}).status_code == 201
    assert len(c["ali"].get("/api/notifications/push/devices").json["devices"]) == 1
    # logging out stops pushes on that browser
    c["sara"].post("/api/auth/logout")
    with app.app_context():
        assert PushSubscription.query.filter_by(user_id=ids["sara"]).count() == 0


def test_push_is_really_encrypted_for_the_browser(app, monkeypatch):
    """Full round trip: the server encrypts with RFC 8291 for the browser's key and signs with
    VAPID; we decrypt with the browser's private key, exactly like Chrome/Firefox would."""
    import http_ece
    import pywebpush
    from py_vapid import Vapid02

    sent = []

    class Resp:
        status_code, text, headers = 201, "", {}

    def fake_post(url, data=None, headers=None, timeout=None, **kw):
        sent.append((url, data, headers))
        return Resp()

    monkeypatch.setattr(pywebpush.requests, "post", fake_post)
    ids, c = _world(app)
    priv, keys, auth = _browser_keys()
    assert c["ali"].post("/api/notifications/push/subscribe", json={"endpoint": FCM, "keys": keys}).status_code == 201
    r = c["ali"].post("/api/notifications/push/test").json
    assert r["sent"] == 1 and r["failed"] == 0
    url, body, headers = sent[-1]
    assert url == FCM and headers["content-encoding"] == "aes128gcm" and headers["urgency"] == "normal"
    assert b"fonctionnent" not in body                                    # unreadable on the wire
    plain = json.loads(http_ece.decrypt(body, private_key=priv, auth_secret=auth, version="aes128gcm"))
    assert plain["title"] == "Ilmova" and plain["url"] == "/app/notifications"
    public = c["ali"].get("/api/notifications/push/config").json["public_key"]
    assert f"k={public}" in headers["authorization"].replace(" ", "")      # signed with OUR VAPID key

    # an assignment for an away student goes out as a push; an online one gets none
    cls = c["prof"].post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    c["ali"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    before = len(sent)
    c["prof"].post(f"/api/classes/{cls['id']}/assignments", json={"kind": "task", "title": "En ligne"}, headers=H)
    notify._pool.submit(lambda: None).result()
    assert len(sent) == before                                           # ali is online
    _away(app, "ali")
    c["prof"].post(f"/api/classes/{cls['id']}/assignments", json={"kind": "task", "title": "Absent"}, headers=H)
    import time
    for _ in range(50):
        if len(sent) > before:
            break
        time.sleep(0.05)
    plain = json.loads(http_ece.decrypt(sent[-1][1], private_key=priv, auth_secret=auth, version="aes128gcm"))
    assert plain["kind"] == "assignment" and plain["body"] == "Absent" and plain["url"].startswith("/app/devoirs/")
    assert Vapid02  # imported: py_vapid present


def test_push_disabled_cleanly(app):
    app.config["WEB_PUSH_ENABLED"] = False
    ids, c = _world(app)
    assert c["ali"].get("/api/notifications/push/config").json == {"enabled": False, "public_key": ""}
    _, keys, _ = _browser_keys()
    assert c["ali"].post("/api/notifications/push/subscribe", json={"endpoint": FCM, "keys": keys}).status_code == 503


# --------------------------------------------------------------------------- teachers write, reminders
def _class(c, prof="prof", student="ali"):
    cls = c[prof].post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    c[student].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    return cls


def test_teacher_can_notify_only_own_class_and_students(app, admin_client):
    ids, c = _world(app)
    make_user(app, "prof2", "professor")
    c["prof2"] = login_as(app, "prof2")
    cls = _class(c)
    r = c["prof"].get("/api/notifications/recipients").json
    assert [u["username"] for u in r["users"]] == ["ali"] and r["classes"][0]["id"] == cls["id"] and not r["admin"]
    assert c["prof2"].get("/api/notifications/recipients").json["users"] == []
    ok = c["prof"].post("/api/notifications/send", json={"audience": f"user:{ids['ali']}", "title": "Pense à ta fiche", "body": "Pour demain"})
    assert ok.status_code == 201 and ok.json["item"]["recipients"] == 1
    assert _rows(app, "ali")[-1]["title"] == "Pense à ta fiche"
    assert c["prof"].post("/api/notifications/send", json={"audience": f"class:{cls['id']}", "title": "Contrôle"}).json["item"]["recipients"] == 1
    for who, aud in (("prof2", f"class:{cls['id']}"), ("prof2", f"user:{ids['ali']}"), ("prof", f"user:{ids['sara']}"),
                     ("prof", "all"), ("prof", "students"), ("ali", f"class:{cls['id']}"), ("ali", f"user:{ids['sara']}")):
        assert c[who].post("/api/notifications/send", json={"audience": aud, "title": "Hack"}).status_code == 403, (who, aud)
    assert c["prof"].post("/api/notifications/send", json={"audience": "user:abc", "title": "xxx"}).status_code == 400
    assert c["ali"].get("/api/notifications/recipients").status_code == 403
    r = admin_client.post("/api/notifications/send", json={"audience": f"user:{ids['sara']}", "title": "Bienvenue"})
    assert r.status_code == 201 and _rows(app, "sara")[-1]["kind"] == "system"


def test_scheduled_notification_sent_once_and_cancellable(app):
    from backend.services import scheduler
    ids, c = _world(app)
    _class(c)
    later = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    r = c["prof"].post("/api/notifications/send", json={"audience": f"user:{ids['ali']}", "title": "Rappel cours", "send_at": later}).json
    assert r["scheduled"] and r["item"]["status"] == "scheduled" and _rows(app, "ali") == []
    r2 = c["prof"].post("/api/notifications/send", json={"audience": f"user:{ids['ali']}", "title": "Annulée", "send_at": later}).json
    assert c["ali"].delete(f"/api/notifications/scheduled/{r2['item']['id']}").status_code == 404
    assert c["prof"].delete(f"/api/notifications/scheduled/{r2['item']['id']}").json["item"]["status"] == "cancelled"
    with app.app_context():
        scheduler.run_due(datetime.now(timezone.utc) + timedelta(hours=1))
        assert [n for n in _rows(app, "ali") if n["kind"] != "reminder"] == []   # daily study reminder depends on the clock
        scheduler.run_due(datetime.now(timezone.utc) + timedelta(hours=3))
        scheduler.run_due(datetime.now(timezone.utc) + timedelta(hours=3))
    # Only the scheduled one: the daily study reminder may also fire, depending on the clock.
    assert [n["title"] for n in _rows(app, "ali") if n["kind"] != "reminder"] == ["Rappel cours"]
    items = c["prof"].get("/api/notifications/scheduled").json["items"]
    assert {i["status"] for i in items} == {"sent", "cancelled"}
    assert c["prof"].post("/api/notifications/send", json={"audience": f"user:{ids['ali']}", "title": "Trop loin",
                                                           "send_at": "2030-01-01T10:00"}).status_code == 400


def test_homework_due_reminders_only_for_missing_work(app):
    from backend.services import scheduler
    ids, c = _world(app)
    cls = _class(c)
    c["sara"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    due = (datetime.now(timezone.utc) + timedelta(hours=22)).isoformat()
    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", json={"kind": "task", "title": "TP", "due_at": due}, headers=H).json["assignment"]
    c["sara"].post(f"/api/assignments/{a['id']}/start", headers=H)
    c["sara"].post(f"/api/assignments/{a['id']}/submit", data={"text": "fait"}, headers=H, content_type="multipart/form-data")
    with app.app_context():
        scheduler.run_due()
        scheduler.run_due()
    # the daily study reminder can be due at the hour the test runs: keep homework reminders only
    ali = [n for n in _rows(app, "ali") if n["kind"] == "reminder" and n["title"].startswith("⏰")]
    assert len(ali) == 1 and ali[0]["title"].startswith("⏰ Devoir à rendre") and ali[0]["link"] == f"/app/devoirs/{a['id']}"
    assert not [n for n in _rows(app, "sara") if n["kind"] == "reminder" and n["title"].startswith("⏰")]
    with app.app_context():
        scheduler.run_due(datetime.now(timezone.utc) + timedelta(hours=21, minutes=30))   # last hour: one more
    # only homework reminders: depending on the hour the test runs, the daily study reminder
    # ("📚 C'est l'heure de réviser") can legitimately be due at that same moment
    ali = [n for n in _rows(app, "ali") if n["kind"] == "reminder" and n["title"].startswith("⏰")]
    assert ali[-1]["title"] == "⏰ Devoir à rendre dans moins d'une heure"


def test_study_and_streak_reminders(app):
    from backend.models import StudyEvent
    from backend.services import scheduler
    ids, c = _world(app)
    c["sara"].put("/api/notifications/prefs", json={"study": {"enabled": False}, "streak": False})
    p = c["ali"].put("/api/notifications/prefs", json={"study": {"time": "17:00", "days": [0, 1, 2, 3, 4, 5, 6, 9]}}).json["prefs"]
    assert p["study"] == {"enabled": True, "time": "17:00", "days": [0, 1, 2, 3, 4, 5, 6]} and p["streak"] is True
    assert c["prof"].get("/api/notifications/prefs").json["prefs"]["study"]["enabled"] is False   # staff: off by default
    with app.app_context():
        tz = notify._tz()
        day = datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0)
        for back in (1, 2, 3):                                   # 3-day streak, nothing today yet
            db.session.add(StudyEvent(user_id=ids["ali"], kind="quiz", created_at=(day - timedelta(days=back) + timedelta(hours=12)).astimezone(timezone.utc)))
        db.session.commit()
        scheduler.run_due((day + timedelta(hours=16, minutes=50)).astimezone(timezone.utc))   # too early
        assert _rows(app, "ali") == []
        scheduler.run_due((day + timedelta(hours=17, minutes=5)).astimezone(timezone.utc))
        scheduler.run_due((day + timedelta(hours=17, minutes=6)).astimezone(timezone.utc))
        assert [n["title"] for n in _rows(app, "ali")] == ["📚 C'est l'heure de réviser"]
        scheduler.run_due((day + timedelta(hours=20, minutes=40)).astimezone(timezone.utc))
        assert _rows(app, "ali")[-1]["title"] == "🔥 Ta série de 3 jours t'attend"
        scheduler.run_due((day + timedelta(hours=23, minutes=50)).astimezone(timezone.utc))   # too late, nothing new
        assert len(_rows(app, "ali")) == 2
    assert _rows(app, "sara") == []
