"""Run one TaskBridge task in its own process: `python -m taskbridge.runner <run_dir>`.

Reads <run_dir>/task.json, writes <run_dir>/result.json. SIGTERM cancels: the
signal becomes KeyboardInterrupt inside the process runner, which
kills the harness process group before re-raising.
"""

from __future__ import annotations

import json
import os
import signal
import sys
import time
from pathlib import Path
from typing import Any

from .adapters import ADAPTERS
from .procs import changed_from_commit, changed_since, create_worktree, snapshot, start_process

LOG_TAIL_BYTES = 4000
OUTPUT_LIMIT = 200_000  # characters kept in the result; the full output stays in output.txt


def tail(path: Path, size: int = LOG_TAIL_BYTES) -> str:
    try:
        with path.open("rb") as handle:
            handle.seek(max(0, path.stat().st_size - size))
            return handle.read().decode("utf-8", errors="replace")
    except OSError:
        return ""


def _is_git(path: Path) -> bool:
    return (path / ".git").exists() or any((p / ".git").exists() for p in path.parents)


def _prompt(task: dict[str, Any]) -> str:
    return (f"{task['prompt']}\n\n[TaskBridge context: you are task {task['id']} at delegation depth {task['depth']}. "
            f"If you delegate with the TaskBridge submit_task tool, pass parent_task_id=\"{task['id']}\".]")


def run(run_dir: Path) -> dict[str, Any]:
    task = json.loads((run_dir / "task.json").read_text())
    settings = task.get("settings", {})
    adapter = ADAPTERS[settings.get("adapter", task["target"])]
    stdout_path, stderr_path = run_dir / "stdout.log", run_dir / "stderr.log"
    result: dict[str, Any] = {"status": "failed", "summary": "", "output": "", "files_changed": [],
                              "artifacts": [str(stdout_path), str(stderr_path)], "exit_code": None,
                              "session_id": "", "usage": None, "log_tail": "", "cwd": ""}
    started = time.monotonic()
    try:
        cwd = Path(os.path.expanduser(task.get("cwd") or settings.get("cwd") or "~")).resolve()
        base_commit = ""
        if task.get("isolate"):
            record = create_worktree(cwd, task["id"], task["target"], run_dir.parent.parent / "checkouts")
            cwd, base_commit = Path(record["worktree"]), record["base_commit"]
            result["worktree"] = {"path": record["worktree"], "branch": record["branch"], "base_commit": base_commit}
        result["cwd"] = str(cwd)
        git = _is_git(cwd)
        before = snapshot(cwd) if git else None
        command = adapter["command"]({**task, "prompt": _prompt(task)}, run_dir)
        env = {**os.environ, **settings.get("env", {}), "TASKBRIDGE_TASK_ID": task["id"],
               "TASKBRIDGE_TARGET": task["target"], "TASKBRIDGE_DEPTH": str(task["depth"])}
        env.pop("TASKBRIDGE_NODE_TOKEN", None)  # harnesses may call /mcp, never act as the node
        if task.get("gateway_url"):
            env["TASKBRIDGE_URL"] = task["gateway_url"]
        try:
            code, timed_out, launch_error = start_process(
                command, cwd, stdout_path, stderr_path, float(task["timeout_s"]), env=env)
        except KeyboardInterrupt:
            code, timed_out, launch_error = None, False, ""
            result["status"] = "cancelled"
        stdout, stderr = tail(stdout_path, 4 * 1024 * 1024), tail(stderr_path, 1024 * 1024)
        parsed = adapter["parse"](stdout, stderr, run_dir)
        result.update(output=parsed["output"], session_id=parsed["session_id"], usage=parsed["usage"])
        if parsed.get("denied"):
            result["denied"] = parsed["denied"]
        result["exit_code"] = code if code is not None else (124 if timed_out else None)
        if result["status"] != "cancelled":
            if timed_out:
                result["status"] = "timed_out"
            elif launch_error:
                result["error"] = launch_error
            elif code == 0 and not parsed["error"]:
                result["status"] = "succeeded"
            else:
                result["error"] = parsed["error"] or f"harness exited with code {code}"
        if git:
            if base_commit:
                result["files_changed"] = changed_from_commit(cwd, base_commit)
            else:
                result["files_changed"] = changed_since(before, snapshot(cwd))
    except Exception as exc:  # report every setup failure as a normal failed result
        result["error"] = f"{type(exc).__name__}: {exc}"[:1000]
    if len(result["output"]) > OUTPUT_LIMIT:
        full = run_dir / "output.txt"
        full.write_text(result["output"], encoding="utf-8")
        half = OUTPUT_LIMIT // 2 - 100
        result["output"] = (result["output"][:half] + f"\n…[{len(result['output']) - 2 * half} characters cut; "
                            f"full output in {full}]…\n" + result["output"][-half:])
        result["output_truncated"] = True
        result["artifacts"].append(str(full))
    text = result["output"] or result.get("error", "") or result["status"]
    result["summary"] = text.strip().splitlines()[0][:300] if text.strip() else result["status"]
    if result.get("denied"):
        result["summary"] += f" [{len(result['denied'])} tool call(s) denied]"
    result["log_tail"] = (tail(stderr_path, 1500) + "\n" + tail(stdout_path, 2500)).strip()
    result["duration_s"] = round(time.monotonic() - started, 1)
    return result


def main() -> None:
    run_dir = Path(sys.argv[1])
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    result = run(run_dir)
    tmp = run_dir / "result.json.tmp"
    tmp.write_text(json.dumps(result, indent=2))
    tmp.replace(run_dir / "result.json")


if __name__ == "__main__":
    main()
