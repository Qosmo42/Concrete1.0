"""Streamlit entry point."""

import sys
from pathlib import Path

# Community Cloud runs from a repository checkout; ensure src is importable
# even if its dependency installation does not install the local package.
sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from vpa.ui import main

main()
