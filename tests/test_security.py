"""v8 security test-suite: real attack attempts against the running app (no mocks of the guards).

Covers: route inventory, anonymous access, student -> teacher/admin, teacher -> super admin,
IDOR on every private object, CSRF / cross-site origin, sessions (fixation, idle timeout,
hijack, revoke, logout everywhere, forged cookie), brute force, 2FA, password reset tokens,
mass assignment, information leaks, malicious uploads, security headers, weak SECRET_KEY.
"""
import io
import time
from datetime import datetime, timedelta, timezone

import pytest

import security_world as W
from backend.extensions import db
from backend.models import SecurityEvent, User, UserSession
from backend.services import security_audit, totp
from conftest import H, NO_CSRF, login_as, make_user

PUBLIC_OK = set(security_audit.PUBLIC_WRITE)
SKIP_FOR_ATTACKER = {"/api/auth/logout", "/api/auth/logout-all", "/api/auth/2fa/login"}


def _events(app, kind):
    with app.app_context():
        return SecurityEvent.query.filter_by(kind=kind).count()


@pytest.fixture()
def world(app, tmp_path):
    return W.build(app, tmp_path)


# --------------------------------------------------------------------------- inventory
def test_every_api_route_has_a_guard_or_a_documented_reason(app):
    review = [r for r in security_audit.route_inventory(app) if r["status"] == "review"]
    assert review == [], f"Routes sans garde ni justification : {review}"


def test_anonymous_cannot_write_anything_except_documented_public_routes(app, world):
    _, _, obj = world
    anon = app.test_client()
    for rule, url, methods in W.concrete_urls(app, obj):
        for m in methods:
            if m in ("POST", "PUT", "PATCH", "DELETE") and rule not in PUBLIC_OK:
                r = anon.open(url, method=m, json={})
                assert r.status_code in (401, 403, 404, 405), (m, url, r.status_code)


def test_anonymous_cannot_read_private_data(app, world):
    _, _, obj = world
    anon = app.test_client()
    for rule, url, methods in W.concrete_urls(app, obj):
        if "GET" in methods and not rule.startswith(security_audit.PUBLIC_READ_PREFIXES):
            r = anon.get(url + ("?seconds=0" if "stream" in url else ""))
            assert r.status_code in (401, 403, 404), (url, r.status_code)


# --------------------------------------------------------------------------- IDOR
PRIVATE_GETS = ["/api/sci-items/{sci_item}", "/api/my-files/{my_file}/file",
                "/api/my-files/{my_file}/text", "/api/my-files/{my_file}/page/1", "/api/messages/rooms/{room}",
                "/api/messages/rooms/{room}/messages", "/api/messages/{message}/file", "/api/classes/{class}",
                "/api/class-posts/{post}/file", "/api/assignments/{assignment}", "/api/submissions/{submission}/file",
                "/api/classes/{class}/progress", "/api/classes/{class}/attendance", "/api/live-quiz/{live_quiz}",
                "/api/calls/rooms/{room}"]
PRIVATE_WRITES = [("PATCH", "/api/notes/{note}"), ("DELETE", "/api/notes/{note}"),
                  ("PATCH", "/api/plan/items/{plan_item}"), ("DELETE", "/api/plan/items/{plan_item}"),
                  ("PATCH", "/api/sci-items/{sci_item}"), ("DELETE", "/api/sci-items/{sci_item}"),
                  ("DELETE", "/api/my-files/{my_file}"), ("POST", "/api/my-files/{my_file}/ask"),
                  ("POST", "/api/messages/rooms/{room}/messages"), ("PATCH", "/api/messages/{message}"),
                  ("DELETE", "/api/messages/{message}"), ("POST", "/api/messages/{message}/react"),
                  ("POST", "/api/messages/rooms/{room}/members"), ("POST", "/api/messages/rooms/{room}/read"),
                  ("PATCH", "/api/classes/{class}"), ("POST", "/api/classes/{class}/posts"),
                  ("DELETE", "/api/classes/{class}/members/{user_victim}"), ("POST", "/api/classes/{class}/assignments"),
                  ("POST", "/api/submissions/{submission}/grade"), ("PATCH", "/api/assignments/{assignment}"),
                  ("POST", "/api/assignments/{assignment}/submit"), ("POST", "/api/calls/rooms/{room}/join"),
                  ("POST", "/api/live-quiz/{live_quiz}/control"), ("DELETE", "/api/auth/sessions/{session}"),
                  ("POST", "/api/admin/users/{user_victim}/logout-everywhere"),
                  ("PATCH", "/api/admin/users/{user_victim}")]


def test_idor_attacker_cannot_read_victim_objects(world):
    _, c, obj = world
    for tpl in PRIVATE_GETS:
        r = c["attacker"].get(tpl.format(**obj))
        assert r.status_code in (403, 404), (tpl, r.status_code)


def test_idor_attacker_cannot_modify_victim_objects(world):
    _, c, obj = world
    for method, tpl in PRIVATE_WRITES:
        r = c["attacker"].open(tpl.format(**obj), method=method, json={"title": "pwned", "body": "x", "grade": 20,
                                                                         "user_ids": [1], "role": "super_admin"})
        assert r.status_code in (403, 404), (method, tpl, r.status_code)
    # the victim's data is untouched
    assert [n["title"] for n in c["victim"].get("/api/notes").json["notes"]] == ["note privée"]
    with c["victim"].application.app_context():
        assert db.session.get(UserSession, obj["session"]).revoked_at is None


def test_another_teacher_cannot_touch_a_colleagues_class(world):
    _, c, obj = world
    p2 = c["prof2"]
    assert p2.get(f"/api/classes/{obj['class']}").status_code == 404
    assert p2.get(f"/api/classes/{obj['class']}/progress").status_code in (403, 404)
    assert p2.post(f"/api/submissions/{obj['submission']}/grade", json={"grade": 0}).status_code in (403, 404)
    assert p2.get(f"/api/messages/rooms/{obj['class_room']}/messages").status_code == 404


def test_admins_cannot_read_private_conversations(app, world):
    _, _, obj = world
    admin = login_as(app, "admin", "correct-horse-battery")
    assert admin.get(f"/api/messages/rooms/{obj['room']}/messages").status_code == 404
    assert admin.get(f"/api/messages/{obj['message']}/file").status_code == 404
    assert admin.get("/api/notes").json["notes"] == []


# --------------------------------------------------------------------------- RBAC
def test_student_cannot_reach_teacher_or_admin_functions(app, world):
    _, c, obj = world
    s = c["attacker"]
    for rule in [r for r in security_audit.route_inventory(app) if r["rule"].startswith("/api/admin/")]:
        url = rule["rule"].replace("<int:user_id>", "1").replace("<int:", "<").split("<")[0] + ("1" if "<" in rule["rule"] else "")
        assert s.open(url, method=rule["method"], json={}).status_code in (403, 404, 405), (rule, url)
    assert s.post("/api/classes", json={"name": "fake"}).status_code == 403
    assert s.post("/api/controle/generate", json={}).status_code == 403
    assert s.get("/api/admin/security/overview").status_code == 403
    # and the attempt is visible on the security dashboard
    assert _events(app, "admin_action_denied") >= 1


def test_teacher_cannot_reach_super_admin_powers(app, world):
    ids, c, _ = world
    p = c["prof"]
    for url, m in [("/api/admin/users", "GET"), ("/api/admin/audit", "GET"), ("/api/admin/ai", "PUT"),
                   ("/api/admin/site", "PUT"), ("/api/admin/security/overview", "GET"),
                   (f"/api/admin/users/{ids['victim']}", "PATCH"), ("/api/admin/users", "POST")]:
        assert p.open(url, method=m, json={"role": "super_admin"}).status_code == 403, url
    with app.app_context():
        assert db.session.get(User, ids["prof"]).role == "professor"


def test_admin_cannot_escalate_to_super_admin(app):
    make_user(app, "adm", "admin")
    a = login_as(app, "adm")
    me = a.get("/api/auth/me").json["user"]
    assert a.patch(f"/api/admin/users/{me['id']}", json={"role": "super_admin"}).status_code == 403
    assert a.post("/api/admin/users", json={"username": "boss", "full_name": "B", "role": "super_admin"}).status_code == 403
    assert a.patch("/api/admin/users/1", json={"is_active": False}).status_code == 403     # 1 = super admin


def test_mass_assignment_is_ignored(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    c.patch("/api/auth/profile", json={"role": "super_admin", "is_active": True, "session_version": 99,
                                       "totp_enabled": True, "email_verified_at": "2026-01-01", "points": 99999})
    me = c.get("/api/auth/me").json["user"]
    assert me["role"] == "student" and not me["totp_enabled"] and not me["email_verified"]
    r = app.test_client().post("/api/auth/register", json={"full_name": "X", "username": "xx1", "password": "abc12345!",
                                                           "role": "admin"})
    assert r.json["user"]["role"] == "student"


# --------------------------------------------------------------------------- CSRF / origin
def test_csrf_header_is_required_on_every_unsafe_request(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    assert c.post("/api/notes", json={"title": "x"}, headers=NO_CSRF).status_code == 403
    assert app.test_client().post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"},
                                  headers=NO_CSRF).status_code == 403          # login CSRF too
    assert _events(app, "csrf_blocked") >= 1


def test_cross_site_origin_is_refused(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    assert c.post("/api/notes", json={"title": "x"}, headers={"Origin": "https://evil.example"}).status_code == 403
    assert c.post("/api/notes", json={"title": "x"}, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert c.post("/api/notes", json={"title": "ok"}, headers={"Origin": "http://localhost"}).status_code == 201


# --------------------------------------------------------------------------- sessions
def test_forged_cookie_without_server_session_is_refused(app):
    uid = make_user(app, "eve", "student")
    c = app.test_client()
    with c.session_transaction() as s:      # a perfectly signed cookie (as if SECRET_KEY had leaked)
        s["uid"], s["sv"], s["sid"] = uid, 1, "made-up"
    assert c.get("/api/auth/me").json["authenticated"] is False
    assert c.get("/api/notes").status_code == 401


def test_session_id_changes_at_login_no_fixation(app):
    make_user(app, "eve", "student")
    c = app.test_client()
    with c.session_transaction() as s:
        s["sid"] = "attacker-chosen"
    c.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"})
    with c.session_transaction() as s:
        assert s["sid"] != "attacker-chosen" and len(s["sid"]) >= 40


def test_idle_session_expires(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    with app.app_context():
        row = UserSession.query.first()
        row.last_seen_at = datetime.now(timezone.utc) - timedelta(minutes=app.config["SESSION_IDLE_MINUTES"] + 1)
        db.session.commit()
    r = c.get("/api/notes")
    assert r.status_code == 401 and r.json["session_expired"] is True


def test_stolen_cookie_replayed_from_another_device_is_refused(app):
    make_user(app, "eve", "student")
    chrome_android = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"
    firefox_windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"
    c = app.test_client()
    c.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"}, headers={"User-Agent": chrome_android})
    assert c.get("/api/notes", headers={"User-Agent": chrome_android.replace("130.0", "131.0")}).status_code == 200
    assert c.get("/api/notes", headers={"User-Agent": firefox_windows}).status_code == 401
    assert _events(app, "session_hijack_suspected") == 1
    # the session is dead for the real browser too: the owner signs in again
    assert c.get("/api/notes", headers={"User-Agent": chrome_android}).status_code == 401


def test_revoke_one_device_and_logout_everywhere(app):
    make_user(app, "eve", "student")
    phone, laptop = login_as(app, "eve"), login_as(app, "eve")
    sessions = laptop.get("/api/auth/sessions").json["sessions"]
    assert len(sessions) == 2 and sum(s["current"] for s in sessions) == 1
    other = next(s for s in sessions if not s["current"])
    assert laptop.delete(f"/api/auth/sessions/{other['id']}").status_code == 200
    assert phone.get("/api/notes").status_code == 401 and laptop.get("/api/notes").status_code == 200
    phone = login_as(app, "eve")
    assert laptop.post("/api/auth/logout-all").json["revoked"] == 2
    assert phone.get("/api/notes").status_code == 401 and laptop.get("/api/notes").status_code == 401


def test_logout_kills_the_server_session(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    with c.session_transaction() as s:
        saved = dict(s)
    c.post("/api/auth/logout")
    with c.session_transaction() as s:      # replaying the old cookie after logout
        s.update(saved)
    assert c.get("/api/notes").status_code == 401


def test_new_device_alert(app):
    make_user(app, "eve", "student")
    login_as(app, "eve")                    # first ever login: no alert
    c2 = login_as(app, "eve")               # fresh client = new device cookie
    assert _events(app, "new_device") == 1
    from backend.models import Notification
    with app.app_context():
        assert Notification.query.filter_by(kind="security").count() == 1
    assert c2.get("/api/auth/me").json["authenticated"]


# --------------------------------------------------------------------------- brute force / 2FA / reset
def test_account_lockout_then_reset_unlocks(app):
    make_user(app, "eve", "student", email="eve@example.com")
    c = app.test_client()
    for _ in range(5):
        c.post("/api/auth/login", json={"username": "eve", "password": "wrong-1"})
    assert c.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"}).status_code == 429
    with app.app_context():
        from backend.services import tokens
        raw = tokens.issue(db.session.execute(db.select(User).filter_by(username="eve")).scalar_one(), "reset")
        db.session.commit()
    assert c.post("/api/auth/reset", json={"token": raw, "password": "NewPass-123"}).status_code == 200
    assert c.post("/api/auth/reset", json={"token": raw, "password": "NewPass-456"}).status_code == 400   # single use
    assert app.test_client().post("/api/auth/login", json={"username": "eve", "password": "NewPass-123"}).status_code == 200


def test_verify_token_cannot_reset_a_password(app):
    make_user(app, "eve", "student", email="eve@example.com")
    with app.app_context():
        from backend.services import tokens
        raw = tokens.issue(db.session.execute(db.select(User).filter_by(username="eve")).scalar_one(), "verify")
        db.session.commit()
    assert app.test_client().post("/api/auth/reset", json={"token": raw, "password": "NewPass-123"}).status_code == 400
    assert app.test_client().post("/api/auth/verify-email", json={"token": raw}).status_code == 200


def test_two_factor_full_flow(app):
    make_user(app, "eve", "professor")
    c = login_as(app, "eve")
    assert c.post("/api/auth/2fa/setup", json={"password": "bad"}).status_code == 400
    secret = c.post("/api/auth/2fa/setup", json={"password": "Passw0rd-ok"}).json["secret"]
    assert c.post("/api/auth/2fa/enable", json={"code": "000000"}).status_code == 400
    now = int(time.time() // 30)
    codes = c.post("/api/auth/2fa/enable", json={"code": totp.code_at(secret, now)}).json["recovery_codes"]
    assert len(codes) == 8
    # password alone is no longer enough
    d = app.test_client()
    r = d.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"})
    assert r.json == {"authenticated": False, "mfa_required": True}
    assert d.get("/api/notes").status_code == 401
    assert d.post("/api/auth/2fa/login", json={"code": totp.code_at(secret, now)}).status_code == 401   # replay refused
    assert d.post("/api/auth/2fa/login", json={"code": totp.code_at(secret, now + 1)}).json["authenticated"]
    # a recovery code works once
    e = app.test_client()
    e.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"})
    assert e.post("/api/auth/2fa/login", json={"code": codes[0]}).json["authenticated"]
    f = app.test_client()
    f.post("/api/auth/login", json={"username": "eve", "password": "Passw0rd-ok"})
    assert f.post("/api/auth/2fa/login", json={"code": codes[0]}).status_code == 401
    # 2FA step without the password step
    assert app.test_client().post("/api/auth/2fa/login", json={"code": totp.code_at(secret, now + 1)}).status_code == 401


def test_passwords_are_argon2id_and_old_hashes_upgrade(app):
    from werkzeug.security import generate_password_hash
    uid = make_user(app, "eve", "student")
    with app.app_context():
        u = db.session.get(User, uid)
        assert u.password_hash.startswith("$argon2id$")
        u.password_hash = generate_password_hash("Old-pass-123")      # a v7 account
        db.session.commit()
    assert login_as(app, "eve", "Old-pass-123")
    with app.app_context():
        assert db.session.get(User, uid).password_hash.startswith("$argon2id$")


# --------------------------------------------------------------------------- leaks / uploads / headers
def test_no_secret_fields_leak(app, world):
    _, c, _ = world
    blob = c["victim"].get("/api/auth/me").get_data(as_text=True) + \
        login_as(app, "admin", "correct-horse-battery").get("/api/admin/users").get_data(as_text=True)
    for field in ("password_hash", "totp_secret", '"recovery_codes"', "sid_hash", "$argon2", "test-secret-key"):
        assert field not in blob


def test_errors_do_not_leak_stack_traces(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    r = c.post("/api/notes", json={"title": ["not", "a", "string"], "body": {"x": 1}, "chapter_id": 10 ** 20})
    assert r.status_code == 400 and "Traceback" not in r.get_data(as_text=True)


@pytest.mark.parametrize("payload,name", [
    (b"<html><script>alert(1)</script></html>", "cours.pdf"),
    (b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "image.png"),
    (b"MZ\x90\x00 executable", "devoir.docx"),
    (b"%!PS-Adobe fake", "../../etc/passwd.pdf"),
])
def test_malicious_uploads_are_refused(app, world, payload, name):
    _, c, obj = world
    v = c["victim"]
    up = lambda url, extra=None: v.post(url, headers=H, content_type="multipart/form-data",  # noqa: E731
                                        data={**(extra or {}), "file": (io.BytesIO(payload), name)})
    assert up("/api/my-files").status_code == 400
    assert up(f"/api/messages/rooms/{obj['room']}/messages", {"body": ""}).status_code == 400
    assert up("/api/chat/attachments").status_code == 400


def test_uploaded_files_are_served_inert(world):
    _, c, obj = world
    r = c["victim"].get(f"/api/messages/{obj['message']}/file")
    assert r.status_code == 200
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert "sandbox" in r.headers["Content-Security-Policy"]


def test_security_headers_everywhere(client):
    for url in ("/api/health", "/api/auth/me"):
        h = client.get(url).headers
        assert h["X-Frame-Options"] == "SAMEORIGIN" and h["X-Content-Type-Options"] == "nosniff"
        assert "frame-ancestors 'self'" in h["Content-Security-Policy"] and "object-src 'none'" in h["Content-Security-Policy"]
        assert h["Referrer-Policy"] == "strict-origin-when-cross-origin" and "camera=(self)" in h["Permissions-Policy"]
        assert h["Cache-Control"] == "no-store"


def test_request_size_limit(app):
    make_user(app, "eve", "student")
    c = login_as(app, "eve")
    huge = {"title": "x", "body": "a" * (app.config["MAX_JSON_KB"] * 1024 + 10)}
    assert c.post("/api/notes", json=huge).status_code == 413


def test_production_refuses_weak_secret_key():
    from backend import create_app
    from backend.config import TestConfig

    class Prod(TestConfig):
        TESTING = False
        SESSION_COOKIE_SECURE = True
        SECRET_KEY = "change-me-to-a-long-random-string"
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app(Prod)


def test_sql_injection_attempts_are_inert(app, world):
    _, c, _ = world
    for q in ("' OR 1=1 --", "%' UNION SELECT password_hash FROM user --", "\" OR \"\"=\""):
        for url in (f"/api/terms?q={q}", f"/api/messages/contacts?q={q}", f"/api/notes?q={q}"):
            r = c["attacker"].get(url)
            assert r.status_code == 200 and "argon2" not in r.get_data(as_text=True)


def test_security_dashboard_for_admins(app, world):
    _, c, _ = world
    c["attacker"].get("/api/admin/users")                              # generates an alert
    admin = login_as(app, "admin", "correct-horse-battery")
    o = admin.get("/api/admin/security/overview").json
    assert o["routes_review"] == 0 and o["routes_total"] > 150
    assert any(ch["id"] == "secret_key" and ch["ok"] for ch in o["checks"])
    ev = admin.get("/api/admin/security/events?severity=critical").json["events"]
    assert ev and ev[0]["kind"] == "admin_action_denied" and (ev[0]["ip_hint"].endswith(".x") or ev[0]["ip_hint"] == "")
    assert "password" not in str(ev).lower()
    assert admin.post(f"/api/admin/security/events/{ev[0]['id']}/resolve").json["event"]["resolved"]


def test_poll_mode_streams_answer_at_once_and_resume(app):
    """PythonAnywhere fallback: same SSE endpoint, one pass, then the browser retries."""
    from conftest import make_user as mk
    a, b = mk(app, "pa", "professor"), mk(app, "pb", "student")
    ca, cb = login_as(app, "pa"), login_as(app, "pb")
    room = ca.post("/api/messages/rooms", json={"user_id": b}).json["room"]
    app.config["REALTIME_MODE"], app.config["REALTIME_POLL_MS"] = "poll", 2500
    t0 = time.monotonic()
    body = cb.get("/api/messages/stream?after=0").get_data(as_text=True)
    assert time.monotonic() - t0 < 2 and "retry: 2500" in body
    ca.post(f"/api/messages/rooms/{room['id']}/messages", json={"body": "coucou"})
    body = cb.get("/api/messages/stream?after=0").get_data(as_text=True)
    assert "coucou" in body
