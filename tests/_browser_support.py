"""Shared precondition for the Selenium browser tests.

They need Chrome and a ChromeDriver of the same major version on this computer. Without one, Selenium would try to
download a driver from the internet, and these tests never reach the network: they are skipped with the reason
instead. Set CHROMEDRIVER to a driver path, or put `chromedriver` on PATH, to run them.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import unittest
from pathlib import Path
from typing import Optional


def _major(binary: str) -> Optional[int]:
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    m = re.search(r"(\d+)\.\d+\.\d+", out)
    return int(m.group(1)) if m else None


def require_local_chromedriver() -> str:
    """Returns a ChromeDriver path matching the installed Chrome, or raises SkipTest saying what is missing."""
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    if not chrome:
        raise unittest.SkipTest("browser test: Chrome or Chromium is not installed")
    candidates = [os.environ.get("CHROMEDRIVER", ""), shutil.which("chromedriver") or ""]
    candidates += [str(p) for p in sorted(Path.home().glob(".cache/selenium/chromedriver/**/chromedriver"))]
    want = _major(chrome)
    seen = []
    for c in (c for c in candidates if c and Path(c).is_file()):
        have = _major(c)
        seen.append(f"{c} (v{have})")
        if want is not None and have == want:
            return c
    raise unittest.SkipTest(
        f"browser test: no local ChromeDriver for Chrome v{want} (found: {', '.join(seen) or 'none'}); "
        "set CHROMEDRIVER or put a matching chromedriver on PATH"
    )
