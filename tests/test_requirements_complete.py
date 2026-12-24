"""Every third-party module the application imports is installed by requirements.txt, or is on the short list below.

A clean installation found `cryptography` missing from requirements.txt: it was only present because the development
machine had it system-wide. This test reads the imports instead of trusting the machine.
"""
import ast
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_DIRS = ("backend", "integration", "client", "runner", "storage")

# Provided by the distribution through the environment's system site packages, and optional at run time.
FROM_DISTRIBUTION = {"dbus": "python3-dbus (keyring)", "gi": "python3-gi (desktop portal folder dialog)"}
# Installed as dependencies of the listed packages.
TRANSITIVE = {"starlette": "fastapi", "urllib3": "requests", "anyio": "httpx", "h11": "uvicorn"}
# Imported lazily, only by the benchmark replay path, from the private evaluation archive (never in a public install).
PRIVATE_ARCHIVE_ONLY = {"apply_candidate_patch", "evaluate_repo_v2", "luna_eval_v2", "sol_score_v2"}


def _requirement_names():
    names = set()
    for line in (ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            names.add(re.split(r"[<>=!~\[; ]", line, maxsplit=1)[0].lower().replace("-", "_"))
    return names


def _third_party_imports():
    local = {p.name for p in ROOT.iterdir() if p.is_dir()} | {p.stem for p in ROOT.glob("*.py")}
    found = {}
    files = [p for d in APP_DIRS for p in (ROOT / d).rglob("*.py")] + list(ROOT.glob("*.py"))
    for f in files:
        for node in ast.walk(ast.parse(f.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                mods = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                mods = [node.module]
            else:
                continue
            for m in mods:
                top = m.split(".")[0]
                if top not in sys.stdlib_module_names and top not in local:
                    found.setdefault(top, set()).add(f.relative_to(ROOT).as_posix())
    return found


class RequirementsCompleteTests(unittest.TestCase):
    def test_every_third_party_import_is_installed_or_explained(self):
        reqs = _requirement_names()
        allowed = set(FROM_DISTRIBUTION) | set(TRANSITIVE) | PRIVATE_ARCHIVE_ONLY
        missing = {m: sorted(f)[:3] for m, f in _third_party_imports().items() if m.lower() not in reqs and m not in allowed}
        self.assertEqual(missing, {}, "add these to requirements.txt (or explain them in this test)")

    def test_security_layer_dependency_is_listed(self):
        self.assertIn("cryptography", _requirement_names())


if __name__ == "__main__":
    unittest.main()
