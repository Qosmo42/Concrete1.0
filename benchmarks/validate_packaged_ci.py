"""Verify the packaged Windows CLI against an isolated TypeScript evaluation clone."""

import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from ahdh.repository import git


def validate(installed, bundle):
    with TemporaryDirectory(prefix="ahdh-ci-") as directory:
        work = Path(directory)
        repo = work / "repo"
        git(work, "clone", "--quiet", "--", str(bundle), str(repo))
        base = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
        state = work / "state"
        manifest = work / "task.json"
        manifest.write_text(json.dumps({
            "version": 1, "repo": str(repo), "objective": "Verify TypeScript rate",
            "files": ["typescript/quote.ts"], "verify": ["node.exe", "typescript/verify_quote.ts"],
        }), encoding="utf-8")
        command = ["py", "-3.12", "-X", "utf8", str(installed / "launch_ahdh.py"),
                   "--state-dir", str(state)]

        def cli(*args):
            return subprocess.run([*command, *map(str, args)], cwd=installed, capture_output=True,
                                  encoding="utf-8", timeout=60)

        def check(revision, expected):
            result = cli("check", manifest, "--expect-revision", revision)
            if result.returncode != expected:
                raise RuntimeError(f"Expected exit {expected}, got {result.returncode}: {result.stderr}")
            if git(repo, "status", "--porcelain").stdout:
                raise RuntimeError("The evaluation repository changed")
            row = {"exit_code": result.returncode}
            if expected != 2:
                run = json.loads(result.stdout)["id"]
                metrics = cli("metrics", "--json", run)
                metrics.check_returncode()
                row["metrics"] = json.loads(metrics.stdout)[0]
                if any(row["metrics"][provider]["calls"] for provider in ("codex", "mimo")):
                    raise RuntimeError("Verification unexpectedly called a model")
            return row

        baseline = check(base, 1)
        source = repo / "typescript/quote.ts"
        contents = source.read_bytes()
        before = b"rate.cents || fallbackCents"
        if contents.count(before) != 1:
            raise RuntimeError("The bundle does not contain the expected TypeScript fixture")
        source.write_bytes(contents.replace(before, b"rate.cents ?? fallbackCents"))
        git(repo, "add", "typescript/quote.ts")
        git(repo, "-c", "user.name=AHDH Evaluation", "-c", "user.email=ahdh@example.invalid",
            "commit", "-qm", "Preserve zero rate")
        fixed = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
        stale = check(base, 2)
        candidate = check(fixed, 0)
        if any((state / "artifacts").glob("*.patch")):
            raise RuntimeError("Verification unexpectedly generated a patch")
        return {"bundle": bundle.name, "base_revision": base, "candidate_revision": fixed,
                "baseline": baseline, "stale": stale, "candidate": candidate}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("installed", type=Path, help="Extracted AHDH directory")
    parser.add_argument("bundle", type=Path, help="Independent evaluation Git bundle")
    parser.add_argument("output", type=Path, help="New evidence JSON path")
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Choose a new report path with an existing parent directory")
    evidence = validate(args.installed.resolve(strict=True), args.bundle.resolve(strict=True))
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(evidence, file, indent=2)


if __name__ == "__main__":
    main()
