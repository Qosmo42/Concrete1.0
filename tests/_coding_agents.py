"""Coding agents (Codex, Claude Code, Antigravity) run only inside bubblewrap on Linux. Windows and macOS refuse
them until their sandboxes have been tested with the real agents; tests/test_platform_layer.py and
tests/test_platform_x2.py check that refusal. A test that runs an agent, or signs one in, is therefore Linux-only.
"""
import sys
import unittest

runs_coding_agents = unittest.skipUnless(
    sys.platform.startswith("linux"),
    "runs a coding agent, which only bubblewrap on Linux may do; Windows and macOS refuse coding agents "
    "(that refusal is checked in tests/test_platform_layer.py)",
)
