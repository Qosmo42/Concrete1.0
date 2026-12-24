"""Grading, storage of attempts, and weak-topic diagnosis.

Flow:
    quiz generated  -> register_quiz()   saves the questions + answer key in SQLite
    student submits -> submit_quiz()     grades against the STORED key, saves one row per answer,
                                         returns score, explanations and weak sections
    progress page   -> student_progress() accuracy per section, attempt history, timeline

How "weak" is decided:
  * accuracy is computed per NCERT section (e.g. 5.2.1 Autotrophic Nutrition), because every MCQ
    is tagged with the section its answer comes from;
  * only the student's most recent RECENT_WINDOW answers in a section count, so a topic stops
    being "weak" once the student improves instead of being dragged down by old mistakes forever;
  * accuracy < WEAK_THRESHOLD (60%) -> weak -> "Re-read Section 5.2.1 ... (pp. 81-84)";
  * fewer than MIN_EVIDENCE answers -> still shown, but flagged as "based on few questions".
"""

from __future__ import annotations

import logging
import re
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from app.db import Database, StoredQuiz
from app.schemas import MCQ

log = logging.getLogger(__name__)

WEAK_THRESHOLD = 0.60
RECENT_WINDOW = 10
MIN_EVIDENCE = 3


# --------------------------------------------------------------------------------------------
# Section metadata (titles + pages), used to turn "5.2.1" into a useful suggestion
# --------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class SectionInfo:
    section_id: str
    title: str
    page_start: int | None
    page_end: int | None

    @property
    def page_label(self) -> str:
        if self.page_start is None:
            return ""
        return f"p. {self.page_start}" if self.page_start == self.page_end else f"pp. {self.page_start}-{self.page_end}"

    @property
    def label(self) -> str:
        pages = f" ({self.page_label})" if self.page_label else ""
        return f"Section {self.section_id} {self.title}{pages}"


def section_sort_key(section_id: str) -> tuple:
    """Natural order: 5.2 < 5.2.1 < 5.10 < summary."""
    if re.fullmatch(r"\d+(\.\d+)*", section_id):
        return (0, *(int(p) for p in section_id.split(".")))
    return (1, section_id)


def build_section_catalog(chunks: list[Any], manifest: dict) -> dict[str, SectionInfo]:
    """Titles and page ranges for every section, including heading-only parents like '5.4'."""
    pages: dict[str, list[int]] = defaultdict(list)
    titles: dict[str, str] = {}
    for c in chunks:
        pages[c.section_id] += [c.page_start, c.page_end]
        titles.setdefault(c.section_id, c.section_title)
    for s in manifest.get("sections", []):
        titles.setdefault(s["section_id"], s["section_title"])
    catalog = {}
    for sid, title in titles.items():
        own = pages.get(sid) or [p for child, ps in pages.items() if child.startswith(sid + ".") for p in ps]
        catalog[sid] = SectionInfo(sid, title, min(own) if own else None, max(own) if own else None)
    return catalog


def load_section_catalog(chapter_key: str) -> dict[str, SectionInfo]:
    from app.retriever import get_retriever  # imported lazily: grading itself needs no index

    retriever = get_retriever(chapter_key)
    return build_section_catalog(retriever.index.chunks, retriever.manifest)


# --------------------------------------------------------------------------------------------
# Result types
# --------------------------------------------------------------------------------------------
@dataclass
class QuestionResult:
    number: int
    question: str
    options: list[str]
    chosen_index: int | None
    correct_index: int
    explanation: str
    section_id: str
    difficulty: str

    @property
    def is_correct(self) -> bool:
        return self.chosen_index == self.correct_index

    @property
    def skipped(self) -> bool:
        return self.chosen_index is None


@dataclass
class SectionStat:
    section: SectionInfo
    attempted: int
    correct: int

    @property
    def accuracy(self) -> float:
        return self.correct / self.attempted if self.attempted else 0.0

    @property
    def is_weak(self) -> bool:
        return self.accuracy < WEAK_THRESHOLD

    @property
    def low_evidence(self) -> bool:
        return self.attempted < MIN_EVIDENCE


@dataclass
class AttemptReport:
    attempt_id: int
    quiz_id: str
    score: int
    total: int
    results: list[QuestionResult]
    quiz_sections: list[SectionStat]      # this quiz only
    overall_sections: list[SectionStat]   # recent answers across all quizzes in the chapter
    already_submitted: bool = False

    @property
    def percent(self) -> int:
        return round(100 * self.score / self.total) if self.total else 0

    @property
    def weak_sections(self) -> list[SectionStat]:
        return [s for s in self.overall_sections if s.is_weak]

    @property
    def suggestions(self) -> list[str]:
        return reread_suggestions(self.weak_sections)


@dataclass
class ProgressReport:
    sections: list[SectionStat]
    history: list[dict[str, Any]]         # one row per attempt
    timeline: list[dict[str, Any]]        # per attempt, per section: running accuracy
    total_answers: int = 0
    weak: list[SectionStat] = field(default_factory=list)

    @property
    def suggestions(self) -> list[str]:
        return reread_suggestions(self.weak)


# --------------------------------------------------------------------------------------------
# Core logic (pure functions: easy to test)
# --------------------------------------------------------------------------------------------
def grade(questions: list[MCQ], responses: dict[int, int | None]) -> list[QuestionResult]:
    """responses maps question number (1-based) -> chosen option index, or None if skipped."""
    results = []
    for n, q in enumerate(questions, start=1):
        chosen = responses.get(n)
        if chosen is not None and not 0 <= chosen < len(q.options):
            raise ValueError(f"Question {n}: option {chosen} does not exist")
        results.append(QuestionResult(n, q.question, q.options, chosen, q.correct_index, q.explanation,
                                      q.section_id, q.difficulty))
    return results


def _section_info(section_id: str, catalog: dict[str, SectionInfo]) -> SectionInfo:
    return catalog.get(section_id) or SectionInfo(section_id, f"Section {section_id}", None, None)


def section_stats(rows: list[dict[str, Any]], catalog: dict[str, SectionInfo], window: int | None = RECENT_WINDOW) -> list[SectionStat]:
    """rows: {'section_id', 'correct'} oldest first. Uses the last `window` answers per section."""
    by_section: dict[str, list[int]] = defaultdict(list)
    for row in rows:
        by_section[row["section_id"]].append(int(row["correct"]))
    stats = []
    for sid, marks in by_section.items():
        recent = marks[-window:] if window else marks
        stats.append(SectionStat(_section_info(sid, catalog), attempted=len(recent), correct=sum(recent)))
    return sorted(stats, key=lambda s: section_sort_key(s.section.section_id))


def reread_suggestions(weak: list[SectionStat]) -> list[str]:
    ordered = sorted(weak, key=lambda s: (s.accuracy, section_sort_key(s.section.section_id)))  # weakest first
    lines = []
    for s in ordered:
        note = " (based on few questions so far)" if s.low_evidence else ""
        lines.append(f"Re-read {s.section.label}: you got {s.correct}/{s.attempted} right{note}.")
    return lines


# --------------------------------------------------------------------------------------------
# Database-backed operations
# --------------------------------------------------------------------------------------------
def register_quiz(db: Database, student_id: int, quiz: Any) -> None:
    """Save a freshly generated quiz (app.quiz.Quiz) so it can be graded later."""
    db.save_quiz(quiz.quiz_id, student_id, quiz.chapter_key, quiz.topic, quiz.language,
                 [q.model_dump() for q in quiz.questions])


def _stored_questions(stored: StoredQuiz) -> list[MCQ]:
    return [MCQ.model_validate(q) for q in stored.questions]


def submit_quiz(
    db: Database,
    quiz_id: str,
    student_id: int,
    responses: dict[int, int | None],
    catalog: dict[str, SectionInfo] | None = None,
    now: str | None = None,
) -> AttemptReport:
    stored = db.get_quiz(quiz_id)
    if stored is None:
        raise ValueError(f"Unknown quiz {quiz_id!r}")
    if stored.student_id != student_id:
        raise PermissionError("This quiz belongs to a different student")
    catalog = catalog if catalog is not None else load_section_catalog(stored.chapter_key)
    questions = _stored_questions(stored)

    existing = db.find_attempt_id(quiz_id)
    if existing is not None:
        # Same quiz submitted again (double click / page rerun): show the first result, save nothing.
        _, rows = db.get_attempt(existing)
        saved = {r["question_no"]: r["chosen_index"] for r in rows}
        return _report(db, stored, existing, grade(questions, saved), catalog, already_submitted=True)

    results = grade(questions, responses)
    score = sum(r.is_correct for r in results)
    answer_rows = [
        {
            "question_no": r.number,
            "question": r.question,
            "section_id": r.section_id,
            "parent_section_id": ".".join(r.section_id.split(".")[:2]),
            "difficulty": r.difficulty,
            "chosen_index": r.chosen_index,
            "correct_index": r.correct_index,
            "correct": int(r.is_correct),
        }
        for r in results
    ]
    attempt_id = db.save_attempt(stored, score, answer_rows, now=now)
    log.info("Attempt %d saved: quiz=%s student=%d score=%d/%d", attempt_id, quiz_id, student_id, score, len(results))
    return _report(db, stored, attempt_id, results, catalog)


def _report(db: Database, stored: StoredQuiz, attempt_id: int, results: list[QuestionResult],
            catalog: dict[str, SectionInfo], already_submitted: bool = False) -> AttemptReport:
    quiz_rows = [{"section_id": r.section_id, "correct": r.is_correct} for r in results]
    all_rows = [dict(r) for r in db.list_answers(stored.student_id, stored.chapter_key)]
    return AttemptReport(
        attempt_id=attempt_id,
        quiz_id=stored.quiz_id,
        score=sum(r.is_correct for r in results),
        total=len(results),
        results=results,
        quiz_sections=section_stats(quiz_rows, catalog, window=None),
        overall_sections=section_stats(all_rows, catalog),
        already_submitted=already_submitted,
    )


def student_progress(db: Database, student_id: int, chapter_key: str,
                     catalog: dict[str, SectionInfo] | None = None) -> ProgressReport:
    catalog = catalog if catalog is not None else load_section_catalog(chapter_key)
    answers = [dict(r) for r in db.list_answers(student_id, chapter_key)]
    attempts = db.list_attempts(student_id, chapter_key)

    history = [
        {"attempt_no": n, "submitted_at": a["submitted_at"], "topic": a["topic"], "score": a["score"],
         "total": a["total"], "percent": round(100 * a["score"] / a["total"]) if a["total"] else 0}
        for n, a in enumerate(attempts, start=1)
    ]

    # Running accuracy per section after each attempt (for "accuracy over time" charts).
    attempt_no = {a["id"]: n for n, a in enumerate(attempts, start=1)}
    running: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # section -> [correct, attempted]
    timeline: list[dict[str, Any]] = []
    for aid in sorted(attempt_no, key=attempt_no.get):
        touched = set()
        for row in (r for r in answers if r["attempt_id"] == aid):
            running[row["section_id"]][0] += row["correct"]
            running[row["section_id"]][1] += 1
            touched.add(row["section_id"])
        for sid in sorted(touched, key=section_sort_key):
            c, n = running[sid]
            timeline.append({"attempt_no": attempt_no[aid], "section_id": sid,
                             "section": _section_info(sid, catalog).title, "accuracy": round(c / n, 3)})

    sections = section_stats(answers, catalog)
    return ProgressReport(sections=sections, history=history, timeline=timeline,
                          total_answers=len(answers), weak=[s for s in sections if s.is_weak])
