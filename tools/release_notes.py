"""Validate pending release notes in docs/releases/next.md."""
from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    notes = ROOT / "docs/releases/next.md"
    if not notes.is_file():
        raise SystemExit("Missing docs/releases/next.md")
    text = notes.read_text(encoding="utf-8").strip()
    if not text:
        raise SystemExit("docs/releases/next.md must not be empty")
    print("Release notes check passed.")


if __name__ == "__main__":
    main()
