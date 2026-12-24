"""Verify the exact-build fallback selector tokens against a local SteamUI extraction."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 scripts/verify-client-map.py PATH_TO_STEAMUI")
    client = Path(sys.argv[1])
    registry = (ROOT / "src/theme/currentBuild.ts").read_text()
    stamps = re.search(r'VERIFIED_STAMPS = \[([^\]]+)\]', registry)
    assert stamps is not None
    stamp = (client / "changelist.txt").read_text().strip()
    assert stamp in re.findall(r'"(\d+)"', stamps[1]), "Unverified client changelist"
    css = "\n".join(path.read_text() for path in (client / "css").rglob("*.css"))
    tokens = re.findall(r'"([A-Za-z0-9_-]{11,}-)"', registry)
    assert tokens, "No selector tokens found"
    missing = [
        token for token in tokens
        if not re.search(r"\." + re.escape(token) + r"(?![\w-])", css)
    ]
    if missing:
        raise SystemExit(f"Missing selectors: {', '.join(missing)}")
    print(f"Steam changelist {stamp}: verified {len(tokens)} selector tokens in extracted CSS")


if __name__ == "__main__":
    main()
