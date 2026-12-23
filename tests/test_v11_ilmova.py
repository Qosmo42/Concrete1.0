"""v11 Ilmova: subjects & branches, Bearer tokens, professor subject scoping, subject spaces, tutor prompts."""
import pytest

from backend.extensions import db
from backend.models import Chapter, Room, User
from tests.conftest import NO_CSRF, H, login_as, make_user


@pytest.fixture()
def full_lib(app):
    from backend.seed import load_library
    from backend.seed import subjects as subject_library
    from backend.services import subjects as subj
    with app.app_context():
        load_library()
        subj.ensure_catalog()
        subj.backfill_svt()
        db.session.commit()
        return subject_library.load()


def test_catalogue_and_branch_filter(app, client, full_lib):
    from backend.seed.subjects import counts
    assert full_lib["chapters"] == sum(c["chapters"] for c in counts().values())
    subjects = {s["slug"]: s for s in client.get("/api/subjects").json["subjects"]}
    assert set(subjects) == {"svt", "math", "pc", "anglais", "philo"}
    assert subjects["math"]["chapter_count"] == 12 and "sm-b" in subjects["math"]["branches"]
    assert "sm-b" not in subjects["svt"]["branches"]          # SM-B has no SVT in our default mapping
    branches = {b["slug"] for b in client.get("/api/branches").json["branches"]}
    assert {"sm-a", "sm-b", "pc", "svt", "lettres"} <= branches

    # SM-only chapters (arithmetic, structures) are hidden from the PC branch
    pc_units = client.get("/api/programme?subject=math&branch=pc").json["units"]
    sm_units = client.get("/api/programme?subject=math&branch=sm-a").json["units"]
    count = lambda units: sum(len(u["chapters"]) for u in units)
    assert count(sm_units) == count(pc_units) + 2
    # No subject = SVT only, exactly as before v11 (old clients keep working)
    svt = client.get("/api/programme").json
    assert svt["subject"]["slug"] == "svt" and count(svt["units"]) == 17
    # quiz/exercises filters
    qs = client.get("/api/quiz?subject=philo&count=40").json["questions"]
    assert qs and all(q["chapter"] for q in qs)
    with app.app_context():
        philo_ids = {c.id for c in Chapter.query.filter(Chapter.slug.like("ph-%"))}
    assert {q["chapter_id"] for q in qs} <= philo_ids
    ex = client.get("/api/exercises?subject=math").json["exercises"]
    assert ex and all(e["chapter_id"] not in philo_ids for e in ex)


def test_student_branch_and_dashboard(app, client, full_lib):
    make_user(app, "eleve", "student")
    c = login_as(app, "eleve")
    assert c.patch("/api/me/branch", json={"branch": "nope"}).status_code == 400
    assert c.patch("/api/me/branch", json={"branch": "pc"}).json["branch"] == "pc"
    assert c.get("/api/auth/me").json["user"]["branch"] == "pc"
    # the student's branch is the default filter
    units = c.get("/api/programme?subject=math").json["units"]
    assert all(u["slug"] != "m-u3-specialite-sm" for u in units)
    dash = c.get("/api/subjects/math/dashboard").json
    assert dash["branch"] == "pc" and dash["progress"]["lessons_total"] == 10 and dash["chapters"]
    # anonymous visitors get the catalogue but no personal data
    anon = client.get("/api/subjects/philo/dashboard").json
    assert anon["progress"] is None and anon["teachers"] == []
    assert client.get("/api/subjects/unknown/dashboard").status_code == 404


def test_bearer_token_flow(app, client):
    make_user(app, "mobile", "student")
    bad = client.post("/api/auth/token", json={"username": "mobile", "password": "wrong"})
    assert bad.status_code == 401
    r = client.post("/api/auth/token", json={"username": "mobile", "password": "Passw0rd-ok", "device_name": "Pixel"},
                    headers=NO_CSRF)
    assert r.status_code == 201 and r.json["token"].startswith("ilm_") and r.json["user"]["username"] == "mobile"
    tok = {"Authorization": f"Bearer {r.json['token']}"}
    fresh = app.test_client()                                   # no cookie at all
    assert fresh.get("/api/auth/me", headers=tok).json["authenticated"] is True
    # unsafe request without X-SVT-Request works with a Bearer token...
    assert fresh.patch("/api/me/branch", json={"branch": "svt"}, headers={**tok, **NO_CSRF}).status_code == 200
    # ...but not with a cookie session
    cookie = login_as(app, "mobile")
    assert cookie.patch("/api/me/branch", json={"branch": "svt"}, headers=NO_CSRF).status_code == 403
    # a wrong token never falls back to the cookie
    assert cookie.get("/api/progress", headers={"Authorization": "Bearer nope"}).status_code == 401
    tokens = fresh.get("/api/auth/tokens", headers=tok).json["tokens"]
    assert len(tokens) == 1 and tokens[0]["device_name"] == "Pixel" and tokens[0]["current"]
    # password change / logout-all bumps session_version → token dies
    with app.app_context():
        u = User.query.filter_by(username="mobile").one()
        u.session_version += 1
        db.session.commit()
    assert fresh.get("/api/progress", headers=tok).status_code == 401
    # revoke
    r2 = client.post("/api/auth/token", json={"username": "mobile", "password": "Passw0rd-ok"}).json["token"]
    t2 = {"Authorization": f"Bearer {r2}"}
    assert fresh.delete("/api/auth/token", headers={**t2, **NO_CSRF}).status_code == 200
    assert fresh.get("/api/progress", headers=t2).status_code == 401


def test_professor_limited_to_their_subjects(app, admin_client, full_lib):
    pid = make_user(app, "prof_math", "professor")
    assert admin_client.put(f"/api/admin/users/{pid}/subjects", json={"subjects": ["math", "bogus"]}, headers=H).json["user"]["subjects"] == ["math"]
    p = login_as(app, "prof_math")
    assert p.post("/api/admin/chapters", json={"title": "Matrices", "subject": "math", "branches": ["sm-a"]}, headers=H).status_code == 201
    assert p.post("/api/admin/chapters", json={"title": "Cellule", "subject": "svt"}, headers=H).status_code == 403
    with app.app_context():
        math_ch = Chapter.query.filter_by(slug="m-c3-suites").one().id
        svt_ch = Chapter.query.filter_by(slug="c9-hardy-weinberg").one().id
        svt_lesson = Chapter.query.get(svt_ch).lessons[0].id
        math_lesson = Chapter.query.get(math_ch).lessons[0].id
    # the AI library of their own subject can be reviewed, not the others'
    assert p.patch(f"/api/admin/lessons/{math_lesson}", json={"verified": True}, headers=H).status_code == 200
    assert p.patch(f"/api/admin/lessons/{svt_lesson}", json={"verified": True}, headers=H).status_code == 403
    q = {"chapter_id": svt_ch, "prompt": "?", "choices": ["a", "b"], "answer": [0]}
    assert p.post("/api/admin/questions", json=q, headers=H).status_code == 400
    assert p.post("/api/admin/questions", json=q | {"chapter_id": math_ch}, headers=H).status_code == 201
    subs = p.get("/api/teacher/subjects").json
    assert subs["restricted"] and [s["slug"] for s in subs["subjects"]] == ["math"]


def test_contact_teacher_and_subject_space(app, full_lib):
    tid = make_user(app, "prof_philo", "professor", subject_slugs="philo")
    make_user(app, "eleve1", "student")
    make_user(app, "eleve2", "student")
    s1, s2, t = login_as(app, "eleve1"), login_as(app, "eleve2"), login_as(app, "prof_philo")
    teachers = s1.get("/api/subjects/philo/teachers").json["teachers"]
    assert [x["id"] for x in teachers] == [tid]
    room = s1.post("/api/subjects/philo/contact", json={"teacher_id": tid}).json["room"]
    assert s1.post("/api/subjects/philo/contact", json={"teacher_id": tid}).json["room"]["id"] == room["id"]   # reused
    assert s1.post("/api/subjects/math/contact", json={"teacher_id": tid}).status_code == 400                 # not a math teacher
    # the private conversation is invisible to another student
    assert s2.get(f"/api/messages/rooms/{room['id']}").status_code == 404
    space = s1.post("/api/subjects/philo/space").json["room"]
    assert s2.post("/api/subjects/philo/space").json["room"]["id"] == space["id"]
    t.post("/api/subjects/philo/space")
    with app.app_context():
        r = db.session.get(Room, space["id"])
        admins = {m.user.username for m in r.members if m.is_admin}
    assert r.subject_slug == "philo" and admins == {"prof_philo"}
    assert s2.post(f"/api/messages/rooms/{space['id']}/messages", json={"body": "Bonjour"}).status_code == 201


def test_videos_filtered_by_subject(app, admin_client, full_lib):
    r = admin_client.post("/api/videos", json={"title": "Les complexes", "link": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                                               "subject": "math", "difficulty": 3, "branches": ["sm-a", "x"]}, headers=H)
    assert r.status_code == 201 and r.json["video"]["subject"] == "math" and r.json["video"]["branches"] == ["sm-a"]
    vids = admin_client.get("/api/videos?subject=math").json["videos"]
    assert [v["title"] for v in vids] == ["Les complexes"]
    assert admin_client.get("/api/videos?subject=math&difficulty=1").json["videos"] == []
    assert admin_client.get("/api/videos?subject=math&branch=pc").json["videos"] == []


def test_tutor_prompt_is_subject_aware():
    from backend.services.prompts import build_messages, detect_subject
    from backend.services.retrieval import RetrievalResult
    empty = RetrievalResult([], [], 0.0)
    system = build_messages("Résous y'' + 4y = 0", "etapes", empty, [], subject="math")[0]["content"]
    assert "LaTeX" in system and "Mathématiques (choisie" in system and "Résolution pas à pas" in system
    auto = build_messages("Explique la liberté chez Sartre", "simple", empty, [])[0]["content"]
    assert "Philosophie (détectée" in auto
    assert "N'invente JAMAIS" in system and "corrigé officiel du BAC" in system
    assert detect_subject("calcule la demi-vie du noyau") == "pc"


def test_v11_filters_register_and_admin_catalogue(app, client, full_lib):
    # sign-up can carry the BAC branch; an unknown branch is ignored
    r = client.post("/api/auth/register", json={"full_name": "Nora", "username": "nora", "password": "Passw0rd-ok!x", "branch": "sm-b"})
    assert r.status_code in (200, 201), r.json
    assert client.get("/api/auth/me").json["user"]["branch"] == "sm-b"
    # lessons and dictionary filter by subject
    with app.app_context():
        philo_ids = {c.id for c in Chapter.query.filter(Chapter.slug.like("ph-%"))}
    lessons = client.get("/api/lessons?subject=philo").json["lessons"]
    assert lessons
    with app.app_context():
        from backend.models import Lesson
        assert all(db.session.get(Lesson, row["id"]).chapter_id in philo_ids for row in lessons)
    terms = client.get("/api/terms?subject=anglais").json["terms"]
    all_terms = client.get("/api/terms").json["terms"]
    assert terms and len(terms) < len(all_terms)
    assert client.get("/api/documents?subject=math").json["documents"] == []
    # branch=me uses the logged-in student's branch (SM-B has no SVT)
    assert client.get("/api/videos?branch=me").status_code == 200
    # admins can list switched-off subjects with ?all=1; others never see them
    make_user(app, "chef", "admin")
    admin = login_as(app, "chef")
    assert admin.patch("/api/admin/subjects/philo", json={"active": False}, headers=H).status_code == 200
    assert "philo" not in {s["slug"] for s in client.get("/api/subjects?all=1").json["subjects"]}
    assert "philo" in {s["slug"] for s in admin.get("/api/subjects?all=1").json["subjects"]}
    assert admin.patch("/api/admin/subjects/philo", json={"active": True}, headers=H).status_code == 200
