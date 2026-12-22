#!/usr/bin/env python3
"""Validate category layout, skill metadata, relative links, and scripts."""

from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
CATEGORIES = ("skills", "plugins", "MCPs", "mods", "commands", "prompts")
LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
errors = []


def rel(path):
    return path.relative_to(ROOT).as_posix()


def check_categories():
    for name in CATEGORIES:
        directory = ROOT / name
        if not directory.is_dir():
            errors.append(f"{name}/: missing category directory")
            continue
        entries = sorted(p.name for p in directory.iterdir())
        others = [e for e in entries if e != ".gitkeep"]
        if ".gitkeep" in entries and others:
            errors.append(f"{name}/: remove .gitkeep now that it has: {', '.join(others)}")
        if ".gitkeep" not in entries and not others:
            errors.append(f"{name}/: empty category without .gitkeep")


def check_skills():
    skills = ROOT / "skills"
    if not skills.is_dir():
        return
    for directory in sorted(p for p in skills.iterdir() if p.is_dir()):
        skill = directory / "SKILL.md"
        if not skill.is_file():
            errors.append(f"{rel(skill)}: missing")
            continue
        text = skill.read_text(encoding="utf-8")
        parts = text.split("---\n", 2)
        if len(parts) != 3 or parts[0] != "":
            errors.append(f"{rel(skill)}: missing or unterminated YAML frontmatter")
            continue
        for key in ("name", "description"):
            if not re.search(rf"^{key}:\s*\S", parts[1], re.M):
                errors.append(f"{rel(skill)}: frontmatter missing {key}")


def check_links():
    for md in sorted(p for p in ROOT.rglob("*.md") if ".git" not in p.parts):
        text = md.read_text(encoding="utf-8")
        for target in LINK_RE.findall(text):
            if target.startswith(("http://", "https://", "mailto:", "#")):
                continue
            path = target.split("#", 1)[0]
            if path and not (md.parent / path).resolve().exists():
                errors.append(f"{rel(md)}: broken link {target}")


def check_scripts():
    for path in sorted(ROOT.rglob("*.py")):
        if ".git" in path.parts:
            continue
        try:
            compile(path.read_text(encoding="utf-8"), str(path), "exec")
        except SyntaxError as exc:
            errors.append(f"{rel(path)}: python syntax error: {exc}")
    for path in sorted(ROOT.rglob("*.sh")):
        if ".git" in path.parts:
            continue
        result = subprocess.run(["sh", "-n", str(path)], capture_output=True, text=True)
        if result.returncode:
            errors.append(f"{rel(path)}: shell syntax error: {result.stderr.strip()}")


DOCS = ("CONVENTIONS.md", "COMMIT.md", "VALIDATION.md")

def check_docs():
    docs = ROOT / "docs"
    if not docs.is_dir():
        return
    for name in DOCS:
        path = docs / name
        if not path.is_file():
            errors.append(f"{rel(path)}: missing")
            continue
        text = path.read_text(encoding="utf-8")
        if not re.match(r"^# \S", text):
            errors.append(f"{rel(path)}: missing H1")
        if not text.endswith("\n"):
            errors.append(f"{rel(path)}: missing trailing newline")

def main():
    check_docs()
    check_categories()
    check_skills()
    check_links()
    check_scripts()
    if errors:
        for error in errors:
            print(f"error: {error}", file=sys.stderr)
        return 1
    print("extensions: checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
