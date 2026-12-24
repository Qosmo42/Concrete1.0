"""Processes: detached background processes, stopping them, liveness, boot time and the unlock signal.

- Linux: exactly what the callers did before Step X1.
- macOS: the same POSIX calls; boot time from `kern.boottime`.
- Windows: detached processes (no console, own process group), liveness through OpenProcess (never `os.kill(pid, 0)`,
  which on Windows terminates the process), same-user checks by comparing the processes' user SIDs, stopping one
  process with TerminateProcess and a process tree with `taskkill /T`, boot time from GetTickCount64.
"""
from __future__ import annotations

import os
import signal
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, Optional

from backend.platform_support import LINUX, MACOS, WINDOWS, PlatformFeatureUnavailable, host_platform, is_posix


def detached_popen_kwargs() -> Dict[str, Any]:
    """Popen arguments that start a process that outlives the app and can be stopped as a group.
    POSIX: its own session. Windows: no console window and its own process group."""
    if is_posix():
        return {"start_new_session": True}
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        return {"creationflags": _win32.DETACHED_PROCESS | _win32.CREATE_NEW_PROCESS_GROUP}
    raise PlatformFeatureUnavailable("background processes", "No detached-process mechanism for this system.")


def signal_process_group(pgid: int, sig: int) -> None:
    """Sends `sig` to every process in the group a detached process leads. Windows has no signals: the whole tree is
    ended (`taskkill /T /F`)."""
    if is_posix():
        os.killpg(pgid, sig)
        return
    if host_platform() == WINDOWS:
        subprocess.run(["taskkill", "/PID", str(int(pgid)), "/T", "/F"], stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, check=False)
        return
    raise PlatformFeatureUnavailable("stopping a process tree", "No process-tree mechanism for this system.")


def terminate_process(pid: int) -> None:
    """Asks one process to end (POSIX SIGTERM). Windows has no polite request for a windowless process: it is ended at
    once with TerminateProcess. Only that process: children (such as background workers) are untouched."""
    if is_posix():
        os.kill(int(pid), signal.SIGTERM)
        return
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        if not _win32.terminate_process(int(pid)):
            raise ProcessLookupError(f"process {pid} could not be ended")
        return
    raise PlatformFeatureUnavailable("stopping a process", "No process mechanism for this system.")


def kill_signal() -> int:
    """The signal that ends a process at once."""
    return int(getattr(signal, "SIGKILL", signal.SIGTERM))


def pid_alive(pid: Optional[int]) -> bool:
    """Whether a process with this id exists (any user). Replaces `os.kill(pid, 0)`, which on Windows would end it."""
    if pid is None or int(pid) <= 0:
        return False
    if is_posix():
        try:
            os.kill(int(pid), 0)
            return True
        except ProcessLookupError:
            return False
        except PermissionError:
            return True
        except OSError:
            return False
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        return _win32.process_state(int(pid)) in ("running", "unknown")
    raise PlatformFeatureUnavailable("process checks", "No process mechanism for this system.")


def pid_alive_same_user(pid: int) -> bool:
    """Whether `pid` is a running (not zombie) process of this user."""
    if pid <= 1:
        return False
    if host_platform() == LINUX:
        proc_dir = Path(f"/proc/{pid}")
        try:
            st = proc_dir.stat()
            if st.st_uid != os.getuid():
                return False
            status_txt = (proc_dir / "status").read_text(encoding="utf-8", errors="ignore")
            for line in status_txt.splitlines():
                if line.startswith("State:"):
                    # Treat zombie ('Z') or dead ('X') processes as exited
                    state_code = line.split(":", 1)[1].strip()[:1]
                    return state_code not in ("Z", "X")
            return True
        except OSError:
            return False
    if is_posix():  # macOS: signal 0 checks existence and that it is ours (another user's gives PermissionError)
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        if _win32.process_state(int(pid)) != "running":
            return False
        return _win32.process_user_sid(int(pid)) == _win32.current_user_sid()
    raise PlatformFeatureUnavailable("process checks", "No process mechanism for this system.")


def boot_time_epoch() -> float:
    """System boot time (seconds since the epoch), or 0.0 when unknown."""
    plat = host_platform()
    if plat == LINUX:
        try:
            with open("/proc/stat", "r") as f:
                for line in f:
                    if line.startswith("btime "):
                        return float(line.split()[1])
        except (OSError, ValueError, IndexError):
            pass
        return 0.0
    try:
        if plat == MACOS:
            from backend.platform_support import _macos

            return _macos.boot_time_epoch()
        if plat == WINDOWS:
            from backend.platform_support import _win32

            return round(time.time() - _win32.uptime_seconds())  # whole seconds: stable across calls
    except Exception:
        return 0.0
    return 0.0


def unlock_code_signal() -> Optional[int]:
    """The signal that asks a running server for a fresh unlock code (SIGUSR1), or None where signals do not exist.
    The operator CLI's `session issue-unlock` works everywhere and does not need it."""
    return getattr(signal, "SIGUSR1", None) if is_posix() else None
