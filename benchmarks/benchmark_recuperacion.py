import argparse
import json
from pathlib import Path
from statistics import median
import tempfile
from time import perf_counter

from ahdh.context import select_context
from ahdh.repository import blob_batch, git

CASES = (
    ("django.utils.duration.duration_iso_string", {"django/utils/duration.py"}),
    ("django.utils.dateparse.parse_datetime", {
        "django/utils/dateparse.py", "django/utils/regex_helper.py", "django/utils/timezone.py"}),
    ("django.utils.safestring.mark_safe", {
        "django/utils/safestring.py", "django/utils/functional.py"}),
)


def main():
    parser = argparse.ArgumentParser(description="Measure retrieval of known definitions and direct imports")
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    source = git(repo, "ls-tree", "-r", "-l", "-z", revision, "--", "django").stdout
    paths = []
    for entry in source.split(b"\0"):
        if entry.endswith(b".py"):
            header, name = entry.split(b"\t", 1)
            _, kind, oid, size = header.split()
            if kind == b"blob":
                paths.append((name.decode(), oid, int(size)))
    lines = sum(len(raw.splitlines()) for _, raw in blob_batch(repo, paths))
    records = []
    with tempfile.TemporaryDirectory(prefix="ahdh-retrieval-") as directory:
        cache = Path(directory) / "index.sqlite"
        for symbol, expected in CASES:
            term = symbol.rsplit(".", 1)[1]
            started = perf_counter()
            result = git(repo, "grep", "-l", "-z", "-w", "-F", "-e", term, revision, "--", "django", check=False)
            if result.returncode not in (0, 1):
                raise RuntimeError(result.stderr.decode(errors="replace"))
            literal_ms = (perf_counter() - started) * 1000
            literal = {entry.decode().split(":", 1)[1] for entry in result.stdout.split(b"\0") if entry}
            samples = []
            for _ in range(3):
                started = perf_counter()
                context = select_context(repo, revision, (), (symbol,), term, cache)
                samples.append((perf_counter() - started) * 1000)
            records.append({
                "symbol": symbol, "expected": sorted(expected),
                "literal": {"candidate_count": len(literal), "reference_hits": sorted(literal & expected),
                            "milliseconds": round(literal_ms, 2)},
                "structural": {"selected": list(context.files), "reference_hits": sorted(context.files.keys() & expected),
                               "milliseconds": [round(value, 2) for value in samples],
                               "cache_hits": context.index_stats["cache_hits"],
                               "warm_median_ms": round(median(samples[1:]), 2),
                               "editable": list(context.editable), "omitted": context.omitted,
                               "files": context.metadata},
            })
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "django_python_files": len(paths), "django_python_lines": lines,
                   "cases": records}, file, indent=2)
    print(f"{lines:,} lines; {len(records)} reference cases")


if __name__ == "__main__":
    main()
