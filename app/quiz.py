"""MCQ generation, grounded in the same chunks that answered the student's doubt.

    sources (the chunks behind the answer)
        │
        ▼
    generate  ── asks for MORE than needed: 3 easy + 3 medium + 2 hard for a 2/2/1 quiz
        │
        ▼
    validate  ── pydantic MCQ model: exactly 4 distinct options, one correct_index, no
        │        "All of the above", answer not given away, section_id must be a real source section
        ▼
    verify    ── a second LLM call answers every question *blind* (no answer key) from the
        │        sources; a question survives only if the checker picks the same option and
        │        says it is unambiguous
        ▼
    pool of good questions ── short of 2/2/1? generate again with feedback (max 2 retries)
        │
        ▼
    select 2 easy + 2 medium + 1 hard, then shuffle options so the answer isn't always "A"

Why over-generate? The verifier is supposed to reject questions. Asking for 8 and keeping the
best 5 usually needs one generation call instead of several retries.

Why a *blind* verifier that judges *every* option? If the checker sees the intended answer it
tends to agree with it; and if it is only asked "which option is correct?" it stops at the first
one it finds, missing a second correct option (we tested this: it happened). So it marks all
options the textbook supports, and a question passes only if that is exactly the answer key.
"""

from __future__ import annotations

import logging
import random
import re
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from app import prompts
from app.answer import AnswerResult, format_sources
from app.config import settings
from app.language import LanguageStyle
from app.llm import LLMError, LLMResult, LLMUsage, generate_json
from app.schemas import MCQ, Chunk, Difficulty

log = logging.getLogger(__name__)

DIFFICULTY_MIX: dict[Difficulty, int] = {"easy": 2, "medium": 2, "hard": 1}
MAX_RETRIES = 2          # generation attempts = 1 + MAX_RETRIES
OVERGENERATE_PER_BUCKET = 1


# --------------------------------------------------------------------------------------------
# LLM output schemas (deliberately loose, so one bad question doesn't sink the whole batch;
# each item is then validated strictly against the MCQ model)
# --------------------------------------------------------------------------------------------
class RawMCQ(BaseModel):
    question: str
    options: list[str]
    correct_index: int
    explanation: str
    section_id: str
    difficulty: str


class RawMCQSet(BaseModel):
    questions: list[RawMCQ]


class VerifierItem(BaseModel):
    q: int = Field(description="question number as given, starting at 1")
    correct_options: list[int] = Field(description="every option the sources show to be correct")
    evidence: str = ""


class VerifierOutput(BaseModel):
    results: list[VerifierItem]


@dataclass
class Rejection:
    question: str
    stage: Literal["validation", "verifier", "duplicate"]
    reason: str


@dataclass
class Quiz:
    quiz_id: str
    chapter_key: str
    topic: str
    language: LanguageStyle
    questions: list[MCQ]
    source_chunks: list[Chunk]
    rejections: list[Rejection] = field(default_factory=list)
    attempts: int = 0
    generated: int = 0
    usage: list[LLMUsage] = field(default_factory=list)
    latency_ms: int = 0

    @property
    def complete(self) -> bool:
        return len(self.questions) == sum(DIFFICULTY_MIX.values())

    @property
    def stats(self) -> dict[str, int]:
        by_stage = {s: sum(r.stage == s for r in self.rejections) for s in ("validation", "duplicate", "verifier")}
        return {"generated": self.generated, "kept": len(self.questions), "attempts": self.attempts,
                "llm_calls": len(self.usage), **{f"rejected_{k}": v for k, v in by_stage.items()}}


GenerateFn = Callable[[str, str], LLMResult[RawMCQSet]]
VerifyFn = Callable[[str, str], LLMResult[VerifierOutput]]


def _default_generate(prompt: str, system: str) -> LLMResult[RawMCQSet]:
    return generate_json(prompt, RawMCQSet, purpose="quiz_generate", system=system, temperature=0.7)


def _default_verify(prompt: str, system: str) -> LLMResult[VerifierOutput]:
    return generate_json(prompt, VerifierOutput, purpose="quiz_verify", model=settings.verifier_model,
                         system=system, temperature=0.0)


# --------------------------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------------------------
_SECTION_ID_RE = re.compile(r"^\s*(?:section\s*)?(\d+(?:\.\d+)*|summary)\b", re.IGNORECASE)


def _resolve_section(section_id: str, allowed: list[str]) -> str | None:
    """Map what the model wrote to one of the source sections, or None.

    Lenient on format (models often copy the whole header: "Section 5.3 Respiration"), strict on
    meaning: the result must be a section we actually gave it. A parent/child mix-up ("5.2" when
    only "5.2.1" was a source) is repaired only when exactly one source matches.
    """
    match = _SECTION_ID_RE.match(section_id)
    if not match:
        return None
    sid = match.group(1).lower() if match.group(1).lower() == "summary" else match.group(1)
    if sid in allowed:
        return sid
    related = [a for a in allowed if a.startswith(sid + ".") or sid.startswith(a + ".")]
    return related[0] if len(related) == 1 else None


def validate_candidates(
    raw: list[RawMCQ], allowed_sections: list[str], seen: set[str]
) -> tuple[list[MCQ], list[Rejection]]:
    valid: list[MCQ] = []
    rejected: list[Rejection] = []
    for item in raw:
        data = item.model_dump()
        data["difficulty"] = data["difficulty"].strip().lower()
        raw_section = data["section_id"]
        data["section_id"] = _resolve_section(raw_section, allowed_sections) or raw_section[:20]
        try:
            mcq = MCQ.model_validate(data)
        except ValidationError as exc:
            err = exc.errors()[0]
            where = ".".join(str(p) for p in err.get("loc", ())) or "question"
            rejected.append(Rejection(item.question, "validation", f"{where}: {err['msg']}"))
            continue
        section = _resolve_section(mcq.section_id, allowed_sections)
        if section is None:
            rejected.append(Rejection(mcq.question, "validation",
                                      f"section_id {raw_section!r} is not one of the sources {allowed_sections}"))
            continue
        if mcq.fingerprint in seen:
            rejected.append(Rejection(mcq.question, "duplicate", "same question as an earlier one"))
            continue
        seen.add(mcq.fingerprint)
        valid.append(mcq.model_copy(update={"section_id": section}))
    return valid, rejected


# --------------------------------------------------------------------------------------------
# Verification
# --------------------------------------------------------------------------------------------
def _format_for_verifier(mcqs: list[MCQ]) -> str:
    blocks = []
    for n, mcq in enumerate(mcqs, start=1):
        options = "\n".join(f"   {i}) {opt}" for i, opt in enumerate(mcq.options))
        blocks.append(f"Q{n}. {mcq.question}\n{options}")
    return "\n\n".join(blocks)


def verify_mcqs(
    mcqs: list[MCQ], sources: str, verify: VerifyFn
) -> tuple[list[MCQ], list[Rejection], LLMUsage | None]:
    if not mcqs:
        return [], [], None
    prompt = prompts.VERIFIER_TEMPLATE.format(sources=sources, questions=_format_for_verifier(mcqs))
    try:
        result = verify(prompt, prompts.VERIFIER_SYSTEM)
    except LLMError as exc:
        # Safety first: an unverified question is never shown to a student.
        log.warning("Verifier failed; rejecting this batch: %s", exc)
        return [], [Rejection(m.question, "verifier", "verifier unavailable") for m in mcqs], None

    verdicts = {item.q: item for item in result.value.results}
    passed: list[MCQ] = []
    rejected: list[Rejection] = []
    for n, mcq in enumerate(mcqs, start=1):
        v = verdicts.get(n)
        correct = sorted(set(v.correct_options)) if v else []
        if v is None:
            rejected.append(Rejection(mcq.question, "verifier", "no verdict returned"))
        elif not correct:
            rejected.append(Rejection(mcq.question, "verifier", "not answerable from the sources"))
        elif len(correct) > 1:
            rejected.append(Rejection(mcq.question, "verifier", f"more than one correct option: {correct}"))
        elif correct[0] != mcq.correct_index:
            rejected.append(Rejection(mcq.question, "verifier",
                                      f"checker chose option {correct[0]}, answer key says {mcq.correct_index}"))
        else:
            passed.append(mcq)
    return passed, rejected, result.usage


# --------------------------------------------------------------------------------------------
# Selection + shuffling
# --------------------------------------------------------------------------------------------
def _missing(pool: list[MCQ]) -> dict[Difficulty, int]:
    return {d: max(0, n - sum(q.difficulty == d for q in pool)) for d, n in DIFFICULTY_MIX.items()}


def select_questions(pool: list[MCQ]) -> list[MCQ]:
    """Take 2 easy + 2 medium + 1 hard; if a level is short, fill the gap from the others."""
    chosen: list[MCQ] = []
    for difficulty, n in DIFFICULTY_MIX.items():
        chosen += [q for q in pool if q.difficulty == difficulty][:n]
    size = sum(DIFFICULTY_MIX.values())
    for q in pool:
        if len(chosen) >= size:
            break
        if q not in chosen:
            chosen.append(q)
    order = {d: i for i, d in enumerate(DIFFICULTY_MIX)}
    return sorted(chosen, key=lambda q: order[q.difficulty])


def shuffle_options(questions: list[MCQ], rng: random.Random) -> list[MCQ]:
    """Move each correct answer to a planned position, spread over A-D.

    LLMs put the right answer in the first or second slot far more often than chance; a student
    would learn that pattern. We plan the positions (each of A-D used before any repeats), then
    place the correct option there and shuffle the distractors around it.
    """
    positions: list[int] = []
    while len(positions) < len(questions):
        block = [0, 1, 2, 3]
        rng.shuffle(block)
        positions += block
    shuffled = []
    for q, target in zip(questions, positions):
        distractors = [o for i, o in enumerate(q.options) if i != q.correct_index]
        rng.shuffle(distractors)
        options = distractors[:target] + [q.correct_option] + distractors[target:]
        shuffled.append(q.model_copy(update={"options": options, "correct_index": target}))
    return shuffled


# --------------------------------------------------------------------------------------------
# Main entry points
# --------------------------------------------------------------------------------------------
def generate_quiz(
    chunks: list[Chunk],
    topic: str,
    manifest: dict,
    language: LanguageStyle = "english",
    *,
    generate: GenerateFn | None = None,
    verify: VerifyFn | None = None,
    seed: int | None = None,
) -> Quiz:
    started = time.perf_counter()
    if not chunks:
        raise ValueError("Cannot make a quiz without source chunks")
    generate = generate or _default_generate
    verify = verify or _default_verify
    quiz_id = uuid.uuid4().hex[:12]
    rng = random.Random(seed if seed is not None else quiz_id)

    class_level = manifest.get("class_level", 10)
    sources = format_sources(chunks)
    allowed_sections = list(dict.fromkeys(c.section_id for c in chunks))
    system = prompts.QUIZ_SYSTEM.format(class_level=class_level)

    pool: list[MCQ] = []
    seen: set[str] = set()
    rejections: list[Rejection] = []
    usage: list[LLMUsage] = []
    problems: list[str] = []
    attempts = generated = 0

    while attempts <= MAX_RETRIES:
        need = _missing(pool)
        if not any(need.values()):
            break
        attempts += 1
        ask = {d: n + OVERGENERATE_PER_BUCKET if n else 0 for d, n in need.items()}
        avoid = (prompts.QUIZ_AVOID_TEMPLATE.format(questions="\n".join(f"- {q.question}" for q in pool)) if pool else "")
        feedback = prompts.QUIZ_FEEDBACK_TEMPLATE.format(problems="\n".join(f"- {p}" for p in problems)) if problems else ""
        prompt = prompts.QUIZ_TEMPLATE.format(
            class_level=class_level,
            subject=manifest.get("subject", ""),
            chapter_title=manifest.get("chapter_title", ""),
            topic=topic,
            language_instruction=prompts.LANGUAGE_INSTRUCTIONS[language],
            sources=sources,
            n_easy=ask["easy"], n_medium=ask["medium"], n_hard=ask["hard"],
            avoid=avoid,
            feedback=feedback,
        )
        try:
            raw = generate(prompt, system)
        except LLMError as exc:
            log.warning("Quiz generation attempt %d failed: %s", attempts, exc)
            problems = ["Your output could not be used (invalid or incomplete JSON). Return the JSON object only."]
            continue
        usage.append(raw.usage)
        generated += len(raw.value.questions)

        valid, invalid = validate_candidates(raw.value.questions, allowed_sections, seen)
        passed, failed, verify_usage = verify_mcqs(valid, sources, verify)
        if verify_usage:
            usage.append(verify_usage)
        pool += passed
        rejections += invalid + failed
        problems = [f'"{r.question[:70]}": {r.reason}' for r in invalid + failed][:8]
        log.info("Quiz attempt %d: %d generated, %d invalid, %d failed verification, pool %d",
                 attempts, len(raw.value.questions), len(invalid), len(failed), len(pool))

    questions = shuffle_options(select_questions(pool), rng)
    quiz = Quiz(
        quiz_id=quiz_id,
        chapter_key=chunks[0].chapter_key,
        topic=topic,
        language=language,
        questions=questions,
        source_chunks=chunks,
        rejections=rejections,
        attempts=attempts,
        generated=generated,
        usage=usage,
        latency_ms=int((time.perf_counter() - started) * 1000),
    )
    if not quiz.complete:
        log.warning("Quiz %s has only %d/%d questions after %d attempts", quiz_id, len(questions),
                    sum(DIFFICULTY_MIX.values()), attempts)
    log.info("Quiz %s ready: %s, %dms", quiz_id, quiz.stats, quiz.latency_ms)
    return quiz


def generate_quiz_for_answer(answer: AnswerResult, manifest: dict, **kwargs) -> Quiz:
    """Quiz on the doubt just answered: cited chunks first, then the other retrieved chunks."""
    if not answer.answered:
        raise ValueError("A quiz can only be made after a question was answered from the chapter")
    cited = answer.cited_chunks
    rest = [c for c in answer.source_chunks if c not in cited]
    return generate_quiz(cited + rest, answer.question, manifest, answer.language, **kwargs)
