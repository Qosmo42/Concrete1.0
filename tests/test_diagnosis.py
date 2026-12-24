"""Phase 5 tests: SQLite storage, grading, weak-topic rules and progress over time."""

from __future__ import annotations

import sqlite3
from types import SimpleNamespace

import pytest

from app.db import Database, normalize_student_name
from app.diagnosis import (
    SectionInfo,
    build_section_catalog,
    grade,
    register_quiz,
    section_stats,
    student_progress,
    submit_quiz,
)
from app.schemas import MCQ

CHAPTER = "test_chapter"
CATALOG = {
    "5.2.1": SectionInfo("5.2.1", "Autotrophic Nutrition", 81, 84),
    "5.3": SectionInfo("5.3", "Respiration", 87, 91),
    "5.4.1": SectionInfo("5.4.1", "Transportation in Human Beings", 91, 94),
}


@pytest.fixture
def db(tmp_path) -> Database:
    return Database(tmp_path / "test.db")


def mcq(n: int, section: str, difficulty: str = "easy") -> MCQ:
    return MCQ(question=f"Test question number {n} about {section}?",
               options=[f"right {n}", f"wrong a {n}", f"wrong b {n}", f"wrong c {n}"],
               correct_index=0, explanation=f"Because the book says so ({n}).",
               section_id=section, difficulty=difficulty)


def make_quiz(quiz_id: str, sections: list[str]) -> SimpleNamespace:
    return SimpleNamespace(quiz_id=quiz_id, chapter_key=CHAPTER, topic="test topic", language="english",
                           questions=[mcq(i, s) for i, s in enumerate(sections, start=1)])


def take(db, student_id, quiz_id, sections, right: list[bool], now="2026-12-20T10:00:00+00:00"):
    """Register a quiz and answer it: True = pick the correct option (0), False = pick option 1."""
    register_quiz(db, student_id, make_quiz(quiz_id, sections))
    responses = {n: (0 if ok else 1) for n, ok in enumerate(right, start=1)}
    return submit_quiz(db, quiz_id, student_id, responses, catalog=CATALOG, now=now)


# ---------------------------------------------------------------- students
@pytest.mark.parametrize("raw, expected", [("  Asha   Kumari ", "Asha Kumari"), ("राम", "राम"), ("O'Neil-2", "O'Neil-2")])
def test_valid_names(raw, expected):
    assert normalize_student_name(raw) == expected


@pytest.mark.parametrize("raw", ["", "   ", "x" * 41, "Robert'); DROP TABLE students;--", "..."])
def test_invalid_names(raw):
    with pytest.raises(ValueError):
        normalize_student_name(raw)


def test_same_name_any_case_is_same_student(db):
    assert db.get_or_create_student("Asha").id == db.get_or_create_student("  ASHA ").id
    assert db.get_or_create_student("Ravi").id != db.get_or_create_student("Asha").id


# ---------------------------------------------------------------- grading
def test_grade_marks_right_wrong_and_skipped():
    results = grade([mcq(1, "5.3"), mcq(2, "5.3"), mcq(3, "5.3")], {1: 0, 2: 3})
    assert [r.is_correct for r in results] == [True, False, False]
    assert [r.skipped for r in results] == [False, False, True]


def test_grade_rejects_impossible_option():
    with pytest.raises(ValueError):
        grade([mcq(1, "5.3")], {1: 7})


# ---------------------------------------------------------------- submit
def test_submit_saves_every_answer_and_reports(db):
    sid = db.get_or_create_student("Asha").id
    report = take(db, sid, "q1", ["5.3", "5.3", "5.2.1", "5.2.1", "5.4.1"], [True, True, False, False, True])

    assert (report.score, report.total, report.percent) == (3, 5, 60)
    assert [s.section.section_id for s in report.weak_sections] == ["5.2.1"]   # 0/2
    assert report.suggestions == [
        "Re-read Section 5.2.1 Autotrophic Nutrition (pp. 81-84): you got 0/2 right (based on few questions so far)."
    ]
    rows = db.list_answers(sid, CHAPTER)
    assert len(rows) == 5
    assert {r["parent_section_id"] for r in rows} == {"5.3", "5.2", "5.4"}
    assert rows[2]["chosen_index"] == 1 and rows[2]["correct"] == 0


def test_double_submit_counts_once(db):
    sid = db.get_or_create_student("Asha").id
    first = take(db, sid, "q1", ["5.3"] * 5, [True] * 5)
    again = submit_quiz(db, "q1", sid, {n: 1 for n in range(1, 6)}, catalog=CATALOG)   # different answers!
    assert again.already_submitted and again.attempt_id == first.attempt_id
    assert again.score == 5                                    # the first submission stands
    assert len(db.list_answers(sid, CHAPTER)) == 5


def test_cannot_submit_someone_elses_quiz(db):
    asha, ravi = db.get_or_create_student("Asha").id, db.get_or_create_student("Ravi").id
    register_quiz(db, asha, make_quiz("q1", ["5.3"]))
    with pytest.raises(PermissionError):
        submit_quiz(db, "q1", ravi, {1: 0}, catalog=CATALOG)
    with pytest.raises(ValueError):
        submit_quiz(db, "nope", asha, {1: 0}, catalog=CATALOG)


def test_attempt_and_answers_saved_atomically(db):
    sid = db.get_or_create_student("Asha").id
    register_quiz(db, sid, make_quiz("q1", ["5.3"]))
    stored = db.get_quiz("q1")
    bad_row = {"question_no": 1, "question": "q", "section_id": "5.3", "parent_section_id": "5.3",
               "difficulty": "easy", "chosen_index": 0, "correct_index": 0, "correct": 5}   # violates CHECK
    with pytest.raises(sqlite3.IntegrityError):
        db.save_attempt(stored, 1, [bad_row])
    assert db.find_attempt_id("q1") is None        # the attempt row was rolled back too


# ---------------------------------------------------------------- weak-topic rules
def test_sixty_percent_is_not_weak_but_below_is():
    rows = [{"section_id": "5.3", "correct": c} for c in (1, 1, 1, 0, 0)] + \
           [{"section_id": "5.2.1", "correct": c} for c in (1, 1, 0, 0, 0)]
    stats = {s.section.section_id: s for s in section_stats(rows, CATALOG)}
    assert stats["5.3"].accuracy == 0.6 and not stats["5.3"].is_weak
    assert stats["5.2.1"].accuracy == 0.4 and stats["5.2.1"].is_weak


def test_recent_window_lets_a_student_recover():
    rows = [{"section_id": "5.3", "correct": 0}] * 10 + [{"section_id": "5.3", "correct": 1}] * 10
    assert section_stats(rows, CATALOG, window=10)[0].accuracy == 1.0
    assert section_stats(rows, CATALOG, window=None)[0].accuracy == 0.5


def test_unknown_section_still_reported():
    stat = section_stats([{"section_id": "9.9", "correct": 0}], CATALOG)[0]
    assert stat.section.label == "Section 9.9 Section 9.9" and stat.is_weak


def test_catalog_gives_heading_only_parent_its_childrens_pages():
    chunks = [SimpleNamespace(section_id="5.4.1", section_title="In Humans", page_start=91, page_end=94),
              SimpleNamespace(section_id="5.4.2", section_title="In Plants", page_start=94, page_end=96)]
    manifest = {"sections": [{"section_id": "5.4", "section_title": "Transportation"}]}
    catalog = build_section_catalog(chunks, manifest)
    assert catalog["5.4"].label == "Section 5.4 Transportation (pp. 91-96)"
    assert catalog["5.4.1"].page_label == "pp. 91-94"


# ---------------------------------------------------------------- progress over time
def test_progress_history_and_running_accuracy(db):
    sid = db.get_or_create_student("Asha").id
    take(db, sid, "q1", ["5.3"] * 4 + ["5.2.1"], [False, False, True, True, False], now="2026-12-20T10:00:00+00:00")
    take(db, sid, "q2", ["5.3"] * 4 + ["5.2.1"], [True, True, True, True, True], now="2026-12-21T10:00:00+00:00")

    progress = student_progress(db, sid, CHAPTER, catalog=CATALOG)
    assert [(h["attempt_no"], h["percent"]) for h in progress.history] == [(1, 40), (2, 100)]
    resp = [t["accuracy"] for t in progress.timeline if t["section_id"] == "5.3"]
    assert resp == [0.5, 0.75]                      # 2/4, then 6/8
    assert progress.total_answers == 10
    assert {s.section.section_id: s.accuracy for s in progress.sections} == {"5.2.1": 0.5, "5.3": 0.75}
    assert [s.section.section_id for s in progress.weak] == ["5.2.1"]


def test_progress_is_per_student(db):
    asha, ravi = db.get_or_create_student("Asha").id, db.get_or_create_student("Ravi").id
    take(db, asha, "q1", ["5.3"], [True])
    assert student_progress(db, ravi, CHAPTER, catalog=CATALOG).total_answers == 0
