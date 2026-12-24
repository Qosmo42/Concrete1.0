"""Deciplain — Windows device test for the portable core (cross-platform Step X2).

Run on a real Windows 10/11 computer (see README.md next to this file). It exercises the Windows mechanisms Deciplain
uses — access lists, link refusal, file locks, detached processes, Windows Credential Manager, the owner-only named
pipe, wake-ups, browser and dialogs — with throwaway data only, then writes a report to send back. It changes nothing
outside its own temporary folders and the test credentials it creates (all deleted at the end). No administrator
rights needed. No network use except `--full`, which installs Deciplain's Python packages into a private folder.

  Level 1 (default): the platform mechanisms. Python standard library only, no network.
  Security gates   : the Level 1 security checks (access lists and their inheritance, link refusal, locks, the
                     same-user process check, Credential Manager, the owner-only pipe and its first-instance
                     protection, wake-up tokens, sandbox refusal). Unless every gate passes, --interactive and --full
                     are not run: the report is still written and should be sent back.
  --interactive    : also shows a folder dialog, a notification, a test browser window and a message box, and asks you
                     whether you saw them.
  --full           : also installs the packages into a private virtual environment and checks the real app: the
                     credential store, `deciplain doctor`, and a launcher start/pair/stop round trip.
  --suite          : with --full, also runs the unit-test suite (report only; failures there are expected and show
                     what Step X3 must fix).

The report hides your user name, computer name and account SID."""
from __future__ import annotations

import argparse
import json
import os
import platform
import re
import secrets
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
sys.path.insert(0, str(REPO))

RESULTS: List[Dict[str, Any]] = []
# Level 1 checks that must all PASS before any interactive or application test runs. A SKIP does not count as a pass.
SECURITY_GATES = (
    "user_identity",
    "private_folder", "inherited_file_private", "broad_access_detected_and_fixed",
    "symlink_refused", "created_file_private",
    "lock_semantics", "lock_across_processes",
    "other_users_process",
    "credential_round_trip", "credential_size_limit",
    "pipe_request_and_peer", "pipe_other_process", "pipe_name_protected", "pipe_owner_only", "pipe_closed",
    "udp_wakeup_token",
    "sandbox_isolates", "coding_agents_refused",
)
WORK: Optional[Path] = None
_MASKS: List[tuple] = []


# ------------------------------------------------------------------------------------------------ report helpers


def _setup_masks() -> None:
    for var, label in (("USERPROFILE", "%USERPROFILE%"), ("LOCALAPPDATA", "%LOCALAPPDATA%"), ("APPDATA", "%APPDATA%"),
                       ("TEMP", "%TEMP%"), ("USERNAME", "<user>"), ("COMPUTERNAME", "<computer>")):
        val = os.environ.get(var)
        if val and len(val) >= 3:
            _MASKS.append((val, label))
    _MASKS.sort(key=lambda m: -len(m[0]))


def mask(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: mask(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [mask(v) for v in value]
    if not isinstance(value, str):
        return value
    out = value
    for raw, label in _MASKS:
        out = re.sub(re.escape(raw), label.replace("\\", "\\\\"), out, flags=re.IGNORECASE)
    out = re.sub(r"S-1-5-21-\d+-\d+-\d+-\d+", "<user-SID>", out)
    return out


def record(cid: str, area: str, status: str, detail: Any = "") -> None:
    RESULTS.append({"id": cid, "area": area, "status": status, "detail": mask(detail)})
    sym = {"PASS": "ok  ", "FAIL": "FAIL", "SKIP": "skip", "INFO": "info"}.get(status, status)
    print(f"[{sym}] {area}: {cid}" + (f" — {mask(detail)}" if detail not in ("", None) else ""), flush=True)


def run_check(cid: str, area: str, fn: Callable[[], Any]) -> None:
    try:
        out = fn()
        if isinstance(out, tuple) and len(out) == 2 and out[0] in ("PASS", "FAIL", "SKIP", "INFO"):
            record(cid, area, out[0], out[1])
        else:
            record(cid, area, "PASS", out if out is not None else "")
    except AssertionError as exc:
        record(cid, area, "FAIL", f"{exc}")
    except Exception as exc:
        record(cid, area, "FAIL", f"{type(exc).__name__}: {exc} | {traceback.format_exc(limit=3)[-600:]}")


def ask(question: str) -> str:
    try:
        ans = input(f"\n>>> {question} [y/n] ").strip().lower()
    except EOFError:
        return "no answer"
    return "yes" if ans.startswith("y") else ("no" if ans.startswith("n") else "no answer")


def py_child(code: str, *, flags: int = 0, capture: bool = True, timeout: float = 30.0) -> subprocess.CompletedProcess:
    prefix = f"import sys; sys.path.insert(0, {str(REPO)!r})\n"
    return subprocess.run([sys.executable, "-I", "-c", prefix + code], capture_output=capture, text=True,
                          timeout=timeout, creationflags=flags)


# ------------------------------------------------------------------------------------------------ Level 1 checks


def check_environment() -> None:
    import ctypes

    def env():
        wv = sys.getwindowsversion()
        wine = None
        try:
            wine = ctypes.CDLL("ntdll").wine_get_version
            wine.restype = ctypes.c_char_p
            wine = wine().decode()
        except Exception:
            wine = None
        info = {"windows": f"{platform.release()} build {wv.build} ({platform.version()})", "machine": platform.machine(),
                "python": sys.version.split()[0], "python_bits": 64 if sys.maxsize > 2 ** 32 else 32,
                "administrator": bool(ctypes.windll.shell32.IsUserAnAdmin()), "emulated_by_wine": wine}
        RESULTS.append({"id": "environment", "area": "environment", "status": "INFO", "detail": info})
        print(f"[info] environment: {info}", flush=True)
        return None

    env()
    from backend.platform_support import WINDOWS, host_platform, _win32

    run_check("platform_detected", "environment", lambda: (("PASS" if host_platform() == WINDOWS and _win32.ON_WINDOWS
                                                            else "FAIL"), host_platform()))


def check_identity() -> None:
    from backend.platform_support import _win32
    from backend.platform_support.local_ipc import current_user_id

    def ident():
        sid = _win32.current_user_sid()
        assert re.match(r"^S-1-5-\d+(-\d+)*$", sid), "unexpected SID format"
        assert current_user_id() == _win32.user_id_from_sid(sid)
        assert _win32.process_user_sid(os.getpid()) == sid, "own process SID differs"
        return "user SID read from the process token; derived user number is stable"

    run_check("user_identity", "identity", ident)


def check_access_lists() -> None:
    from backend.platform_support import _win32
    from backend.platform_support.file_security import ensure_private_dir, make_owner_only, owner_only_problem

    assert WORK is not None
    private = WORK / "state"

    def private_dir():
        ensure_private_dir(private)
        sddl = _win32.get_sddl(str(private))
        problem = _win32.sddl_access_problem(sddl, _win32.current_user_sid())
        assert problem is None, f"folder not private: {problem} (SDDL {sddl})"
        assert "D:P" in sddl, f"access list not protected from inheritance: {sddl}"
        return {"sddl": sddl}

    def inherited_file():
        f = private / "operator.key"
        f.write_text("not a real key", encoding="utf-8")
        problem = owner_only_problem(f)
        assert problem is None, f"a file created in the private folder is open to: {problem}"
        return "a new file inherits the owner-only access list"

    def broad_file_detected_and_fixed():
        f = WORK / "shared.txt"
        f.write_text("x", encoding="utf-8")
        r = subprocess.run(["icacls", str(f), "/grant", "*S-1-5-32-545:(R)"], capture_output=True, text=True)
        assert r.returncode == 0, f"icacls failed: {r.stdout} {r.stderr}"
        problem = owner_only_problem(f)
        assert problem, "the extra access granted to Users was not reported"
        make_owner_only(f)
        after = owner_only_problem(f)
        assert after is None, f"still open after make_owner_only: {after}"
        return {"reported": problem, "after_fix": "private"}

    def temp_folder_info():
        return ("INFO", {"temp_folder_open_to": owner_only_problem(Path(tempfile.gettempdir())) or "only you"})

    run_check("private_folder", "access lists", private_dir)
    run_check("inherited_file_private", "access lists", inherited_file)
    run_check("broad_access_detected_and_fixed", "access lists", broad_file_detected_and_fixed)
    run_check("temp_folder", "access lists", temp_folder_info)


def check_links() -> None:
    from backend.platform_support.file_security import open_nofollow, owner_only_problem

    assert WORK is not None

    def symlink():
        target = WORK / "target.txt"
        target.write_text("x", encoding="utf-8")
        link = WORK / "link.txt"
        try:
            os.symlink(target, link)
        except OSError as exc:
            return ("SKIP", f"this account may not create symbolic links (needs Developer Mode or admin): {exc}")
        try:
            fd = open_nofollow(link, os.O_RDWR)
            os.close(fd)
        except OSError:
            return "a symbolic link is refused"
        raise AssertionError("a symbolic link was opened")

    def new_file_private():
        fd = open_nofollow(WORK / "approval.lock", os.O_RDWR | os.O_CREAT)
        os.close(fd)
        problem = owner_only_problem(WORK / "approval.lock")
        assert problem is None, f"new file open to: {problem}"
        return "a file created through open_nofollow is private"

    run_check("symlink_refused", "links", symlink)
    run_check("created_file_private", "links", new_file_private)


def check_locks() -> None:
    from backend.platform_support.locks import lock_fd, unlock_fd

    assert WORK is not None
    path = WORK / "service.lock"

    def same_process():
        a = os.open(path, os.O_RDWR | os.O_CREAT | os.O_BINARY)
        b = os.open(path, os.O_RDWR | os.O_BINARY)
        try:
            lock_fd(a, exclusive=True, blocking=False)
            for exclusive in (True, False):
                try:
                    lock_fd(b, exclusive=exclusive, blocking=False)
                    raise AssertionError(f"second holder got a {'exclusive' if exclusive else 'shared'} lock")
                except BlockingIOError:
                    pass
            os.lseek(b, 0, 0)
            os.write(b, b"data while locked")  # the lock must not block normal reads and writes
            os.lseek(b, 0, 0)
            assert os.read(b, 4) == b"data"
            unlock_fd(a)
            lock_fd(b, exclusive=False, blocking=False)
            lock_fd(a, exclusive=False, blocking=False)  # shared locks coexist
            unlock_fd(a)
            unlock_fd(b)
        finally:
            os.close(a)
            os.close(b)
        return "exclusive blocks others, shared locks coexist, data stays readable and writable"

    def other_process_and_crash():
        a = os.open(path, os.O_RDWR | os.O_CREAT | os.O_BINARY)
        code = ("import os\nfrom backend.platform_support.locks import lock_fd\n"
                f"fd = os.open({str(path)!r}, os.O_RDWR | os.O_BINARY)\n"
                "try:\n    lock_fd(fd, exclusive=True, blocking=False)\n    print('GOT')\n"
                "except BlockingIOError:\n    print('BUSY')\n")
        try:
            lock_fd(a, exclusive=True, blocking=False)
            r1 = py_child(code).stdout.strip()
            assert r1 == "BUSY", f"another process got the lock ({r1!r})"
            unlock_fd(a)
            r2 = py_child(code).stdout.strip()  # this child exits while holding the lock
            assert r2 == "GOT", f"another process could not lock a free file ({r2!r})"
            time.sleep(0.3)
            lock_fd(a, exclusive=True, blocking=False)  # released by Windows when the holder exited
            unlock_fd(a)
        finally:
            os.close(a)
        return "locks are seen across processes and released when the holder exits"

    def blocking_wait():
        a = os.open(path, os.O_RDWR | os.O_CREAT | os.O_BINARY)
        b = os.open(path, os.O_RDWR | os.O_BINARY)
        got = threading.Event()
        try:
            lock_fd(a, exclusive=True)

            def waiter():
                lock_fd(b, exclusive=True, blocking=True)
                got.set()

            t = threading.Thread(target=waiter, daemon=True)
            t.start()
            time.sleep(0.5)
            assert not got.is_set(), "a blocking lock did not wait"
            unlock_fd(a)
            assert got.wait(5), "a blocking lock did not continue after release"
            unlock_fd(b)
        finally:
            os.close(a)
            os.close(b)
        return "a blocking lock waits and continues when released"

    run_check("lock_semantics", "file locks", same_process)
    run_check("lock_across_processes", "file locks", other_process_and_crash)
    run_check("blocking_lock", "file locks", blocking_wait)


def check_processes() -> None:
    from backend.platform_support import _win32
    from backend.platform_support.processes import (boot_time_epoch, detached_popen_kwargs, pid_alive,
                                                     pid_alive_same_user, signal_process_group, terminate_process)

    def wait_gone(pid: int, seconds: float = 8.0) -> bool:
        end = time.time() + seconds
        while time.time() < end:
            if not pid_alive(pid):
                return True
            time.sleep(0.2)
        return False

    def detached_and_terminate():
        p = subprocess.Popen([sys.executable, "-I", "-c", "import time; time.sleep(120)"], stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True, **detached_popen_kwargs())
        try:
            assert pid_alive(p.pid) and pid_alive_same_user(p.pid), "detached process not seen as running"
            terminate_process(p.pid)
            p.wait(timeout=10)
            assert not pid_alive(p.pid), "process still alive after terminate"
        finally:
            if p.poll() is None:
                p.kill()
        return "started detached, seen as ours, ended with TerminateProcess"

    def no_console_window():
        out = WORK / "console.txt"
        with open(out, "w") as fh:
            p = subprocess.Popen([sys.executable, "-I", "-c", "import ctypes; print(ctypes.windll.kernel32.GetConsoleWindow())"],
                                 stdin=subprocess.DEVNULL, stdout=fh, stderr=subprocess.STDOUT, close_fds=True,
                                 **detached_popen_kwargs())
            p.wait(timeout=30)
        val = out.read_text().strip()
        assert val in ("0", "None"), f"a detached worker got a console window ({val!r})"
        return "a background worker opens no console window"

    def outlives_its_parent():
        flags = _win32.DETACHED_PROCESS | _win32.CREATE_NEW_PROCESS_GROUP
        code = ("import subprocess, sys\n"
                f"p = subprocess.Popen([sys.executable, '-I', '-c', 'import time; time.sleep(120)'], creationflags={flags}, "
                "stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)\n"
                "print(p.pid)\n")
        r = py_child(code)
        gpid = int(r.stdout.strip())
        try:
            time.sleep(1.0)
            assert pid_alive(gpid), "the worker ended with the process that started it"
        finally:
            signal_process_group(gpid, 15)
        assert wait_gone(gpid), "taskkill /T did not end the worker"
        return "a detached worker keeps running after its parent exits, and stops on request"

    def tree_stop():
        code = ("import subprocess, sys, time\n"
                "c = subprocess.Popen([sys.executable, '-I', '-c', 'import time; time.sleep(120)'])\n"
                "print(c.pid, flush=True)\ntime.sleep(120)\n")
        parent = subprocess.Popen([sys.executable, "-I", "-c", code], stdout=subprocess.PIPE, text=True,
                                  stdin=subprocess.DEVNULL, **detached_popen_kwargs())
        child_pid = int(parent.stdout.readline().strip())
        assert pid_alive(child_pid)
        signal_process_group(parent.pid, 9)
        assert wait_gone(parent.pid) and wait_gone(child_pid), "the tree was not fully stopped"
        return "stopping a worker also stops what it started"

    def other_users_process():
        system_pid = 4
        if _win32.process_state(system_pid) == "exited":
            return ("SKIP", "no System process with id 4 here (emulator?)")
        alive, ours = pid_alive(system_pid), pid_alive_same_user(system_pid)
        assert alive and not ours, f"System process: alive={alive} ours={ours}"
        unused = 4_000_000
        assert not pid_alive(unused)
        return "another account's process is seen as existing but not ours; an unused id is not alive"

    def boot_time():
        a, b = boot_time_epoch(), boot_time_epoch()
        now = time.time()
        assert 0 < a < now and now - a < 400 * 86400, f"implausible boot time {a}"
        assert abs(a - b) <= 1, "boot time not stable between calls"
        return {"up_hours": round((now - a) / 3600, 1)}

    run_check("detached_process", "processes", detached_and_terminate)
    run_check("no_console_window", "processes", no_console_window)
    run_check("worker_outlives_parent", "processes", outlives_its_parent)
    run_check("process_tree_stop", "processes", tree_stop)
    run_check("other_users_process", "processes", other_users_process)
    run_check("boot_time", "processes", boot_time)


def check_credential_manager() -> None:
    from backend.platform_support import _win32

    prefix = f"luna-sol-orchestrator/device-test-{secrets.token_hex(6)}/"

    def round_trip():
        secret = b"sk-test-" + secrets.token_hex(16).encode()
        try:
            _win32.cred_write(prefix + "a", secret, comment="device test", user_name="Deciplain device test · ü")
            got = _win32.cred_read(prefix + "a")
            assert got is not None and got[3] == secret, "the secret read back differs"
            listed = _win32.cred_list(prefix)
            assert [t for t, _c, _u in listed] == [prefix + "a"], f"listing: {listed}"
            assert all(secret.decode() not in json.dumps(x) for x in listed), "the listing exposed the secret"
            try:
                r = subprocess.run(["cmdkey", f"/list:{prefix}*"], capture_output=True, text=True)
                visible = prefix + "a" in r.stdout and secret.decode() not in r.stdout
            except OSError:
                visible = None  # cmdkey not available
            assert _win32.cred_delete(prefix + "a") is True
            assert _win32.cred_read(prefix + "a") is None
            assert _win32.cred_delete(prefix + "a") is False
        finally:
            for t, _c, _u in _win32.cred_list(prefix):
                _win32.cred_delete(t)
        return {"cmdkey_shows_target_not_secret": visible}

    def size_limit():
        try:
            _win32.cred_write(prefix + "big", b"x" * (_win32.CRED_MAX_BLOB + 1), comment="", user_name="")
        except ValueError:
            return "a secret above 2,560 bytes is refused before writing"
        finally:
            if _win32.cred_read(prefix + "big") is not None:
                _win32.cred_delete(prefix + "big")
        raise AssertionError("an oversized secret was accepted")

    run_check("credential_round_trip", "credential store", round_trip)
    run_check("credential_size_limit", "credential store", size_limit)


def check_named_pipe() -> None:
    from backend.platform_support import _win32
    from backend.platform_support.local_ipc import PipeListener, current_user_id, pipe_name_for, pipe_request

    assert WORK is not None
    name = pipe_name_for(WORK, purpose="devtest")
    seen: List[tuple] = []
    stop = threading.Event()
    listener = PipeListener(name)

    def serve():
        while not stop.is_set():
            conn = listener.accept(0.25)
            if conn is None:
                continue
            try:
                seen.append(conn.peer())
                req = json.loads(conn.recv_message(3.0))
                conn.send_message(json.dumps({"ok": True, "echo": req.get("op")}).encode())
            except Exception as exc:
                seen.append(("error", repr(exc)))
            finally:
                conn.close()

    t = threading.Thread(target=serve, daemon=True)
    t.start()
    try:
        def request_and_peer():
            for i in range(3):
                out = pipe_request(name, {"op": f"ping{i}"}, timeout=5)
                assert out == {"ok": True, "echo": f"ping{i}"}, out
            assert seen and seen[0] == (os.getpid(), current_user_id()), f"peer seen as {seen[:1]}"
            return "requests answered; the server identified this process and user"

        def from_another_process():
            r = py_child("from backend.platform_support.local_ipc import pipe_request\n"
                         f"print(pipe_request({name!r}, {{'op': 'child'}}, timeout=5))")
            assert "'ok': True" in r.stdout, f"child request failed: {r.stdout} {r.stderr[-300:]}"
            return "another process of this user is served"

        def name_cannot_be_taken():
            try:
                PipeListener(name).close()
            except OSError as exc:
                return f"a second server for the same name is refused ({getattr(exc, 'winerror', exc)})"
            raise AssertionError("a second server could take the pipe name")

        def pipe_access_list():
            try:
                sddl = _win32.get_sddl(name)
            except Exception as exc:
                return ("INFO", f"the pipe's access list could not be read back ({exc})")
            problem = _win32.sddl_access_problem(sddl, _win32.current_user_sid())
            assert problem is None, f"pipe open to: {problem} ({sddl})"
            return {"sddl": sddl}

        run_check("pipe_request_and_peer", "local IPC", request_and_peer)
        run_check("pipe_other_process", "local IPC", from_another_process)
        run_check("pipe_name_protected", "local IPC", name_cannot_be_taken)
        run_check("pipe_owner_only", "local IPC", pipe_access_list)
    finally:
        stop.set()
        t.join(timeout=3)
        listener.close()

    def gone_after_close():
        try:
            pipe_request(name, {"op": "late"}, timeout=1)
        except OSError:
            return "no pipe is left behind"
        raise AssertionError("the pipe still answered after closing")

    run_check("pipe_closed", "local IPC", gone_after_close)


def check_wakeups() -> None:
    from backend.platform_support.local_ipc import WakeupChannel, send_udp_wakeup

    def udp_token():
        ch = WakeupChannel()
        try:
            send_udp_wakeup(ch.pointer_text().rsplit(":", 1)[0] + ":" + "0" * 32, {"reason": "forged"})
            send_udp_wakeup(ch.pointer_text(), {"reason": "operator_paused"})
            reasons = []
            end = time.time() + 3
            while time.time() < end and len(reasons) < 2:
                r, _, _ = select.select([ch.sock], [], [], 0.5)
                if r:
                    p = ch.accept_packet(ch.sock.recv(1024))
                    reasons.append(p.get("reason") if p else None)
            assert "operator_paused" in reasons and "forged" not in reasons, reasons
        finally:
            ch.close()
        return "wake-ups arrive; one without the token is ignored"

    def socket_pair():
        a, b = socket.socketpair()
        try:
            b.send(b"w")
            r, _, _ = select.select([a], [], [], 2)
            assert r and a.recv(8) == b"w"
        finally:
            a.close()
            b.close()
        return "the worker's internal wake-up pipe works with select()"

    run_check("udp_wakeup_token", "wake-ups", udp_token)
    run_check("socket_pair", "wake-ups", socket_pair)


def check_desktop_static() -> None:
    from backend.platform_support import desktop, paths

    def browsers():
        found = [Path(c).name for c in desktop.browser_candidates("chromium") if os.path.isfile(c)]
        chosen = desktop.find_browser("chromium") or desktop.find_browser("firefox")
        status = "PASS" if chosen else "FAIL"
        return (status, {"installed": sorted(set(found)), "chosen": Path(chosen).name if chosen else None})

    def tools():
        ps_found = bool(shutil.which("powershell") or shutil.which("powershell.exe"))
        tk = subprocess.run([sys.executable, "-I", "-c", "import tkinter"], capture_output=True).returncode == 0
        return ("PASS" if ps_found else "FAIL", {"powershell": ps_found, "tkinter": tk,
                                                 "folder_dialog": "tkinter" if tk else ("Windows Forms" if ps_found else "none")})

    def state_folder():
        return ("INFO", {"default_state_folder": str(paths.native_state_root())})

    run_check("browser_found", "desktop", browsers)
    run_check("dialog_tools", "desktop", tools)
    run_check("state_folder", "desktop", state_folder)


def check_sandbox_and_capabilities() -> None:
    from backend.platform_support import PlatformFeatureUnavailable, capabilities, sandbox

    def isolates():
        # Model-written code runs only in the AppContainer sandbox, and only after its probe, run in exactly that
        # sandbox, finds nothing it can reach (network, your files, Deciplain's process, your environment).
        from backend.platform_support import sandbox_windows

        name = sandbox.isolation_backend(sandbox.CANDIDATE_CODE)
        assert name == sandbox_windows.NAME, f"model-written code would use {name!r}"
        probe = Path(tempfile.mkdtemp(prefix="dcp_probe_", dir=str(WORK) if WORK else None))
        problems = sandbox_windows.isolation_problems(probe)
        assert not problems, f"the sandbox could reach: {problems}"
        return f"model-written code runs in {name}; the isolation probe found nothing reachable"

    def agents_refused():
        # Step X6: coding agents are refused on Windows. The AppContainer does isolate them (the probe below still finds
        # nothing reachable), but Codex and Claude Code cannot run in one (NUL, named pipes, the drive root), so
        # Deciplain refuses them instead of starting runs that would fail. The unsandboxed test mode stays refused.
        from backend.platform_support import agent_sandbox
        from integration.external_agent_controller import ExternalAgentController

        problems = agent_sandbox.agent_isolation_problems()
        assert not problems, f"the coding-agent sandbox could reach: {problems}"
        try:
            name = sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
        except PlatformFeatureUnavailable as exc:
            assert "NUL" in str(exc), f"refused for another reason: {exc}"
        else:
            raise AssertionError(f"coding agents would run in {name!r}, where they cannot work")
        try:
            ExternalAgentController(store=None, adapters={}, require_bwrap_isolation=False)  # type: ignore[arg-type]
        except PlatformFeatureUnavailable:
            pass
        else:
            raise AssertionError("coding agents could be started without a sandbox")
        return ("coding agents are refused (they cannot run in an AppContainer); the AppContainer probe still finds "
                "nothing reachable")

    run_check("sandbox_isolates", "sandbox", isolates)
    run_check("coding_agents_refused", "sandbox", agents_refused)
    RESULTS.append({"id": "capabilities", "area": "summary", "status": "INFO", "detail": capabilities.summary()})


# ------------------------------------------------------------------------------------------------ interactive


def check_interactive() -> None:
    from backend.platform_support import desktop
    from backend.platform_support.processes import detached_popen_kwargs, signal_process_group

    def folder_dialog():
        print("\nA folder dialog will open. Choose any folder (nothing is read from it), or cancel.")
        res = desktop.pick_folder(title="Deciplain device test: choose any folder, or cancel",
                                  start_dir=str(Path.home()), timeout_seconds=180)
        seen = ask("Did a folder dialog appear, in front of other windows?")
        return ("PASS" if seen == "yes" else "FAIL", {"outcome": "folder chosen" if res else "cancelled", "seen": seen})

    def notification():
        shown = desktop.notify("Deciplain device test", "If you can read this, Deciplain's notifications work.")
        seen = ask("Did a notification 'Deciplain device test' appear?")
        return ("PASS" if seen == "yes" else "FAIL", {"command_ok": shown, "seen": seen})

    def browser_window():
        import http.server

        page = b"<html><head><title>Deciplain device test</title></head><body><h1>Deciplain device test window</h1></body></html>"

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Type", "text/html")
                self.end_headers()
                self.wfile.write(page)

            def log_message(self, *a):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        browser = desktop.find_browser("chromium")
        if not browser:
            srv.shutdown()
            return ("SKIP", "no Chromium-based browser found")
        profile = WORK / "browser_profile"
        proc = subprocess.Popen([browser, f"--app=http://127.0.0.1:{srv.server_address[1]}/", f"--user-data-dir={profile}",
                                 "--no-first-run", "--no-default-browser-check"], stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **detached_popen_kwargs())
        seen = ask(f"Did a separate window titled 'Deciplain device test' open ({Path(browser).name})?")
        signal_process_group(proc.pid, 9)
        srv.shutdown()
        return ("PASS" if seen == "yes" else "FAIL", {"browser": Path(browser).name, "seen": seen})

    def message_box():
        print("\nA message box will appear. Press OK to continue.")
        desktop.show_error_dialog("Deciplain device test", "This is a test message box. Press OK.")
        seen = ask("Did the message box appear?")
        return ("PASS" if seen == "yes" else "FAIL", {"seen": seen})

    run_check("folder_dialog", "desktop (interactive)", folder_dialog)
    run_check("notification", "desktop (interactive)", notification)
    run_check("browser_app_window", "desktop (interactive)", browser_window)
    run_check("message_box", "desktop (interactive)", message_box)


# ------------------------------------------------------------------------------------------------ Level 2 (app)


def stage_full(args) -> None:
    """Creates a private virtual environment, installs the packages, and runs the app stage inside it."""
    assert WORK is not None
    venv = HERE / "_venv"

    def make_venv():
        if not (venv / "Scripts" / "python.exe").exists():
            subprocess.run([sys.executable, "-m", "venv", str(venv)], check=True, timeout=600)
        r = subprocess.run([str(venv / "Scripts" / "python.exe"), "-m", "pip", "install", "--disable-pip-version-check",
                            "-q", "-r", str(REPO / "requirements.txt")], capture_output=True, text=True, timeout=1800)
        assert r.returncode == 0, f"pip install failed: {r.stdout[-800:]} {r.stderr[-800:]}"
        return f"packages installed into {venv}"

    run_check("install_packages", "app", make_venv)
    if any(r["id"] == "install_packages" and r["status"] == "FAIL" for r in RESULTS):
        return
    sub_report = WORK / "app_stage.json"
    cmd = [str(venv / "Scripts" / "python.exe"), "-I", str(HERE / "device_test.py"), "--stage-app", str(sub_report),
           "--work", str(WORK)] + (["--suite"] if args.suite else [])
    subprocess.run(cmd, timeout=7200)
    if sub_report.exists():
        RESULTS.extend(json.loads(sub_report.read_text(encoding="utf-8")))
    else:
        record("app_stage", "app", "FAIL", "the app stage did not produce a report")


def app_checks(args) -> None:
    """Runs inside the virtual environment."""
    assert WORK is not None
    state = WORK / "app_state"

    def imports():
        bad = []
        for top in ("backend", "integration", "runner", "storage", "client"):
            for p in sorted((REPO / top).rglob("*.py")):
                rel = p.relative_to(REPO).as_posix()
                if rel in ("integration/sandbox_guard.py", "integration/sign_in_runner.py"):
                    continue
                mod = rel[:-3].replace("/", ".").removesuffix(".__init__")
                try:
                    __import__(mod)
                except Exception as exc:
                    bad.append(f"{mod}: {type(exc).__name__}: {exc}"[:200])
        assert not bad, bad
        return "every module loads"

    def keyring_contract():
        from backend.platform_support.secrets import WindowsCredentialManagerKeyring, default_keyring

        kr = default_keyring()
        assert isinstance(kr, WindowsCredentialManagerKeyring)
        root = WORK / "keyring_root"
        try:
            kr.store_provider_credential(state_root=root, provider="devtest", endpoint_origin="https://a.example",
                                         secret_value="sk-test-device")
            assert kr.load_provider_credential(state_root=root, provider="devtest", endpoint_origin="https://a.example") == "sk-test-device"
            assert kr.load_provider_credential(state_root=root, provider="devtest", endpoint_origin="https://b.example") is None
            seed = os.urandom(32)
            kr.store_device_private_key(state_root=root, device_id="devtest-1", device_label="Device test",
                                        private_key_bytes=seed)
            assert kr.load_device_private_key(state_root=root, device_id="devtest-1") == seed
            assert [e.device_id for e in kr.list_device_entries(state_root=root)] == ["devtest-1"]
        finally:
            kr.delete_provider_credential(state_root=root, provider="devtest", endpoint_origin="https://a.example")
            kr.delete_device_private_key(state_root=root, device_id="devtest-1")
        assert kr.load_device_private_key(state_root=root, device_id="devtest-1") is None
        return "provider keys bound to their address; device keys stored, listed and removed"

    def doctor():
        from backend.doctor import run_diagnostics

        rep = run_diagnostics(state_root=state, probe_versions=False)
        rows = {c["id"]: c["status"] for c in rep["checks"]}
        return ("PASS" if rep["ready_to_start"] else "FAIL", {"ready_to_start": rep["ready_to_start"], "checks": rows})

    def launcher_round_trip():
        port = _free_port()
        base = [sys.executable, "-m", "backend.orchestrator_launcher", "--state-root", str(state), "--port", str(port)]
        home = WORK / "app_home"  # isolated user-profile folders: nothing is written to the real profile
        for sub in ("AppData/Local", "AppData/Roaming", "Temp"):
            (home / sub).mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, LUNA_SOL_SUPPRESS_DESKTOP_DIALOG="1", LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1",
                   USERPROFILE=str(home), HOME=str(home), LOCALAPPDATA=str(home / "AppData/Local"),
                   APPDATA=str(home / "AppData/Roaming"), TEMP=str(home / "Temp"), TMP=str(home / "Temp"))
        out: Dict[str, Any] = {}
        try:
            r = subprocess.run(base + ["--no-browser"], cwd=str(REPO), env=env, capture_output=True, text=True, timeout=120)
            assert r.returncode == 0, f"start failed: {r.stdout[-600:]} {r.stderr[-900:]}"
            started = json.loads(r.stdout)
            out["started"] = started["server"]["started_new"]
            out["paired_and_armed"] = bool(started["handoff"].get("armed"))
            out["handoff_reason"] = started["handoff"].get("reason")
            st = json.loads(subprocess.run(base + ["--status"], cwd=str(REPO), env=env, capture_output=True, text=True,
                                           timeout=60).stdout)
            assert st["running"], "status does not see the server"
            from backend.platform_support.file_security import owner_only_problem

            out["state_folder_private"] = owner_only_problem(state) is None
            out["server_log_private"] = owner_only_problem(state / "server.log") is None
            stop = subprocess.run(base + ["--stop"], cwd=str(REPO), env=env, capture_output=True, text=True, timeout=60)
            res = json.loads(stop.stdout)
            out["stopped"] = res.get("stopped")
            assert res.get("stopped"), f"stop failed: {stop.stdout[-400:]}"
        finally:
            _cleanup_device_keys(state)
        ok = out.get("paired_and_armed") and out.get("state_folder_private") and out.get("server_log_private")
        return ("PASS" if ok else "FAIL", out)

    run_check("all_modules_load", "app", imports)
    run_check("credential_store_contract", "app", keyring_contract)
    run_check("doctor", "app", doctor)
    run_check("launcher_start_pair_stop", "app", launcher_round_trip)
    if args.suite:
        run_check("unit_test_suite", "app (report only)", lambda: _run_suite())


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _cleanup_device_keys(state: Path) -> None:
    try:
        from backend.platform_support.secrets import default_keyring

        kr = default_keyring()
        for e in kr.list_device_entries(state_root=state):
            kr.delete_device_private_key(state_root=state, device_id=e.device_id)
    except Exception:
        pass


def _run_suite():
    from backend.platform_support import _win32

    assert WORK is not None
    before = {t for t, _c, _u in _win32.cred_list("luna-sol-orchestrator/")}
    home = WORK / "suite_home"
    for sub in ("AppData/Local", "AppData/Roaming", "Temp"):
        (home / sub).mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, USERPROFILE=str(home), HOME=str(home), LOCALAPPDATA=str(home / "AppData/Local"),
               APPDATA=str(home / "AppData/Roaming"), TEMP=str(home / "Temp"), TMP=str(home / "Temp"),
               BENCHMARK_ISOLATED_TEST="1", LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1", LUNA_SOL_SUPPRESS_DESKTOP_DIALOG="1")
    try:
        r = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-t", "."], cwd=str(REPO), env=env,
                           capture_output=True, text=True, timeout=5400)
        tail = r.stderr.strip().splitlines()
        summary = [l for l in tail[-6:] if l.startswith(("Ran ", "OK", "FAILED"))]
        failing = sorted(set(re.findall(r"^(?:FAIL|ERROR): (\S+) \(([\w.]+)\)", r.stderr, flags=re.M)))
        modules: Dict[str, int] = {}
        for _test, cls in failing:
            modules[cls.rsplit(".", 1)[0]] = modules.get(cls.rsplit(".", 1)[0], 0) + 1
        (WORK / "suite_output.txt").write_text(mask(r.stderr[-200000:]), encoding="utf-8")
        return ("INFO", {"summary": summary, "failing_by_module": modules, "full_output": "suite_output.txt"})
    finally:
        for t, _c, _u in _win32.cred_list("luna-sol-orchestrator/"):
            if t not in before:
                _win32.cred_delete(t)


# ------------------------------------------------------------------------------------------------ gates and cleanup


def security_gate_status() -> Dict[str, Any]:
    status = {g: "MISSING" for g in SECURITY_GATES}
    for r in RESULTS:
        if r["id"] in status:
            status[r["id"]] = r["status"]
    failed = [g for g, st in status.items() if st != "PASS"]
    return {"passed": not failed, "not_passed": {g: status[g] for g in failed}, "checked": list(SECURITY_GATES)}


def _test_credentials() -> set:
    try:
        from backend.platform_support import _win32

        return {t for t, _c, _u in _win32.cred_list("luna-sol-orchestrator/")}
    except Exception:
        return set()


def sweep_test_credentials(before: set) -> None:
    """Removes any Deciplain credential this run created and did not already delete, then confirms none is left."""
    def sweep():
        from backend.platform_support import _win32

        left = sorted(_test_credentials() - before)
        for t in left:
            _win32.cred_delete(t)
        still = sorted(_test_credentials() - before)
        assert not still, f"{len(still)} test credential(s) could not be removed"
        return {"left_by_tests_and_removed_now": len(left), "remaining": 0}

    run_check("test_credentials_removed", "cleanup", sweep)


# ------------------------------------------------------------------------------------------------ main


def main() -> int:
    global WORK
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--interactive", action="store_true")
    p.add_argument("--full", action="store_true")
    p.add_argument("--suite", action="store_true")
    p.add_argument("--keep-work", action="store_true", help="keep the temporary folder (for troubleshooting)")
    p.add_argument("--stage-app", default=None, help=argparse.SUPPRESS)
    p.add_argument("--work", default=None, help=argparse.SUPPRESS)
    args = p.parse_args()
    if sys.platform != "win32":
        print("This test runs on Windows only.")
        return 2
    _setup_masks()
    if args.stage_app:
        WORK = Path(args.work)
        app_checks(args)
        Path(args.stage_app).write_text(json.dumps(RESULTS, indent=2), encoding="utf-8")
        return 0
    WORK = Path(tempfile.mkdtemp(prefix="deciplain-x2-"))
    creds_before = _test_credentials()
    print(f"Deciplain Windows device test — temporary folder {mask(str(WORK))}\n", flush=True)
    started = time.time()
    try:
        check_environment()
        check_identity()
        check_access_lists()
        check_links()
        check_locks()
        check_processes()
        check_credential_manager()
        check_named_pipe()
        check_wakeups()
        check_desktop_static()
        check_sandbox_and_capabilities()
        gates = security_gate_status()
        record("security_gates", "security gates", "PASS" if gates["passed"] else "FAIL",
               "all passed" if gates["passed"] else {"not_passed": gates["not_passed"]})
        if args.interactive or args.full:
            if gates["passed"]:
                if args.interactive:
                    check_interactive()
                if args.full:
                    stage_full(args)
            else:
                record("interactive_and_app_stages", "security gates", "SKIP",
                       "not run, because a security gate did not pass. Please send this report back as it is.")
        sweep_test_credentials(creds_before)
    finally:
        counts = {s: sum(1 for r in RESULTS if r["status"] == s) for s in ("PASS", "FAIL", "SKIP", "INFO")}
        stamp = time.strftime("%Y%m%d-%H%M%S")
        report = {"tool": "deciplain-windows-device-test", "version": 1, "started": stamp,
                  "seconds": round(time.time() - started, 1), "options": {"interactive": args.interactive,
                                                                          "full": args.full, "suite": args.suite},
                  "counts": counts, "security_gates": security_gate_status(), "results": RESULTS}
        out = HERE / f"device_test_report_{stamp}.json"
        out.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
        if (WORK / "suite_output.txt").exists():
            shutil.copy(WORK / "suite_output.txt", HERE / f"device_test_suite_{stamp}.txt")
        if not args.keep_work:
            shutil.rmtree(WORK, ignore_errors=True)
        print(f"\nDone: {counts['PASS']} passed, {counts['FAIL']} failed, {counts['SKIP']} skipped.")
        g = security_gate_status()
        print("Security gates: " + ("PASSED. You can now run the interactive and application tests "
                                    "(run_device_test.cmd --interactive --full)." if g["passed"] else
                                    "NOT PASSED (" + ", ".join(g["not_passed"]) + "). Do not run further tests; "
                                    "send the report back."))
        print(f"Report: {out}\nPlease send this report file back (it contains no names, keys or account ids).")
    return 0 if counts["FAIL"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
