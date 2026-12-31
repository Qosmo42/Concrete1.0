"""Check offline snapshot inputs and outputs. --write is for intentional releases."""

import argparse
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "SHA256SUMS"


def checksum_text():
    tracked = [
        ROOT / p
        for p in (
            "LICENSE",
            "NOTICE.md",
            "query.py",
            "pyproject.toml",
            "udmsr/__init__.py",
            "udmsr/cli.py",
            "udmsr/__main__.py",
        )
    ]
    for folder in ["udmsr/data", "inputs", "sql", "notices", "scripts", "tools"]:
        tracked += [
            p for p in (ROOT / folder).iterdir() if p.is_file() and not p.name.startswith(".")
        ]
    lines = []
    for p in sorted(tracked, key=lambda p: p.relative_to(ROOT).as_posix()):
        if p.is_symlink() or not p.resolve().is_relative_to(ROOT):
            raise ValueError(p)
        lines.append(
            sha256(p.read_bytes()).hexdigest() + "  " + p.relative_to(ROOT).as_posix() + "\n"
        )
    return "".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    actual = checksum_text()
    if args.write:
        MANIFEST.write_text(actual, encoding="utf8", newline="\n")
    if MANIFEST.read_bytes() != actual.encode("utf8"):
        raise SystemExit("Checksum mismatch. Review changed inputs, code, notices or exports.")
    print("Snapshot files verified:", len(actual.splitlines()))
