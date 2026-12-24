"""Delayed pure-Python process respawner for cross-platform server reloads."""
from __future__ import annotations

import subprocess
import sys
import time


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) < 2:
        return 2
    try:
        delay = max(0.0, float(args[0]))
    except ValueError:
        delay = 1.0
    if delay:
        time.sleep(delay)
    subprocess.Popen(args[1:], close_fds=True)  # noqa: S603
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
