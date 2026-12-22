"""One fixed test phrase, one enrollment, then comparisons against that baseline."""

from dataclasses import dataclass, field
from math import isfinite

from dynamics import Sample, Template, analyze, train
from fingerprint import ENROLLMENT_COUNT, MAX_GAP_MS, exclusions

PHRASE = "orbitlane12"
CONDITIONS = ("usual", "slower", "keyboard", "guest")
MAX_COMPARISONS = 60
MASK = exclusions(PHRASE)


class OutOfSequence(ValueError):
    """The page is out of sync with the current trial."""


def read_vector(values, size):
    if not isinstance(values, list) or len(values) != size:
        raise ValueError("Incomplete trace.")
    for value in values:
        if type(value) not in (int, float) or not 1 <= value <= MAX_GAP_MS or not isfinite(value):
            raise ValueError("Expected milliseconds in the pilot's range.")
    return tuple(values)


@dataclass
class Counts:
    attempts: int = 0
    matches: int = 0


@dataclass
class Trial:
    samples: list[Sample] = field(default_factory=list, repr=False)
    template: Template | None = field(default=None, repr=False)
    counts: dict[str, Counts] = field(default_factory=lambda: {c: Counts() for c in CONDITIONS})

    @property
    def comparisons(self):
        return sum(row.attempts for row in self.counts.values())

    def summary(self):
        enrolled = ENROLLMENT_COUNT if self.template else len(self.samples)
        return {
            "step": enrolled + self.comparisons,
            "enrolled": enrolled,
            "required": ENROLLMENT_COUNT,
            "remaining": MAX_COMPARISONS - self.comparisons,
            "counts": {name: vars(row).copy() for name, row in self.counts.items()},
        }

    def record(self, payload):
        if set(payload) != {"step", "condition", "gaps", "holds"}:
            raise ValueError("Unexpected sample fields.")
        step = payload["step"]
        if type(step) is not int or step != self.summary()["step"]:
            raise OutOfSequence()
        condition = payload["condition"]
        if not self.template and condition != "baseline":
            raise OutOfSequence()
        if self.template and (condition not in CONDITIONS or self.comparisons >= MAX_COMPARISONS):
            raise OutOfSequence()
        sample = Sample(
            read_vector(payload["gaps"], len(MASK)),
            read_vector(payload["holds"], len(PHRASE)),
        )
        if self.template is None:
            self.samples.append(sample)
            if len(self.samples) == ENROLLMENT_COUNT:
                self.template = train(self.samples, MASK)
                self.samples.clear()
            return self.summary()

        result = analyze(self.template, sample)
        count = self.counts[condition]
        count.attempts += 1
        count.matches += int(result.match)
        return {**self.summary(), "outcome": "match" if result.match else "review"}
