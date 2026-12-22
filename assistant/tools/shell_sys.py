"""Windows PowerShell / shell execution, system monitoring, and Task Scheduler tools."""

from __future__ import annotations

import platform
import shutil
import subprocess
from typing import Optional

import psutil


def run_powershell(command: str, timeout_sec: int = 30) -> str:
    """Execute a PowerShell command (falls back to bash on Linux/macOS)."""
    is_win = platform.system().lower() == "windows"
    if is_win:
        shell_exe = shutil.which("pwsh") or shutil.which("powershell") or "powershell.exe"
        cmd = [shell_exe, "-NoProfile", "-NonInteractive", "-Command", command]
    else:
        cmd = ["bash", "-lc", command]

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_sec,
        )
        out = (proc.stdout or "").strip()
        err = (proc.stderr or "").strip()
        parts = [f"Exit code: {proc.returncode}"]
        if out:
            parts.append(f"STDOUT:\n{out[:4000]}")
        if err:
            parts.append(f"STDERR:\n{err[:2000]}")
        return "\n".join(parts)
    except subprocess.TimeoutExpired:
        return f"Error: Command timed out after {timeout_sec}s."
    except Exception as exc:
        return f"Error running command: {exc}"


def get_system_status() -> str:
    """Get CPU, memory, disk usage, and OS information."""
    cpu = psutil.cpu_percent(interval=0.4)
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("C:\\" if platform.system().lower() == "windows" else "/")
    return (
        f"OS: {platform.system()} {platform.release()} ({platform.machine()})\n"
        f"CPU Usage: {cpu}% ({psutil.cpu_count(logical=True)} logical cores)\n"
        f"RAM: {mem.used / (1024**3):.1f} GB / {mem.total / (1024**3):.1f} GB ({mem.percent}%)\n"
        f"Disk: {disk.used / (1024**3):.1f} GB / {disk.total / (1024**3):.1f} GB ({disk.percent}%)"
    )


def list_processes(filter_name: str = "", limit: int = 25) -> str:
    """List running processes sorted by memory usage."""
    procs = []
    for p in psutil.process_iter(["pid", "name", "cpu_percent", "memory_percent"]):
        try:
            info = p.info
            name = info.get("name") or ""
            if filter_name and filter_name.lower() not in name.lower():
                continue
            procs.append(info)
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    procs.sort(key=lambda x: x.get("memory_percent") or 0.0, reverse=True)
    lines = ["PID     | MEM%  | NAME"]
    for p in procs[:limit]:
        lines.append(f"{p['pid']:<7} | {p.get('memory_percent', 0.0):>4.1f}% | {p.get('name')}")
    return "\n".join(lines)


def kill_process(pid: int) -> str:
    """Terminate a running process by PID."""
    try:
        proc = psutil.Process(pid)
        name = proc.name()
        proc.terminate()
        proc.wait(timeout=5)
        return f"Terminated process {name} (PID {pid})."
    except Exception as exc:
        return f"Error terminating PID {pid}: {exc}"


def schedule_windows_task(
    task_name: str,
    command: str,
    schedule: str = "DAILY",
    start_time: Optional[str] = "09:00",
) -> str:
    """Create a Windows Scheduled Task using schtasks.exe."""
    if platform.system().lower() != "windows":
        return "schedule_windows_task is only supported on Windows."

    args = [
        "schtasks",
        "/Create",
        "/F",
        "/TN",
        task_name,
        "/TR",
        command,
        "/SC",
        schedule.upper(),
    ]
    if start_time and schedule.upper() in {"ONCE", "DAILY", "WEEKLY", "MONTHLY"}:
        args.extend(["/ST", start_time])

    try:
        proc = subprocess.run(args, capture_output=True, text=True, timeout=15)
        if proc.returncode == 0:
            return f"Scheduled task '{task_name}' created successfully.\n{proc.stdout.strip()}"
        return f"Failed to create scheduled task: {proc.stderr.strip() or proc.stdout.strip()}"
    except Exception as exc:
        return f"Error scheduling task: {exc}"
