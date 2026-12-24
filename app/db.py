"""SQLite storage for students, quizzes, attempts and per-question answers.

Tables
    students  (id, name UNIQUE case-insensitive, created_at)
    quizzes   (quiz_id, student_id, chapter_key, topic, language, questions_json, created_at)
    attempts  (id, quiz_id UNIQUE, student_id, chapter_key, score, total, submitted_at)
    answers   (id, attempt_id, student_id, chapter_key, question_no, question, section_id,
               parent_section_id, difficulty, chosen_index, correct_index, correct, answered_at)
    answer_cache (cache_key, chapter_key, index_version, config_key, language, question,
                  normalized_question, rare_terms, embedding, result_json, created_at, hits, last_hit_at)
    requests  (id, kind, chapter_key, student_id, question, status, cache, latency_ms,
               llm_calls, prompt_tokens, output_tokens, thinking_tokens, created_at)
    llm_calls (id, request_id, purpose, model, latency_ms, prompt_tokens, output_tokens, thinking_tokens)

Design notes:
  * The quiz is saved when it is *generated*, and grading reads the answer key from here, never
    from the browser. A student can't submit their own "correct answers".
  * attempts.quiz_id is UNIQUE: submitting the same quiz twice (a double click, or a Streamlit
    rerun) returns the first result instead of counting the answers twice.
  * One row per answered question is what makes "accuracy per section over time" a plain GROUP BY.
  * A new connection per operation is the simple, safe choice for Streamlit, which runs each
    session in its own thread. SQLite handles this volume easily.
"""

from __future__ import annotations

import json
import re
import sqlite3
import unicodedata
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.config import settings

SCHEMA_VERSION = 2

_SCHEMA = """
CREATE TABLE IF NOT EXISTS students (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quizzes (
    quiz_id         TEXT PRIMARY KEY,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    chapter_key     TEXT NOT NULL,
    topic           TEXT NOT NULL,
    language        TEXT NOT NULL,
    questions_json  TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id       TEXT NOT NULL UNIQUE REFERENCES quizzes(quiz_id),
    student_id    INTEGER NOT NULL REFERENCES students(id),
    chapter_key   TEXT NOT NULL,
    score         INTEGER NOT NULL,
    total         INTEGER NOT NULL,
    submitted_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS answers (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id         INTEGER NOT NULL REFERENCES attempts(id),
    student_id         INTEGER NOT NULL REFERENCES students(id),
    chapter_key        TEXT NOT NULL,
    question_no        INTEGER NOT NULL,
    question           TEXT NOT NULL,
    section_id         TEXT NOT NULL,
    parent_section_id  TEXT NOT NULL,
    difficulty         TEXT NOT NULL,
    chosen_index       INTEGER,            -- NULL = skipped
    correct_index      INTEGER NOT NULL,
    correct            INTEGER NOT NULL CHECK (correct IN (0, 1)),
    answered_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_answers_student_chapter ON answers(student_id, chapter_key, section_id);
CREATE INDEX IF NOT EXISTS idx_attempts_student ON attempts(student_id, chapter_key, submitted_at);

-- Phase 7: answer cache. index_version (when the chapter was indexed) and config_key (model +
-- answer prompts) are part of every lookup, so re-indexing or changing a prompt never serves
-- an answer produced by the old setup.
CREATE TABLE IF NOT EXISTS answer_cache (
    cache_key            TEXT PRIMARY KEY,      -- sha256(chapter|index_version|config|normalized question)
    chapter_key          TEXT NOT NULL,
    index_version        TEXT NOT NULL,
    config_key           TEXT NOT NULL,
    language             TEXT NOT NULL,
    question             TEXT NOT NULL,
    normalized_question  TEXT NOT NULL,
    rare_terms           TEXT NOT NULL,         -- JSON list
    embedding            BLOB,                  -- float32 search-query vector (NULL in BM25-only mode)
    result_json          TEXT NOT NULL,
    created_at           TEXT NOT NULL,
    hits                 INTEGER NOT NULL DEFAULT 0,
    last_hit_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_cache_lookup ON answer_cache(chapter_key, index_version, config_key, language);

-- Phase 7: one row per user-facing request (an answer or a quiz) + one row per Gemini call in it.
CREATE TABLE IF NOT EXISTS requests (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    kind             TEXT NOT NULL,             -- answer | quiz
    chapter_key      TEXT NOT NULL,
    student_id       INTEGER,
    question         TEXT NOT NULL,
    status           TEXT NOT NULL,             -- answered/refused/error, or complete/incomplete/failed
    cache            TEXT NOT NULL,             -- miss | exact | semantic | off
    latency_ms       INTEGER NOT NULL,
    llm_calls        INTEGER NOT NULL,
    prompt_tokens    INTEGER NOT NULL,
    output_tokens    INTEGER NOT NULL,
    thinking_tokens  INTEGER NOT NULL,
    created_at       TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS llm_calls (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id       INTEGER NOT NULL REFERENCES requests(id),
    purpose          TEXT NOT NULL,
    model            TEXT NOT NULL,
    latency_ms       INTEGER NOT NULL,
    prompt_tokens    INTEGER NOT NULL,
    output_tokens    INTEGER NOT NULL,
    thinking_tokens  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_time ON requests(created_at);
"""

MAX_NAME_CHARS = 40
_NAME_PUNCTUATION = set(" .'-")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def normalize_student_name(name: str) -> str:
    """Trim and collapse spaces; allow letters of any script (incl. Devanagari vowel signs),
    digits, space and . ' -"""
    cleaned = re.sub(r"\s+", " ", (name or "").strip())
    allowed = all(unicodedata.category(ch)[0] in "LMN" or ch in _NAME_PUNCTUATION for ch in cleaned)
    if not cleaned or len(cleaned) > MAX_NAME_CHARS or not allowed or not any(ch.isalnum() for ch in cleaned):
        raise ValueError("Please enter a name of 1-40 letters, numbers, spaces, dots, hyphens or apostrophes.")
    return cleaned


@dataclass
class Student:
    id: int
    name: str


@dataclass
class StoredQuiz:
    quiz_id: str
    student_id: int
    chapter_key: str
    topic: str
    language: str
    questions: list[dict[str, Any]]
    created_at: str


class Database:
    def __init__(self, path: Path | str):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.executescript(_SCHEMA)
            conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        """Open a connection, commit on success, roll back on error, always close."""
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    # ---------------------------------------------------------------- students
    def get_or_create_student(self, name: str, now: str | None = None) -> Student:
        name = normalize_student_name(name)
        with self.connect() as conn:
            conn.execute("INSERT OR IGNORE INTO students (name, created_at) VALUES (?, ?)", (name, now or utc_now()))
            row = conn.execute("SELECT id, name FROM students WHERE name = ?", (name,)).fetchone()
        return Student(row["id"], row["name"])

    # ---------------------------------------------------------------- quizzes
    def save_quiz(self, quiz_id: str, student_id: int, chapter_key: str, topic: str, language: str,
                  questions: list[dict[str, Any]], now: str | None = None) -> None:
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO quizzes (quiz_id, student_id, chapter_key, topic, language, questions_json, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (quiz_id, student_id, chapter_key, topic, language, json.dumps(questions, ensure_ascii=False), now or utc_now()),
            )

    def get_quiz(self, quiz_id: str) -> StoredQuiz | None:
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM quizzes WHERE quiz_id = ?", (quiz_id,)).fetchone()
        if row is None:
            return None
        return StoredQuiz(row["quiz_id"], row["student_id"], row["chapter_key"], row["topic"], row["language"],
                          json.loads(row["questions_json"]), row["created_at"])

    # ---------------------------------------------------------------- attempts
    def find_attempt_id(self, quiz_id: str) -> int | None:
        with self.connect() as conn:
            row = conn.execute("SELECT id FROM attempts WHERE quiz_id = ?", (quiz_id,)).fetchone()
        return row["id"] if row else None

    def save_attempt(self, quiz: StoredQuiz, score: int, answer_rows: list[dict[str, Any]], now: str | None = None) -> int:
        """Insert the attempt and all its answers in ONE transaction (all or nothing)."""
        now = now or utc_now()
        with self.connect() as conn:
            cur = conn.execute(
                "INSERT INTO attempts (quiz_id, student_id, chapter_key, score, total, submitted_at) VALUES (?, ?, ?, ?, ?, ?)",
                (quiz.quiz_id, quiz.student_id, quiz.chapter_key, score, len(answer_rows), now),
            )
            attempt_id = int(cur.lastrowid)
            conn.executemany(
                "INSERT INTO answers (attempt_id, student_id, chapter_key, question_no, question, section_id, "
                "parent_section_id, difficulty, chosen_index, correct_index, correct, answered_at) "
                "VALUES (:attempt_id, :student_id, :chapter_key, :question_no, :question, :section_id, "
                ":parent_section_id, :difficulty, :chosen_index, :correct_index, :correct, :answered_at)",
                [{**row, "attempt_id": attempt_id, "student_id": quiz.student_id, "chapter_key": quiz.chapter_key,
                  "answered_at": now} for row in answer_rows],
            )
        return attempt_id

    def get_attempt(self, attempt_id: int) -> tuple[sqlite3.Row, list[sqlite3.Row]]:
        with self.connect() as conn:
            attempt = conn.execute("SELECT * FROM attempts WHERE id = ?", (attempt_id,)).fetchone()
            answers = conn.execute("SELECT * FROM answers WHERE attempt_id = ? ORDER BY question_no", (attempt_id,)).fetchall()
        return attempt, answers

    def list_attempts(self, student_id: int, chapter_key: str) -> list[sqlite3.Row]:
        with self.connect() as conn:
            return conn.execute(
                "SELECT a.id, a.quiz_id, a.score, a.total, a.submitted_at, q.topic FROM attempts a "
                "JOIN quizzes q ON q.quiz_id = a.quiz_id WHERE a.student_id = ? AND a.chapter_key = ? "
                "ORDER BY a.submitted_at, a.id",
                (student_id, chapter_key),
            ).fetchall()

    def list_answers(self, student_id: int, chapter_key: str) -> list[sqlite3.Row]:
        """All answers of a student in a chapter, oldest first."""
        with self.connect() as conn:
            return conn.execute(
                "SELECT * FROM answers WHERE student_id = ? AND chapter_key = ? ORDER BY answered_at, id",
                (student_id, chapter_key),
            ).fetchall()


@lru_cache(maxsize=4)
def get_db(path: str | None = None) -> Database:
    return Database(path or settings.db_path)
