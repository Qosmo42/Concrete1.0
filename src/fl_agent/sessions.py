"""Verified startup without implicit project forwarding or foreground control.

FL's no-argument launch can create another process. A filename argument can be
forwarded to an existing process; never use it when any FL session already exists.
This module does not implement project.open/close or terminate user sessions.
"""
import os
import subprocess
import time
import uuid
from pathlib import Path
from . import client, win32
from .config import atomic_json, load_config, state_root
from .errors import AgentError
from .manifest import require_installation

_TRANSIENT = {"BRIDGE_NOT_CONNECTED", "PYTHON_NOT_LOADED"}


def launch(executable, project=None):
    if os.name != "nt":
        raise AgentError("WINDOWS_REQUIRED", "FL startup requires Windows")
    startup = subprocess.STARTUPINFO()
    startup.dwFlags = subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 7  # SW_SHOWMINNOACTIVE: no focus/keyboard/window manipulation.
    return subprocess.Popen(
        [str(executable)] + ([str(project)] if project else []),
        startupinfo=startup, stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def start(fl_path=None, project=None, independent=False, timeout=90):
    if not 0 < timeout <= 120:
        raise AgentError("INVALID_ARGUMENT", "Timeout must be 0..120 seconds")
    path = Path(fl_path or load_config().get("fl_path") or
                r"C:\Program Files\Image-Line\FL Studio 2026\FL64.exe").resolve()
    require_installation(path)
    target = Path(project).resolve() if project else None
    if target and (not target.is_file() or target.suffix.lower() != ".flp"):
        raise AgentError("PROJECT_MISSING", "Expected an existing .flp file")
    if independent and target:
        raise AgentError("INDEPENDENT_PROJECT_OPEN_UNSUPPORTED",
                         "Independent startup currently requires no project argument; native project.open is not verified")
    # All CLI starts serialize their inventory/preflight/launch. This cannot
    # prevent launches by FL itself or another program, so verify the actual PID.
    with win32.instance_lock(0, timeout):
        before = sorted(x["pid"] for x in win32.sessions())
        if before and not independent:
            raise AgentError("EXISTING_FL_SESSION",
                             "Refusing a launch that could forward into an existing FL project; attach an explicit PID, or use --independent without --project",
                             {"previous_pids": before, "launched": False})
        try:
            proc = launch(path, target)
        except OSError as exc:
            raise AgentError("SESSION_LAUNCH_FAILED", str(exc), {"launched": False}) from exc
        launch_id = str(uuid.uuid4())
        record_path = state_root() / "sessions" / (launch_id + ".json")
        record = {"owner": "fl-studio-agent", "launch_id": launch_id, "pid": proc.pid,
                  "executable": str(path), "requested_project": str(target) if target else None,
                  "previous_pids": before, "independent": bool(independent),
                  "state": "starting", "attachment_verified": False,
                  "project_open_verified": False, "automatic_termination": False}
        atomic_json(record_path, record)
        def fail(code, message, details=None):
            record.update(state="not_ready", error={"code": code, "message": message, "details":details or {}})
            atomic_json(record_path, record)
            raise AgentError(code, message, {**record, "session_record": str(record_path), **(details or {})})
        if proc.pid in before:
            fail("SESSION_PID_REUSED", "Launcher PID is not a new FL process")
        deadline = time.monotonic() + timeout
        last_error = None
        identity = None
        while time.monotonic() < deadline:
            exit_code = proc.poll()
            if exit_code is not None:
                fail("SESSION_LAUNCH_EXITED", "FL launcher exited; no independent/open success is inferred",
                     {"exit_code": exit_code, "state_may_have_changed": bool(target)})
            try:
                actual = Path(win32.process_path(proc.pid)).resolve()
                if actual != path:
                    fail("SESSION_EXECUTABLE_MISMATCH", "New PID belongs to a different executable")
                observed_identity = win32.process_created_filetime(proc.pid)
                if identity is not None and observed_identity != identity:
                    fail("SESSION_PID_REUSED", "Process creation identity changed while waiting")
                identity = observed_identity
                record["process_created_filetime"] = identity
                attached = client.attach(proc.pid, timeout=max(1, min(10, deadline - time.monotonic())))
                if not attached.get("ok"):
                    error = attached.get("error", {})
                    if error.get("code") not in _TRANSIENT:
                        fail("SESSION_ATTACH_FAILED", "New FL bridge did not become ready", {"bridge": attached})
                    last_error = error
                else:
                    info = client.rpc(proc.pid, "project.info", timeout=max(1, min(10, deadline - time.monotonic())))
                    if not info.get("ok"):
                        fail("SESSION_PROJECT_READ_FAILED", "Bridge attached but native project state could not be read", {"readback": info})
                    if not isinstance(info.get("result"), dict) or not isinstance(info["result"].get("path"), str):
                        fail("SESSION_PROJECT_READ_FAILED", "Invalid native project readback", {"readback": info})
                    if target and Path(info["result"]["path"]).resolve() != target:
                        fail("SESSION_PROJECT_MISMATCH", "Requested project did not read back on the new PID", {"readback": info["result"]})
                    record.update(state="ready", attachment_verified=True, project_open_verified=bool(target),
                                  project=info["result"], verification="explicit-new-pid-and-native-project-readback")
                    atomic_json(record_path, record)
                    return {**record, "session_record": str(record_path),
                            "warning": "New/open/close lifecycle and saving ordinary projects remain unsupported. No GUI fallback is used."}
            except AgentError as exc:
                if exc.code not in _TRANSIENT:
                    # Never re-inject/replay after an indeterminate timeout or a
                    # runtime hash mismatch; leave the owned process untouched.
                    if record["state"] == "not_ready":
                        raise
                    fail("SESSION_ATTACH_FAILED", "Startup outcome requires inspection; no automatic retry/termination", {"cause": exc.as_dict()})
                last_error = exc.as_dict()
            time.sleep(min(.5, max(0, deadline - time.monotonic())))
        fail("SESSION_NOT_READY", "New FL process is alive but verified background control did not become ready within timeout",
             {"last_error": last_error, "state_may_have_changed": bool(target)})
