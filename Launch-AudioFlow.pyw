"""Terminal-free Windows GUI launcher for AudioFlow."""

from __future__ import annotations

import os
import sys
from pathlib import Path


def _bootstrap() -> Path:
    root = Path(__file__).resolve().parent
    src_dir = str(root / "src")
    if src_dir not in sys.path:
        sys.path.insert(0, src_dir)
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    os.chdir(root)
    return root


def main() -> int:
    _bootstrap()
    from audioflow.cli import main as cli_main

    return cli_main()


if __name__ == "__main__":
    raise SystemExit(main())
