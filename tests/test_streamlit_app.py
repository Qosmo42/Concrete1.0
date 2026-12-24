"""Phase 6 smoke tests: run the real Streamlit script headless (no browser, no Gemini calls)."""

from __future__ import annotations

from pathlib import Path

import pytest

pytest.importorskip("streamlit")
from streamlit.testing.v1 import AppTest  # noqa: E402

import app.db as db_mod  # noqa: E402
import app.diagnosis as diagnosis_mod  # noqa: E402
from app import charts  # noqa: E402
from app.catalog import ChapterInfo, load_catalog  # noqa: E402
from app.db import Database  # noqa: E402
from tests.test_diagnosis import CATALOG, make_quiz  # noqa: E402

APP = str(Path(__file__).resolve().parent.parent / "streamlit_app.py")


@pytest.fixture
def db(tmp_path, monkeypatch) -> Database:
    database = Database(tmp_path / "ui.db")
    monkeypatch.setattr(db_mod, "get_db", lambda path=None: database)
    monkeypatch.setattr(diagnosis_mod, "load_section_catalog", lambda chapter_key: CATALOG)
    monkeypatch.setattr(ChapterInfo, "index_ready", property(lambda self: True))
    return database


def run(at: AppTest) -> AppTest:
    at.run(timeout=30)
    assert not at.exception, [e.value for e in at.exception]
    return at


def test_first_visit_asks_for_a_name(db):
    at = run(AppTest.from_file(APP))
    assert any("Enter your name" in i.value for i in at.info)


def test_login_and_ask_page(db):
    at = run(AppTest.from_file(APP))
    at.sidebar.text_input[0].input("  Asha ")
    at.sidebar.button[0].click()
    run(at)
    assert any("Signed in as **Asha**" in m.value for m in at.sidebar.markdown)
    assert at.text_area[0].label == "Your question"
    assert db.get_or_create_student("asha").name == "Asha"


def test_bad_name_shows_error(db):
    at = run(AppTest.from_file(APP))
    at.sidebar.text_input[0].input("<script>")
    at.sidebar.button[0].click()
    run(at)
    assert at.sidebar.error


def test_progress_page_with_history(db):
    chapter_key = load_catalog().chapters[0].chapter_key
    student = db.get_or_create_student("Asha")
    for quiz_id, right in (("q1", [False, False, True, True, False]), ("q2", [True] * 5)):
        quiz = make_quiz(quiz_id, ["5.3"] * 4 + ["5.2.1"])
        quiz.chapter_key = chapter_key
        diagnosis_mod.register_quiz(db, student.id, quiz)
        diagnosis_mod.submit_quiz(db, quiz_id, student.id, {n: 0 if ok else 1 for n, ok in enumerate(right, 1)},
                                  catalog=CATALOG)

    at = AppTest.from_file(APP)
    at.session_state["student"] = student
    run(at)
    run(at.switch_page("ui/progress.py"))
    metrics = {m.label: m.value for m in at.metric}
    assert metrics == {"Quizzes taken": "2", "Recent accuracy": "70%", "Weak sections": "1"}
    assert any("Re-read Section 5.2.1" in m.value for m in at.markdown)


def test_quiz_page_without_quiz_points_to_ask(db):
    at = AppTest.from_file(APP)
    at.session_state["student"] = db.get_or_create_student("Asha")
    run(at)
    run(at.switch_page("ui/quiz.py"))
    assert any("Ask a doubt first" in i.value for i in at.info)


def test_section_chart_has_one_row_per_section(db):
    student = db.get_or_create_student("Asha")
    quiz = make_quiz("q1", ["5.3", "5.2.1", "5.4.1"])
    diagnosis_mod.register_quiz(db, student.id, quiz)
    diagnosis_mod.submit_quiz(db, "q1", student.id, {1: 0, 2: 1, 3: 0}, catalog=CATALOG)
    progress = diagnosis_mod.student_progress(db, student.id, quiz.chapter_key, catalog=CATALOG)
    spec = charts.section_accuracy_chart(progress, "dark").to_dict()
    assert spec["height"] == {"step": charts.ROW_PX}
    assert len(charts.sections_frame(progress)) == 3
    assert "5.2.1 Autotrophic Nutrition  (weak)" in charts.sections_frame(progress)["Section"].tolist()
