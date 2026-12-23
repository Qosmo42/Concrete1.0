"""Accounts, roles, privilege escalation, audit, reset links, migrations."""
import sqlite3

from conftest import H, login_as, make_user

from backend.extensions import db
from backend.models import AuditLog, AuthToken, User

GOOD = "Passw0rd-ok"


# ---- registration & login -------------------------------------------------------
def test_student_registration_with_optional_massar(client):
    r = client.post("/api/auth/register", json={"full_name": "Salma B", "username": "salma", "password": GOOD,
                                                "school": "Lycée Qualifiant Aït Asem", "class_name": "2BAC SVT 1",
                                                "massar_code": "j130000000"})
    assert r.status_code == 201
    me = client.get("/api/auth/me").json
    assert me["user"]["role"] == "student" and me["user"]["massar_code"] == "J130000000"
    assert "content.manage_own" not in me["permissions"]


def test_registration_cannot_choose_role(client):
    client.post("/api/auth/register", json={"full_name": "X", "username": "sneaky", "password": GOOD, "role": "super_admin"})
    assert client.get("/api/auth/me").json["user"]["role"] == "student"


def test_massar_password_is_refused(client):
    r = client.post("/api/auth/register", json={"full_name": "X", "username": "xx1", "password": GOOD, "massar_password": "secret"})
    assert r.status_code == 400 and "Massar" in r.json["error"]


def test_registration_validation(client):
    assert client.post("/api/auth/register", json={"full_name": "X", "username": "a", "password": GOOD}).status_code == 400
    assert client.post("/api/auth/register", json={"full_name": "X", "username": "abc", "password": "12345678"}).status_code == 400
    assert client.post("/api/auth/register", json={"full_name": "X", "username": "abc", "password": GOOD, "massar_code": "J13 00"}).status_code == 400


def test_registration_can_be_closed(app, client):
    app.config["ALLOW_STUDENT_REGISTRATION"] = False
    assert client.post("/api/auth/register", json={"full_name": "X", "username": "abc", "password": GOOD}).status_code == 403


def test_login_with_email_and_login_history(app, admin_client):
    make_user(app, "prof1", "professor", email="prof@example.com")
    c = app.test_client()
    assert c.post("/api/auth/login", json={"username": "prof@example.com", "password": "wrong"}).status_code == 401
    assert c.post("/api/auth/login", json={"username": "prof@example.com", "password": GOOD}).status_code == 200
    uid = c.get("/api/auth/me").json["user"]["id"]
    logins = admin_client.get(f"/api/admin/users/{uid}").json["logins"]
    assert [e["success"] for e in logins] == [True, False]


def test_blocked_user_cannot_login_and_is_logged_out(app, admin_client):
    uid = make_user(app, "stud", "student")
    student = login_as(app, "stud")
    assert admin_client.patch(f"/api/admin/users/{uid}", json={"is_active": False}, headers=H).status_code == 200
    assert student.get("/api/auth/me").json["authenticated"] is False          # live session killed
    assert app.test_client().post("/api/auth/login", json={"username": "stud", "password": GOOD}).status_code == 403


def test_password_change_requires_current_and_logs_out_other_sessions(app):
    make_user(app, "stud", "student")
    a, b = login_as(app, "stud"), login_as(app, "stud")
    assert a.post("/api/auth/password", json={"current_password": "nope", "new_password": "Neww0rd-ok"}, headers=H).status_code == 400
    assert a.post("/api/auth/password", json={"current_password": GOOD, "new_password": "Neww0rd-ok"}, headers=H).status_code == 200
    assert a.get("/api/auth/me").json["authenticated"] is True
    assert b.get("/api/auth/me").json["authenticated"] is False


def test_student_cannot_change_own_role_via_profile(app):
    make_user(app, "stud", "student")
    c = login_as(app, "stud")
    c.patch("/api/auth/profile", json={"role": "admin", "full_name": "Nouveau"}, headers=H)
    me = c.get("/api/auth/me").json["user"]
    assert me["role"] == "student" and me["full_name"] == "Nouveau"


# ---- RBAC on existing content endpoints ---------------------------------------------
def test_students_cannot_reach_staff_endpoints(app):
    make_user(app, "stud", "student")
    c = login_as(app, "stud")
    for url in ("/api/admin/documents", "/api/admin/users", "/api/admin/ai", "/api/admin/audit"):
        assert c.get(url).status_code == 403, url


def test_professor_manages_only_own_content(app, admin_client):
    make_user(app, "prof1", "professor")
    make_user(app, "prof2", "professor")
    p1, p2 = login_as(app, "prof1"), login_as(app, "prof2")
    lid = p1.post("/api/admin/lessons", json={"title": "Leçon P1", "content": "Texte"}, headers=H).json["lesson"]["id"]
    assert p2.patch(f"/api/admin/lessons/{lid}", json={"title": "volée"}, headers=H).status_code == 403
    assert p2.delete(f"/api/admin/lessons/{lid}", headers=H).status_code == 403
    assert p1.patch(f"/api/admin/lessons/{lid}", json={"verified": True, "published": True}, headers=H).status_code == 200
    assert admin_client.patch(f"/api/admin/lessons/{lid}", json={"title": "Corrigée par admin"}, headers=H).status_code == 200
    # v11: professors create chapters (they own them); another professor cannot edit them.
    # AI settings and users stay admin-only.
    cid = p1.post("/api/admin/chapters", json={"title": "C"}, headers=H)
    assert cid.status_code == 201
    assert p2.patch(f"/api/admin/chapters/{cid.json['chapter']['id']}", json={"title": "x"}, headers=H).status_code == 403
    assert p1.get("/api/admin/ai").status_code == 403
    assert p1.get("/api/admin/users").status_code == 403


# ---- privilege escalation ---------------------------------------------------------------
def test_admin_cannot_create_or_promote_to_admin(app):
    make_user(app, "adm", "admin")
    c = login_as(app, "adm")
    assert c.post("/api/admin/users", json={"username": "x1", "full_name": "X", "role": "admin", "password": GOOD}, headers=H).status_code == 403
    sid = make_user(app, "stud", "student")
    assert c.patch(f"/api/admin/users/{sid}", json={"role": "admin"}, headers=H).status_code == 403
    assert c.patch(f"/api/admin/users/{sid}", json={"role": "professor"}, headers=H).status_code == 200


def test_admin_cannot_touch_peers_or_superiors_or_self(app):
    me = make_user(app, "adm", "admin")
    peer = make_user(app, "adm2", "admin")
    with app.app_context():
        root = User.query.filter_by(username="admin").first().id
    c = login_as(app, "adm")
    for target in (peer, root, me):
        assert c.patch(f"/api/admin/users/{target}", json={"is_active": False}, headers=H).status_code == 403
        assert c.post(f"/api/admin/users/{target}/reset-link", headers=H).status_code == 403


def test_super_admin_can_manage_admins_but_not_remove_last_super_admin(app, admin_client):
    aid = make_user(app, "adm", "admin")
    assert admin_client.patch(f"/api/admin/users/{aid}", json={"role": "professor"}, headers=H).status_code == 200
    with app.app_context():
        root = User.query.filter_by(username="admin").first().id
    # self-management is always refused, which also protects the last super admin
    assert admin_client.patch(f"/api/admin/users/{root}", json={"role": "student"}, headers=H).status_code == 403
    second = make_user(app, "root2", "super_admin")
    c2 = login_as(app, "root2")
    assert c2.patch(f"/api/admin/users/{root}", json={"is_active": False}, headers=H).status_code == 200
    # now root2 is the last active one and cannot be blocked by anybody
    assert c2.patch(f"/api/admin/users/{second}", json={"is_active": False}, headers=H).status_code == 403


def test_delete_requires_typed_confirmation_and_keeps_content(app, admin_client):
    pid = make_user(app, "prof1", "professor")
    p = login_as(app, "prof1")
    lid = p.post("/api/admin/lessons", json={"title": "L", "content": "x"}, headers=H).json["lesson"]["id"]
    assert admin_client.delete(f"/api/admin/users/{pid}", json={}, headers=H).status_code == 400
    assert admin_client.delete(f"/api/admin/users/{pid}", json={"confirm": "prof1"}, headers=H).status_code == 200
    assert admin_client.get(f"/api/admin/lessons/{lid}").status_code == 200


# ---- invites & reset ---------------------------------------------------------------------
def test_invite_professor_without_smtp_gives_link_then_accept(app, admin_client):
    r = admin_client.post("/api/admin/users", json={"username": "nadia", "full_name": "Prof. Test", "role": "professor",
                                                    "email": "prof@example.com", "invite": True, "subject": "SVT",
                                                    "assigned_modules": ["Génétique", "Immunologie"]}, headers=H)
    assert r.status_code == 201 and r.json["email_sent"] is False and "token=" in r.json["invite_link"]
    assert r.json["user"]["invite_pending"] and r.json["user"]["assigned_modules"] == ["Génétique", "Immunologie"]
    token = r.json["invite_link"].split("token=")[1].split("&")[0]
    c = app.test_client()
    r = c.post("/api/auth/reset", json={"token": token, "password": "Pr0f-secret"})
    assert r.status_code == 200 and r.json["user"]["role"] == "professor"
    assert c.post("/api/auth/reset", json={"token": token, "password": "Pr0f-secret"}).status_code == 400  # one-time
    with app.app_context():
        assert AuthToken.query.first().token_hash != token                                              # hashed at rest


def test_forgot_password_does_not_reveal_accounts(client):
    a = client.post("/api/auth/forgot", json={"email": "admin@example.com"}).json
    b = client.post("/api/auth/forgot", json={"email": "nobody@example.com"}).json
    assert a == b


def test_forgot_password_sends_email_when_smtp_configured(app, client, monkeypatch):
    from backend.services import mailer
    sent = []
    monkeypatch.setattr(mailer, "configured", lambda: True)
    monkeypatch.setattr(mailer, "send", lambda to, subject, body: sent.append((to, body)) or True)
    client.post("/api/auth/forgot", json={"email": "admin@example.com"})
    assert sent and sent[0][0] == "admin@example.com" and "/reinitialiser?token=" in sent[0][1]


def test_expired_reset_link_rejected(app, admin_client):
    sid = make_user(app, "stud", "student")
    link = admin_client.post(f"/api/admin/users/{sid}/reset-link", headers=H).json["link"]
    with app.app_context():
        from datetime import datetime, timedelta, timezone
        AuthToken.query.update({"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)})
        db.session.commit()
    token = link.split("token=")[1]
    assert app.test_client().post("/api/auth/reset", json={"token": token, "password": "Neww0rd-ok"}).status_code == 400


# ---- audit -----------------------------------------------------------------------------------
def test_sensitive_actions_are_audited(app, admin_client):
    sid = make_user(app, "stud", "student")
    admin_client.patch(f"/api/admin/users/{sid}", json={"is_active": False}, headers=H)
    admin_client.patch(f"/api/admin/users/{sid}", json={"role": "professor"}, headers=H)
    lid = admin_client.post("/api/admin/lessons", json={"title": "L", "content": "x"}, headers=H).json["lesson"]["id"]
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"verified": True, "published": True}, headers=H)
    actions = [e["action"] for e in admin_client.get("/api/admin/audit").json["entries"]]
    for a in ("user.block", "user.role_change", "lesson.create", "content.verify", "content.publish"):
        assert a in actions, a
    entry = next(e for e in admin_client.get("/api/admin/audit").json["entries"] if e["action"] == "user.block")
    assert entry["actor"] == "admin (super_admin)" and entry["target"] == "stud"


def test_user_search_and_filters(app, admin_client):
    make_user(app, "salma", "student", school="Aït Asem", class_name="2BAC SVT 1", massar_code="J123456789")
    make_user(app, "prof1", "professor")
    assert [u["username"] for u in admin_client.get("/api/admin/users?q=J1234").json["users"]] == ["salma"]
    assert {u["role"] for u in admin_client.get("/api/admin/users?role=professor").json["users"]} == {"professor"}


def test_student_data_never_public(app, client):
    make_user(app, "salma", "student", massar_code="J123456789")
    assert client.get("/api/admin/users").status_code == 401
    with app.app_context():
        uid = User.query.filter_by(username="salma").first().id
    assert client.get(f"/api/users/{uid}/photo").status_code == 404


# ---- migration from v3 -----------------------------------------------------------------------
def test_v3_database_is_backed_up_and_admin_migrated(tmp_path, monkeypatch):
    from werkzeug.security import generate_password_hash
    old = tmp_path / "old.db"
    con = sqlite3.connect(old)
    con.executescript("""
      CREATE TABLE admin_user (id INTEGER PRIMARY KEY, username VARCHAR(80) UNIQUE NOT NULL, password_hash VARCHAR(255) NOT NULL,
                               created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
      CREATE TABLE lesson (id INTEGER PRIMARY KEY, chapter_id INTEGER, title VARCHAR(255) NOT NULL, content TEXT NOT NULL,
                           summary TEXT NOT NULL, position INTEGER NOT NULL, verified BOOLEAN NOT NULL, published BOOLEAN NOT NULL,
                           source_note VARCHAR(500) NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
    """)
    con.execute("INSERT INTO admin_user VALUES (1, 'ankot', ?, '2026-01-01', '2026-01-01')", (generate_password_hash("OldPass-123"),))
    con.execute("INSERT INTO lesson VALUES (1, NULL, 'Ma leçon', 'Texte', '', 0, 1, 1, '', '2026-01-01', '2026-01-01')")
    con.commit(); con.close()

    from backend import create_app, migrations
    from backend.config import TestConfig
    backups = tmp_path / "backups"
    monkeypatch.setattr("backend.BASE_DIR", tmp_path)

    class Cfg(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{old}"
        UPLOAD_DIR = str(tmp_path / "up")
    app = create_app(Cfg)
    assert list((tmp_path / "database" / "backups").glob("old-before-v*.db"))
    c = app.test_client()
    r = c.post("/api/auth/login", json={"username": "ankot", "password": "OldPass-123"})
    assert r.status_code == 200 and r.json["user"]["role"] == "super_admin"
    assert c.get("/api/admin/lessons/1").json["lesson"]["title"] == "Ma leçon"
