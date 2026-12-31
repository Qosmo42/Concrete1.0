"""Rebuild both solvers with different compiler flags and repeat the validation runs.

Rounding differs between builds, and splashes amplify small differences. A finding that
survives every build is about the model. A finding that flips is about the rounding.

Run from the repository root on Linux with g++ and NumPy:  python3 checks/compiler_check.py
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import csv, os, subprocess, tempfile
import numpy as np

root = Path(__file__).resolve().parent.parent
BUILDS = ["-O3 -ffast-math", "-O2 -ffast-math", "-O3 -ffast-math -mavx2 -mfma", "-O3"]


def build(source, flags, folder):
    target = Path(folder) / source.stem
    subprocess.run(["g++", "-std=c++17", *flags.split(), str(source), "-o", str(target)], check=True)
    return target


def simulate(binary, lines):
    def one(line):
        return [float(x) for x in subprocess.check_output([binary, "-"], input=line.encode()).split()]
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        return np.array(list(pool.map(one, lines)))


def main():
    with np.load(root / "part-1-bowls/data/study.npz") as d:
        bowls, v1, pair = d["pop"], d["val"], [int(d["ref"]), int(d["best"])]
    with np.load(root / "part-2-paper/study-paper.npz") as d:
        v2 = d["val"]
    rng = np.random.default_rng(1791)
    drops1 = list(zip(rng.uniform(-20, 20, 120), rng.uniform(16, 32, 120)))
    rng = np.random.default_rng(219)
    drops2 = list(zip(rng.uniform(-22, 22, 150), rng.uniform(16, 32, 150)))
    standard = np.loadtxt(root / "part-2-paper/profiles.csv", delimiter=",")[0]
    lines1 = [" ".join(map(str, [*bowls[i], x, r])) for i in pair for x, r in drops1]
    lines2 = [" ".join(map(str, [*standard, x, r, c, 51 * n])) for n, c in [(0, 0), (1, 0), (2, 6)] for x, r in drops2]

    rows = [["part", "build", "setup", "trials", "median_peak_mm", "high_splashes", "lower_than_control", "share_identical_to_archive"]]

    def record(part, label, names, a, archive):
        for j, name in enumerate(names):
            rows.append([part, label, name, a.shape[1], round(float(np.median(a[j, :, 0])), 2), int((a[j, :, 1] >= 3).sum()),
                         int((a[j, :, 0] < a[0, :, 0]).sum()) if j else "", round(float((a[j, :, 0] == archive[j, :, 0]).mean()), 3)])

    one, two = ["Wide basin", "Custom #18"], ["No paper", "1 sheet", "2 sheets"]
    record(1, "archive", one, v1, v1)
    record(2, "archive", two, v2, v2)
    with tempfile.TemporaryDirectory() as tmp:
        for flags in BUILDS:
            a = simulate(build(root / "part-1-bowls/solve.cpp", flags, tmp), lines1).reshape(2, 120, 2)
            record(1, flags, one, a, v1)
            b = simulate(build(root / "part-2-paper/strip.cpp", flags, tmp), lines2).reshape(3, 150, 2)
            record(2, flags, two, b, v2)
            print(flags, "done", flush=True)
    with open(root / "checks/compiler_check.csv", "w", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows(rows)


if __name__ == "__main__":
    main()
