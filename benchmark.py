"""Paired stress test on artificial rhythms. No credentials or people involved."""

import argparse
import csv
import random
from pathlib import Path

from dynamics import Sample, analyze, train
from fingerprint import ENROLLMENT_COUNT, compare, exclusions, fit

PHRASE = "OrbitLane12"
SEED = 20261220
PROFILES = 80
REPEATS = 10
RESULTS = Path(__file__).parent / "research" / "synthetic.csv"


def perturb(rng, centers, jitter, pace=1.0):
    return [max(25, rng.gauss(1, jitter) * x * pace) for x in centers]


def samples(rng, centers):
    return [perturb(rng, centers, 0.10, rng.uniform(0.94, 1.06)) for _ in range(ENROLLMENT_COUNT)]


def pattern(rng):
    return [rng.uniform(80, 260) for _ in range(len(PHRASE) - 1)]


def trials(rng):
    weak = exclusions(PHRASE)
    dwell = random.Random(SEED + 1)
    for _ in range(PROFILES):
        base = pattern(rng)
        alternate = perturb(rng, base, 0.24, 1.10)
        durations = [dwell.uniform(55, 130) for _ in PHRASE]
        other_holds = perturb(dwell, durations, 0.22, 1.12)

        def models(gaps, holds):
            times = samples(rng, gaps)
            full = [
                Sample(tuple(g), tuple(h))
                for g, h in zip(times, samples(dwell, holds), strict=True)
            ]
            return fit(times, weak), train(full, weak)

        primary = models(base, durations)
        secondary = models(alternate, other_holds)
        for _ in range(REPEATS):
            normal_holds = perturb(dwell, durations, 0.10)
            yield "Usual pace", primary, perturb(rng, base, 0.11), normal_holds
            yield (
                "Longer gaps (+30%)",
                primary,
                perturb(rng, base, 0.13, 1.30),
                perturb(dwell, durations, 0.12, 1.07),
            )
            yield "Shorter gaps (-20%)", primary, perturb(rng, base, 0.11, 0.80), normal_holds
            pause = perturb(rng, base, 0.10)
            pause[rng.randrange(len(pause) - 1)] += 210
            yield "One 210 ms pause", primary, pause, normal_holds
            shifted = perturb(rng, alternate, 0.12)
            shifted_holds = perturb(dwell, other_holds, 0.12)
            yield "Changed keys / original profile", primary, shifted, shifted_holds
            yield "Changed keys / second profile", secondary, shifted, shifted_holds
            unrelated = [dwell.uniform(55, 130) for _ in PHRASE]
            yield "Unrelated pattern", primary, pattern(rng), unrelated
            yield (
                "Similar pattern (+20% scale)",
                primary,
                perturb(rng, base, 0.21, 1.20),
                perturb(dwell, durations, 0.21, 1.20),
            )


def run():
    counts = {}
    for name, (profile, full), times, holds in trials(random.Random(SEED)):
        row = counts.setdefault(name, [0, 0, 0, 0, 0])
        row[0] += 1
        row[1] += compare(profile, times, adjust=False).match
        row[2] += compare(profile, times, guard=False).match
        row[3] += compare(profile, times).match
        row[4] += analyze(full, Sample(tuple(times), tuple(holds))).match
    return [(name, *row) for name, row in counts.items()]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=RESULTS)
    args = parser.parse_args()
    rows = run()
    with args.output.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(
            [
                "scenario",
                "trials",
                "v2_1_matches",
                "aligned_only_matches",
                "guarded_gap_matches",
                "dual_matches",
            ]
        )
        writer.writerows(rows)
    print(
        f"{'Synthetic scenario':36s} {'v2.1':>8s} {'Aligned':>10s} {'Guarded':>10s} {'Keyprint':>10s}"
    )
    for label, n, raw, aligned, adjusted, dual in rows:
        print(
            f"{label:36s} {raw / n:8.1%} {aligned / n:10.1%} {adjusted / n:10.1%} {dual / n:10.1%}"
        )
