"""Answer a doubt, then generate the 5-question diagnostic quiz on it.

Preview mode (shows the answer key):
    python scripts/quiz.py "How does respiration happen in cells?"
    python scripts/quiz.py "photosynthesis kaise hota hai?" --show-rejected

Take the quiz as a student (graded, saved to SQLite, weak topics reported):
    python scripts/quiz.py "How does respiration happen in cells?" --student Asha
    python scripts/quiz.py "What does bile do?" --student Asha --answers "A,C,,B,D"   (blank = skip)
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.answer import answer_question  # noqa: E402
from app.catalog import load_catalog  # noqa: E402
from app.config import settings  # noqa: E402
from app.db import Database  # noqa: E402
from app.diagnosis import register_quiz, submit_quiz  # noqa: E402
from app.quiz import generate_quiz_for_answer  # noqa: E402
from app.retriever import get_retriever  # noqa: E402

LETTERS = "ABCD"


def parse_choice(text: str) -> int | None:
    text = text.strip().upper()
    if not text:
        return None
    if text not in LETTERS:
        raise ValueError(f"{text!r} is not one of A, B, C, D")
    return LETTERS.index(text)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("question")
    parser.add_argument("--chapter", default=None)
    parser.add_argument("--student", help="take the quiz as this student (answers are graded and saved)")
    parser.add_argument("--answers", help='with --student: answers like "A,C,,B,D" instead of typing them')
    parser.add_argument("--db", type=Path, default=settings.db_path, help="SQLite file (default data/app.db)")
    parser.add_argument("--show-rejected", action="store_true", help="list questions the validator/verifier threw away")
    parser.add_argument("-v", "--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO if args.verbose else logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    chapter_key = args.chapter or load_catalog().chapters[0].chapter_key
    answer = answer_question(args.question, chapter_key)
    print(f"\n{answer.answer}\n")
    if not answer.answered:
        print("(no quiz: the question was not answered from the chapter)")
        return

    quiz = generate_quiz_for_answer(answer, get_retriever(chapter_key).manifest)
    taking = bool(args.student)
    print(f"=== Quiz {quiz.quiz_id}: {len(quiz.questions)} questions ===")
    for n, q in enumerate(quiz.questions, start=1):
        print(f"\nQ{n}. [{q.difficulty}, section {q.section_id}] {q.question}")
        for i, option in enumerate(q.options):
            mark = "*" if (i == q.correct_index and not taking) else " "
            print(f"   {mark} {LETTERS[i]}) {option}")
        if not taking:
            print(f"     -> {q.explanation}")

    tokens = sum(u.prompt_tokens + u.output_tokens for u in quiz.usage)
    print(f"\n-- {quiz.stats} | {quiz.latency_ms} ms | {tokens} tokens")
    if args.show_rejected and quiz.rejections:
        print("\nRejected:")
        for r in quiz.rejections:
            print(f"  [{r.stage}] {r.question[:80]}\n      {r.reason}")
    if not taking:
        return

    db = Database(args.db)
    student = db.get_or_create_student(args.student)
    register_quiz(db, student.id, quiz)
    if args.answers is not None:
        raw = args.answers.split(",")
        responses = {n: parse_choice(raw[n - 1]) if n <= len(raw) else None for n in range(1, len(quiz.questions) + 1)}
    else:
        responses = {n: parse_choice(input(f"Your answer for Q{n} (A-D, Enter to skip): "))
                     for n in range(1, len(quiz.questions) + 1)}

    report = submit_quiz(db, quiz.quiz_id, student.id, responses)
    print(f"\n=== {student.name}: {report.score}/{report.total} ({report.percent}%) ===")
    for r in report.results:
        status = "skipped" if r.skipped else ("correct" if r.is_correct else f"wrong (you chose {LETTERS[r.chosen_index]})")
        print(f"Q{r.number} {status}. Answer: {LETTERS[r.correct_index]}) {r.options[r.correct_index]}")
        print(f"   {r.explanation}")
    print("\nAccuracy by section (your recent answers in this chapter):")
    for s in report.overall_sections:
        print(f"  {s.section.section_id:<8} {s.section.title:<34} {s.correct}/{s.attempted} = {s.accuracy:.0%}"
              f"{'  <- weak' if s.is_weak else ''}")
    print("\n" + ("\n".join(report.suggestions) if report.suggestions else "No weak sections - well done!"))


if __name__ == "__main__":
    main()
