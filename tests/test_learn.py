"""v5: built-in AI library, QCM grading, flashcards, progress, revisions, review workflow."""
import sqlite3

import pytest

from backend.extensions import db
from backend.models import Lesson, Question, Term
from conftest import H, login_as, make_user


@pytest.fixture()
def lib(app):
    from backend.seed import load_library
    with app.app_context():
        created = load_library()
    return created


def test_library_loads_once_and_is_labelled(app, client, lib):
    from backend.seed import counts, load_library
    assert lib == counts()
    with app.app_context():
        assert load_library() == dict.fromkeys(lib, 0)          # idempotent, insert-only
        lesson = Lesson.query.filter_by(slug="l1-glycolyse-respiration").one()
        assert (lesson.origin, lesson.verified, lesson.published) == ("ai_draft", False, True)
    prog = client.get("/api/programme").json
    assert [u["exam_weight"] for u in prog["units"]] == [17, 19, 19, 11, 17, 18]
    first = prog["units"][0]["chapters"][0]
    assert first["question_count"] > 0 and first["lessons"][0]["origin"] == "ai_draft"


def test_library_never_overwrites_professor_edits(app, lib):
    from backend.seed import load_library
    with app.app_context():
        lesson = Lesson.query.filter_by(slug="l5-adn-support").one()
        lesson.content = "Version corrigée par le professeur"
        db.session.commit()
        load_library()
        assert db.session.get(Lesson, lesson.id).content == "Version corrigée par le professeur"


def test_quiz_hides_answers_and_grades_server_side(app, client, lib):
    quiz = client.get("/api/quiz?count=5").json
    assert len(quiz["questions"]) == 5
    assert all("answer" not in q and "explanation" not in q for q in quiz["questions"])
    with app.app_context():
        right = {q["id"]: db.session.get(Question, q["id"]).answer for q in quiz["questions"]}
    answers = [{"question_id": qid, "chosen": ans} for qid, ans in right.items()]
    answers[0]["chosen"] = [i for i in range(4) if [i] != right[answers[0]["question_id"]]][:1]
    r = client.post("/api/quiz/submit", json={"answers": answers}).json
    assert r["total"] == 5 and r["score"] == 4 and r["saved_attempt_id"] is None   # anonymous: not saved
    assert r["results"][0]["correct"] is False and "explanation" in r["results"][0]


def test_exam_mode_spans_all_units_with_time_limit(client, lib):
    quiz = client.get("/api/quiz?mode=exam&count=20").json
    assert len(quiz["questions"]) == 20 and quiz["time_limit_s"] == 20 * 60
    assert len({q["chapter_id"] for q in quiz["questions"]}) >= 6


def test_logged_in_attempt_feeds_progress_and_revisions(app, lib):
    make_user(app, "eleve", "student")
    c = login_as(app, "eleve")
    qs = c.get("/api/quiz?count=4").json["questions"]
    wrong = [{"question_id": q["id"], "chosen": [99]} for q in qs]
    assert c.post("/api/quiz/submit", json={"answers": wrong}, headers={"X-SVT-Request": None}).status_code == 403     # CSRF header required
    r = c.post("/api/quiz/submit", json={"answers": wrong, "mode": "practice", "duration_s": 60}, headers=H).json
    assert r["saved_attempt_id"] and r["score"] == 0
    lesson_id = c.get("/api/programme").json["units"][0]["chapters"][0]["lessons"][0]["id"]
    assert c.post(f"/api/lessons/{lesson_id}/complete", json={}, headers=H).json["completed"] is True
    p = c.get("/api/progress").json
    assert p["attempts"] == 1 and p["average"] == 0 and p["lessons_done"] == 1 and p["streak"] == 1
    assert {b["id"] for b in p["badges"] if b["earned"]} >= {"first_lesson", "first_quiz"}
    rev = c.get("/api/revisions").json
    assert rev["mistake_count"] == 4 and rev["weak_chapters"]
    review = c.get("/api/quiz?mode=review&count=10").json["questions"]
    assert {q["id"] for q in review} == {q["id"] for q in qs}


def test_progress_requires_login(client):
    assert client.get("/api/progress").status_code == 401
    assert client.get("/api/quiz?mode=review").status_code == 401


def test_flashcards_leitner_boxes(app, lib):
    make_user(app, "eleve", "student")
    c = login_as(app, "eleve")
    deck = c.get("/api/flashcards?limit=5").json
    assert deck["saved"] and len(deck["cards"]) == 5 and deck["new"] == lib["terms"]
    tid = deck["cards"][0]["term_id"]
    assert c.post(f"/api/flashcards/{tid}/review", json={"known": True}, headers=H).json["box"] == 2
    assert c.post(f"/api/flashcards/{tid}/review", json={"known": True}, headers=H).json["box"] == 3
    assert c.post(f"/api/flashcards/{tid}/review", json={"known": False}, headers=H).json["box"] == 1
    deck = c.get("/api/flashcards?limit=50").json
    assert tid not in {card["term_id"] for card in deck["cards"]}          # not due again until tomorrow
    assert deck["boxes"]["1"] == 1


def test_ai_draft_can_stay_published_unverified_but_staff_cannot(app, admin_client, lib):
    with app.app_context():
        ai_q = Question.query.filter_by(origin="ai_draft").first().id
    r = admin_client.patch(f"/api/admin/questions/{ai_q}", json={"verified": True}, headers=H)
    assert r.status_code == 200 and r.json["question"]["verified"]
    r = admin_client.patch(f"/api/admin/questions/{ai_q}", json={"verified": False}, headers=H)
    assert r.json["question"]["published"] is True                    # AI draft stays visible (labelled)
    chapter_id = r.json["question"]["chapter_id"]
    r = admin_client.post("/api/admin/questions", headers=H, json={
        "chapter_id": chapter_id, "kind": "qcm", "prompt": "Q ?", "choices": ["a", "b"], "answer": [1],
        "published": True})
    assert r.status_code == 400                                         # staff content: verify first
    r = admin_client.post("/api/admin/questions", headers=H, json={
        "chapter_id": chapter_id, "kind": "qcm", "prompt": "Q ?", "choices": ["a", "b"], "answer": [5]})
    assert r.status_code == 400


def test_professor_reviews_ai_library_but_cannot_delete_it(app, lib):
    pid = make_user(app, "prof", "professor")
    c = login_as(app, "prof")
    with app.app_context():
        lesson = Lesson.query.filter_by(origin="ai_draft").first().id
        term = Term.query.filter_by(origin="ai_draft").first().id
    r = c.patch(f"/api/admin/lessons/{lesson}", json={"verified": True}, headers=H)
    assert r.status_code == 200 and r.json["lesson"]["verified"]
    with app.app_context():
        assert db.session.get(Lesson, lesson).verified_by_id == pid
    assert c.get(f"/api/lessons/{lesson}").json["lesson"]["verified_by"] == "Prof"
    r = c.patch(f"/api/admin/lessons/{lesson}", json={"content": "Corrigé"}, headers=H)
    assert r.json["lesson"]["verified"] is False                        # editing resets verification
    assert c.delete(f"/api/admin/lessons/{lesson}", headers=H).status_code == 403
    assert c.delete(f"/api/admin/terms/{term}", headers=H).status_code == 403
    assert c.post("/api/admin/library/import", headers=H).status_code == 403   # import is admin-only
    assert c.get("/api/admin/library").json["loaded"]["lessons"]["verified"] == 0


def test_exercises_list_hides_correction(client, lib):
    rows = client.get("/api/exercises").json["exercises"]
    assert len(rows) == lib["exercises"] and all("correction" not in e for e in rows)
    detail = client.get(f"/api/exercises/{rows[0]['id']}").json["exercise"]
    assert detail["correction"]


def test_ai_library_sources_are_labelled_in_prompt(app, lib):
    from backend.services.prompts import build_messages
    from backend.services.retrieval import search
    with app.app_context():
        res = search("rôle du calcium dans la contraction du sarcomère")
        assert res.sources and res.sources[0].origin == "ai_draft"
        system = build_messages("q", "simple", res, [])[0]["content"]
    assert "rédigé par IA, NON vérifié par un professeur" in system


def test_v3_database_gets_library_without_losing_data(tmp_path, monkeypatch):
    old = tmp_path / "old.db"
    con = sqlite3.connect(old)
    con.executescript("""
      CREATE TABLE chapter (id INTEGER PRIMARY KEY, domain VARCHAR(20) NOT NULL, title VARCHAR(255) NOT NULL,
                            position INTEGER NOT NULL, published BOOLEAN NOT NULL,
                            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
      CREATE TABLE term (id INTEGER PRIMARY KEY, term_fr VARCHAR(255) NOT NULL, term_ar VARCHAR(255) NOT NULL,
                         definition TEXT NOT NULL, simple_explanation TEXT NOT NULL, related VARCHAR(500) NOT NULL,
                         lesson_id INTEGER, verified BOOLEAN NOT NULL, published BOOLEAN NOT NULL,
                         created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
      INSERT INTO chapter VALUES (1, 'biologie', 'Mon chapitre', 1, 1, '2026-01-01', '2026-01-01');
      INSERT INTO term VALUES (1, 'ATP', '', 'Ma définition', '', '', NULL, 1, 1, '2026-01-01', '2026-01-01');
    """)
    con.commit(); con.close()
    from backend import create_app
    from backend.config import TestConfig
    monkeypatch.setattr("backend.BASE_DIR", tmp_path)

    class Cfg(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{old}"
        UPLOAD_DIR = str(tmp_path / "up")
        AUTO_SEED_LIBRARY = True
    app = create_app(Cfg)
    c = app.test_client()
    prog = c.get("/api/programme").json
    assert len(prog["units"]) == 6 and prog["other_chapters"][0]["title"] == "Mon chapitre"
    atp = [t for t in c.get("/api/terms?q=ATP").json["terms"] if t["term_fr"] == "ATP"]
    assert len(atp) == 1 and atp[0]["definition"] == "Ma définition"   # staff term kept, no duplicate


def test_chapter_hub_and_resource_map(client, lib):
    rows = client.get("/api/resource-map").json["chapters"]
    assert len(rows) == lib["chapters"]
    muscle = next(r for r in rows if r["title"].startswith("Rôle du muscle"))
    assert muscle["visuals"]["models"] == 1 and "animation" in muscle["missing"]
    hub = client.get(f"/api/chapters/{muscle['id']}").json
    assert hub["visuals"]["models"] == ["sarcomere"] and hub["counts"]["questions"] > 0 and hub["lessons"]


def test_verified_backup_and_row_guard(tmp_path):
    import sqlite3
    from backend.migrations import make_verified_backup
    src = tmp_path / "a.db"
    con = sqlite3.connect(src)
    con.executescript("CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (1), (2);")
    con.commit(); con.close()
    out = make_verified_backup(str(src), tmp_path / "bk" / "a.db")
    assert sqlite3.connect(out).execute("SELECT COUNT(*) FROM t").fetchone()[0] == 2


def test_library_batch2_and_revision_sheet(app, client):
    """Batch 2 extras load insert-only, carry difficulty/examples, and feed the revision sheet."""
    from backend.extensions import db
    from backend.models import Chapter, Exercise, Question, Term
    from backend.seed import LIBRARY_VERSION, counts, load_library, stored_version, upgrade_library
    with app.app_context():
        created = upgrade_library()
        assert created["exercises"] == counts()["exercises"]
        assert stored_version() == LIBRARY_VERSION
        assert upgrade_library() is None                     # up to date: nothing re-inserted
        assert sum(load_library().values()) == 0              # idempotent
        c11 = Chapter.query.filter_by(slug="c11-espece").one()
        assert Exercise.query.filter_by(chapter_id=c11.id).count() >= 2
        assert {e.kind for e in Exercise.query} >= {"bac", "application", "graphique", "document", "schema"}
        assert Question.query.filter_by(slug="c2-muscle-x1").one().difficulty == 2
        term = Term.query.filter_by(term_fr="Centimorgan").one()
        assert term.example and term.related
        cid = c11.id
    sheet = client.get(f"/api/chapters/{cid}/fiche").get_json()
    assert sheet["lessons"][0]["key_points"] and sheet["terms"] and len(sheet["exercises"]) >= 2
    assert sheet["ai_content"] and sheet["unverified"] and sheet["weak_questions"] == []
    terms = client.get(f"/api/terms?chapter_id={cid}").get_json()["terms"]
    assert terms and all(t["chapter_id"] == cid for t in terms)
    assert client.get(f"/api/chapters/{cid}").get_json()["exercise_kinds"]


def test_library_upgrade_does_not_resurrect_deleted_batch1(app):
    """A v5 database (units present, no library_version) only receives batch 2."""
    from sqlalchemy import text
    from backend.extensions import db
    from backend.models import Question
    from backend.seed import load_library, upgrade_library
    with app.app_context():
        load_library(batches=(1,))
        db.session.delete(Question.query.filter_by(slug="c1-liberation-energie-q1").one())
        db.session.commit()
        db.session.execute(text("DELETE FROM schema_meta WHERE key = 'library_version'"))
        db.session.commit()
        created = upgrade_library()
        assert created["questions"] > 0 and created["lessons"] == 0
        assert Question.query.filter_by(slug="c1-liberation-energie-q1").first() is None


def test_resource_registry_matches_frontend():
    """Every id the backend announces for a chapter must exist in the frontend registries."""
    import re
    from pathlib import Path
    from backend.resources import CHAPTER_RESOURCES
    from backend.seed import UNITS
    root = Path(__file__).resolve().parents[1] / "frontend" / "src"
    registry = (root / "visuals" / "registry.js").read_text(encoding="utf-8")
    models = (root / "three" / "lab" / "models.js").read_text(encoding="utf-8")

    def ids(block_name, text):
        block = text.split(f"export const {block_name} = [", 1)[1].split("\n]", 1)[0]
        return set(re.findall(r"id: '([\w-]+)'", block))

    known = {"models": ids("MODELS", models), "animations": ids("ANIMATIONS", registry),
             "diagrams": ids("DIAGRAMS", registry), "labs": ids("LABS", registry)}
    slugs = {c["slug"] for u in UNITS for c in u["chapters"]}
    assert set(CHAPTER_RESOURCES) == slugs
    for slug, res in CHAPTER_RESOURCES.items():
        for kind, values in res.items():
            assert set(values) <= known[kind], (slug, kind, set(values) - known[kind])


def test_external_courses_are_links_to_known_chapters_only(client, lib):
    from backend.resources import CHAPTER_RESOURCES, EXTERNAL_COURSES
    assert set(EXTERNAL_COURSES) <= set(CHAPTER_RESOURCES)
    from backend.models import Chapter
    with client.application.app_context():
        chapter = Chapter.query.filter_by(slug="c16-metamorphisme").first()
        cid = chapter.id
    data = client.get(f"/api/chapters/{cid}").get_json()
    assert data["external_courses"][0]["url"] == "https://www.alloschool.com/element/48451"
    assert all(c["url"].startswith("https://") for c in data["external_courses"])
