"""Finish a prepared update after VagaXcore stops (standard library only).

This file is copied next to the job and executed by the base Python interpreter, outside
the virtual environment, so no file being replaced is in use (required on Windows).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

COMMAND_TIMEOUT = 900


def _move(source: Path, target: Path) -> None:
    """Move with retries: antivirus and indexers hold files for a moment on Windows."""
    for attempt in range(8):
        try:
            shutil.move(str(source), str(target))
            return
        except PermissionError:
            if attempt == 7:
                raise
            time.sleep(0.25 * (attempt + 1))


def _wait_for_exit(pid: int, timeout: float = 30.0) -> None:
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.windll.kernel32
        kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
        kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
        handle = kernel32.OpenProcess(0x00100000, False, pid)
        if handle:
            kernel32.WaitForSingleObject(handle, int(timeout * 1000))
            kernel32.CloseHandle(handle)
        return
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            os.kill(pid, 0)
        except OSError:
            return
        time.sleep(0.1)


def _run(command: list[str], cwd: str | None) -> None:
    env = {key: value for key, value in os.environ.items() if key not in ("VIRTUAL_ENV", "PYTHONHOME", "PYTHONPATH")}
    proc = subprocess.run(  # noqa: S603
        command, cwd=cwd, env=env, check=False, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=COMMAND_TIMEOUT,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip().splitlines()[-3:]
        raise RuntimeError(f"{Path(command[0]).name} terminou com código {proc.returncode}: {' '.join(detail)}")


def _undo(command: list[str], cwd: str | None) -> None:
    """Go back without the network when possible: losing it is a common reason to be here."""
    if command[1:2] == ["sync"]:
        try:
            _run([*command, "--offline"], cwd)
            return
        except RuntimeError:
            pass
    _run(command, cwd)


def _swap(root: Path, staged: Path, previous: Path, steps: list[tuple[Path, Path]]) -> None:
    """Replace each top-level item, recording every move so any failure can be undone."""
    for item in sorted(staged.iterdir()):
        for source, target in ((root / item.name, previous / item.name), (item, root / item.name)):
            if source.exists():
                _move(source, target)
                steps.append((source, target))
    old_packs = previous / "packs"
    if old_packs.is_dir():
        for pack in old_packs.glob("*.yml"):
            if not (root / "packs" / pack.name).exists():
                shutil.copy2(pack, root / "packs" / pack.name)


def _restore(steps: list[tuple[Path, Path]]) -> None:
    for source, target in reversed(steps):
        _move(target, source)


def finish(job: dict[str, Any]) -> dict[str, Any]:
    """Swap files, refresh dependencies, check the new version and undo on failure."""
    cwd = job.get("cwd")
    root = Path(job["root"]) if job.get("root") else None
    previous = Path(job["previous"]) if job.get("previous") else None
    steps: list[tuple[Path, Path]] = []
    result: dict[str, Any] = {
        "ok": True, "version": job["version"], "previous_version": job["previous_version"],
        "restored": False, "files_restored": False, "error": None,
    }
    try:
        if job["kind"] == "zip" and root and previous:
            shutil.rmtree(previous, ignore_errors=True)
            previous.mkdir(parents=True)
            _swap(root, Path(job["staged"]), previous, steps)
        for command in job["commands"]:
            _run(command, cwd)
        _run(job["check"], cwd)
    except Exception as exc:
        result.update({"ok": False, "error": f"{type(exc).__name__}: {exc}"[:600]})
        try:
            _restore(steps)
            result["files_restored"] = bool(steps)
            for command in job.get("undo") or []:
                _undo(command, cwd)
            result["restored"] = bool(steps or job.get("undo"))
        except Exception as undo_exc:
            result["error"] += f" | {type(undo_exc).__name__}: {undo_exc}"[:300]
    finally:
        if job.get("staged"):
            shutil.rmtree(Path(job["staged"]).parent, ignore_errors=True)
    result["finished_at"] = time.time()
    target = Path(job["result"])
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    os.replace(temporary, target)
    return result


def main(argv: list[str]) -> int:
    job = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    if job.get("wait_pid"):
        _wait_for_exit(int(job["wait_pid"]))
    print(f"[VagaXcore] Atualizando para v{job['version']}. Não feche esta janela.", flush=True)
    result = finish(job)
    if result["ok"]:
        print(f"[VagaXcore] Pronto: v{result['version']} instalada.", flush=True)
    else:
        kept = ""
        if result["restored"]:
            kept = f" A v{result['previous_version']} continua instalada."
        elif result["files_restored"]:
            kept = f" Os arquivos da v{result['previous_version']} voltaram. Com internet, abra o VagaXcore de novo para concluir."
        print(f"[VagaXcore] Não foi possível atualizar.{kept}\n  Motivo: {result['error']}", flush=True)
    restart = job.get("restart")
    if restart:
        if sys.platform == "win32":
            return subprocess.run(restart, cwd=job.get("cwd"), check=False).returncode  # noqa: S603
        if job.get("cwd"):
            os.chdir(job["cwd"])
        os.execv(restart[0], restart)  # noqa: S606
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
