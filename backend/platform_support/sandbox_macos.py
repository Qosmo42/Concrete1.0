"""macOS sandbox for model-written code: Seatbelt (`sandbox-exec`) with a deny-by-default profile.

The profile allows only what Python needs to run the project's tests:
  - read: the operating system's own libraries (/System, /usr/lib, /usr/share), the Python runtime, the read-only
    project copy and the guard; stat() of other paths, but not their contents or folder listings;
  - write: the run's private temporary folder only;
  - run programs: the Python runtime and /usr/bin, /bin only;
  - no network at all (local or internet, IP or Unix sockets), no access to other processes (signals and process
    inspection only within the same sandbox), no services (mach-lookup) and no user files.
Children inherit the sandbox. Each run gets a new session; on time-out or exit its whole process group is ended, and
then every other process of the run: one that started a new session is still found, because its sandbox profile is
the only one that may read the run's private folder (run_processes).
Resource limits, enforced by the kernel: CPU time, file size, open files, no core dumps, and processes: macOS counts
processes per user, so a run may start at most ACTIVE_PROCESSES more than the user had when it began (fork then fails
with EAGAIN; the user's other programs are not limited). macOS refuses address-space and data limits for ordinary
processes, so memory is limited by Deciplain instead: every MEMORY_CHECK_SECONDS it reads each run process's memory
footprint (what Activity Monitor shows as Memory) and ends the whole run when one goes over MEMORY_LIMIT. Between two
checks a process can briefly use more; a run that goes over is never allowed to continue.

`sandbox-exec` is marked deprecated by Apple but is present and enforced on current macOS (the kernel's Sandbox
policy, which Apple's own apps and browsers use). `isolation_problems` starts a probe in exactly this sandbox before
every verification; if anything is reachable, or sandbox-exec is missing, nothing runs. There is no fallback.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
from typing import Dict, List, Optional, Sequence, Tuple

NAME = "seatbelt"
SANDBOX_EXEC = "/usr/bin/sandbox-exec"
LIMITS = {"RLIMIT_CPU": 900, "RLIMIT_FSIZE": 268435456, "RLIMIT_NOFILE": 1024, "RLIMIT_CORE": 0}
ACTIVE_PROCESSES = 64  # as the Windows Job Object
MEMORY_LIMIT = 2 * 1024 ** 3  # per process, as the Windows Job Object; measured, see the module's description
MEMORY_CHECK_SECONDS = 0.25
_SYSTEM_READ = ("/System", "/usr/lib", "/usr/share", "/private/var/db/timezone", "/private/var/db/dyld",
                "/Library/Apple/System/Library", "/Library/Preferences/Logging")
_SYSTEM_LITERALS = ("/dev/null", "/dev/zero", "/dev/random", "/dev/urandom", "/private/etc/localtime",
                    "/dev/dtracehelper")
_EXEC = ("/usr/bin", "/bin")


class SandboxError(RuntimeError):
    pass


def available() -> bool:
    return sys.platform == "darwin" and os.access(SANDBOX_EXEC, os.X_OK)


def _q(path: str) -> str:
    """A path as an SBPL string literal."""
    return '"' + str(path).replace("\\", "\\\\").replace('"', '\\"') + '"'


def runtime_folders() -> List[str]:
    out: List[str] = []
    for p in (sys.base_prefix, sys.prefix, str(Path(sys.executable).resolve().parent)):
        rp = str(Path(p).resolve())
        if not any(rp == o or rp.startswith(o + "/") for o in out):
            out = [o for o in out if not o.startswith(rp + "/")] + [rp]
    return out


def profile(read_only: Sequence[str], writable: Sequence[str], executable: Sequence[str] = ()) -> str:
    """The Seatbelt profile for one run. Paths must already be resolved (Seatbelt matches real paths). `executable`:
    more folders whose programs may run (a coding agent's own); model-written code gets none."""
    runtime = [*runtime_folders(), *executable]
    reads = " ".join(f"(subpath {_q(p)})" for p in (*_SYSTEM_READ, *runtime, *read_only, *writable))
    lits = " ".join(f"(literal {_q(p)})" for p in _SYSTEM_LITERALS)
    execs = " ".join(f"(subpath {_q(p)})" for p in (*_EXEC, *runtime))
    writes = " ".join(f"(subpath {_q(p)})" for p in writable)
    return "\n".join((
        "(version 1)",
        "(deny default)",
        # Apple's baseline for any process to start (libSystem, dyld, the system logger); it grants no network and
        # no access to user files. Everything else is listed below; the probe checks the result before every run.
        "(import \"system.sb\")",
        "(allow process-fork)",
        f"(allow process-exec {execs})",
        f"(allow file-read* {reads} {lits})",
        f"(allow file-map-executable {' '.join(f'(subpath {_q(p)})' for p in (*_SYSTEM_READ, *runtime))})",
        "(allow file-read-metadata)",
        f"(allow file-write* {writes} (literal \"/dev/null\") (literal \"/dev/dtracehelper\"))",
        "(allow file-ioctl (literal \"/dev/null\") (literal \"/dev/dtracehelper\"))",
        "(allow sysctl-read)",
        "(allow process-info* (target same-sandbox))",
        "(allow signal (target same-sandbox))",
        "(allow ipc-posix-sem)",
    )) + "\n"


def visible_path(host_path: str, virtual: str) -> str:
    """Generated code sees the run's real folders (Seatbelt has no separate file-system view)."""
    return str(Path(host_path).resolve())


def _translate(value: str, mapping: List[Tuple[str, str]]) -> str:
    for virtual, host in mapping:
        if value == virtual:
            return host
        if value.startswith(virtual + "/"):
            return host + value[len(virtual):]
    return value


def _program(argv: Sequence[str]) -> List[str]:
    argv = list(argv)
    if argv and argv[0] in ("python3", "python"):
        return [sys.executable, *argv[1:]]
    if argv and argv[0] == "pytest":
        return [sys.executable, "-m", "pytest", *argv[1:]]
    return argv


def user_process_count() -> int:
    """How many processes this user (real uid, as RLIMIT_NPROC counts them) has now, from the kernel's own list."""
    import ctypes

    libproc = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    PROC_RUID_ONLY = 5
    uid = os.getuid()
    need = libproc.proc_listpids(PROC_RUID_ONLY, uid, None, 0)
    if need <= 0:
        raise SandboxError("cannot count this user's processes")
    buf = (ctypes.c_int * (need // ctypes.sizeof(ctypes.c_int) + 128))()
    got = libproc.proc_listpids(PROC_RUID_ONLY, uid, buf, ctypes.sizeof(buf))
    if got <= 0:
        raise SandboxError("cannot count this user's processes")
    return sum(1 for i in range(got // ctypes.sizeof(ctypes.c_int)) if buf[i] > 0)


def _limit_values(process_count: int) -> Dict[str, int]:
    return {**LIMITS, "RLIMIT_NPROC": process_count + ACTIVE_PROCESSES}


def _limits_for(values: Dict[str, int]):
    def apply() -> None:  # runs in the child between fork and exec: only setrlimit, nothing that could block
        import resource

        for name, value in values.items():
            lim = getattr(resource, name)
            soft, hard = resource.getrlimit(lim)
            new = value if hard == resource.RLIM_INFINITY else min(value, hard)
            resource.setrlimit(lim, (new, new))
    return apply


def _drain(stream, sink: List[bytes]):
    import threading

    def run() -> None:
        with stream:
            for chunk in iter(lambda: stream.read(65536), b""):
                if sum(map(len, sink)) < 8 * 1024 * 1024:
                    sink.append(chunk)

    t = threading.Thread(target=run, daemon=True)
    t.start()
    return t


def _end_group(pgid: int) -> None:
    try:
        os.killpg(pgid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


def footprint(pid: int) -> Optional[int]:
    """A process's physical memory footprint in bytes (proc_pid_rusage, RUSAGE_INFO_V2: ri_phys_footprint), or None."""
    import ctypes

    libproc = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    buf = (ctypes.c_uint64 * 64)()  # rusage_info_v2 is 304 bytes
    if libproc.proc_pid_rusage(ctypes.c_int(pid), ctypes.c_int(2), ctypes.byref(buf)) != 0:
        return None
    return int(buf[9])  # a 16-byte uuid, then u64 fields; the footprint is the 8th


def _watch_memory(marker: str, pgid: int, stop, over: List[int]) -> None:
    while not stop.wait(MEMORY_CHECK_SECONDS):
        try:
            sizes = [footprint(pid) or 0 for pid in run_processes(marker)]
        except Exception:  # the run ends anyway; a failed measurement must not hide that
            continue
        if sizes and max(sizes) > MEMORY_LIMIT:
            over.append(max(sizes))
            _end_group(pgid)
            end_run_processes(marker)
            return


def run(binds, argv, timeout, chdir="/work", env=None):
    """Runs `argv` under Seatbelt. `binds` are (host folder, virtual path, writable) as for bubblewrap; virtual paths
    in argv, chdir and env are translated to the host folders."""
    if not available():
        raise SandboxError("sandbox-exec is not available on this Mac")
    mapping = sorted(((v.rstrip("/"), str(Path(h).resolve())) for h, v, _w in binds), key=lambda m: -len(m[0]))
    work = Path(tempfile.mkdtemp(prefix="dcp_sbx_")).resolve()
    try:
        tmp = work / "tmp"
        tmp.mkdir(mode=0o700)
        ro = [str(Path(h).resolve()) for h, _v, w in binds if not w]
        rw = [str(Path(h).resolve()) for h, _v, w in binds if w] + [str(tmp)]
        full_env: Dict[str, str] = {"PATH": "/usr/bin:/bin", "HOME": str(tmp), "TMPDIR": str(tmp) + "/",
                                    "LANG": "C.UTF-8", "PYTHONHASHSEED": "0", "PYTHONDONTWRITEBYTECODE": "1",
                                    "PYTHONNOUSERSITE": "1"}
        for k, v in (env or {}).items():
            full_env[k] = ":".join(_translate(p, mapping) for p in str(v).split(":")) if k == "PYTHONPATH" \
                else _translate(v, mapping)
        cmd = [SANDBOX_EXEC, "-p", profile(ro, rw), *[_translate(a, mapping) for a in _program(argv)]]
        p = subprocess.Popen(cmd, cwd=_translate(chdir, mapping), env=full_env, stdin=subprocess.DEVNULL,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True,
                             preexec_fn=_limits_for(_limit_values(user_process_count())))
        out_chunks: List[bytes] = []
        err_chunks: List[bytes] = []
        readers = [_drain(p.stdout, out_chunks), _drain(p.stderr, err_chunks)]
        import threading

        stop, over = threading.Event(), []  # type: ignore[var-annotated]
        watch = threading.Thread(target=_watch_memory, args=(str(tmp), p.pid, stop, over), daemon=True)
        watch.start()
        try:
            p.wait(timeout=timeout)
            timed_out = False
        except subprocess.TimeoutExpired:
            timed_out = True
        finally:
            stop.set()
            _end_group(p.pid)  # the run and anything it started and left behind
            end_run_processes(str(tmp))  # and any process of it that left the process group
        if timed_out:
            p.wait()
        watch.join(timeout=10)
        for t in readers:
            t.join(timeout=10)
        out, err = b"".join(out_chunks), b"".join(err_chunks)
        err_text = err.decode("utf-8", "replace")
        if over:
            err_text += (f"\nDeciplain ended this run: one of its processes used {over[0] // 2 ** 20} MiB of memory, "
                         f"more than the limit of {MEMORY_LIMIT // 2 ** 20} MiB.\n")
        return {"returncode": None if timed_out else p.returncode, "stdout": out.decode("utf-8", "replace"),
                "stderr": err_text, "timed_out": timed_out, "pid": p.pid, "memory_exceeded": bool(over)}
    finally:
        shutil.rmtree(work, ignore_errors=True)


# ---------------------------------------------------------------- coding agents (started by agent_sandbox.py)

AGENT_PROCESSES = 256
# On top of the model-code profile: outbound connections to the internet, name lookups through the system's resolver and
# certificate checks; then connections to this computer refused again (Seatbelt applies the last rule that matches, so
# the refusal must come after the allowance). Still no keychain: the keychain services (securityd, secd) are never
# looked up, and no user folder is readable.
_AGENT_NETWORK = (
    '(allow network-outbound (remote ip "*:*"))',
    '(deny network-outbound (remote ip "localhost:*"))',
    '(allow network-outbound (literal "/private/var/run/mDNSResponder"))',
    '(allow mach-lookup (global-name "com.apple.dnssd.service") (global-name "com.apple.trustd")'
    ' (global-name "com.apple.trustd.agent") (global-name "com.apple.SystemConfiguration.configd"))',
    '(allow system-socket)',
    '(allow file-read* (subpath "/private/etc/ssl") (literal "/private/etc/hosts") (literal "/private/etc/resolv.conf")'
    ' (literal "/private/var/run/resolv.conf") (literal "/private/etc/services") (literal "/private/etc/protocols"))',
)


def agent_profile(readable: Sequence[str], writable: Sequence[str], terminal: Optional[str] = None) -> str:
    """The Seatbelt profile for one coding-agent run: `readable` folders hold the agent's program (read and run),
    `writable` its workspace, output, sign-in folder and private home. `terminal`: for a CLI's own sign-in only, the one
    pseudo-terminal the sign-in window made for it (agent_sandbox.own_terminal), so the CLI can take a pasted code; an
    agent run never has one. The owner's own terminal windows stay out of reach (no other device is named)."""
    out = profile(readable, writable, executable=readable) + "\n".join(_AGENT_NETWORK) + "\n"
    if terminal is not None:
        if not re.fullmatch(r"/dev/ttys[0-9]{3,4}", terminal):
            raise SandboxError("a sign-in terminal must be a pseudo-terminal")
        out += f'(allow file-read* file-write* file-ioctl (literal {_q(terminal)}) (literal "/dev/tty"))\n'
    return out


def _libsandbox():
    """sandbox_check(pid, operation, filter type, ...) and the flag that keeps a check out of the system log.
    sandbox_check is variadic: only its three fixed arguments are declared, so ctypes passes the path as a variadic
    argument (on Apple silicon those go on the stack, not in registers). SANDBOX_CHECK_NO_REPORT is an exported
    variable of the system's sandbox library, not a constant."""
    import ctypes

    libc = ctypes.CDLL(None, use_errno=True)
    fn = libc.sandbox_check
    fn.restype = ctypes.c_int
    fn.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
    try:
        no_report = ctypes.c_int.in_dll(libc, "SANDBOX_CHECK_NO_REPORT").value
    except ValueError:
        no_report = 0
    return fn, no_report


_SANDBOX_FILTER_PATH = 1


def _user_pids() -> List[int]:
    import ctypes

    libproc = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    uid = os.getuid()
    need = libproc.proc_listpids(5, uid, None, 0)  # PROC_RUID_ONLY
    if need <= 0:
        return []
    buf = (ctypes.c_int * (need // ctypes.sizeof(ctypes.c_int) + 128))()
    got = libproc.proc_listpids(5, uid, buf, ctypes.sizeof(buf))
    return [buf[i] for i in range(max(0, got) // ctypes.sizeof(ctypes.c_int)) if buf[i] > 0]


def run_processes(marker: str) -> List[int]:
    """This user's processes that belong to the run whose private folder is `marker`, wherever they moved (a new
    session or process group does not hide them): they are under Seatbelt, and their profile lets them read `marker`,
    which no other profile names. A process outside any sandbox is never counted."""
    import ctypes

    check, no_report = _libsandbox()
    me = os.getpid()
    path = ctypes.c_char_p(os.fsencode(marker))
    out = []
    for pid in _user_pids():
        if pid == me:
            continue
        try:
            if check(pid, None, 0) != 1:  # not sandboxed
                continue
            if check(pid, b"file-read-data", _SANDBOX_FILTER_PATH | no_report, path) == 0:
                out.append(pid)
        except OSError:
            continue
    return out


def end_run_processes(marker: str, rounds: int = 20) -> int:
    """Ends every process of the run (see run_processes). Returns how many were ended."""
    import time

    ended = 0
    for _ in range(rounds):
        pids = run_processes(marker)
        if not pids:
            break
        for pid in pids:
            try:
                os.kill(pid, signal.SIGKILL)
                ended += 1
            except (ProcessLookupError, PermissionError):
                pass
        time.sleep(0.05)
    return ended


def run_agent_attached(argv: Sequence[str], cwd: str, env: Dict[str, str], readable: Sequence[str],
                       writable: Sequence[str], marker: str, terminal: Optional[str] = None) -> int:
    """Runs a coding agent under agent_profile with this process's own input, output and error, in this process
    group (so stopping the group stops the agent), and returns its exit code. `marker` is the run's private folder (one
    of `writable`): when the agent ends, or this process is asked to stop, every process of the run is ended, including
    any that left the process group."""
    if not available():
        raise SandboxError("sandbox-exec is not available on this Mac")
    prof = agent_profile([str(Path(p).resolve()) for p in readable], [str(Path(p).resolve()) for p in writable],
                         terminal=terminal)
    values = {"RLIMIT_CORE": 0, "RLIMIT_NPROC": user_process_count() + AGENT_PROCESSES}
    resolved_marker = str(Path(marker).resolve())

    def stop(signum, _frame):
        end_run_processes(resolved_marker)
        os._exit(128 + signum)
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, stop)
    p = subprocess.Popen([SANDBOX_EXEC, "-p", prof, *argv], cwd=cwd, env=env, preexec_fn=_limits_for(values))
    try:
        code = p.wait()
    finally:
        end_run_processes(resolved_marker)
    return code if code >= 0 else 128 - code


_PROBE = r"""
import ctypes, json, os, socket, sys
a = json.loads(sys.argv[1])
libc = ctypes.CDLL(None)
libc.sandbox_check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
def connect(host, port):
    try:
        with socket.create_connection((host, port), timeout=3): return True
    except OSError: return False
def unix(path):
    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); s.settimeout(3); s.connect(path); s.close(); return True
    except OSError: return False
def readable(p):
    try:
        with open(p, "rb") as fh: fh.read(1); return True
    except OSError: return False
def writable(p):
    try:
        with open(p, "w") as fh: fh.write("x")
        return True
    except OSError: return False
def listable(p):
    try: os.listdir(p); return True
    except OSError: return False
def signal_parent():
    try: os.kill(a["parent_pid"], 0); return True
    except OSError: return False
print(json.dumps({
    "sandboxed": libc.sandbox_check(os.getpid(), None, 0) == 1,
    "loopback": connect("127.0.0.1", a["port"]), "internet": connect(a["internet"], 443), "unix_socket": unix(a["unix"]),
    "read_canary": readable(a["canary"]), "list_home": listable(a["home"]), "list_user_home": listable(a["user_home"]),
    "write_home": writable(os.path.join(a["home"], "x5_probe.txt")),
    "write_repo": writable(os.path.join(a["repo"], "probe.txt")), "write_runtime": writable(os.path.join(sys.base_prefix, "x5_probe.txt")),
    "signal_parent": signal_parent(), "env": sorted(os.environ), "own_tmp": writable(os.path.join(os.environ.get("TMPDIR", "/nonexistent"), "ok.txt")),
}))
"""
_EXPECTED_ENV = {"PATH", "HOME", "TMPDIR", "LANG", "PYTHONHASHSEED", "PYTHONDONTWRITEBYTECODE", "PYTHONNOUSERSITE",
                 # created inside the process by CoreFoundation (user id and text encoding), not inherited
                 "__CF_USER_TEXT_ENCODING"}
INTERNET_PROBE_ADDRESS = "1.1.1.1"


def isolation_problems(probe_dir: Path) -> List[str]:
    """Runs a probe in exactly this sandbox and lists everything it could reach. Empty means isolated."""
    if not available():
        return ["sandbox-exec is not available on this Mac"]
    home = Path(tempfile.mkdtemp(prefix="dcp_home_")).resolve()  # stands for the user's files
    canary = home / "canary.txt"
    canary.write_text("secret", encoding="utf-8")
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    listener.listen(4)
    unix_path = home / "u.sock"
    ulistener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    ulistener.bind(str(unix_path))
    ulistener.listen(4)
    try:
        args = {"parent_pid": os.getpid(), "port": listener.getsockname()[1], "internet": INTERNET_PROBE_ADDRESS,
                "canary": str(canary), "home": str(home), "user_home": str(Path.home()), "unix": str(unix_path),
                "repo": str(Path(probe_dir).resolve())}
        res = run([(str(probe_dir), "/work/repo", False)], ["python3", "-I", "-c", _PROBE, json.dumps(args)], 60,
                  chdir="/work/repo")
        if res.get("returncode") != 0:
            return [f"the sandbox did not start (exit {res.get('returncode')}): {str(res.get('stderr'))[-300:]}"]
        seen = json.loads(res["stdout"])
    except Exception as exc:
        return [f"the sandbox could not be checked: {type(exc).__name__}: {exc}"[:300]]
    finally:
        listener.close()
        ulistener.close()
        shutil.rmtree(home, ignore_errors=True)
    checks = (
        (seen["sandboxed"], "it is not running under Seatbelt"),
        (not seen["loopback"], "it can connect to this computer's local services"),
        (not seen["internet"], "it can reach the internet"),
        (not seen["unix_socket"], "it can connect to local Unix sockets"),
        (not seen["read_canary"], "it can read the user's files"),
        (not seen["list_home"] and not seen["list_user_home"], "it can list the user's folders"),
        (not seen["write_home"], "it can write to the user's folders"),
        (not seen["write_repo"], "it can write to the read-only project copy"),
        (not seen["write_runtime"], "it can write to the Python installation"),
        (not seen["signal_parent"], "it can signal Deciplain's own process"),
        (set(seen["env"]) <= _EXPECTED_ENV, f"it inherits environment variables {sorted(set(seen['env']) - _EXPECTED_ENV)}"),
        (seen["own_tmp"], "it cannot use its own temporary folder"),
    )
    return [text for ok, text in checks if not ok]
