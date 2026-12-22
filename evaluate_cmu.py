"""Reproduce the fixed-threshold evaluation from the original CMU CSV, offline."""

import argparse
import csv
import hashlib
from collections import defaultdict
from pathlib import Path

from dynamics import Sample, analyze, train
from fingerprint import compare, exclusions, fit

SOURCE_HASH = "b11d23538b1865fa6ecf4e8b78567caa312e9c1027604bb022fcc6ad7eaa7a33"
WEAK = exclusions(".tie5Roanl")
OUTPUT = Path(__file__).parent / "research" / "cmu.csv"
WINDOWS = {"cold": 0, "practiced": 42, "late": 192}


def parse(row):
    def channel(prefix):
        return tuple(
            float(v) * 1000 for k, v in row.items() if k.startswith(prefix) and "Return" not in k
        )

    return Sample(channel("DD."), channel("H."))


def load(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCE_HASH:
        raise ValueError("Expected the original CMU CSV, including its CRLF line endings.")
    people = defaultdict(list)
    with path.open(encoding="ascii", newline="") as file:
        for row in csv.DictReader(file):
            samples = people[row["subject"]]
            session, rep = divmod(len(samples), 50)
            if (int(row["sessionIndex"]), int(row["rep"])) != (session + 1, rep + 1):
                raise ValueError("Unexpected session order.")
            samples.append(parse(row))
    if len(people) != 51 or any(len(s) != 400 for s in people.values()):
        raise ValueError("Incomplete dataset.")
    return people


def evaluate(people, subjects, start):
    totals = {"same": [0] * 5, "other": [0] * 5}
    unavailable = 0
    for target in subjects:
        enrollment = people[target][start : start + 8]
        if not all(s.complete(len(WEAK)) for s in enrollment):
            unavailable += 1
            continue
        profile = train(enrollment, WEAK)
        legacy = fit([s.gaps for s in enrollment], WEAK)
        same = people[target][200:]
        others = (
            people[other][session * 50 + rep]
            for other in subjects
            if other != target
            for session in range(4, 8)
            for rep in range(5)
        )
        for label, attempts in (("same", same), ("other", others)):
            counts = totals[label]
            for sample in attempts:
                counts[0] += 1
                if not sample.complete(len(WEAK)):
                    counts[1] += 1
                    continue
                counts[2] += compare(legacy, sample.gaps, adjust=False).match
                counts[3] += compare(legacy, sample.gaps).match
                counts[4] += analyze(profile, sample).match
    return unavailable, totals


def run(path):
    people = load(path)
    ids = sorted(people)
    for name, subjects in (("development", ids[:24]), ("holdout", ids[24:])):
        for window, start in WINDOWS.items():
            unavailable, totals = evaluate(people, subjects, start)
            for label, values in totals.items():
                yield [name, window, len(subjects), unavailable, label, *values]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    results = list(run(args.csv_path))
    with args.output.open("w", encoding="ascii", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(
            [
                "split",
                "enrollment",
                "subjects",
                "failed_enrollments",
                "probe",
                "attempts",
                "incomplete",
                "v2_1_matches",
                "gap_matches",
                "dual_matches",
            ]
        )
        for row in results:
            writer.writerow(row)
            print(*row[:2], row[4], f"{row[-1]}/{row[5]} ({row[-1] / row[5]:.2%})")
