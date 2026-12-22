"""Compare the actual browser scorer to Python on the full synthetic suite."""

import json
import math
import random
import subprocess
import sys
from dataclasses import asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from benchmark import PHRASE, SEED, trials
from dynamics import Sample, analyze, train
from fingerprint import exclusions


def vectors():
    for name, (_, template), gaps, holds in trials(random.Random(SEED)):
        sample = Sample(tuple(gaps), tuple(holds))
        yield name, template, sample


def main():
    cases = list(vectors())
    js = Path(__file__).with_name("parity.js")
    lines = [json.dumps([asdict(model), asdict(sample)]) for _, model, sample in cases]
    run = subprocess.run(
        ["node", js], input="\n".join(lines), capture_output=True, text=True, check=True
    )
    results = run.stdout.splitlines()
    if len(results) != len(cases):
        raise AssertionError("Case count mismatch")
    for index, ((name, model, sample), line) in enumerate(zip(cases, results, strict=True)):
        expected = analyze(model, sample)
        reason, score, pace = json.loads(line)
        if (
            expected.reason != reason
            or not math.isclose(expected.score, score, abs_tol=1e-9)
            or not math.isclose(expected.pace, pace, abs_tol=1e-9)
        ):
            raise AssertionError(f"Different decision in {name}, case {index}")

    # Check training too, using the same eight raw observations in each language.
    samples = [sample for _, _, sample in cases[:8]]
    actual = subprocess.check_output(
        ["node", js, "--train"],
        input=json.dumps([PHRASE, [asdict(s) for s in samples]]),
        text=True,
    )
    reference = json.loads(json.dumps(asdict(train(samples, exclusions(PHRASE)))))
    if reference != json.loads(actual):
        raise AssertionError("Training produced different profiles")
    print(f"Training and {len(cases):,} browser comparisons agree with Python.")


if __name__ == "__main__":
    main()
