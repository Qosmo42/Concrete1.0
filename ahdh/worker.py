"""Internal worker. Execution begins only after the parent assigns its Windows Job."""

from pathlib import Path
import sys

from .core import Journal
from .lifecycle import execute_queued


if __name__ == "__main__" and sys.stdin.readline().strip() == "start":
    execute_queued(Journal(Path(sys.argv[1])), sys.argv[2])
