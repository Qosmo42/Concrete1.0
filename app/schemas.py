"""Shared pydantic data models.

`Chunk` (Phase 1) and `MCQ` (Phase 4) live here so every module agrees on the same shapes.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class Chunk(BaseModel):
    """One retrievable piece of a chapter, with everything needed to cite it."""

    chunk_id: str
    chapter_key: str
    board: str
    class_level: int
    subject: str
    chapter_no: int
    chapter_title: str
    section_id: str = Field(description="e.g. '6.2.1', or 'summary' for 'What you have learnt'")
    section_title: str
    parent_section_id: str = Field(description="Top-level section, e.g. '6.2' for '6.2.1'. Used for diagnosis.")
    page_start: int
    page_end: int
    text: str
    token_count: int

    @property
    def page_label(self) -> str:
        return f"p. {self.page_start}" if self.page_start == self.page_end else f"pp. {self.page_start}-{self.page_end}"

    @property
    def citation(self) -> str:
        return f"Section {self.section_id} {self.section_title} ({self.page_label})"

    def embedding_text(self) -> str:
        """Text sent to the embedding model.

        Prefixing the chapter/section heading ("contextual chunk header") helps the vector
        index: a chunk that says "it occurs in the stomata" now also carries "Nutrition".
        """
        return f"{self.chapter_title} | Section {self.section_id}: {self.section_title}\n{self.text}"

    def bm25_text(self) -> str:
        return f"{self.section_title} {self.text}"


# --------------------------------------------------------------------------------------------
# Phase 4: quiz
# --------------------------------------------------------------------------------------------
Difficulty = Literal["easy", "medium", "hard"]

# Options like these break "exactly one correct answer" once options are shuffled.
_BANNED_OPTION_RE = re.compile(r"\b(all|none|both|neither) of (the )?(above|these)\b|\bboth\s+\(?[a-d]\)?\s+and\b", re.I)


LENGTH_GIVEAWAY_RATIO = 1.6     # correct option may be at most 1.6x the average wrong option...
LENGTH_GIVEAWAY_MIN_CHARS = 30  # ...once it is longer than this (short answers like "ATP" are fine)


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9\u0900-\u097f]+", " ", text.lower()).strip()


class MCQ(BaseModel):
    """One validated multiple-choice question. Construction fails if any rule is broken."""

    question: str = Field(min_length=10, max_length=400)
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str = Field(min_length=10, max_length=800)
    section_id: str = Field(min_length=1, max_length=20)
    difficulty: Difficulty

    @field_validator("question", "explanation", "section_id")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("options")
    @classmethod
    def _check_options(cls, options: list[str]) -> list[str]:
        options = [re.sub(r"^\(?[A-Da-d1-4][).:]\s+", "", o.strip()) for o in options]  # drop "A) " prefixes
        if any(not o or len(o) > 200 for o in options):
            raise ValueError("every option must be 1-200 characters")
        if len({_norm(o) for o in options}) != 4:
            raise ValueError("the 4 options must all be different")
        if any(_BANNED_OPTION_RE.search(o) for o in options):
            raise ValueError("options like 'All of the above' / 'Both A and B' are not allowed")
        return options

    @model_validator(mode="after")
    def _no_giveaways(self) -> MCQ:
        correct = _norm(self.options[self.correct_index])
        if len(correct) > 12 and correct in _norm(self.question):
            raise ValueError("the question gives away the correct option")
        # Students learn that "the longest option is usually right"; LLMs make this true.
        wrong = [len(o) for i, o in enumerate(self.options) if i != self.correct_index]
        right = len(self.options[self.correct_index])
        if right > LENGTH_GIVEAWAY_MIN_CHARS and right > LENGTH_GIVEAWAY_RATIO * (sum(wrong) / len(wrong)):
            raise ValueError("the correct option is much longer than the others (a giveaway); make all options similar in length")
        return self

    @property
    def correct_option(self) -> str:
        return self.options[self.correct_index]

    @property
    def fingerprint(self) -> str:
        """Normalised question text, used to spot duplicates."""
        return _norm(self.question)
