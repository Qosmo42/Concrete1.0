"""Builds the public source tree of Deciplain from this working tree, by allowlist.

Only what is listed below is copied; everything else stays private: the benchmark archive and its frozen selection,
historical reports and telemetry, databases, pilot projects, build output, caches and any state folder. The copy is
then scanned, and the export fails if it finds a personal path, an e-mail address, a secret-looking value or an
identifier supplied with --deny-file.

    python3 tools/export_public_tree.py OUT_DIR [--deny-file FILE] [--public-docs DIR]
    python3 tools/export_public_tree.py --scan TREE [--deny-file FILE]     (scan only, for CI: exit 2 on a finding)

OUT_DIR must not exist. --public-docs is a folder whose files are placed at the top of the export (README, LICENSE,
NOTICE ...), so the private README of this tree is never published. The export writes EXPORT_MANIFEST.json (path, size,
sha256 of every file) and changes nothing in the source tree.
"""

from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Dict, Iterable, List, Sequence

SRC = Path(__file__).resolve().parent.parent

# Directories copied whole (minus DENY_PATTERNS). Code only: every module the application imports.
ALLOW_DIRS = (
    "backend",
    "integration",
    "client",
    "runner",
    "scenarios",
    "storage",
    "tests",
    "tools",
    "packaging",
    "brand/svg",
    "brand/png",
    "brand/source",
    "frontend/src",
    "frontend/public",
)
ALLOW_FILES = (
    "config.py",
    "models.py",
    "registry.py",
    "requirements.txt",
    "brand/README.md",
    "brand/favicon.ico",
    "brand/deciplain-brand-sheet.png",
    "frontend/index.html",
    "frontend/package.json",
    "frontend/package-lock.json",
    "frontend/tsconfig.json",
    "frontend/vite.config.ts",
)
# Never exported, even inside an allowed directory.
DENY_PATTERNS = (
    "*/__pycache__/*", "*.pyc", "*/node_modules/*", "*/dist/*",
    "*.db", "*.db-wal", "*.db-shm", "*.sqlite", "*.sqlite3",
    "*.key", "*.pem", "*.env", ".env*", "*token*.json", "*credentials*",
    "*.log", "*.jsonl",
)
# Private benchmark tooling: the benchmark runner, its command line, evaluator, reports, archive web application and
# archive screens, and the tests that exercise nothing else. The product never imports them
# (tests/test_product_app_separation.py); the server serves backend/product_app.py when they are absent.
# The sample prompts in scenarios/fixtures stay (plain data read by tests.synthetic_fixtures.SampleScenarios for the
# FloodGate-compatible client tests); the scenario loader, which validates them against the benchmark rubric, does not.
PRIVATE_BENCHMARK_PATHS = (
    "backend/app.py", "backend/service.py", "client/mock_client.py", "scenarios/__init__.py", "scenarios/loader.py",
    "runner/executor.py", "runner/planner.py", "runner/cache_experiment.py", "storage/exporter.py",
    "frontend/src/benchmark_archive/*",
    "tests/test_advanced_recovery_planner.py", "tests/test_full_fair_infrastructure.py",
    "tests/test_audit_browser.py", "tests/test_scroll_repro.py", "tests/test_backend_api.py",
    "tests/test_budget_enforcement.py", "tests/test_evaluator.py", "tests/test_recovery.py",
    "tests/test_retry_timeout.py", "tests/test_pre_live_readiness.py", "tests/test_scenarios.py",
)
# Text files are scanned; binary files (images, icons) are listed in the manifest only.
TEXT_SUFFIXES = {".py", ".ts", ".tsx", ".js", ".json", ".md", ".txt", ".html", ".css", ".toml", ".cfg", ".ini", ".yml",
                 ".yaml", ".sh", ".svg", ".csv", ".desktop", ".in", ".cfg", ".iss", ".plist", ".ps1", ".cmd", ".bat"}


def _is_text(p: Path) -> bool:
    """Listed suffixes, and files without one (LICENSE, NOTICE, VERSION, .gitignore) unless they hold binary data."""
    if p.suffix.lower() in TEXT_SUFFIXES:
        return True
    if p.suffix and not p.name.startswith("."):
        return False
    with p.open("rb") as fh:
        return b"\0" not in fh.read(8192)

LEAK_RULES = (
    ("personal home path", re.compile(r"/home/(?!owner\b|someone\b|user\b|alice\b|bob\b|example\b)[A-Za-z0-9_.-]+/")),
    ("e-mail address", re.compile(r"[A-Za-z0-9._%+-]+@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|proton(?:mail)?)\.[a-z]{2,}", re.I)),
    ("secret-looking value", re.compile(r"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|ntn_[A-Za-z0-9]{30,}|secret_[A-Za-z0-9]{40,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,})")),
    ("secret-looking value", re.compile(r"\b(?:sk-or-v1-[0-9a-f]{32,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[A-Za-z0-9_-]{20,}|xox[abp]-[A-Za-z0-9-]{20,}|hf_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16})\b")),
    # A key-sized body: the header alone also appears in tests that plant obviously fake keys ("abc").
    ("private key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----\s*[A-Za-z0-9+/=\s]{100,}")),
)


def _denied(rel: str) -> bool:
    if any(fnmatch.fnmatch(rel, pat) for pat in PRIVATE_BENCHMARK_PATHS):
        return True
    p = "/" + rel
    return any(fnmatch.fnmatch(p, "*/" + pat.lstrip("*/")) or fnmatch.fnmatch(p, pat) or fnmatch.fnmatch(rel, pat)
               for pat in DENY_PATTERNS)


def selected_files(src: Path = SRC) -> List[str]:
    out = set()
    for d in ALLOW_DIRS:
        base = src / d
        if not base.is_dir():
            continue
        for p in base.rglob("*"):
            if p.is_file() and not p.is_symlink():
                rel = p.relative_to(src).as_posix()
                if not _denied(rel):
                    out.add(rel)
    for f in ALLOW_FILES:
        if (src / f).is_file() and not _denied(f):
            out.add(f)
    return sorted(out)


REVIEWED_PLACEHOLDERS = Path(__file__).resolve().parent / "public_export_reviewed_placeholders.txt"


def reviewed_placeholders(path: Path = REVIEWED_PLACEHOLDERS) -> set:
    """sha256 of secret-shaped test values a person has reviewed as fake (one per line, '#' comments allowed)."""
    if not path.is_file():
        return set()
    return {ln.split()[0] for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.startswith("#")}


def scan(root: Path, files: Iterable[str], deny_terms: Sequence[str]) -> List[Dict[str, str]]:
    """Deny-file lines are private identifiers; a line "allow:<exact text>" names a public string the owner approved
    (such as the official website's domain) that is ignored when looking for those identifiers."""
    findings = []
    reviewed = reviewed_placeholders()
    lines = [x.strip() for x in deny_terms]
    allowed = sorted({x[6:].strip().lower() for x in lines if x.startswith("allow:") and x[6:].strip()}, key=len,
                     reverse=True)
    terms = [t for t in lines if len(t) >= 4 and not t.startswith("allow:") and not t.startswith("#")]
    for rel in files:
        p = root / rel
        if not _is_text(p):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        for name, rx in LEAK_RULES:
            for m in rx.finditer(text):
                if hashlib.sha256(m.group(0).encode()).hexdigest() in reviewed:
                    continue
                line = text.count("\n", 0, m.start()) + 1
                findings.append({"file": rel, "line": str(line), "rule": name})
        low = text.lower()
        for a in allowed:  # same length, so line numbers stay right
            low = low.replace(a, " " * len(a))
        for t in terms:
            if t.lower() in low:
                line = text.count("\n", 0, low.index(t.lower())) + 1
                findings.append({"file": rel, "line": str(line), "rule": "identifier from the deny file"})
    return findings


def _sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def export(out: Path, *, deny_terms: Sequence[str] = (), public_docs: Path | None = None, src: Path = SRC) -> Dict:
    out = Path(out)
    if out.exists():
        raise SystemExit(f"{out} exists; choose a new folder.")
    files = selected_files(src)
    out.mkdir(parents=True)
    for rel in files:
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src / rel, dst)
    if public_docs is not None:
        for p in sorted(Path(public_docs).rglob("*")):
            if p.is_file():
                rel = p.relative_to(public_docs).as_posix()
                dst = out / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(p, dst)
                if rel not in files:
                    files.append(rel)
    files.sort()
    findings = scan(out, files, deny_terms)
    manifest = {
        "schema": "deciplain.public-export/1",
        "files": [{"path": rel, "size": (out / rel).stat().st_size, "sha256": _sha256(out / rel)} for rel in files],
        "leak_scan": {"rules": [r[0] for r in LEAK_RULES] + (["identifiers from the deny file"] if deny_terms else []),
                      "findings": findings},
    }
    (out / "EXPORT_MANIFEST.json").write_text(json.dumps(manifest, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def scan_tree(root: Path, deny_terms: Sequence[str] = ()) -> List[Dict[str, str]]:
    """Scans every file of an existing tree (a checkout or an unpacked release), skipping .git, node_modules and caches."""
    root = Path(root)
    skip = {".git", "node_modules", "__pycache__", ".venv"}
    files = sorted(p.relative_to(root).as_posix() for p in root.rglob("*")
                   if p.is_file() and not p.is_symlink() and not skip.intersection(p.relative_to(root).parts))
    return scan(root, files, deny_terms)


def main(argv: Sequence[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("out", nargs="?")
    ap.add_argument("--scan", metavar="TREE", help="only scan an existing tree (exit 2 on a finding)")
    ap.add_argument("--deny-file", help="file with one private identifier per line (never copied into the export)")
    ap.add_argument("--public-docs", help="folder placed at the top of the export (README, LICENSE, NOTICE ...)")
    a = ap.parse_args(argv)
    deny = Path(a.deny_file).read_text(encoding="utf-8").splitlines() if a.deny_file else []
    if a.scan:
        f = scan_tree(Path(a.scan), deny)
        for x in f:
            print(f"  LEAK {x['rule']}: {x['file']}:{x['line']}")
        print(f"{len(f)} finding(s)" if f else "leak scan: clean")
        return 2 if f else 0
    if not a.out:
        ap.error("give OUT_DIR, or --scan TREE")
    m = export(Path(a.out), deny_terms=deny, public_docs=Path(a.public_docs) if a.public_docs else None)
    n = len(m["files"]); f = m["leak_scan"]["findings"]
    print(f"exported {n} files to {a.out}")
    if f:
        for x in f:
            print(f"  LEAK {x['rule']}: {x['file']}:{x['line']}")
        print(f"{len(f)} finding(s): do not publish this export.")
        return 2
    print("leak scan: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
