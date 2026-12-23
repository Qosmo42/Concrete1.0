import argparse
import json
from pathlib import Path
import statistics
import subprocess
import sys
import time

sys.path.insert(0, "C:/dev/AHDH")
from ahdh.context import select_context
from ahdh.repository import git


def run(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    root = args.workspace.resolve()
    repo = root / "repo"
    repo.mkdir(parents=True)
    # Distinct committed blobs under the current edit-size budget.
    for index in range(120):
        statements = "".join(f"ITEM_{number:04} = {number}\n" for number in range(510))
        (repo / f"noise_{index:03}.py").write_bytes(f"# module {index}\n{statements}".encode())
    (repo / "shipping.py").write_bytes(b"from rates import LIMIT\ndef shipping(cents):\n    return cents >= LIMIT\n")
    (repo / "rates.py").write_bytes(b"LIMIT = 5000\n")
    git(repo, "init", "-q", "--template=")
    git(repo, "add", ".")
    git(repo, "-c", "user.name=AHDH Evaluation", "-c", "user.email=ahdh@example.invalid", "commit", "-qm", "Base")
    rev = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    size = sum(len(file.read_bytes().splitlines()) for file in repo.glob("*.py"))
    assert size > 60000

    def select(label, revision, database):
        started = time.perf_counter_ns()
        context = select_context(repo, revision, (), ("shipping",), "Change shipping", database)
        result = {"phase": label, "revision": revision, "milliseconds": (time.perf_counter_ns() - started) / 1e6,
                  "index": context.index_stats, "selected": context.metadata,
                  "rates": context.files["rates.py"]}
        assert list(context.files) == ["shipping.py", "rates.py"]
        return result

    reference = [select("without_cache", rev, None) for _ in range(3)]
    db = root / "analysis.sqlite"
    first = select("cold_cache", rev, db)
    warm = [select("warm_cache", rev, db) for _ in range(3)]
    assert first["index"]["blobs_read"] == 122
    assert all(r["index"]["blobs_read"] == 0 and r["selected"] == first["selected"] for r in warm)
    (repo / "rates.py").write_bytes(b"LIMIT = 4317\n")
    git(repo, "add", "rates.py")
    git(repo, "-c", "user.name=AHDH Evaluation", "-c", "user.email=ahdh@example.invalid", "commit", "-qm", "Only one blob changes")
    updated = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    delta = select("one_blob_changed", updated, db)
    assert delta["index"]["blobs_read"] == 1 and delta["index"]["cache_hits"] == 121
    assert delta["rates"] == "LIMIT = 4317\n"
    assert first["selected"]["shipping.py"] == delta["selected"]["shipping.py"]
    assert not git(repo, "status", "--porcelain").stdout
    data = {"lines": size, "python_files": 122, "cold_cache": first, "warm_cache": warm,
            "without_cache": reference, "one_blob_changed": delta,
            "without_cache_median_ms": statistics.median(r["milliseconds"] for r in reference),
            "warm_median_ms": statistics.median(r["milliseconds"] for r in warm)}
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(data, file, indent=2)
    print(f"{size} lines, cold {first['milliseconds']:.1f} ms, "
          f"no cache median {data['without_cache_median_ms']:.1f} ms, "
          f"warm median {data['warm_median_ms']:.1f} ms, delta {delta['milliseconds']:.1f} ms")


if __name__ == "__main__":
    run()
