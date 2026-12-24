"""Phase 4 tests: MCQ validation, the blind verifier, retries, selection and shuffling.

Generator and verifier are stubs, so these tests pin down our pipeline logic offline.
"""

from __future__ import annotations

from collections import Counter

import pytest
from pydantic import ValidationError

from app.llm import LLMError, LLMResult, LLMUsage
from app.quiz import (
    RawMCQ,
    RawMCQSet,
    VerifierItem,
    VerifierOutput,
    generate_quiz,
    generate_quiz_for_answer,
    select_questions,
    shuffle_options,
    validate_candidates,
    verify_mcqs,
)
from app.schemas import MCQ

MANIFEST = {"chapter_title": "Life Processes", "class_level": 10, "subject": "Science"}
USAGE = LLMUsage("stub", "stub-model", 1)


def raw(tag: str, difficulty: str = "easy", section: str = "6.3", **overrides) -> RawMCQ:
    data = dict(
        question=f"Which statement about item {tag} in respiration is correct?",
        options=[f"Right answer {tag}", f"Wrong one {tag}", f"Wrong two {tag}", f"Wrong three {tag}"],
        correct_index=0,
        explanation=f"The source says item {tag} works this way.",
        section_id=section,
        difficulty=difficulty,
    )
    data.update(overrides)
    return RawMCQ(**data)


def good_batch(prefix: str, easy=3, medium=3, hard=2) -> list[RawMCQ]:
    return ([raw(f"{prefix}e{i}", "easy") for i in range(easy)]
            + [raw(f"{prefix}m{i}", "medium") for i in range(medium)]
            + [raw(f"{prefix}h{i}", "hard") for i in range(hard)])


def gen_stub(batches: list, prompts_seen: list | None = None):
    """Returns the given batches in order; an Exception in the list is raised instead."""
    calls = iter(batches)

    def generate(prompt, system):
        if prompts_seen is not None:
            prompts_seen.append(prompt)
        batch = next(calls)
        if isinstance(batch, Exception):
            raise batch
        return LLMResult(RawMCQSet(questions=batch), USAGE)

    return generate


def verify_all_correct(prompt, system):
    """Blind checker that 'solves' every question by picking the option starting with 'Right'."""
    results = []
    for n, block in enumerate(prompt.split("QUESTIONS:")[1].strip().split("\n\n"), start=1):
        lines = block.splitlines()[1:]
        chosen = next(i for i, line in enumerate(lines) if "Right answer" in line)
        results.append(VerifierItem(q=n, correct_options=[chosen], evidence="quote"))
    return LLMResult(VerifierOutput(results=results), USAGE)


# ---------------------------------------------------------------- MCQ model rules
def mcq(**overrides) -> MCQ:
    return MCQ.model_validate(raw("x", **overrides).model_dump())


def test_valid_mcq_and_option_prefixes_stripped():
    q = mcq(options=["A) Mitochondria", "B) Nucleus", "C. Ribosome", "d) Vacuole"])
    assert q.options == ["Mitochondria", "Nucleus", "Ribosome", "Vacuole"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"options": ["a", "b", "c"]},                                       # 3 options
        {"options": ["Lungs", "lungs.", "Heart", "Kidney"]},                # duplicate after normalising
        {"options": ["Lungs", "Heart", "Kidney", "All of the above"]},      # banned option
        {"options": ["Lungs", "Heart", "Kidney", "Both A and B"]},
        {"correct_index": 4},
        {"difficulty": "extreme"},
        {"options": ["Pyruvate is broken down in the mitochondria using oxygen", "Nucleus", "Ribosome", "Vacuole"]},  # longest = answer
        {"question": "Glucose is first broken down into pyruvate in which part?",  # gives answer away
         "options": ["glucose is first broken down", "Nucleus", "Ribosome", "Vacuole"]},
    ],
)
def test_invalid_mcqs_rejected(overrides):
    with pytest.raises(ValidationError):
        mcq(**overrides)


# ---------------------------------------------------------------- validate_candidates
def test_validate_candidates_sections_and_duplicates():
    items = [raw("a", section="6.2"), raw("b", section="9.9"), raw("a"), raw("c", options=["x", "y"]),
             raw("d", section="Section 6.3 Respiration (pp. 87-88)")]
    valid, rejected = validate_candidates(items, ["6.2.1", "6.3"], set())
    assert [q.section_id for q in valid] == ["6.2.1", "6.3"]  # parent repaired; copied header parsed
    assert [r.stage for r in rejected] == ["validation", "duplicate", "validation"]
    assert "not one of the sources" in rejected[0].reason


# ---------------------------------------------------------------- verifier
def test_verifier_rules():
    qs = [mcq(question=f"Question number {i} about cells?") for i in range(5)]

    def verdicts(prompt, system):
        return LLMResult(VerifierOutput(results=[
            VerifierItem(q=1, correct_options=[0]),      # pass
            VerifierItem(q=2, correct_options=[2]),      # disagrees with key
            VerifierItem(q=3, correct_options=[0, 1]),   # two correct options
            VerifierItem(q=4, correct_options=[]),       # not answerable
        ]), USAGE)                                                # q5: no verdict

    passed, rejected, _ = verify_mcqs(qs, "SOURCES", verdicts)
    assert passed == [qs[0]]
    reasons = [r.reason for r in rejected]
    assert "answer key says 0" in reasons[0]
    assert "more than one" in reasons[1] and "not answerable" in reasons[2] and "no verdict" in reasons[3]


def test_verifier_outage_rejects_everything():
    def broken(prompt, system):
        raise LLMError("down")

    passed, rejected, usage = verify_mcqs([mcq()], "SOURCES", broken)
    assert passed == [] and rejected[0].reason == "verifier unavailable" and usage is None


def test_verifier_does_not_see_answer_key(index):
    seen = []

    def spy(prompt, system):
        seen.append(prompt)
        return verify_all_correct(prompt, system)

    generate_quiz(index.chunks, "respiration", MANIFEST, generate=gen_stub([good_batch("p")]), verify=spy, seed=1)
    assert "correct_index" not in seen[0] and "explanation" not in seen[0].lower()


# ---------------------------------------------------------------- selection + shuffle
def test_select_fills_short_buckets():
    pool = [mcq(question=f"Easy question {i} here?", difficulty="easy") for i in range(4)] + [
        mcq(question="Hard question here?", difficulty="hard")]
    chosen = select_questions(pool)
    assert len(chosen) == 5
    assert [q.difficulty for q in chosen] == ["easy", "easy", "easy", "easy", "hard"]


def test_shuffle_spreads_answers_and_keeps_correct_text():
    import random

    qs = [mcq(question=f"Question {i} about cells?") for i in range(5)]
    shuffled = shuffle_options(qs, random.Random(7))
    assert len({q.correct_index for q in shuffled}) == 4               # A-D all used in 5 questions
    for before, after in zip(qs, shuffled):
        assert after.correct_option == before.correct_option
        assert sorted(after.options) == sorted(before.options)


# ---------------------------------------------------------------- full loop
def test_quiz_happy_path_single_attempt(index):
    quiz = generate_quiz(index.chunks, "respiration", MANIFEST, generate=gen_stub([good_batch("p")]),
                         verify=verify_all_correct, seed=3)
    assert quiz.complete and quiz.attempts == 1
    assert Counter(q.difficulty for q in quiz.questions) == {"easy": 2, "medium": 2, "hard": 1}
    assert all(q.correct_option.startswith("Right answer") for q in quiz.questions)
    assert quiz.stats["generated"] == 8 and quiz.stats["llm_calls"] == 2  # one generate + one verify


def test_quiz_retries_with_feedback_after_invalid_output(index):
    prompts_seen: list[str] = []
    bad = [raw("bad", options=["only", "three", "options"])]
    quiz = generate_quiz(index.chunks, "respiration", MANIFEST,
                         generate=gen_stub([bad, good_batch("p")], prompts_seen), verify=verify_all_correct, seed=3)
    assert quiz.complete and quiz.attempts == 2
    assert "previous attempt had problems" in prompts_seen[1]
    assert "options" in prompts_seen[1]


def test_quiz_regenerates_only_missing_difficulties(index):
    prompts_seen: list[str] = []
    first = good_batch("p", easy=3, medium=3, hard=0)          # no hard question
    second = [raw("h0", "hard"), raw("h1", "hard")]
    quiz = generate_quiz(index.chunks, "respiration", MANIFEST,
                         generate=gen_stub([first, second], prompts_seen), verify=verify_all_correct, seed=3)
    assert quiz.complete
    assert "exactly 0 easy, 0 medium and 2 hard" in prompts_seen[1]
    assert "already exist" in prompts_seen[1]                   # existing questions listed to avoid repeats


def test_quiz_gives_up_after_max_retries(index):
    bad = [raw("bad", correct_index=9)]
    quiz = generate_quiz(index.chunks, "respiration", MANIFEST,
                         generate=gen_stub([bad, bad, bad, bad]), verify=verify_all_correct, seed=3)
    assert quiz.attempts == 3 and not quiz.complete and quiz.questions == []


def test_quiz_survives_a_failed_generation_call(index):
    quiz = generate_quiz(index.chunks, "respiration", MANIFEST,
                         generate=gen_stub([LLMError("bad json"), good_batch("p")]), verify=verify_all_correct, seed=3)
    assert quiz.complete and quiz.attempts == 2


def test_quiz_requires_an_answered_question(index):
    class NotAnswered:
        answered = False

    with pytest.raises(ValueError):
        generate_quiz_for_answer(NotAnswered(), MANIFEST)
