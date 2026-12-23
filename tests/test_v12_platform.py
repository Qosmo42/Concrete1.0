"""v12: exam library & exam room, universal dashboard, my virtual classes, subject filters on personal items."""
import pytest

from backend.extensions import db
from backend.models import BacExam, Chapter, Document, Note, SciItem
from tests.conftest import H, login_as, make_user


@pytest.fixture()
def lib(app):
    from backend.seed import load_library
    from backend.services import subjects as subj
    with app.app_context():
        load_library()
        subj.ensure_catalog()
        subj.backfill_svt()
        db.session.commit()
        from backend.seed import subjects as subject_library
        subject_library.load()


def _exam(app, subject="math", branch="", with_doc=True, **kw):
    with app.app_context():
        doc = None
        if with_doc:
            doc = Document(title="Sujet", original_filename="s.pdf", stored_filename=f"x{subject}{branch}.pdf", kind="examen",
                           status="ready", published=True, subject_slug=subject)
            corr = Document(title="Corrigé", original_filename="c.pdf", stored_filename=f"c{subject}{branch}.pdf", kind="examen",
                            status="ready", published=True, subject_slug=subject)
            db.session.add_all([doc, corr])
            db.session.flush()
        e = BacExam(year=2024, title=f"BAC {subject} 2024", subject_slug=subject, branch=branch, published=True,
                    subject_document_id=doc.id if doc else None, correction_document_id=corr.id if doc else None,
                    parts_json='[{"title": "Exercice 1", "points": 8}, {"title": "Exercice 2", "points": 12}]', **kw)
        db.session.add(e)
        db.session.commit()
        return e.id


def test_exam_library_filters_and_exam_room(app, lib):
    if "examen" not in Document.KINDS:
        pytest.skip("document kind")
    math_id = _exam(app, "math", exam_type="national", session="normale", duration_min=180)
    _exam(app, "pc", branch="pc", exam_type="regional", session="rattrapage", region="Casablanca-Settat")
    no_doc = _exam(app, "philo", with_doc=False)
    client = app.test_client()
    # subjects never mix
    assert [e["subject_slug"] for e in client.get("/api/bac-exams?subject=math").json["exams"]] == ["math"]
    pc = client.get("/api/bac-exams?subject=pc&exam_type=regional&session=rattrapage").json["exams"]
    assert len(pc) == 1 and pc[0]["region"] == "Casablanca-Settat"
    assert client.get("/api/bac-exams?subject=svt").json["exams"] == []
    assert client.get("/api/bac-exams?subject=pc&exam_type=national").json["exams"] == []

    make_user(app, "eleve", "student")
    c = login_as(app, "eleve")
    assert c.post(f"/api/bac-exams/{no_doc}/attempts", headers=H).status_code == 400   # paper not hosted
    r = c.post(f"/api/bac-exams/{math_id}/attempts", headers=H)
    assert r.status_code == 201 and r.json["attempt"]["max_score"] == 20
    aid = r.json["attempt"]["id"]
    assert c.post(f"/api/bac-exams/{math_id}/attempts", headers=H).json["attempt"]["id"] == aid     # resume
    # correction hidden until submission
    assert c.get(f"/api/exam-attempts/{aid}").json["exam"]["correction"] is None
    assert c.patch(f"/api/exam-attempts/{aid}", json={"answers": {"0": "f'(x)=2x", "9": "ignored"}, "duration_s": 600},
                   headers=H).status_code == 200
    assert c.get(f"/api/exam-attempts/{aid}").json["attempt"]["answers"] == {"0": "f'(x)=2x"}
    assert c.post(f"/api/exam-attempts/{aid}/score", json={"score": 10}, headers=H).status_code == 400   # not submitted
    sub = c.post(f"/api/exam-attempts/{aid}/submit", json={"answers": {"0": "f'(x)=2x", "1": "u_n"}}, headers=H).json
    assert sub["attempt"]["status"] == "submitted" and sub["exam"]["correction"]["title"] == "Corrigé"
    assert c.patch(f"/api/exam-attempts/{aid}", json={"answers": {}}, headers=H).status_code == 400
    assert c.post(f"/api/exam-attempts/{aid}/score", json={"score": 25}, headers=H).status_code == 400
    assert c.post(f"/api/exam-attempts/{aid}/score", json={"score": 14}, headers=H).json["attempt"]["percent"] == 70
    stats = c.get("/api/exam-attempts?subject=math").json["stats"]
    assert stats["submitted"] == 1 and stats["average_percent"] == 70 and stats["by_subject"]["math"]["count"] == 1
    assert c.get("/api/bac-exams?subject=math").json["exams"][0]["my_attempt"]["score"] == 14
    # attempts are private
    make_user(app, "autre", "student")
    assert login_as(app, "autre").get(f"/api/exam-attempts/{aid}").status_code == 404


def test_professor_exam_defaults_to_own_subject(app, lib):
    make_user(app, "pmath", "professor", subject_slugs="math")
    p = login_as(app, "pmath")
    r = p.post("/api/admin/bac-exams", json={"year": 2023, "title": "BAC maths", "exam_type": "regional", "region": "Fès",
                                             "duration_min": 180, "parts": [{"title": "Exercice 1", "points": 4}]}, headers=H)
    assert r.status_code == 201, r.json
    e = r.json["exam"]
    assert e["subject_slug"] == "math" and e["exam_type"] == "regional" and e["parts"][0]["points"] == 4
    assert p.post("/api/admin/bac-exams", json={"year": 2023, "title": "x", "subject": "svt"}, headers=H).status_code in (400, 403)
    assert p.post("/api/admin/bac-exams", json={"year": 2023, "title": "x", "exam_type": "fake"}, headers=H).status_code == 400


def test_dashboard_real_data_and_branch(app, lib):
    make_user(app, "salma", "student", branch="sh")
    c = login_as(app, "salma")
    d = c.get("/api/me/dashboard").json
    assert d["branch"]["slug"] == "sh"
    assert {s["slug"] for s in d["subjects"]} == {"anglais", "philo"}       # only the branch's subjects
    assert d["stats"]["lessons_done"] == 0 and d["recent_lessons"] == [] and d["assignments"] == []
    assert all(n["subject"] in ("anglais", "philo") for n in d["next_lessons"])
    lid = d["next_lessons"][0]["lesson_id"]
    c.get(f"/api/lessons/{lid}")
    c.post(f"/api/lessons/{lid}/complete", headers=H)
    d2 = c.get("/api/me/dashboard").json
    assert d2["stats"]["lessons_done"] == 1
    assert app.test_client().get("/api/me/dashboard").status_code == 401


def test_my_virtual_classes_and_class_progress_subject(app, lib):
    make_user(app, "prof", "professor", subject_slugs="math")
    make_user(app, "ali", "student")
    p, s = login_as(app, "prof"), login_as(app, "ali")
    cls = p.post("/api/classes", json={"name": "2BAC SM 1", "subject": "math"}).json["classroom"]
    assert s.post("/api/classes/join", json={"code": cls["code"]}).status_code in (200, 201)
    assert s.get("/api/live-sessions").json["sessions"] == []
    p.post(f"/api/classes/{cls['id']}/live-sessions", json={"title": "Limites", "start_now": True})
    mine = s.get("/api/live-sessions").json
    assert len(mine["live"]) == 1 and mine["live"][0]["subject"] == "math" and mine["live"][0]["class_name"] == "2BAC SM 1"
    prog = p.get(f"/api/classes/{cls['id']}/progress").json
    with app.app_context():
        svt_ids = {c.id for c in Chapter.query.filter(Chapter.subject_id == 1)}
    assert prog["chapters"] and not ({c["id"] for c in prog["chapters"]} & svt_ids)


def test_notes_and_bookmarks_by_subject(app, lib):
    uid = make_user(app, "nora", "student")
    with app.app_context():
        math_ch = Chapter.query.filter(Chapter.slug.like("m-%")).first().id
        svt_ch = Chapter.query.filter(Chapter.subject_id == 1).first().id
        db.session.add_all([Note(user_id=uid, title="maths", chapter_id=math_ch), Note(user_id=uid, title="svt", chapter_id=svt_ch),
                            Note(user_id=uid, title="général"),
                            SciItem(user_id=uid, kind="bookmark", title="bm maths", chapter_id=math_ch),
                            SciItem(user_id=uid, kind="bookmark", title="bm svt", chapter_id=svt_ch)])
        db.session.commit()
    c = login_as(app, "nora")
    assert {n["title"] for n in c.get("/api/notes?subject=math").json["notes"]} == {"maths", "général"}
    assert {i["title"] for i in c.get("/api/sci-items?kind=bookmark&subject=svt").json["items"]} == {"bm svt"}
    rm = c.get("/api/resource-map?subject=philo").json["chapters"]
    assert rm and all(r["id"] not in (math_ch, svt_ch) for r in rm)
