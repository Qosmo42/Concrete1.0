"""Run the original research code end to end (skipped if the pinned clones are absent)."""
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
SOURCES = Path(os.environ.get("CHRI_SOURCES_DIR", BACKEND.parents[1] / "_sources"))

pytestmark = [pytest.mark.original, pytest.mark.slow,
              pytest.mark.skipif(not (SOURCES / "garch-source").exists(), reason="original repos not cloned")]


def test_reproduce_script_passes(tmp_path):
    proc = subprocess.run([sys.executable, str(BACKEND / "tests" / "reproduce.py")], capture_output=True, text=True,
                          timeout=900)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "FAIL" not in proc.stdout
