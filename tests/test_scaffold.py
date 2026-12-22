"""Verify that uv installs the local package."""
from importlib.metadata import version

import vpa


def test_package_installed():
    assert vpa.__name__ == "vpa"
    assert version("voice-pdf-agent")
