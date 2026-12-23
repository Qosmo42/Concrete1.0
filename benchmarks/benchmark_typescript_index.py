"""Measure incremental TypeScript selection on a generated Git repository."""

import argparse
import json
from pathlib import Path
from statistics import median
from time import perf_counter
from unittest.mock import patch

from ahdh import web_index
from ahdh.context import select_context
from ahdh.repository import git


def commit(repo, message):
    git(repo, "add", ".")
    git(repo, "-c", "user.name=Evaluation", "-c", "user.email=ahdh@example.invalid",
        "commit", "-qm", message)
    return git(repo, "rev-parse", "HEAD").stdout.decode().strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workspace", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    repo = args.workspace.resolve() / "repo"
    repo.mkdir(parents=True)
    for index in range(600):
        source = "".join(f"const value{i} = {index + i};\n" for i in range(100))
        (repo / f"example{index:03}.ts").write_bytes(source.encode("utf-8"))
    rate = repo / "rate.ts"
    rate.write_bytes(b"export const RATE = 15;\n")
    (repo / "quote.ts").write_bytes(
        b'import { RATE } from "./rate.js";\nexport function quote(n: number) { return RATE * n; }\n'
    )
    git(repo, "init", "-q", "--template=")
    revision = commit(repo, "TypeScript evaluation corpus")
    database = args.workspace / "analysis.sqlite"
    analyzer = web_index.analyze_sources

    def measure(rev):
        analyzed = []

        def observe(node, script, compiler, blobs):
            batch = list(blobs)
            analyzed.extend(name for name, _ in batch)
            return analyzer(node, script, compiler, batch)

        with patch.object(web_index, "analyze_sources", side_effect=observe):
            start = perf_counter()
            context = select_context(repo, rev, (), ("quote",), "Change quote", database)
            seconds = perf_counter() - start
        assert context.editable == ("quote.ts",)
        assert not context.metadata["rate.ts"]["editable"]
        return {"milliseconds": seconds * 1000, "analyzed": len(analyzed), "rate_sha256": context.metadata["rate.ts"]["sha256"]}

    cold = measure(revision)
    warm = [measure(revision) for _ in range(3)]
    rate.write_bytes(b"export const RATE = 20;\n")
    changed = commit(repo, "Change only rate")
    delta = measure(changed)
    assert cold["analyzed"] == 602 and all(sample["analyzed"] == 0 for sample in warm)
    assert delta["analyzed"] == 1 and delta["rate_sha256"] != cold["rate_sha256"]
    report = {"files": 602, "lines": 60003, "revision": revision, "changed_revision": changed,
              "cold": cold, "warm": warm, "warm_median_ms": median(sample["milliseconds"] for sample in warm),
              "one_blob_changed": delta}
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2)
    print(f"602 files. Cold {cold['milliseconds']:.0f} ms, warm median {report['warm_median_ms']:.0f} ms, "
          f"one change {delta['milliseconds']:.0f} ms.")


if __name__ == "__main__":
    main()
