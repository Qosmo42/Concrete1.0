"""Word-level Markov language model with deterministic seeded generation."""
from __future__ import annotations

import json
import random
import re
from collections import defaultdict
from dataclasses import asdict, dataclass
from pathlib import Path


class DataValidationError(ValueError):
    """Raised when corpus or generation parameters are invalid."""


_TOKEN_PATTERN = re.compile(r"[A-Za-z0-9']+|[.!?,;:]")


def tokenize(text: str) -> list[str]:
    return _TOKEN_PATTERN.findall(text)


def detokenize(tokens: list[str]) -> str:
    text = ""
    for token in tokens:
        if token in ".!?,;:":
            text = text.rstrip() + token
        else:
            text += (" " if text else "") + token
    return text


@dataclass
class MarkovModel:
    order: int
    transitions: dict[str, list[str]]
    starts: list[str]

    def generate(self, length: int = 30, seed: int = 7, start: str | None = None) -> str:
        if length < 1:
            raise DataValidationError("length must be positive")
        if not self.starts:
            raise DataValidationError("model has no start states")
        rng = random.Random(seed)
        state = start or rng.choice(self.starts)
        output = state.split("|")
        while len(output) < length:
            key = "|".join(output[-self.order:])
            choices = self.transitions.get(key)
            if not choices:
                state = rng.choice(self.starts)
                output.extend(state.split("|"))
            else:
                output.append(rng.choice(choices))
        return detokenize(output[:length])


def train(text: str, order: int = 2) -> MarkovModel:
    if order < 1:
        raise DataValidationError("order must be positive")
    tokens = tokenize(text)
    if len(tokens) <= order:
        raise DataValidationError("corpus must contain more tokens than the selected order")
    transitions: dict[str, list[str]] = defaultdict(list)
    starts: list[str] = []
    for index in range(len(tokens) - order):
        state = "|".join(tokens[index:index + order])
        transitions[state].append(tokens[index + order])
        if index == 0 or tokens[index] in ".!?":
            starts.append(state)
    return MarkovModel(order, dict(transitions), starts or ["|".join(tokens[:order])])


def train_from_file(path: str | Path, order: int = 2) -> MarkovModel:
    file_path = Path(path)
    if not file_path.exists():
        raise DataValidationError(f"corpus file does not exist: {file_path}")
    text = file_path.read_text(encoding="utf-8").strip()
    if not text:
        raise DataValidationError("corpus file is empty")
    return train(text, order)


def model_report(model: MarkovModel, length: int = 30, seed: int = 7, start: str | None = None) -> dict:
    generated = model.generate(length, seed, start)
    return {"summary": {"order": model.order, "states": len(model.transitions), "start_states": len(model.starts), "generated_tokens": len(tokenize(generated)), "seed": seed}, "text": generated, "model": asdict(model)}
