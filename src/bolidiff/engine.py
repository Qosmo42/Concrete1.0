"""A replay is one fresh, independent call to a sandboxed agent."""

import json
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace


def canonical(state: dict) -> str:
    if not isinstance(state, dict) or not state:
        raise ValueError("Agent state must be a nonempty JSON object.")
    return json.dumps(state, sort_keys=True, allow_nan=False, ensure_ascii=False)


@dataclass(frozen=True)
class Chunk:
    text: str
    pin: bool = False

    def __post_init__(self):
        if (
            not isinstance(self.text, str)
            or not self.text.strip()
            or type(self.pin) is not bool
        ):
            raise ValueError("A chunk needs nonempty text and an optional boolean pin.")


@dataclass(frozen=True)
class Case:
    name: str
    language: str
    chunks: tuple[Chunk, ...]
    expected: dict

    def __post_init__(self):
        if not all(
            isinstance(x, str) and x.strip() for x in (self.name, self.language)
        ):
            raise ValueError("Provide a scenario name and language.")
        if not self.chunks or not any(c.pin for c in self.chunks):
            raise ValueError(
                "Pin at least one chunk that expresses the intended outcome."
            )
        canonical(self.expected)

    @property
    def transcript(self) -> str:
        return " ".join(c.text for c in self.chunks)

    @classmethod
    def load(cls, data):
        try:
            return cls(
                data["name"],
                data["language"],
                tuple(Chunk(**c) for c in data["chunks"]),
                data["expected"],
            )
        except (KeyError, TypeError, AttributeError) as exc:
            raise ValueError(
                "Invalid case. Check name, language, chunks and expected."
            ) from exc


Agent = Callable[[str], dict]


def check(case: Case, agent: Agent, repeats: int = 1) -> list[dict]:
    if repeats < 1:
        raise ValueError("repeats must be positive.")
    return [json.loads(canonical(agent(case.transcript))) for _ in range(repeats)]


def minimize(case: Case, agent: Agent, repeats: int = 3, budget: int = 60) -> dict:
    """Greedy chunk deletion with restarts and a strict, repeatable failure fingerprint."""
    if repeats < 1 or budget < repeats:
        raise ValueError("Budget must cover at least one full set of repeats.")
    original = check(case, agent, repeats)
    calls = repeats
    fingerprint = canonical(original[0])
    current = case
    trace = []
    if any(canonical(x) != fingerprint for x in original):
        status = "unstable"
    elif fingerprint == canonical(case.expected):
        status = "passed"
    else:
        status = "reproduced"
        while True:
            for i, chunk in enumerate(current.chunks):
                if chunk.pin:
                    continue
                if calls + repeats > budget:
                    status = "budget_limited"
                    break
                candidate = replace(
                    current, chunks=current.chunks[:i] + current.chunks[i + 1 :]
                )
                observations = check(candidate, agent, repeats)
                calls += repeats
                keep_change = all(canonical(x) == fingerprint for x in observations)
                trace.append(
                    {
                        "removed": chunk.text,
                        "accepted": keep_change,
                        "observations": observations,
                    }
                )
                if keep_change:
                    current = candidate
                    break
            else:
                break
            if status == "budget_limited":
                break
    return {
        "status": status,
        "calls": calls,
        "repeats": repeats,
        "original": asdict(case),
        "observations": original,
        "reduced": asdict(current),
        "trials": trace,
    }
