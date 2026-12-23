"""v10.1 teacher workspace: join approval, bulk add, groups, export, rubric grading, return for revision,
duplicate, remind, correction inbox — and that students/other teachers are kept out."""
from backend.extensions import db
from backend.models import AuditLog, ClassMember, Notification
from conftest import H, login_as, make_user


def _setup(app):
    ids = {n: make_user(app, n, r) for n, r in
           [("prof", "professor"), ("prof2", "professor"), ("ali", "student"), ("sara", "student"), ("omar", "student")]}
    c = {n: login_as(app, n) for n in ids}
    cls = c["prof"].post("/api/classes", json={"name": "2BAC 1"}, headers=H).json["classroom"]
    return ids, c, cls


def test_join_approval_keeps_requester_out_until_accepted(app):
    ids, c, cls = _setup(app)
    assert c["prof"].patch(f"/api/classes/{cls['id']}", json={"join_approval": True}, headers=H).json["classroom"]["join_approval"]
    r = c["ali"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    assert r.status_code == 202 and r.json["pending"]
    assert c["ali"].get(f"/api/classes/{cls['id']}").status_code == 404          # not a member yet
    assert c["ali"].get("/api/classes").json["pending"][0]["class_name"] == "2BAC 1"
    assert c["ali"].get(f"/api/classes/{cls['id']}/requests").status_code == 404
    reqs = c["prof"].get(f"/api/classes/{cls['id']}/requests").json["requests"]
    assert [x["username"] for x in reqs] == ["ali"]
    assert c["prof2"].post(f"/api/classes/{cls['id']}/requests/{reqs[0]['id']}/approve", headers=H).status_code == 404
    assert c["prof"].post(f"/api/classes/{cls['id']}/requests/{reqs[0]['id']}/approve", headers=H).json["ok"]
    assert c["ali"].get(f"/api/classes/{cls['id']}").status_code == 200
    # reject
    c["sara"].post("/api/classes/join", json={"code": cls["code"]}, headers=H)
    rid = c["prof"].get(f"/api/classes/{cls['id']}/requests").json["requests"][0]["id"]
    c["prof"].post(f"/api/classes/{cls['id']}/requests/{rid}/reject", headers=H)
    assert c["sara"].get(f"/api/classes/{cls['id']}").status_code == 404 and c["sara"].get("/api/classes").json["pending"] == []


def test_bulk_add_groups_and_export(app):
    ids, c, cls = _setup(app)
    r = c["prof"].post(f"/api/classes/{cls['id']}/members/add", json={"names": "username\nali\nSARA; prof2\ninconnu\nali"}, headers=H).json["report"]
    assert sorted(r["added"]) == ["Ali", "Sara"] and r["not_student"] == ["prof2"] and r["unknown"] == ["inconnu"]
    assert c["ali"].post(f"/api/classes/{cls['id']}/members/add", json={"names": "omar"}, headers=H).status_code == 403
    assert c["prof"].patch(f"/api/classes/{cls['id']}/members/{ids['ali']}", json={"group": "  Groupe  A "}, headers=H).json["group"] == "Groupe A"
    members = c["prof"].get(f"/api/classes/{cls['id']}").json["members"]
    assert next(m for m in members if m["id"] == ids["ali"])["group"] == "Groupe A"
    assert "group" not in c["sara"].get(f"/api/classes/{cls['id']}").json["members"][0]       # students don't see groups
    with app.app_context():
        u = db.session.get(ClassMember, ClassMember.query.filter_by(user_id=ids["sara"]).one().id).user
        u.full_name = "=HYPERLINK(\"x\")"; db.session.commit()
    csv = c["prof"].get(f"/api/classes/{cls['id']}/export")
    text = csv.data.decode("utf-8-sig")
    assert csv.status_code == 200 and "Groupe A" in text and "'=HYPERLINK" in text          # formula neutralised
    assert c["ali"].get(f"/api/classes/{cls['id']}/export").status_code == 403


def test_rubric_grading_return_inbox_duplicate_remind(app):
    ids, c, cls = _setup(app)
    c["prof"].post(f"/api/classes/{cls['id']}/members/add", json={"names": "ali\nsara"}, headers=H)
    bad = c["prof"].post(f"/api/classes/{cls['id']}/assignments", headers=H,
                         json={"kind": "task", "title": "T", "rubric": [{"label": "", "points": 2}]})
    assert bad.status_code == 400
    a = c["prof"].post(f"/api/classes/{cls['id']}/assignments", headers=H, json={
        "kind": "task", "title": "Schéma", "rubric": [{"label": "Titre", "points": 2}, {"label": "Légendes", "points": "6"}]}).json["assignment"]
    assert [x["points"] for x in a["rubric"]] == [2, 6]
    sub = c["ali"].post(f"/api/assignments/{a['id']}/submit", headers=H, content_type="multipart/form-data",
                        data={"text": "Mon schéma"}).json["assignment"]["mine"]

    box = c["prof"].get("/api/teacher/inbox").json
    assert box["counts"]["to_grade"] == 1 and box["items"][0]["student"] == "Ali" and box["items"][0]["rubric_def"][1]["label"] == "Légendes"
    assert c["ali"].get("/api/teacher/inbox").json["items"] == []

    over = c["prof"].post(f"/api/submissions/{sub['id']}/grade", json={"rubric": {"1": 7}}, headers=H)
    assert over.status_code == 400
    g = c["prof"].post(f"/api/submissions/{sub['id']}/grade", json={"rubric": {"0": 2, "1": "4,5"}, "feedback": "Légendes incomplètes",
                                                                    "return_for_revision": True}, headers=H).json["submission"]
    assert g["grade"] == round(20 * 6.5 / 8, 2) and g["status"] == "returned" and g["rubric"] == {"0": 2.0, "1": 4.5}
    assert c["prof"].get("/api/teacher/inbox?state=returned").json["counts"]["returned"] == 1
    again = c["ali"].post(f"/api/assignments/{a['id']}/submit", headers=H, content_type="multipart/form-data", data={"text": "Corrigé"})
    assert again.json["assignment"]["mine"]["status"] == "submitted"
    with app.app_context():
        assert AuditLog.query.filter_by(action="submission.grade").count() == 1                # grade history
        assert Notification.query.filter(Notification.title.like("%À reprendre%")).count() == 1

    assert c["prof"].post(f"/api/assignments/{a['id']}/remind", json={}, headers=H).json["sent"] == 1    # only Sara
    cls2 = c["prof"].post("/api/classes", json={"name": "2BAC 2"}, headers=H).json["classroom"]
    dup = c["prof"].post(f"/api/assignments/{a['id']}/duplicate", json={"class_id": cls2["id"]}, headers=H).json["assignment"]
    assert dup["class_id"] == cls2["id"] and dup["closed"] and dup["rubric"] == a["rubric"]
    other = c["prof2"].post("/api/classes", json={"name": "X"}, headers=H).json["classroom"]
    assert c["prof"].post(f"/api/assignments/{a['id']}/duplicate", json={"class_id": other["id"]}, headers=H).status_code == 404
