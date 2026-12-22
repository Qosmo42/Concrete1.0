"""Run one DFlash setting or summarize the archived measurements offline."""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
PHASES = {
    1: ["affine-cipher", "bottle-song", "dominoes", "forth", "grep", "paasio"],
    4: [
        "beer-song",
        "bowling",
        "dot-dsl",
        "go-counting",
        "hangman",
        "phone-number",
        "pov",
        "rest-api",
        "sgf-parsing",
        "tree-building",
        "wordy",
    ],
}
DRAFTS = (4, 7, 10, 15)
COUNTERS = (
    "generation_tokens_total",
    "prompt_tokens_total",
    "num_preemptions_total",
    "prefix_cache_hits_total",
    "prefix_cache_queries_total",
    "spec_decode_num_drafts_total",
    "spec_decode_num_draft_tokens_total",
    "spec_decode_num_accepted_tokens_total",
)


def counters(text):
    values = {}
    for line in text.splitlines():
        match = re.match(r"vllm:(\w+)\{[^}]*\}\s+(\S+)", line)
        if match and match[1] in COUNTERS:
            if match[1] in values:
                raise ValueError("Use one engine per server")
            values[match[1]] = int(float(match[2]))
    if values.keys() != set(COUNTERS):
        raise ValueError(f"Missing metrics: {set(COUNTERS) - values.keys()}")
    return values


def snapshot():
    port = int(os.getenv("BENCH_PORT", "18003"))
    with urlopen(f"http://127.0.0.1:{port}/metrics", timeout=15) as response:
        return counters(response.read().decode())


def collect(path, workers, elapsed, before, after):
    sessions = {}
    for ex in PHASES[workers]:
        session = json.loads((path / ex / "session.json").read_text())
        grade = json.loads((path / ex / "grade.json").read_text())
        sessions[ex] = {
            "agent_s": sum(session["times"]),
            "passed": grade["passed"],
            "test_modified": grade["test_modified"],
            "calls": [[c["prompt"], c["output"]] for c in session["calls"]],
        }
    return {
        "wall_s": round(elapsed, 4),
        "delta": {key: after[key] - before[key] for key in COUNTERS},
        "sessions": sessions,
    }


def run(k, workers):
    tag = f"dflash/k{k}/c{workers}"
    path = ROOT / "results" / tag
    path.mkdir(parents=True, exist_ok=False)

    def session(ex):
        env = dict(
            os.environ,
            BENCH_SHARED=str(int(workers > 1)),
            RESULTS_DIR=str(ROOT / "results"),
            BENCH_TAG=f"{tag}/{ex}",
            BENCH_TURN_TIMEOUT="600",
            BENCH_TEMPERATURE="0",
            BENCH_SUITE=str(ROOT / "suites/polyglot" / ex),
        )
        subprocess.run(
            [sys.executable, "run.py", "abl", "claude"], cwd=ROOT, env=env, check=True
        )

    before = snapshot()
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(session, PHASES[workers]))
    elapsed = time.monotonic() - start
    after = snapshot()
    subprocess.run([sys.executable, "grade_polyglot.py", path], cwd=ROOT, check=True)
    result = collect(path, workers, elapsed, before, after)
    (path / "measurements.json").write_text(json.dumps(result, indent=2) + "\n")


def report(folder):
    print(
        "| Draft | Workers | Passed | Agent sum (s) | Phase (s) | Generated | Accepted | Tokens/step | Preemptions |"
    )
    print("|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for k in DRAFTS:
        for workers, exercises in PHASES.items():
            row = json.loads(
                (folder / f"k{k}/c{workers}/measurements.json").read_text()
            )
            sessions = row["sessions"]
            if set(sessions) != set(exercises):
                raise ValueError("Incomplete exercise set")
            delta = row["delta"]
            drafts = delta["spec_decode_num_drafts_total"]
            accepted = delta["spec_decode_num_accepted_tokens_total"]
            generated = sum(out for s in sessions.values() for _, out in s["calls"])
            if (
                generated != delta["generation_tokens_total"]
                or k * drafts != delta["spec_decode_num_draft_tokens_total"]
            ):
                raise ValueError(f"Counter mismatch for K={k} with {workers} workers")
            passed = sum(s["passed"] for s in sessions.values())
            total = sum(s["agent_s"] for s in sessions.values())
            print(
                f"| {k} | {workers} | {passed}/{len(sessions)} | {total:.1f} | {row['wall_s']:.1f} | "
                f"{generated:,} | {accepted / (k * drafts):.1%} | {1 + accepted / drafts:.2f} | {delta['num_preemptions_total']} |"
            )


def regrade(folder):
    for k in DRAFTS:
        for workers, exercises in PHASES.items():
            phase = folder / f"k{k}/c{workers}"
            rows = json.loads((phase / "measurements.json").read_text())["sessions"]
            with tempfile.TemporaryDirectory() as tmp:
                for ex in exercises:
                    suite = ROOT / "suites/polyglot" / ex
                    dest = Path(tmp) / ex / "final"
                    dest.mkdir(parents=True)
                    meta = json.loads((suite / "meta.json").read_text())
                    for name in meta["solution"]:
                        shutil.copyfile(phase / ex / name, dest / name)
                    for name in meta["tests"]:
                        shutil.copyfile(suite / "base" / name, dest / name)
                    (dest.parent / "grade.json").write_text(json.dumps(rows[ex]))
                subprocess.run(
                    [sys.executable, "grade_polyglot.py", tmp, "--check"],
                    cwd=ROOT,
                    check=True,
                )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument("--run", type=int, choices=DRAFTS)
    actions.add_argument("--report", type=Path)
    actions.add_argument("--regrade", type=Path)
    args = parser.parse_args()
    if args.run:
        for workers in PHASES:
            run(args.run, workers)
    elif args.report:
        report(args.report)
    else:
        regrade(args.regrade)
