"""Repeatable dataset ingestion entrypoint."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app import startup, ingest

if __name__ == "__main__":
    startup()
    print(ingest())
