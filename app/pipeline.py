"""The two user-facing operations, with caching and request logging wired in.

The Streamlit app and the CLI scripts call these instead of the lower-level modules, so every
request is cached and logged the same way:

    ask(question, chapter_key)          -> AnswerResult   (cache -> retrieve -> answer -> log)
    quiz_for(answer, chapter_key, sid)  -> Quiz           (generate -> verify -> save -> log)
"""

from __future__ import annotations

import logging

from app.answer import AnswerResult, answer_question
from app.cache import AnswerCache
from app.db import Database, get_db
from app.diagnosis import register_quiz
from app.quiz import Quiz, generate_quiz_for_answer
from app.retriever import get_retriever
from app.telemetry import log_request

log = logging.getLogger(__name__)


def ask(question: str, chapter_key: str, *, db: Database | None = None, student_id: int | None = None,
        use_cache: bool = True, **answer_kwargs) -> AnswerResult:
    db = db or get_db()
    cache = AnswerCache(db) if use_cache else None   # cheap to build: it only holds settings
    result = answer_question(question, chapter_key, cache=cache, **answer_kwargs)
    log_request(db, kind="answer", chapter_key=chapter_key, question=question, status=result.status,
                cache=result.cache, latency_ms=result.latency_ms, usage=result.usage, student_id=student_id)
    return result


def quiz_for(answer: AnswerResult, chapter_key: str, student_id: int, *, db: Database | None = None,
             manifest: dict | None = None, **quiz_kwargs) -> Quiz:
    """Generate a quiz on the answered doubt, save it for grading, and log its cost."""
    db = db or get_db()
    manifest = manifest if manifest is not None else get_retriever(chapter_key).manifest
    quiz = generate_quiz_for_answer(answer, manifest, **quiz_kwargs)
    status = "complete" if quiz.complete else ("incomplete" if quiz.questions else "failed")
    log_request(db, kind="quiz", chapter_key=chapter_key, question=answer.question, status=status, cache="off",
                latency_ms=quiz.latency_ms, usage=quiz.usage, student_id=student_id)
    if quiz.questions:
        register_quiz(db, student_id, quiz)
    return quiz
