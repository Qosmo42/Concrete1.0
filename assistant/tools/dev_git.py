"""Coding, Git, and developer workflow automation tools."""

from __future__ import annotations

import subprocess
from pathlib import Path


def _run_git(repo_path: str, args: list[str]) -> str:
    cwd = Path(repo_path).expanduser().resolve()
    if not cwd.exists():
        return f"Error: Repository path '{cwd}' does not exist."
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        timeout=30,
    )
    out = (proc.stdout or "").strip()
    err = (proc.stderr or "").strip()
    if proc.returncode != 0:
        return f"git {' '.join(args)} failed (code {proc.returncode}):\n{err or out}"
    return out or "(clean / no output)"


def git_status_and_diff(repo_path: str = ".", include_diff: bool = False) -> str:
    """Show git status (and optionally unstaged diff) for a repository."""
    status = _run_git(repo_path, ["status", "--short", "--branch"])
    if not include_diff:
        return status
    diff = _run_git(repo_path, ["diff"])
    return f"=== STATUS ===\n{status}\n\n=== DIFF ===\n{diff[:5000]}"


def git_commit_and_push(
    repo_path: str = ".",
    message: str = "Update via local AI assistant",
    add_all: bool = True,
    push: bool = False,
) -> str:
    """Stage changes, create a git commit, and optionally push to origin."""
    results = []
    if add_all:
        results.append("git add: " + _run_git(repo_path, ["add", "-A"]))
    results.append("git commit:\n" + _run_git(repo_path, ["commit", "-m", message]))
    if push:
        results.append("git push:\n" + _run_git(repo_path, ["push"]))
    return "\n\n".join(results)


def search_code_in_repo(repo_path: str = ".", query: str = "", file_glob: str = "") -> str:
    """Search for text/symbols across files in a repository."""
    if not query:
        return "Error: 'query' must not be empty."
    root = Path(repo_path).expanduser().resolve()
    if not root.exists():
        return f"Error: Path '{root}' does not exist."

    matches = []
    pattern = file_glob or "*"
    for path in root.rglob(pattern):
        if not path.is_file() or ".git" in path.parts or "node_modules" in path.parts or ".venv" in path.parts:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for idx, line in enumerate(text.splitlines(), start=1):
            if query.lower() in line.lower():
                matches.append(f"{path.relative_to(root)}:{idx}: {line.strip()[:140]}")
                if len(matches) >= 60:
                    return "\n".join(matches) + "\n... (truncated at 60 matches)"
    return "\n".join(matches) if matches else f"No matches found for '{query}'."


def run_tests_or_linter(repo_path: str = ".", command: str = "pytest") -> str:
    """Run a test suite, build, or linter command inside a project directory."""
    cwd = Path(repo_path).expanduser().resolve()
    if not cwd.exists():
        return f"Error: Path '{cwd}' does not exist."
    try:
        proc = subprocess.run(
            command,
            cwd=str(cwd),
            shell=True,
            capture_output=True,
            text=True,
            timeout=120,
        )
        out = (proc.stdout or "").strip()
        err = (proc.stderr or "").strip()
        return f"Exit code: {proc.returncode}\n{out[:4000]}\n{err[:2000]}".strip()
    except subprocess.TimeoutExpired:
        return "Error: Command timed out after 120s."
    except Exception as exc:
        return f"Error running command: {exc}"
