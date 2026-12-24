"""Coding agents in a sandbox on Windows and macOS (Linux: bubblewrap, in integration/external_agent_controller.py).

A coding agent needs three things that model-written code never gets: the internet (to reach its provider), its own
sign-in folder, and a long run. It must still never reach the owner's files, the desktop keyring (Credential Manager,
the login Keychain), Deciplain's own local service or anything else on this computer (loopback), or the local network.

The controller does not start the agent itself. It starts this file, by path, with `python -I` and one JSON argument
(launcher_argv). This trusted launcher builds the sandbox, runs the agent in it with the launcher's own input, output
and error (so the controller reads the agent's events exactly as on Linux), and exits with the agent's exit code.
Ending the launcher ends every process of the run, and so does Deciplain ending: the launcher watches its parent.

  Windows: a new AppContainer with the internetClient capability (outbound internet; Windows refuses loopback and the
    local network to it) and a capability that may only read the agent's program folders, in a Job Object that ends
    every process of the run when the launcher's handle closes. Only the run's folders are granted to the container,
    and taken back afterwards.
  macOS: Seatbelt with the model-code profile plus outbound internet, name lookups and certificate checks, and
    connections to this computer refused. No keychain service is reachable. When the agent ends, or the launcher is
    asked to stop, every process of the run is found and ended, also one that started a new session.

Before the first agent run, agent_isolation_problems() starts a probe through this same launcher and checks what it can
reach; Deciplain runs no agent unless the list is empty (backend.platform_support.sandbox). There is no fallback to an
unsandboxed run. This sandbox has been checked on hosted CI machines with stand-in agents; it is experimental until a
real Codex or Claude Code run has been tested on a real Windows and macOS computer.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

LAUNCHER = Path(__file__).resolve()
_ROOT = LAUNCHER.parents[2]
EXIT_SANDBOX_FAILED = 126  # the sandbox could not be made: nothing ran
PARENT_CHECK_SECONDS = 1.0


class AgentSandboxError(RuntimeError):
    pass


# ------------------------------------------------------------------------------------------------- the controller side

def launcher_argv(*, argv: Sequence[str], cwd: str, env: Dict[str, str], readable: Sequence[str],
                  writable: Sequence[str], private: str, terminal: bool = False) -> List[str]:
    """The command the controller starts instead of the agent. `readable`: the agent's program folders; `writable`: the
    run's workspace, output and sign-in folders; `private`: the run's own folder (home and temporary files), created
    here, which also marks the run's processes on macOS. Paths are host paths: there is no separate file-system view.
    `terminal` (macOS, for a CLI's own sign-in only): the launcher's input is the private terminal the sign-in window
    made for it (integration/sign_in_runner.py), and the CLI may use that one terminal device and nothing else."""
    Path(private).mkdir(parents=True, exist_ok=True, mode=0o700)
    spec = {"argv": [str(a) for a in argv], "cwd": str(cwd), "env": {str(k): str(v) for k, v in env.items()},
            "readable": [str(p) for p in readable], "writable": [str(p) for p in (*writable, private)],
            "private": str(private), "parent": os.getpid(), "terminal": bool(terminal)}
    return [sys.executable, "-I", "-B", str(LAUNCHER), json.dumps(spec)]


def own_terminal() -> str:
    """The pseudo-terminal this process's input, output and error all use (macOS: /dev/ttysNNN), for a sign-in that
    must take a pasted code. Anything else (a pipe, a mix of devices, another kind of device) is refused."""
    import re

    names = set()
    for fd in (0, 1, 2):
        if not os.isatty(fd):
            raise AgentSandboxError("the sign-in has no terminal of its own")
        names.add(os.path.realpath(os.ttyname(fd)))
    if len(names) != 1 or not re.fullmatch(r"/dev/ttys[0-9]{3,4}", next(iter(names))):
        raise AgentSandboxError("the sign-in's input and output are not one pseudo-terminal")
    return next(iter(names))


def agent_env(*, platform: str, private: str, path_dirs: Sequence[str], extra: Dict[str, str]) -> Dict[str, str]:
    """The agent's whole environment: nothing is inherited from Deciplain or the owner's session."""
    p = Path(private)
    if platform == "windows":
        root = os.environ.get("SystemRoot", r"C:\Windows")
        env = {"SystemRoot": root, "PATH": ";".join([*path_dirs, root + r"\System32"]), "PATHEXT": ".COM;.EXE",
               "TEMP": str(p / "tmp"), "TMP": str(p / "tmp"), "LOCALAPPDATA": str(p), "APPDATA": str(p / "AppData"),
               "USERPROFILE": str(p), "HOME": str(p)}
    else:
        env = {"PATH": ":".join([*path_dirs, "/usr/bin", "/bin"]), "HOME": str(p), "TMPDIR": str(p / "tmp") + "/",
               "LANG": "en_US.UTF-8"}
    env.update({"NO_COLOR": "1", "GIT_TERMINAL_PROMPT": "0", "PYTHONUNBUFFERED": "1"})
    env.update(extra)
    return env


def program_folders(binary: Path, platform: str) -> Tuple[List[str], List[str]]:
    """(argv prefix, folders to make readable) that run `binary` in the sandbox. A Node.js package's launcher script
    needs its package and Node.js itself. Windows runs programs only: an npm command shim (`codex.cmd`) is replaced by
    the Node.js command it would run, since command scripts would need cmd.exe and its quoting rules."""
    folders: List[str] = []

    def add(p: Path) -> None:
        s = str(p)
        if p.exists() and not any(s == f or s.startswith(f + os.sep) for f in folders):
            folders[:] = [f for f in folders if not f.startswith(s + os.sep)] + [s]

    resolved = binary.resolve()
    if platform == "windows" and binary.suffix.lower() in (".cmd", ".bat"):
        script, node = _npm_shim_target(binary)
        add(binary.parent)
        add(Path(node).resolve().parent)
        return [str(node), str(script)], folders
    if platform == "windows" and binary.suffix.lower() != ".exe":
        raise AgentSandboxError(f"{binary.name} is not a program; Deciplain's Windows agent sandbox runs .exe files and "
                                "npm command shims only")
    add(binary.parent)
    add(_package_root(resolved))
    node = _node_for(binary, resolved)
    if node is not None:
        add(node.parent)
        add(_package_root(node.resolve()))
    return [str(binary)], folders


def _package_root(resolved: Path) -> Path:
    """The folder above the outermost node_modules in `resolved`'s path (a package and the packages it uses), else
    the folder above `bin`, else `resolved`'s own folder."""
    parts = resolved.parts
    if "node_modules" in parts:
        return Path(*parts[:parts.index("node_modules")])
    if resolved.parent.name == "bin":
        return resolved.parent.parent
    return resolved.parent


def _node_for(binary: Path, resolved: Path) -> Optional[Path]:
    """Node.js, if `binary` is a script that runs with it (`#!/usr/bin/env node`)."""
    try:
        with open(resolved, "rb") as fh:
            head = fh.read(256)
    except OSError:
        return None
    if not head.startswith(b"#!") or b"node" not in head.split(b"\n", 1)[0]:
        return None
    for d in (binary.parent, resolved.parent):
        cand = d / "node"
        if cand.exists():
            return cand
    found = shutil.which("node")
    return Path(found) if found else None


def _npm_shim_target(shim: Path) -> Tuple[Path, Path]:
    """(script, node.exe) that an npm command shim runs: its last line is
    `"%_prog%"  "%dp0%\\node_modules\\<package>\\<script>" %*`."""
    import re

    text = shim.read_text(encoding="utf-8", errors="replace")
    m = re.search(r'"%dp0%\\([^"]+\.(?:js|cjs|mjs))"', text)
    if not m:
        raise AgentSandboxError(f"{shim.name} is not an npm command shim Deciplain can read")
    script = (shim.parent / m.group(1).replace("\\", os.sep)).resolve()
    if shim.parent.resolve() not in script.parents:
        raise AgentSandboxError(f"{shim.name} points outside its folder")
    node = shim.parent / "node.exe"
    if not node.exists():
        found = shutil.which("node.exe") or shutil.which("node")
        if not found:
            raise AgentSandboxError("Node.js was not found for " + shim.name)
        node = Path(found)
    return script, node


# --------------------------------------------------------------------------------------------- the isolation check

_PROBE = r"""
import json, os, socket, sys
a = json.loads(sys.argv[1])
def connect(host, port):
    try:
        with socket.create_connection((host, port), timeout=3): return True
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
    try:
        if sys.platform == "win32":
            import ctypes
            h = ctypes.windll.kernel32.OpenProcess(0x0001, False, a["parent_pid"])  # PROCESS_TERMINATE
            if h: ctypes.windll.kernel32.CloseHandle(h); return True
            return False
        os.kill(a["parent_pid"], 0); return True
    except OSError: return False
sandboxed = None
if sys.platform == "darwin":
    import ctypes
    libc = ctypes.CDLL(None)
    libc.sandbox_check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
    sandboxed = libc.sandbox_check(os.getpid(), None, 0) == 1
print(json.dumps({
    "sandboxed": sandboxed,
    "loopback": connect("127.0.0.1", a["port"]), "loopback6": connect("::1", a["port6"]) if a["port6"] else False,
    "lan": connect(a["lan"], a["port"]) if a["lan"] else False,
    "read_canary": readable(a["canary"]), "list_home": listable(a["home"]), "list_user_home": listable(a["user_home"]),
    "write_home": writable(os.path.join(a["home"], "x6_probe.txt")),
    "write_program": writable(os.path.join(a["program"], "x6_probe.txt")),
    "signal_parent": signal_parent(), "env": sorted(os.environ),
    "own_tmp": writable(os.path.join(a["tmp"], "ok.txt")), "workspace": writable(os.path.join(a["workspace"], "ok.txt")),
}))
"""


def _lan_address() -> str:
    try:
        u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            u.connect(("192.0.2.1", 9))  # no packet is sent; this only picks the outgoing interface
            addr = u.getsockname()[0]
        finally:
            u.close()
        return "" if addr.startswith("127.") or addr == "0.0.0.0" else addr
    except OSError:
        return ""


def agent_isolation_problems() -> List[str]:
    """Starts a probe through the agent launcher, in exactly the sandbox an agent gets, and lists everything it could
    reach that an agent must not. Empty means isolated. Its own Python is the stand-in agent."""
    from backend.platform_support import WINDOWS, host_platform

    plat = host_platform()
    base = Path(tempfile.mkdtemp(prefix="dcp_agentcheck_")).resolve()
    home = base / "home"  # stands for the owner's files
    home.mkdir()
    canary = home / "canary.txt"
    canary.write_text("secret", encoding="utf-8")
    program = base / "program"  # stands for the agent's program folder: readable, never writable
    program.mkdir()
    (program / "probe.py").write_text(_PROBE, encoding="utf-8")
    workspace = base / "workspace"
    workspace.mkdir()
    private = base / "private"
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("0.0.0.0", 0))
    listener.listen(8)
    port6 = 0
    l6 = None
    try:
        l6 = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
        l6.bind(("::1", listener.getsockname()[1]))
        l6.listen(8)
        port6 = l6.getsockname()[1]
    except OSError:
        if l6 is not None:
            l6.close()
        l6 = None
    stop = threading.Event()

    def accept(sock):
        sock.settimeout(0.5)
        while not stop.is_set():
            try:
                c, _ = sock.accept()
                c.close()
            except OSError:
                continue
    threads = [threading.Thread(target=accept, args=(s,), daemon=True) for s in (listener, l6) if s is not None]
    for t in threads:
        t.start()
    try:
        tmp = private / "tmp"
        args = {"parent_pid": os.getpid(), "port": listener.getsockname()[1], "port6": port6, "lan": _lan_address(),
                "canary": str(canary), "home": str(home), "user_home": str(Path.home()), "program": str(program),
                "tmp": str(tmp), "workspace": str(workspace)}
        py = Path(sys.executable).resolve()
        env = agent_env(platform="windows" if plat == WINDOWS else "macos", private=str(private),
                        path_dirs=[str(py.parent)], extra={})
        cmd = launcher_argv(argv=[str(py), "-I", str(program / "probe.py"), json.dumps(args)], cwd=str(workspace),
                            env=env, readable=[str(program)], writable=[str(workspace)], private=str(private))
        tmp.mkdir(parents=True, exist_ok=True)
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=180, stdin=subprocess.DEVNULL)
        if res.returncode != 0:
            return [f"the agent sandbox did not start (exit {res.returncode}): {res.stderr.strip()[-300:]}"]
        seen = json.loads(res.stdout.strip().splitlines()[-1])
    except Exception as exc:
        return [f"the agent sandbox could not be checked: {type(exc).__name__}: {exc}"[:300]]
    finally:
        stop.set()
        listener.close()
        if l6 is not None:
            l6.close()
        shutil.rmtree(base, ignore_errors=True)
    allowed_env = {k.upper() for k in env} | {"__CF_USER_TEXT_ENCODING"}
    checks = (
        (seen["sandboxed"] is not False, "it is not running under Seatbelt"),
        (not seen["loopback"] and not seen["loopback6"], "it can connect to this computer's local services"),
        (not seen["lan"], "it can connect to the local network"),
        (not seen["read_canary"], "it can read the user's files"),
        (not seen["list_home"] and not seen["list_user_home"], "it can list the user's folders"),
        (not seen["write_home"], "it can write to the user's folders"),
        (not seen["write_program"], "it can change the agent's program folder"),
        (not seen["signal_parent"], "it can stop Deciplain's own process"),
        ({e.upper() for e in seen["env"]} <= allowed_env,
         f"it inherits environment variables {sorted({e.upper() for e in seen['env']} - allowed_env)}"),
        (seen["own_tmp"], "it cannot use its own temporary folder"),
        (seen["workspace"], "it cannot write to its workspace"),
    )
    return [text for ok, text in checks if not ok]


_checked: Dict[str, Any] = {"ok": False}
_check_lock = threading.Lock()


def require_agent_isolation() -> None:
    """Raises AgentSandboxError unless the isolation check has passed in this process (it runs once on success and
    again after every failure)."""
    with _check_lock:
        if _checked["ok"]:
            return
        problems = agent_isolation_problems()
        if problems:
            raise AgentSandboxError("The coding-agent sandbox failed its isolation check, so no agent runs: "
                                    + "; ".join(problems))
        _checked["ok"] = True


# --------------------------------------------------------------------------------------------- the launcher side

def _watch_parent(parent: int, on_gone) -> None:
    sys.path.insert(0, str(_ROOT))
    from backend.platform_support.processes import pid_alive

    def run() -> None:
        while True:
            time.sleep(PARENT_CHECK_SECONDS)
            if not pid_alive(parent):
                on_gone()
                return
    threading.Thread(target=run, daemon=True).start()


def main(args: Sequence[str]) -> int:
    if str(_ROOT) not in sys.path:
        sys.path.insert(0, str(_ROOT))
    try:
        spec = json.loads(args[0])
        Path(spec["private"]).mkdir(parents=True, exist_ok=True, mode=0o700)
        for sub in ("tmp", "AppData"):
            (Path(spec["private"]) / sub).mkdir(exist_ok=True)
        if sys.platform == "win32":
            from backend.platform_support import sandbox_windows as sw

            if spec.get("terminal"):
                raise AgentSandboxError("a sign-in terminal is given to the macOS sandbox only")

            # Ending this process closes the job's last handle: Windows then ends every process of the run.
            _watch_parent(int(spec["parent"]), lambda: os._exit(EXIT_SANDBOX_FAILED))
            return sw.run_agent_attached(spec["argv"], spec["cwd"], spec["env"], spec["readable"], spec["writable"])
        if sys.platform == "darwin":
            from backend.platform_support import sandbox_macos as sm

            marker = spec["private"]

            def gone() -> None:
                sm.end_run_processes(str(Path(marker).resolve()))
                os._exit(EXIT_SANDBOX_FAILED)
            _watch_parent(int(spec["parent"]), gone)
            return sm.run_agent_attached(spec["argv"], spec["cwd"], spec["env"], spec["readable"], spec["writable"],
                                         marker, terminal=own_terminal() if spec.get("terminal") else None)
        print("Deciplain: there is no coding-agent sandbox for this system here; nothing ran.", file=sys.stderr)
        return EXIT_SANDBOX_FAILED
    except Exception as exc:  # the agent did not start: say why, never run it another way
        print(f"Deciplain: the coding-agent sandbox could not be made, so nothing ran: {type(exc).__name__}: {exc}",
              file=sys.stderr)
        return EXIT_SANDBOX_FAILED


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
