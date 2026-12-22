"""Verify the reviewed source and Pages artifact before publication (Python 3.12)."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess

MANIFEST = Path("public-files.json")
# Only exclude local working directories at the repository root. Inspect all
# files inside docs/ and site/, even if a local Git ignore rule hides them.
LOCAL = {".git", ".venv", "__pycache__", ".cache", "site"}


def files(root, *, source=False):
    if root.is_symlink() or not root.is_dir():
        raise SystemExit("Missing or linked release directory")
    result = {}
    for parent, dirs, names in root.walk(on_error=raise_error):
        if source and parent == root:
            dirs[:] = [d for d in dirs if d not in LOCAL]
        for name in names:
            path = parent / name
            if path.is_symlink() or not path.is_file():
                raise SystemExit("Links and special files are not publishable")
            if source and path == MANIFEST:
                continue
            with path.open("rb") as stream:
                result[path.relative_to(root).as_posix()] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def raise_error(error):
    raise error


def compare(label, actual, expected):
    changes = [p for p in actual.keys() | expected.keys() if expected.get(p) != actual.get(p)]
    if changes:
        # Never echo unexpected filenames or content in hosted build logs.
        if not os.environ.get("CI"):
            print("Review locally:", *sorted(changes), sep="\n")
        raise SystemExit(f"Unapproved {label} changes ({len(changes)} files)")
    print(f"OK: {len(actual)} {label} files")


def check_index(sources):
    tracked = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")[:-1]
    if set(tracked) != set(sources) | {MANIFEST.name} or subprocess.run(
        ["git", "diff", "--quiet", "--no-ext-diff", "--"]
    ).returncode:
        raise SystemExit("Index and reviewed working tree differ")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--source", action="store_true", help="check inputs only, before building")
    mode.add_argument("--staged", action="store_true", help="also require the same files in Git's index")
    mode.add_argument("--candidate", action="store_true", help="print a candidate inventory for local review")
    args = parser.parse_args()
    os.chdir(Path(__file__).resolve().parent)
    sources = files(Path("."), source=True)
    if args.candidate:
        if os.environ.get("CI"):
            raise SystemExit("Inventory generation is local only")
        print(json.dumps({"source": sources, "site": files(Path("site"))}, indent=2, sort_keys=True))
        return
    if MANIFEST.is_symlink():
        raise SystemExit("Expected a regular release inventory")
    approved = json.loads(MANIFEST.read_text(encoding="utf-8"))
    compare("source", sources, approved["source"])
    if args.staged or os.environ.get("GITHUB_ACTIONS"):
        check_index(sources)
    if not args.source:
        compare("site", files(Path("site")), approved["site"])


if __name__ == "__main__":
    main()
