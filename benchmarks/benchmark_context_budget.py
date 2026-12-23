"""Measure selected source against the committed Python corpus of evaluation cases."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from ahdh.context import repository_files, select_context
from ahdh.repository import git


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    candidates = repository_files(repo, revision)
    python_bytes = sum(size for path, (_, size) in candidates.items() if path.endswith(".py"))
    cases = json.loads(git(repo, "show", f"{revision}:cases.json").stdout.decode("utf-8-sig"))
    records = []
    with TemporaryDirectory(prefix="ahdh-context-budget-") as directory:
        database = Path(directory) / "index.sqlite"
        for case in cases:
            context = select_context(repo, revision, tuple(case["files"]), (), case["objective"], database)
            selected_bytes = sum(len(content.encode("utf-8")) for content in context.files.values())
            records.append({
                "case": case["case"], "selected_bytes": selected_bytes,
                "selected_paths": list(context.files), "editable": list(context.editable),
            })
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "all_tracked_python_bytes": python_bytes, "cases": records},
                  file, indent=2)


if __name__ == "__main__":
    main()
