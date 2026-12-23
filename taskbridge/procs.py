"""Process groups and git helpers for the runner (standard library only)."""
from __future__ import annotations

import os
import signal
import subprocess
import time
from pathlib import Path

GIT_TIMEOUT = 60


def _group_exists(pgid: int) -> bool:
    try:
        os.killpg(pgid, 0)
        return True
    except (ProcessLookupError, PermissionError):
        return False


def terminate_group(process: subprocess.Popen, grace_s: float = 0.75) -> None:
    """SIGTERM the whole group, SIGKILL what is left after grace_s."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(process.pid, sig)
        except ProcessLookupError:
            break
        deadline = time.monotonic() + grace_s
        while _group_exists(process.pid) and time.monotonic() < deadline:
            time.sleep(0.05)
        if not _group_exists(process.pid):
            break
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        pass


def start_process(command: list[str], cwd: Path, stdout_path: Path, stderr_path: Path, timeout: float,
                  env: dict[str, str] | None = None) -> tuple[int | None, bool, str]:
    """Run in a new process group; returns (exit code, timed out, launch error). The group never outlives the call."""
    stdout_path.parent.mkdir(parents=True, exist_ok=True)
    with stdout_path.open("w", encoding="utf-8") as stdout, stderr_path.open("w", encoding="utf-8") as stderr:
        try:
            process = subprocess.Popen(command, cwd=str(cwd), stdin=subprocess.DEVNULL, env=env, stdout=stdout,
                                       stderr=stderr, start_new_session=True, text=True)
        except OSError as exc:
            return None, False, f"{type(exc).__name__}: {exc}"
        try:
            code = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            terminate_group(process)
            return None, True, ""
        except BaseException:  # KeyboardInterrupt = cancel (SIGTERM in the runner)
            terminate_group(process)
            raise
        if _group_exists(process.pid):  # children left behind by the CLI
            terminate_group(process)
        return code, False, ""


def _git(cwd: Path, *args: str) -> str:
    completed = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, timeout=GIT_TIMEOUT)
    if completed.returncode:
        raise RuntimeError(completed.stderr.strip() or f"git {args[0]} failed")
    return completed.stdout


def snapshot(cwd: Path) -> dict[str, str]:
    """Signature of every changed or untracked file, to tell what a task touched."""
    root = Path(_git(cwd, "rev-parse", "--show-toplevel").strip())
    raw = _git(cwd, "status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0")
    paths, skip = [], False
    for entry in raw:
        if skip or not entry:
            skip = False
            continue
        paths.append(entry[3:])
        skip = entry[0] in "RC"  # a rename carries the old path as the next entry
    out = {}
    for path in paths:
        try:
            info = (root / path).stat()
            out[path] = f"{info.st_size}:{info.st_mtime_ns}"
        except OSError:
            out[path] = "deleted"
    return out


def changed_since(before: dict[str, str], after: dict[str, str]) -> list[str]:
    return sorted(p for p in before.keys() | after.keys() if before.get(p) != after.get(p))


def changed_from_commit(cwd: Path, base_commit: str) -> list[str]:
    tracked = _git(cwd, "diff", "--name-only", base_commit).splitlines()
    untracked = _git(cwd, "ls-files", "--others", "--exclude-standard").splitlines()
    return sorted(set(tracked) | set(untracked))


def create_worktree(cwd: Path, task_id: str, target: str, root: Path) -> dict[str, str]:
    base_commit = _git(cwd, "rev-parse", "HEAD").strip()
    branch, path = f"taskbridge/{task_id}/{target}", root / task_id
    root.mkdir(parents=True, exist_ok=True)
    _git(cwd, "worktree", "add", "-b", branch, str(path), base_commit)
    return {"worktree": str(path), "branch": branch, "base_commit": base_commit}
