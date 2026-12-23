"""v10.2 admin tools: modules per role (server-side), CSV user import, bulk actions, lesson history,
scheduled publication, support tickets and FAQ."""
from datetime import datetime, timedelta, timezone

from backend.extensions import db
from backend.models import AuditLog, Lesson, User
from conftest import H, login_as, make_user


def test_modules_are_enforced_on_the_server(app, admin_client):
    make_user(app, "ali", "student")
    make_user(app, "prof", "professor")
    ali, prof = login_as(app, "ali"), login_as(app, "prof")
    assert ali.get("/api/reasoning").status_code == 200
    assert ali.put("/api/admin/modules", json={"off": {"reasoning": ["student"]}}, headers=H).status_code == 403
    assert admin_client.put("/api/admin/modules", json={"off": {"nope": ["student"]}}, headers=H).status_code == 400
    r = admin_client.put("/api/admin/modules", json={"off": {"reasoning": ["student"], "support": []}}, headers=H)
    assert r.status_code == 200
    assert next(m for m in r.json["modules"] if m["id"] == "reasoning")["off"] == ["student"]
    blocked = ali.get("/api/reasoning")
    assert blocked.status_code == 403 and blocked.json["module"] == "reasoning"
    assert ali.get("/api/auth/me").json["modules_off"] == ["reasoning"]
    assert prof.get("/api/reasoning").status_code == 200                 # only students are affected
    assert admin_client.get("/api/reasoning").status_code == 200         # admins always keep everything
    with app.app_context():
        assert AuditLog.query.filter_by(action="modules.update").count() == 1


CSV = "﻿identifiant;nom;role;email;massar;classe\n" \
      "salma.b;Salma Bennani;élève;salma@example.com;J130000001;2BAC SVT 1\n" \
      "ali;Ali Existing;eleve;;;\n" \
      "x;Trop court;eleve;;;\n" \
      "boss;Boss;admin;;;\n" \
      "salma.b;Doublon;eleve;;;\n" \
      "=cmd;Injection;eleve;;;\n"


def test_user_import_preview_then_create(app, admin_client):
    make_user(app, "ali", "student")
    prev = admin_client.post("/api/admin/users/import", json={"csv": CSV}, headers=H).json
    st = {r["line"]: r["status"] for r in prev["rows"]}
    assert st == {2: "ok", 3: "exists", 4: "error", 5: "ok", 6: "error", 7: "error"}
    with app.app_context():
        assert not User.query.filter_by(username="salma.b").first()       # preview creates nothing
    r = admin_client.post("/api/admin/users/import", json={"csv": CSV, "dry_run": False}, headers=H)
    assert r.status_code == 201 and {c["username"] for c in r.json["created"]} == {"salma.b", "boss"}
    pw = next(c["password"] for c in r.json["created"] if c["username"] == "salma.b")
    with app.app_context():
        u = User.query.filter_by(username="salma.b").first()
        assert u.check_password(pw) and u.class_name == "2BAC SVT 1" and u.massar_code == "J130000001"
        assert User.query.filter_by(username="ali").first().full_name != "Ali Existing"   # untouched
        assert AuditLog.query.filter_by(action="user.import").count() == 1
    # a professor cannot import
    make_user(app, "prof", "professor")
    assert login_as(app, "prof").post("/api/admin/users/import", json={"csv": CSV}, headers=H).status_code == 403


def test_bulk_block_respects_hierarchy(app, admin_client):
    ids = [make_user(app, n, "student") for n in ("s1", "s2")]
    with app.app_context():
        admin_id = User.query.filter_by(username="admin").first().id
    r = admin_client.post("/api/admin/users/bulk", json={"action": "block", "ids": ids + [admin_id]}, headers=H).json
    assert r["done"] == 2 and r["skipped"] == ["admin"]
    with app.app_context():
        assert not User.query.get(ids[0]).is_active
    assert admin_client.post("/api/admin/users/bulk", json={"action": "unblock", "ids": ids}, headers=H).json["done"] == 2


def test_lesson_history_and_restore(app, admin_client):
    lid = admin_client.post("/api/admin/lessons", json={"title": "Glycolyse", "content": "Version 1"}, headers=H).json["lesson"]["id"]
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"content": "Version 2"}, headers=H)
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"content": "Version 2"}, headers=H)   # no change → no revision
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"content": "Version 3"}, headers=H)
    revs = admin_client.get(f"/api/admin/lessons/{lid}/revisions").json["revisions"]
    assert len(revs) == 2
    first = admin_client.get(f"/api/admin/lessons/{lid}/revisions/{revs[-1]['id']}").json["revision"]
    assert first["data"]["content"] == "Version 1"
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"verified": True}, headers=H)
    r = admin_client.post(f"/api/admin/lessons/{lid}/revisions/{revs[-1]['id']}/restore", headers=H).json["lesson"]
    assert r["content"] == "Version 1" and r["verified"] is False        # restored text must be re-checked
    assert len(admin_client.get(f"/api/admin/lessons/{lid}/revisions").json["revisions"]) == 3
    make_user(app, "ali", "student")
    assert login_as(app, "ali").get(f"/api/admin/lessons/{lid}/revisions").status_code == 403


def test_scheduled_publication(app, admin_client):
    from backend.api.admin_plus import publish_due
    lid = admin_client.post("/api/admin/lessons", json={"title": "Programmée", "content": "x"}, headers=H).json["lesson"]["id"]
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    assert admin_client.patch(f"/api/admin/lessons/{lid}", json={"publish_at": past}, headers=H).status_code == 400
    soon = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
    assert admin_client.patch(f"/api/admin/lessons/{lid}", json={"publish_at": soon}, headers=H).json["lesson"]["publish_at"]
    later = datetime.now(timezone.utc) + timedelta(minutes=10)
    with app.app_context():
        assert publish_due(later) == 0                                   # not verified → stays waiting
        assert not db.session.get(Lesson, lid).published
    admin_client.patch(f"/api/admin/lessons/{lid}", json={"verified": True}, headers=H)
    with app.app_context():
        assert publish_due(datetime.now(timezone.utc)) == 0              # not due yet
        assert publish_due(later) == 1
        lesson = db.session.get(Lesson, lid)
        assert lesson.published and lesson.publish_at is None


def test_support_tickets_and_faq(app, admin_client):
    make_user(app, "ali", "student")
    make_user(app, "sara", "student")
    ali, sara = login_as(app, "ali"), login_as(app, "sara")
    assert ali.get("/api/support/faq").json["faq"]
    assert ali.post("/api/support/tickets", json={"subject": "a", "body": "x"}, headers=H).status_code == 400
    t = ali.post("/api/support/tickets", json={"subject": "Mot de passe", "category": "compte", "body": "Je n'arrive pas à me connecter sur mon téléphone."}, headers=H)
    assert t.status_code == 201
    tid = t.json["ticket"]["id"]
    assert sara.get(f"/api/support/tickets/{tid}").status_code == 404     # not someone else's ticket
    assert sara.get("/api/admin/support/tickets").status_code == 403
    assert admin_client.get("/api/admin/support/tickets").json["counts"]["open"] == 1
    r = admin_client.post(f"/api/support/tickets/{tid}/reply", json={"body": "Lien envoyé."}, headers=H).json["ticket"]
    assert r["status"] == "answered" and r["messages"][-1]["staff"] is True
    assert ali.post(f"/api/support/tickets/{tid}/status", json={"status": "answered"}, headers=H).status_code == 403
    assert ali.post(f"/api/support/tickets/{tid}/status", json={"status": "closed"}, headers=H).json["ticket"]["status"] == "closed"
    assert ali.put("/api/admin/support/faq", json={"faq": []}, headers=H).status_code == 403
    f = admin_client.put("/api/admin/support/faq", json={"faq": [{"q": "Q ?", "a": "R.", "cat": "cours"}, {"q": "", "a": "x"}]}, headers=H)
    assert f.json["faq"] == [{"q": "Q ?", "a": "R.", "cat": "cours"}]
    assert ali.get("/api/support/faq").json["faq"][0]["q"] == "Q ?"
