"""Publish an immutable vulnerability-definitions data tag, GitHub release and active feed."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess  # nosec B404
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SEMVER_RE = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(\+[A-Za-z0-9.-]{1,32})?$")


def _run(cmd: list[str], cwd: Path = ROOT) -> str:
    return subprocess.check_output(cmd, cwd=cwd, text=True).strip()  # nosec B603


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()

    if not SEMVER_RE.fullmatch(args.version):
        raise SystemExit(f"Invalid version {args.version!r}")

    tag = f"v{args.version}"
    existing = _run(["git", "tag", "--list", tag])

    bundle_src = args.data / "data" / "vulnerability-definitions.json"
    notices_src = args.data / "data" / "notices.txt"
    feed_src = args.data / "feeds" / "v1" / "stable.json"
    for required in (bundle_src, notices_src, feed_src):
        if not required.is_file():
            raise SystemExit(f"Missing release artifact: {required}")

    index = json.loads(feed_src.read_text(encoding="utf-8"))
    if index.get("feedVersion") != args.version:
        raise SystemExit(f"Feed version mismatch: {index.get('feedVersion')} != {args.version}")

    if existing:
        tagged_bundle = subprocess.check_output(["git", "show", f"{tag}:data/vulnerability-definitions.json"], cwd=ROOT)  # nosec B603
        if tagged_bundle != bundle_src.read_bytes():
            raise SystemExit(f"Tag {tag} already exists with different content; published versions are immutable.")
    else:
        with tempfile.TemporaryDirectory() as tmp:
            worktree = Path(tmp) / "tag-tree"
            _run(["git", "worktree", "add", "--detach", str(worktree), "HEAD"])
            try:
                dest_data = worktree / "data"
                dest_data.mkdir(parents=True, exist_ok=True)
                shutil.copy2(bundle_src, dest_data / "vulnerability-definitions.json")
                shutil.copy2(notices_src, dest_data / "notices.txt")
                _run(["git", "add", "data/vulnerability-definitions.json", "data/notices.txt"], cwd=worktree)
                _run(["git", "commit", "-m", f"chore(feed): publish vulnerability definitions {args.version}"], cwd=worktree)
                _run(["git", "tag", "-a", tag, "-m", f"Vulnerability definitions {args.version}"], cwd=worktree)
                _run(["git", "push", "origin", tag], cwd=worktree)
            finally:
                _run(["git", "worktree", "remove", "--force", str(worktree)])

    feed_dest = ROOT / "feeds" / "v1" / "stable.json"
    feed_dest.parent.mkdir(parents=True, exist_ok=True)
    if not feed_dest.is_file() or feed_dest.read_bytes() != feed_src.read_bytes():
        shutil.copy2(feed_src, feed_dest)
        _run(["git", "add", "feeds/v1/stable.json"])
        _run(["git", "commit", "-m", f"chore(feed): activate vulnerability definitions {args.version}"])
        _run(["git", "push", "origin", "HEAD:main"])

    release_check = subprocess.run(["gh", "release", "view", tag], cwd=ROOT, capture_output=True)  # nosec B603
    if release_check.returncode != 0:
        notes_file = ROOT / "docs" / "releases" / "next.md"
        notes = notes_file.read_text(encoding="utf-8") if notes_file.is_file() else f"Vulnerability definitions {args.version}"
        _run([
            "gh", "release", "create", tag,
            str(bundle_src), str(notices_src), str(feed_src),
            "--title", f"Vulnerability definitions {args.version}",
            "--notes", notes,
        ])


if __name__ == "__main__":
    main()
