"""Cross-platform scheduler generator and installer (systemd --user, Windows Task Scheduler and macOS launchd)."""
from __future__ import annotations

import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from vagaxcore.core.platform_utils import atomic_write_text
from vagaxcore.core.storage import locked, read_json, write_json

UNIT_NAME = "vagaxcore-scout"
WINDOWS_TASK_NAME = "VagaXcoreJobScout"
LAUNCH_AGENT = "dev.thales-salata.vagaxcore"
SCHEDULE_META_FILE = "schedule.json"
_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")

FREQUENCIES: dict[str, str] = {
    "daily": "Diariamente",
    "weekdays": "Dias úteis (seg a sex)",
    "every_12h": "A cada 12 horas",
    "every_6h": "A cada 6 horas",
    "weekly": "Semanalmente",
}

WEEKDAYS: dict[str, dict[str, str]] = {
    "mon": {"label": "Segunda-feira", "systemd": "Mon", "xml": "Monday"},
    "tue": {"label": "Terça-feira", "systemd": "Tue", "xml": "Tuesday"},
    "wed": {"label": "Quarta-feira", "systemd": "Wed", "xml": "Wednesday"},
    "thu": {"label": "Quinta-feira", "systemd": "Thu", "xml": "Thursday"},
    "fri": {"label": "Sexta-feira", "systemd": "Fri", "xml": "Friday"},
    "sat": {"label": "Sábado", "systemd": "Sat", "xml": "Saturday"},
    "sun": {"label": "Domingo", "systemd": "Sun", "xml": "Sunday"},
}


def _validate_time(run_time: str) -> str:
    cleaned = str(run_time or "").strip()
    if not _TIME_RE.match(cleaned):
        raise ValueError(f"Invalid time format {run_time!r}; expected HH:MM (24h)")
    return cleaned


def _validate_frequency(frequency: str) -> str:
    cleaned = str(frequency or "daily").strip().lower()
    if cleaned not in FREQUENCIES:
        allowed = ", ".join(FREQUENCIES)
        raise ValueError(f"Invalid frequency {frequency!r}; expected one of: {allowed}")
    return cleaned


def _validate_weekday(weekday: str) -> str:
    cleaned = str(weekday or "mon").strip().lower()
    if cleaned not in WEEKDAYS:
        allowed = ", ".join(WEEKDAYS)
        raise ValueError(f"Invalid weekday {weekday!r}; expected one of: {allowed}")
    return cleaned


def _shifted_times(hhmm: str, step_hours: int) -> list[str]:
    hour_str, minute_str = hhmm.split(":", 1)
    hour = int(hour_str)
    hours = sorted({(hour + offset) % 24 for offset in range(0, 24, step_hours)})
    return [f"{h:02d}:{minute_str}" for h in hours]


def _systemd_on_calendar(frequency: str, hhmm: str, weekday: str) -> list[str]:
    if frequency == "daily":
        return [f"*-*-* {hhmm}:00"]
    if frequency == "weekdays":
        return [f"Mon..Fri *-*-* {hhmm}:00"]
    if frequency == "every_12h":
        return [f"*-*-* {t}:00" for t in _shifted_times(hhmm, 12)]
    if frequency == "every_6h":
        return [f"*-*-* {t}:00" for t in _shifted_times(hhmm, 6)]
    if frequency == "weekly":
        return [f"{WEEKDAYS[weekday]['systemd']} *-*-* {hhmm}:00"]
    raise ValueError(f"Unsupported frequency {frequency!r}")


def _windows_trigger_xml(frequency: str, hhmm: str, weekday: str) -> str:
    repetition = ""
    if frequency in ("every_12h", "every_6h"):
        interval = "PT12H" if frequency == "every_12h" else "PT6H"
        repetition = (
            "      <Repetition>\n"
            f"        <Interval>{interval}</Interval>\n"
            "        <Duration>P1D</Duration>\n"
            "        <StopAtDurationEnd>false</StopAtDurationEnd>\n"
            "      </Repetition>\n"
        )
    if frequency == "weekdays":
        schedule_block = (
            "      <ScheduleByWeek>\n"
            "        <DaysOfWeek>\n"
            "          <Monday />\n"
            "          <Tuesday />\n"
            "          <Wednesday />\n"
            "          <Thursday />\n"
            "          <Friday />\n"
            "        </DaysOfWeek>\n"
            "        <WeeksInterval>1</WeeksInterval>\n"
            "      </ScheduleByWeek>\n"
        )
    elif frequency == "weekly":
        xml_day = WEEKDAYS[weekday]["xml"]
        schedule_block = (
            "      <ScheduleByWeek>\n"
            "        <DaysOfWeek>\n"
            f"          <{xml_day} />\n"
            "        </DaysOfWeek>\n"
            "        <WeeksInterval>1</WeeksInterval>\n"
            "      </ScheduleByWeek>\n"
        )
    else:
        schedule_block = (
            "      <ScheduleByDay>\n"
            "        <DaysInterval>1</DaysInterval>\n"
            "      </ScheduleByDay>\n"
        )
    return (
        "    <CalendarTrigger>\n"
        f"{repetition}"
        f"      <StartBoundary>2026-01-01T{hhmm}:00</StartBoundary>\n"
        "      <Enabled>true</Enabled>\n"
        f"{schedule_block}"
        "    </CalendarTrigger>\n"
    )


def _host_command(frequency: str, hhmm: str, weekday: str) -> str:
    cmd = f"uv run vxcore schedule install --frequency {frequency} --time {hhmm}"
    if frequency == "weekly":
        cmd += f" --weekday {weekday}"
    return cmd


def _in_container() -> bool:
    return Path("/.dockerenv").exists()


def _read_schedule_meta(data_dir: Path | None) -> dict[str, str]:
    defaults = {"frequency": "daily", "run_time": "08:30", "weekday": "mon"}
    if data_dir is None:
        return defaults
    raw = read_json(Path(data_dir).resolve() / SCHEDULE_META_FILE, {})
    if not isinstance(raw, dict):
        return defaults
    try:
        freq = _validate_frequency(str(raw.get("frequency") or "daily"))
    except ValueError:
        freq = "daily"
    try:
        run_time = _validate_time(str(raw.get("run_time") or "08:30"))
    except ValueError:
        run_time = "08:30"
    try:
        weekday = _validate_weekday(str(raw.get("weekday") or "mon"))
    except ValueError:
        weekday = "mon"
    return {"frequency": freq, "run_time": run_time, "weekday": weekday}


def render_systemd_units(
    python_exe: str,
    data_dir: Path,
    run_time: str = "08:30",
    *,
    frequency: str = "daily",
    weekday: str = "mon",
) -> tuple[str, str]:
    """Render ``systemd --user`` service and persistent timer unit contents."""
    hhmm = _validate_time(run_time)
    freq = _validate_frequency(frequency)
    day = _validate_weekday(weekday)
    resolved_data = str(Path(data_dir).resolve())
    on_calendar_lines = "\n".join(
        f"OnCalendar={expr}" for expr in _systemd_on_calendar(freq, hhmm, day)
    )
    service = (
        "[Unit]\n"
        "Description=VagaXcore: Local-First Job Scout run\n"
        "After=network-online.target\n"
        "\n"
        "[Service]\n"
        "Type=oneshot\n"
        f'ExecStart="{python_exe}" -m vagaxcore.cli run --no-open --scheduled --data-dir "{resolved_data}"\n'
        "TimeoutStartSec=30min\n"
        "Nice=10\n"
    )
    timer = (
        "[Unit]\n"
        f"Description=VagaXcore: Job scout timer ({freq})\n"
        "\n"
        "[Timer]\n"
        f"{on_calendar_lines}\n"
        "Persistent=true\n"
        "AccuracySec=1min\n"
        "\n"
        "[Install]\n"
        "WantedBy=timers.target\n"
    )
    return service, timer


def render_windows_task_xml(
    python_exe: str,
    data_dir: Path,
    run_time: str = "08:30",
    *,
    frequency: str = "daily",
    weekday: str = "mon",
) -> str:
    """Render a Windows Task Scheduler XML definition with StartWhenAvailable=true."""
    hhmm = _validate_time(run_time)
    freq = _validate_frequency(frequency)
    day = _validate_weekday(weekday)
    resolved_data = str(Path(data_dir).resolve())
    arguments = f'-m vagaxcore.cli run --no-open --scheduled --data-dir "{resolved_data}"'
    trigger_xml = _windows_trigger_xml(freq, hhmm, day)
    return (
        '<?xml version="1.0" encoding="UTF-16"?>\n'
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\n'
        "  <RegistrationInfo>\n"
        f"    <Description>VagaXcore: Local-First Job Scout run ({freq})</Description>\n"
        "  </RegistrationInfo>\n"
        "  <Triggers>\n"
        f"{trigger_xml}"
        "  </Triggers>\n"
        "  <Settings>\n"
        "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\n"
        "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\n"
        "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\n"
        "    <AllowHardTerminate>true</AllowHardTerminate>\n"
        "    <StartWhenAvailable>true</StartWhenAvailable>\n"
        "    <RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable>\n"
        "    <WakeToRun>false</WakeToRun>\n"
        "    <Enabled>true</Enabled>\n"
        "    <Hidden>false</Hidden>\n"
        "  </Settings>\n"
        '  <Actions Context="Author">\n'
        "    <Exec>\n"
        f"      <Command>{xml_escape(python_exe)}</Command>\n"
        f"      <Arguments>{xml_escape(arguments)}</Arguments>\n"
        f"      <WorkingDirectory>{xml_escape(str(Path(data_dir).resolve().parent))}</WorkingDirectory>\n"
        "    </Exec>\n"
        "  </Actions>\n"
        "</Task>\n"
    )


def render_launch_agent(
    python_exe: str,
    data_dir: Path,
    run_time: str = "08:30",
    *,
    frequency: str = "daily",
    weekday: str = "mon",
) -> str:
    """Render the macOS LaunchAgent. launchd runs a missed collection when the Mac wakes up."""
    hhmm = _validate_time(run_time)
    freq = _validate_frequency(frequency)
    day = _validate_weekday(weekday)
    resolved_data = Path(data_dir).resolve()
    step = {"every_12h": 12, "every_6h": 6}.get(freq, 24)
    times = [dict(zip(("Hour", "Minute"), map(int, t.split(":")), strict=True)) for t in _shifted_times(hhmm, step)]
    if freq == "weekdays":
        times = [{**times[0], "Weekday": number} for number in range(1, 6)]
    elif freq == "weekly":
        # launchd counts from Sunday (0) to Saturday (6).
        times = [{**times[0], "Weekday": (list(WEEKDAYS).index(day) + 1) % 7}]
    log = str(resolved_data / "cache" / "schedule.log")
    return plistlib.dumps({
        "Label": LAUNCH_AGENT,
        "ProgramArguments": [
            python_exe, "-m", "vagaxcore.cli", "run", "--no-open", "--scheduled", "--data-dir", str(resolved_data),
        ],
        "StartCalendarInterval": times,
        "RunAtLoad": False,
        "ProcessType": "Background",
        "StandardOutPath": log,
        "StandardErrorPath": log,
    }).decode("utf-8")


def _launchctl(*args: str, check: bool = False) -> subprocess.CompletedProcess[str]:
    launchctl = shutil.which("launchctl")
    if not launchctl:
        raise RuntimeError("launchctl not found; cannot manage the macOS schedule")
    return subprocess.run([launchctl, *args], check=check, capture_output=True, text=True, errors="replace")  # noqa: S603


def _launch_domain() -> str:
    return f"gui/{os.getuid() if hasattr(os, 'getuid') else 0}"


def _launch_agent_path() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{LAUNCH_AGENT}.plist"


def _save_schedule_meta(data_dir: Path, frequency: str, run_time: str, weekday: str) -> None:
    meta_path = data_dir / SCHEDULE_META_FILE
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    with locked(meta_path):
        write_json(meta_path, {"frequency": frequency, "run_time": run_time, "weekday": weekday})


def install_schedule(
    data_dir: Path,
    run_time: str = "08:30",
    *,
    frequency: str = "daily",
    weekday: str = "mon",
    dry_run: bool = False,
    platform_override: str | None = None,
    python_exe: str | None = None,
) -> dict[str, Any]:
    """Install or preview the schedule for the current OS."""
    plat = sys.platform if platform_override is None else platform_override
    py_exe = python_exe or sys.executable
    hhmm = _validate_time(run_time)
    freq = _validate_frequency(frequency)
    day = _validate_weekday(weekday)
    resolved_dir = Path(data_dir).resolve()
    host_cmd = _host_command(freq, hhmm, day)

    if plat == "win32":
        xml_content = render_windows_task_xml(
            py_exe, resolved_dir, run_time=hhmm, frequency=freq, weekday=day
        )
        result: dict[str, Any] = {
            "platform": "windows",
            "task_name": WINDOWS_TASK_NAME,
            "frequency": freq,
            "run_time": hhmm,
            "weekday": day,
            "host_command": host_cmd,
            "xml": xml_content,
            "installed": False,
        }
        if dry_run:
            return result
        schtasks = shutil.which("schtasks")
        if not schtasks:
            raise RuntimeError("schtasks executable not found on Windows")
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".xml", encoding="utf-16", delete=False
        ) as handle:
            handle.write(xml_content)
            xml_path = Path(handle.name)
        try:
            subprocess.run(  # noqa: S603
                [schtasks, "/Create", "/TN", WINDOWS_TASK_NAME, "/XML", str(xml_path), "/F"],
                check=True,
                capture_output=True,
                text=True,
                errors="replace",
            )
            result["installed"] = True
        finally:
            if xml_path.exists():
                xml_path.unlink()
        _save_schedule_meta(resolved_dir, freq, hhmm, day)
        return result

    if plat == "darwin":
        plist = render_launch_agent(py_exe, resolved_dir, run_time=hhmm, frequency=freq, weekday=day)
        path = _launch_agent_path()
        result = {
            "platform": "macos",
            "frequency": freq,
            "run_time": hhmm,
            "weekday": day,
            "host_command": host_cmd,
            "plist_path": str(path),
            "plist": plist,
            "installed": False,
        }
        if dry_run:
            return result
        (resolved_dir / "cache").mkdir(parents=True, exist_ok=True)
        _launchctl("bootout", f"{_launch_domain()}/{LAUNCH_AGENT}")
        atomic_write_text(path, plist)
        _launchctl("bootstrap", _launch_domain(), str(path), check=True)
        _save_schedule_meta(resolved_dir, freq, hhmm, day)
        result["installed"] = True
        return result

    service_content, timer_content = render_systemd_units(
        py_exe, resolved_dir, run_time=hhmm, frequency=freq, weekday=day
    )
    unit_dir = Path.home() / ".config" / "systemd" / "user"
    service_path = unit_dir / f"{UNIT_NAME}.service"
    timer_path = unit_dir / f"{UNIT_NAME}.timer"
    result = {
        "platform": "linux",
        "unit_name": UNIT_NAME,
        "frequency": freq,
        "run_time": hhmm,
        "weekday": day,
        "host_command": host_cmd,
        "service_path": str(service_path),
        "timer_path": str(timer_path),
        "service": service_content,
        "timer": timer_content,
        "installed": False,
    }
    if dry_run:
        return result
    systemctl = shutil.which("systemctl")
    if not systemctl:
        raise RuntimeError("systemctl not found; cannot install systemd --user timer")
    atomic_write_text(service_path, service_content)
    atomic_write_text(timer_path, timer_content)
    subprocess.run([systemctl, "--user", "daemon-reload"], check=True)  # noqa: S603
    subprocess.run([systemctl, "--user", "enable", "--now", f"{UNIT_NAME}.timer"], check=True)  # noqa: S603
    _save_schedule_meta(resolved_dir, freq, hhmm, day)
    result["installed"] = True
    return result


def schedule_status(
    platform_override: str | None = None,
    *,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Query status of the installed schedule without mutating system state."""
    plat = sys.platform if platform_override is None else platform_override
    meta = _read_schedule_meta(data_dir)
    host_cmd = _host_command(meta["frequency"], meta["run_time"], meta["weekday"])
    in_container = _in_container()
    platform_label = {"win32": "windows", "darwin": "macos"}.get(plat, "linux")
    if in_container:
        return {
            "platform": platform_label,
            "available": False,
            "installed": False,
            "in_container": True,
            "host_command": host_cmd,
            **meta,
        }
    if plat == "win32":
        schtasks = shutil.which("schtasks")
        if not schtasks:
            return {
                "platform": "windows",
                "available": False,
                "installed": False,
                "in_container": False,
                "host_command": host_cmd,
                **meta,
            }
        # Windows answers in its console code page, which is not always valid in the encoding Python expects.
        proc = subprocess.run(  # noqa: S603
            [schtasks, "/Query", "/TN", WINDOWS_TASK_NAME],
            capture_output=True,
            text=True,
            errors="replace",
            check=False,
        )
        return {
            "platform": "windows",
            "available": True,
            "installed": proc.returncode == 0,
            "in_container": False,
            "host_command": host_cmd,
            "output": (proc.stdout or proc.stderr or "").strip(),
            **meta,
        }
    if plat == "darwin":
        available = shutil.which("launchctl") is not None
        installed = available and _launchctl("print", f"{_launch_domain()}/{LAUNCH_AGENT}").returncode == 0
        return {
            "platform": "macos",
            "available": available,
            "installed": installed,
            "in_container": False,
            "host_command": host_cmd,
            **meta,
        }
    systemctl = shutil.which("systemctl")
    if not systemctl:
        return {
            "platform": "linux",
            "available": False,
            "installed": False,
            "in_container": False,
            "host_command": host_cmd,
            **meta,
        }
    proc = subprocess.run(  # noqa: S603
        [systemctl, "--user", "is-enabled", f"{UNIT_NAME}.timer"],
        capture_output=True,
        text=True,
        errors="replace",
        check=False,
    )
    return {
        "platform": "linux",
        "available": True,
        "installed": proc.returncode == 0,
        "in_container": False,
        "host_command": host_cmd,
        "output": (proc.stdout or proc.stderr or "").strip(),
        **meta,
    }


def remove_schedule(
    platform_override: str | None = None,
    *,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Disable and remove the installed schedule."""
    plat = sys.platform if platform_override is None else platform_override
    if plat == "win32":
        schtasks = shutil.which("schtasks")
        if not schtasks:
            raise RuntimeError("schtasks executable not found on Windows")
        subprocess.run(  # noqa: S603
            [schtasks, "/Delete", "/TN", WINDOWS_TASK_NAME, "/F"],
            check=False,
            capture_output=True,
            text=True,
            errors="replace",
        )
        platform_label = "windows"
    elif plat == "darwin":
        _launchctl("bootout", f"{_launch_domain()}/{LAUNCH_AGENT}")
        _launch_agent_path().unlink(missing_ok=True)
        platform_label = "macos"
    else:
        unit_dir = Path.home() / ".config" / "systemd" / "user"
        systemctl = shutil.which("systemctl")
        if systemctl:
            subprocess.run(  # noqa: S603
                [systemctl, "--user", "disable", "--now", f"{UNIT_NAME}.timer"],
                check=False,
                capture_output=True,
                text=True,
                errors="replace",
            )
        for ext in (".service", ".timer"):
            path = unit_dir / f"{UNIT_NAME}{ext}"
            if path.exists():
                path.unlink()
        if systemctl:
            subprocess.run([systemctl, "--user", "daemon-reload"], check=False)  # noqa: S603
        platform_label = "linux"

    if data_dir is not None:
        meta_path = Path(data_dir).resolve() / SCHEDULE_META_FILE
        if meta_path.exists():
            meta_path.unlink()
    return {"platform": platform_label, "removed": True}
