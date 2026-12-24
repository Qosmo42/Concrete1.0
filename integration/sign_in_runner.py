"""Runs one official sign-in command inside the sign-in window and tells Deciplain how it ended.

The window closes when this program ends, so nothing is left for the owner to close. It is started by file path with
`python3 -I` in a terminal, so it uses only the standard library.

What it does:
  * holds the account's lock for as long as the sign-in runs (and does not start when the lock is taken);
  * gives the CLI a terminal of its own and passes everything through unchanged, both ways;
  * stops the CLI when the owner cancels in Deciplain, when the time limit passes, or when the CLI has saved a new sign-in
    but does not end by itself;
  * starts the command again, at most MAX_TRIES times in all, when it ended because the provider could not be reached and no
    sign-in was saved. The CLIs ask only once and then give up, and a code from the earlier try cannot be used again;
  * asks the system's resolver to try harder for this command only (RES_OPTIONS); no system setting is changed;
  * writes a small result file: how it ended, as one word from REASONS, the exit code, and whether a sign-in was saved.

On Windows there is no pseudo-terminal: the CLI runs in this console window itself (run_console), the `env` prefix of
the command is applied here, and how it ended is told from its exit code and the sign-in file only. The browser sign-in
is Linux-only.

What it never does: write, log or send anything the CLI printed or the owner typed (links, codes, account names). The last
few lines are kept in memory only, to tell a network problem from a rejected code, and are gone when the window closes.
It opens no sign-in file either: it only looks at whether the file's size and time changed. Its result is never proof of a
sign-in: Deciplain checks the account in its sandbox afterwards.

Browser sign-in (--browser-host, with --headless: no terminal window at all). The CLI's own browser sign-in opens Google's
page with `xdg-open`. Run inside the account's private profile, that would start a separate, empty browser that keeps its data
in the sign-in folder. So the CLI gets small stand-ins for the usual browser openers on its PATH (BrowserBridge). They pass the
page address over a private socket to this program, which runs outside the profile. It opens only addresses on the provider's
sign-in hosts, in the owner's normal browser. The address is held in memory, never written down, and can be opened again on
request. The CLI then gets the answer from the browser on its own local callback, as in the provider's IDE.
Per provider (Antigravity uses none of these): --browser-var also points BROWSER at the stand-in, for a CLI that opens the
browser itself (Codex starts the desktop's default browser directly unless BROWSER is set); --paste-prompt-ok, for a CLI
that always offers a pasted code next to the browser (Claude Code); --callback-port, for a CLI whose callback port is fixed
(Codex, 1455): a new sign-in there cancels the one already waiting, so no try starts while anything listens on that port
(PORT_BUSY), and a sign-in that another program took over is told apart from a cancellation (TAKEN_OVER).
"""

from __future__ import annotations

import argparse
import errno
import glob
import json
import os
import re
import select
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

try:  # pseudo-terminals exist on Linux and macOS only; Windows uses run_console
    import fcntl
    import pty
    import termios
    import tty
except ImportError:  # Windows
    fcntl = pty = termios = tty = None  # type: ignore[assignment]
from urllib.parse import urlsplit

REASONS = ("FINISHED", "SAVED_STILL_OPEN", "CANCELLED", "CANCELLED_IN_APP", "WINDOW_CLOSED", "TIMED_OUT", "DNS", "NETWORK",
           "CODE_REJECTED", "DENIED", "FAILED", "BUSY", "NOT_STARTED", "BROWSER_FAILED", "BROWSER_UNAVAILABLE", "PORT_BUSY", "TAKEN_OVER")

MAX_TRIES = 3
HOST_WAIT_SECONDS = 60.0
# By default a lookup waits 5 s per question and asks each DNS server twice, longer than the CLIs' own limits allow. This asks
# sooner and more often. Read by the C library (agy, claude); codex has its own resolver and relies on the retries above.
RESOLVER_OPTIONS = "timeout:1 attempts:5"
# Browser sign-in: the programs a CLI may use to open a web page. Each gets a stand-in (BrowserBridge).
OPENER_NAMES = ("xdg-open", "sensible-browser", "x-www-browser", "www-browser", "gio", "kde-open", "kde-open5", "kde-open6")
BROWSER_START_SECONDS = 30.0  # a browser sign-in that has asked for no page by then will not
OPENER_WAIT_SECONDS = 8.0
_PASTE_RE = re.compile(r"(?i)paste the authorization code")

_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]")
# Expected for Antigravity: its private profile has no desktop keyring on purpose, so the CLI says it uses a file instead.
_KEYRING_RE = re.compile(r"(?i)keyring|secret[ _-]?service|org\.freedesktop\.secrets|d-?bus")
_PATTERNS: Tuple[Tuple[str, "re.Pattern[str]"], ...] = (
    ("DNS", re.compile(r"(?i)no such host|temporary failure in name resolution|name or service not known|\bEAI_AGAIN\b|\bENOTFOUND\b"
                       r"|server misbehaving|failed to lookup address|\bdns error\b")),
    ("TIMED_OUT", re.compile(r"(?i)\b(?:auth\w*|login|log-?in|sign-?in)\b[^.]{0,30}\btimed out\b|timed out after \d+ ?min")),
    ("CODE_REJECTED", re.compile(r"(?i)\binvalid_grant\b|code wasn.t accepted|token endpoint returned status 40[01]\b"
                                 r"|could not validate your token|couldn.t log in: request failed with status code 400\b|\bcode\b[^.]{0,20}\b(?:has |is |was )?(?:expired|invalid|already used)\b"
                                 r"|\b(?:expired|invalid)\b[^.]{0,20}\bcode\b|\bexpired_token\b")),
    ("DENIED", re.compile(r"(?i)\baccess_denied\b|\bnot eligible\b|\bineligible\b|\bauthorization (?:was )?denied\b"
                          r"|sign-in failed: denied\b|no authorization code received")),
    ("NETWORK", re.compile(r"(?i)network is unreachable|no route to host|connection (?:refused|reset|timed out)|\bECONN[A-Z]+\b|\bETIMEDOUT\b"
                           r"|\bEHOSTUNREACH\b|\bENETUNREACH\b|i/o timeout|handshake timeout|error sending request|\bnetwork error\b"
                           r"|context deadline exceeded|socket hang up|\bfetch failed\b")),
)
_CANCEL_RE = re.compile(r"(?i)\b(?:log-?in|sign-?in) cancell?ed\b")


def classify(tail: str, exit_code: Optional[int], ctrl_c: bool) -> Tuple[str, bool]:
    """(reason, whether the expected keyring notice was shown). Only used to choose a message, never as proof."""
    keyring = False
    kept: List[str] = []
    for line in re.split(r"[\r\n]+", _ANSI_RE.sub("", tail)):
        if _KEYRING_RE.search(line):
            keyring = True
        else:
            kept.append(line)
    if exit_code == 0:
        return "FINISHED", keyring
    text = re.sub(r"\s+", " ", " ".join(kept))
    if ctrl_c and (exit_code in (130, -signal.SIGINT) or _CANCEL_RE.search(text)):
        return "CANCELLED", keyring
    found = {name: [m.start() for m in pat.finditer(text)] for name, pat in _PATTERNS}
    if found["DNS"]:
        return "DNS", keyring
    last = max(((pos[-1], name) for name, pos in found.items() if pos), default=None)
    if last:
        return last[1], keyring
    if exit_code in (130, -signal.SIGINT) or _CANCEL_RE.search(text):
        return "CANCELLED", keyring
    return "FAILED", keyring


def write_state(path: str, doc: Dict[str, Any]) -> None:
    tmp = f"{path}.{os.getpid()}.tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(doc, fh)
    os.replace(tmp, path)


def file_marks(patterns: List[str]) -> Dict[str, Tuple[int, int, int]]:
    out: Dict[str, Tuple[int, int, int]] = {}
    for pat in patterns:
        for p in glob.glob(pat):
            try:
                st = os.stat(p)
            except OSError:
                continue
            if st.st_size > 0:
                out[p] = (st.st_ino, st.st_mtime_ns, st.st_size)
    return out


class _WindowClosed(Exception):
    pass


def _say(text: str) -> None:
    try:
        os.write(1, f"\r\n{text}\r\n".encode("utf-8"))
    except OSError:
        pass


def wait_for_host(host: str, cancel_file: str, limit: float, stop: List[bool]) -> Optional[str]:
    """Waits until the provider's address can be looked up. None when it can, else why waiting ended."""
    found = threading.Event()

    def look() -> None:
        while not found.is_set():
            try:
                socket.getaddrinfo(host, 443)
                found.set()
            except OSError:
                time.sleep(1.0)

    threading.Thread(target=look, daemon=True).start()
    end = time.monotonic() + limit
    while not found.wait(0.2):
        if stop[0]:
            return "WINDOW_CLOSED"
        if os.path.exists(cancel_file):
            return "CANCELLED_IN_APP"
        if time.monotonic() > end:
            found.set()
            return "DNS"
    return None


class BrowserBridge:
    """Opens the CLI's sign-in page in the owner's normal browser, never one started inside the private profile."""

    def __init__(self, hosts: List[str], opener: List[str], *, browser_var: bool = False, paste_prompt_ok: bool = False) -> None:
        self.hosts = {h.lower() for h in hosts}
        self.opener = list(opener)
        self.browser_var = browser_var
        self.paste_prompt_ok = paste_prompt_ok
        base = os.environ.get("XDG_RUNTIME_DIR") or ""
        self.dir = tempfile.mkdtemp(prefix="deciplain-sign-in-", dir=base if os.path.isdir(base) and len(base) < 60 else None)
        self.bin = os.path.join(self.dir, "bin")
        os.mkdir(self.bin, 0o700)
        sock_path = os.path.join(self.dir, "s")
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.bind(sock_path)
        os.chmod(sock_path, 0o600)
        self.sock.listen(4)
        stand_in = (f"#!/bin/sh\nexec {shlex.quote(sys.executable or 'python3')} -I {shlex.quote(os.path.abspath(__file__))} "
                    f"--open-request {shlex.quote(sock_path)} \"$@\"\n")
        for name in OPENER_NAMES:
            fd = os.open(os.path.join(self.bin, name), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o700)
            with os.fdopen(fd, "w") as fh:
                fh.write(stand_in)
        self._lock = threading.Lock()
        self.url: Optional[str] = None  # memory only
        self.asked = 0  # pages the CLI asked for in this try
        self.failed = False
        threading.Thread(target=self._serve, daemon=True).start()

    def child_env(self) -> Dict[str, str]:
        env = dict(os.environ)
        env["PATH"] = self.bin + os.pathsep + env.get("PATH", "")
        if self.browser_var:
            env["BROWSER"] = os.path.join(self.bin, "xdg-open")
        for name in ("SSH_CONNECTION", "SSH_CLIENT", "SSH_TTY"):  # else the CLI asks for a pasted code instead
            env.pop(name, None)
        return env

    def new_try(self) -> None:
        with self._lock:
            self.url, self.asked, self.failed = None, 0, False

    def allowed(self, url: str) -> bool:
        if len(url) > 8192 or any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in url):
            return False
        try:
            parts = urlsplit(url)
            return (parts.scheme == "https" and (parts.hostname or "").lower() in self.hosts and parts.port is None
                    and not parts.username and not parts.password)
        except ValueError:
            return False

    def _serve(self) -> None:
        while True:
            try:
                conn, _ = self.sock.accept()
            except OSError:
                return
            with conn:
                try:
                    conn.settimeout(10.0)
                    data = b""
                    while len(data) < 16384:
                        chunk = conn.recv(4096)
                        if not chunk:
                            break
                        data += chunk
                    url = data.decode("utf-8", "replace").strip()
                    ok = self.allowed(url) and self.open(url)
                    if not ok:
                        with self._lock:
                            self.asked += 1
                            self.failed = True
                    conn.sendall(b"1" if ok else b"0")
                except OSError:
                    pass

    def open(self, url: Optional[str] = None) -> bool:
        """Opens `url` (or the last page again). The opener runs with this program's environment: the owner's home and
        desktop session, not the private profile."""
        with self._lock:
            url = url or self.url
            if not url:
                return False
            self.url = url
            self.asked += 1
        try:
            proc = subprocess.Popen([*self.opener, url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, start_new_session=True, close_fds=True)
        except OSError:
            return False
        try:
            return proc.wait(OPENER_WAIT_SECONDS) == 0
        except subprocess.TimeoutExpired:
            return True  # the browser itself is running

    def close(self) -> None:
        try:
            self.sock.close()
        finally:
            shutil.rmtree(self.dir, ignore_errors=True)


def open_request(sock_path: str, args: List[str]) -> int:
    """The stand-in's side: hands the page address to the runner and reports whether it was opened."""
    url = next((a for a in args if re.match(r"(?i)https?://", a)), None)
    if url is None:
        return 1
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(OPENER_WAIT_SECONDS + 5.0)
            s.connect(sock_path)
            s.sendall(url.encode("utf-8"))
            s.shutdown(socket.SHUT_WR)
            return 0 if s.recv(1) == b"1" else 1
    except OSError:
        return 1


def port_busy(port: int) -> bool:
    """Whether anything listens on this local port (another program's sign-in, say). Checked by binding, never by connecting,
    so the other program sees nothing."""
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            s = socket.socket(family, socket.SOCK_STREAM)
        except OSError:
            continue
        try:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # a closed earlier sign-in's connections do not count
            if family == socket.AF_INET6:
                s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
            s.bind((host, port))
        except OSError as exc:
            if exc.errno in (errno.EADDRINUSE, errno.EACCES):
                return True
        finally:
            s.close()
    return False


def _stop(pid: int) -> None:
    """Ends the CLI and whatever it started in its own session."""
    for sig, wait in ((signal.SIGTERM, 2.0), (signal.SIGKILL, 2.0)):
        try:
            os.killpg(pid, sig)
        except (ProcessLookupError, PermissionError):
            pass
        end = time.monotonic() + wait
        while time.monotonic() < end:
            try:
                if os.waitpid(pid, os.WNOHANG)[0]:
                    return
            except ChildProcessError:
                return
            time.sleep(0.05)


def run(cmd: List[str], *, cancel_file: str, timeout: float, saved_patterns: List[str], linger: float,
        hung_up: List[bool], bridge: Optional[BrowserBridge] = None) -> Dict[str, Any]:
    """One try."""
    reopen_file = cancel_file[: -len(".cancel")] + ".reopen" if cancel_file.endswith(".cancel") else cancel_file + ".reopen"
    child_env = bridge.child_env() if bridge else None

    def on_hup(_sig: int, _frame: Any) -> None:
        hung_up[0] = True

    for s in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(s, on_hup)
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl+C goes to the CLI through its own terminal

    first = before = file_marks(saved_patterns)
    pid, master = pty.fork()
    if pid == 0:
        for s in (signal.SIGHUP, signal.SIGTERM, signal.SIGINT):
            signal.signal(s, signal.SIG_DFL)
        try:
            if child_env is not None:
                os.execvpe(cmd[0], cmd, child_env)
            os.execvp(cmd[0], cmd)
        except OSError:
            os._exit(127)

    stdin_tty = os.isatty(0)
    saved_attrs = None

    def copy_size(*_a: Any) -> None:
        try:
            fcntl.ioctl(master, termios.TIOCSWINSZ, fcntl.ioctl(0, termios.TIOCGWINSZ, b"\0" * 8))
        except OSError:
            pass

    if stdin_tty:
        copy_size()
        signal.signal(signal.SIGWINCH, copy_size)
        saved_attrs = termios.tcgetattr(0)
        tty.setraw(0)

    tail = b""
    ctrl_c = False
    exit_code: Optional[int] = None
    reason: Optional[str] = None
    started = time.monotonic()
    saved_at: Optional[float] = None
    watch = [master, 0]

    def pump(wait: float) -> bool:
        nonlocal tail, ctrl_c
        try:
            ready, _, _ = select.select(watch, [], [], wait)
        except InterruptedError:
            return False
        if master in ready:
            try:
                data = os.read(master, 65536)
            except OSError:
                data = b""
            if not data:
                watch.remove(master)
            else:
                tail = (tail + data)[-6000:]
                try:
                    os.write(1, data)
                except OSError as exc:
                    if exc.errno in (errno.EIO, errno.EPIPE):
                        raise _WindowClosed() from exc
                    raise
        if 0 in ready:
            try:
                data = os.read(0, 4096)
            except OSError:
                data = b""
            if not data:
                watch.remove(0)
                if stdin_tty:
                    raise _WindowClosed()
            else:
                ctrl_c = ctrl_c or b"\x03" in data
                view = memoryview(data)
                while view:
                    view = view[os.write(master, view):]
        return bool(ready)

    try:
        while exit_code is None and reason is None:
            pump(0.2)
            done, status = os.waitpid(pid, os.WNOHANG)
            now = time.monotonic()
            if done:
                exit_code = os.waitstatus_to_exitcode(status)
            elif hung_up[0]:
                reason = "WINDOW_CLOSED"
            elif os.path.exists(cancel_file):
                reason = "CANCELLED_IN_APP"
            elif now - started > timeout:
                reason = "TIMED_OUT"
            elif bridge is not None and bridge.failed:
                reason = "BROWSER_FAILED"
            elif bridge is not None and not bridge.paste_prompt_ok and _PASTE_RE.search(tail[-2000:].decode("utf-8", "replace")):
                reason = "BROWSER_UNAVAILABLE"  # the CLI fell back to a pasted code, which no one would see here
            elif bridge is not None and bridge.asked == 0 and now - started > BROWSER_START_SECONDS:
                reason = "BROWSER_FAILED"
            else:
                if bridge is not None and os.path.exists(reopen_file):
                    try:
                        os.unlink(reopen_file)
                    except OSError:
                        pass
                    threading.Thread(target=bridge.open, daemon=True).start()
                marks = file_marks(saved_patterns)
                if marks and marks != before:
                    before, saved_at = marks, now  # counted from the last change, so the CLI can finish writing
                elif saved_at is not None and now - saved_at > linger:
                    reason = "SAVED_STILL_OPEN"
        if exit_code is not None:
            end = time.monotonic() + 0.5
            while master in watch and time.monotonic() < end and pump(0.1):
                pass
    except _WindowClosed:
        reason = "WINDOW_CLOSED"
    finally:
        if exit_code is None:
            _stop(pid)
        if saved_attrs is not None:
            try:
                termios.tcsetattr(0, termios.TCSADRAIN, saved_attrs)
            except (termios.error, OSError):
                pass

    told, keyring = classify(tail.decode("utf-8", "replace"), exit_code, ctrl_c)
    if exit_code == 127 and told == "FAILED":
        told = "NOT_STARTED"
    now_saved = file_marks(saved_patterns)
    return {"reason": reason or told, "exit_code": exit_code, "keyring_notice": keyring,
            "saved": bool(now_saved) and now_saved != first}


_O_PRIVATE = getattr(os, "O_CLOEXEC", 0) | getattr(os, "O_NOINHERIT", 0)


def _lock(fd: int, *, blocking: bool) -> None:
    """An exclusive lock on `fd`, as Deciplain checks it: flock on Linux and macOS; on Windows the platform layer's
    LockFileEx lock (the same byte Deciplain's own check uses). Raises BlockingIOError when held and not blocking."""
    if fcntl is not None:
        fcntl.flock(fd, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        return
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if root not in sys.path:
        sys.path.insert(0, root)  # started with -I by path: Deciplain's folder is not on the path by itself
    from backend.platform_support.locks import lock_fd

    lock_fd(fd, exclusive=True, blocking=blocking)


def split_env_prefix(cmd: List[str]) -> Tuple[Dict[str, str], List[str]]:
    """Windows has no `env` program: applies a leading `env [-u NAME]... [NAME=VALUE]...` to a copy of this process's
    environment instead, and returns (environment, command)."""
    env = dict(os.environ)
    if not cmd or cmd[0] != "env":
        return env, list(cmd)
    i = 1
    while i < len(cmd):
        a = cmd[i]
        if a == "-u" and i + 1 < len(cmd):
            env.pop(cmd[i + 1], None)
            for k in [k for k in env if k.upper() == cmd[i + 1].upper()]:
                env.pop(k, None)
            i += 2
        elif "=" in a and not a.startswith("="):
            k, v = a.split("=", 1)
            env[k] = v
            i += 1
        else:
            break
    return env, cmd[i:]


def run_console(cmd: List[str], *, cancel_file: str, timeout: float, saved_patterns: List[str], linger: float) -> Dict[str, Any]:
    """One try on Windows, where there is no pseudo-terminal: the CLI shares this console window and talks to the owner
    directly. Nothing it prints passes through here, so the ending is told from its exit code and the sign-in file only."""
    env, cmd = split_env_prefix(cmd)
    first = before = file_marks(saved_patterns)
    try:
        child = subprocess.Popen(cmd, env=env)
    except OSError:
        return {"reason": "NOT_STARTED", "exit_code": None, "keyring_notice": False, "saved": False}
    exit_code: Optional[int] = None
    reason: Optional[str] = None
    started = time.monotonic()
    saved_at: Optional[float] = None
    try:
        while exit_code is None and reason is None:
            try:
                exit_code = child.wait(timeout=0.2)
                break
            except subprocess.TimeoutExpired:
                pass
            now = time.monotonic()
            if os.path.exists(cancel_file):
                reason = "CANCELLED_IN_APP"
            elif now - started > timeout:
                reason = "TIMED_OUT"
            else:
                marks = file_marks(saved_patterns)
                if marks and marks != before:
                    before, saved_at = marks, now
                elif saved_at is not None and now - saved_at > linger:
                    reason = "SAVED_STILL_OPEN"
    finally:
        if child.poll() is None:
            if os.name == "nt":  # the CLI and anything it started
                subprocess.run(["taskkill", "/PID", str(child.pid), "/T", "/F"], stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
            else:
                child.kill()
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                pass
    told = "FINISHED" if exit_code == 0 else ("NOT_STARTED" if exit_code in (9009, 127) else "FAILED")
    now_saved = file_marks(saved_patterns)
    return {"reason": reason or told, "exit_code": exit_code, "keyring_notice": False,
            "saved": bool(now_saved) and now_saved != first}


def main(argv: Optional[List[str]] = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["--open-request"] and len(argv) >= 2:
        return open_request(argv[1], argv[2:])
    ap = argparse.ArgumentParser(allow_abbrev=False)
    ap.add_argument("--run", required=True, help="result file; <run>.alive and <run>.cancel sit next to it")
    ap.add_argument("--lock", required=True)
    ap.add_argument("--timeout", type=float, required=True)
    ap.add_argument("--linger", type=float, default=20.0)
    ap.add_argument("--saved", action="append", default=[])
    ap.add_argument("--host", default="", help="the provider's address, waited for before another try")
    ap.add_argument("--host-wait", type=float, default=HOST_WAIT_SECONDS)
    ap.add_argument("--provider", default="The provider")
    ap.add_argument("--browser-host", action="append", default=[], help="browser sign-in: the only hosts whose pages are opened")
    ap.add_argument("--opener", default="xdg-open", help="browser sign-in: opens a page in the owner's browser")
    ap.add_argument("--headless", action="store_true", help="no terminal: started by Deciplain itself")
    ap.add_argument("--browser-var", action="store_true", help="browser sign-in: also point BROWSER at the stand-in")
    ap.add_argument("--paste-prompt-ok", action="store_true", help="browser sign-in: the CLI always offers a pasted code too")
    ap.add_argument("--callback-port", type=int, default=0, help="browser sign-in: the CLI's fixed callback port")
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args(argv)
    cmd = a.cmd[1:] if a.cmd[:1] == ["--"] else a.cmd
    os.umask(0o077)
    os.environ.setdefault("RES_OPTIONS", RESOLVER_OPTIONS)

    # Held until this process is gone, however it ends: lets Deciplain tell "still signing in" from "window gone".
    alive = os.open(a.run + ".alive", os.O_RDWR | os.O_CREAT | _O_PRIVATE, 0o600)
    _lock(alive, blocking=True)
    write_state(a.run, {"state": "RUNNING"})
    lock = os.open(a.lock, os.O_RDWR | os.O_CREAT | _O_PRIVATE, 0o600)
    try:
        _lock(lock, blocking=False)
    except BlockingIOError:
        result: Dict[str, Any] = {"reason": "BUSY", "exit_code": None, "keyring_notice": False}
    else:
        hung_up = [False]
        if pty is None and a.browser_host:  # the browser sign-in's stand-ins need Unix sockets: Linux only
            os.close(lock)
            write_state(a.run, {"state": "ENDED", "reason": "BROWSER_UNAVAILABLE", "exit_code": None,
                                "keyring_notice": False, "saved": False})
            return 0
        bridge = (BrowserBridge(a.browser_host, shlex.split(a.opener), browser_var=a.browser_var, paste_prompt_ok=a.paste_prompt_ok)
                  if a.browser_host else None)
        for number in range(1, MAX_TRIES + 1):
            if bridge is not None:
                bridge.new_try()
            if a.callback_port and port_busy(a.callback_port):  # starting now would cancel the sign-in waiting there
                result = {"reason": "PORT_BUSY", "exit_code": None, "keyring_notice": False, "saved": False, "tries": number}
                break
            try:
                if pty is None:  # Windows: no browser sign-in there (account_service offers the code sign-in only)
                    result = run_console(cmd, cancel_file=a.run + ".cancel", timeout=a.timeout, saved_patterns=a.saved,
                                         linger=a.linger)
                else:
                    result = run(cmd, cancel_file=a.run + ".cancel", timeout=a.timeout, saved_patterns=a.saved,
                                 linger=a.linger, hung_up=hung_up, bridge=bridge)
            except BaseException:
                if bridge is not None:
                    bridge.close()
                raise
            result["tries"] = number
            if (a.callback_port and result["reason"] == "CANCELLED" and not os.path.exists(a.run + ".cancel")
                    and not hung_up[0]):
                result["reason"] = "TAKEN_OVER"  # nobody here cancelled it: another sign-in on that port did
            if result["reason"] not in ("DNS", "NETWORK") or result["saved"] or number == MAX_TRIES:
                break
            _say(f"{a.provider} could not be reached. Waiting for the connection, then starting the sign-in again ({number + 1} of {MAX_TRIES}).")
            write_state(a.run, {"state": "RUNNING", "tries": number + 1})
            ended = wait_for_host(a.host, a.run + ".cancel", a.host_wait, hung_up) if a.host else None
            if ended:
                result["reason"] = ended
                break
            if termios is not None and os.isatty(0):
                termios.tcflush(0, termios.TCIFLUSH)  # nothing typed for the earlier try may answer the new one
            _say("Please use the new link or code below; the earlier one no longer works.")
        if bridge is not None:
            bridge.close()
    os.close(lock)  # before the result is written, so Deciplain's check never finds the account still locked
    write_state(a.run, {"state": "ENDED", **result})
    if result["reason"] not in ("WINDOW_CLOSED", "CANCELLED_IN_APP") and not a.headless:
        _say("The sign-in command has ended. Deciplain is checking the account. This window closes by itself.")
        time.sleep(1.2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
