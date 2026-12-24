"""The sign-in lifecycle for Codex, Claude Code and Antigravity: Deciplain notices by itself that the sign-in window has
ended, the window closes, the account is checked in the sandbox, and every way it can fail is told apart.

SIMULATED providers: the CLIs are the offline doubles in tests/executor_doubles.py. Their failure texts are the real CLIs'
own words (see there). The runner, the terminal, the locks, the sandbox and the API are the real ones."""

from __future__ import annotations

import json
import os
import unittest

if os.name == "nt":  # before the POSIX-only imports below
    raise unittest.SkipTest("signing in to a coding agent from Deciplain uses a terminal and bubblewrap: Linux only; "
                            "Windows refuses coding agents")
import pty
import select
import shutil
import subprocess
import sys
import tempfile
import termios
import threading
import time
import types
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional
from unittest import mock

from backend import account_service
from backend.account_service import SIGN_IN_WATCHERS, AccountService
from integration import executor_accounts
from integration.executor_accounts import (
    ACCOUNT_KINDS,
    AccountChangeInProgress,
    AccountChangeRefused,
    AccountStore,
    terminal_argv,
)
from integration import sign_in_runner
from integration.sign_in_runner import BrowserBridge, classify
from tests.executor_doubles import install_executor_doubles

def _bwrap_usable() -> bool:
    """bwrap is installed and can create its namespaces here (CI runners and containers may forbid that)."""
    if shutil.which("bwrap") is None:
        return False
    try:
        return subprocess.run(["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--unshare-all", "true"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False



HAVE_BWRAP = _bwrap_usable()

_REAL_TERMINAL_ARGV = None


def setUpModule() -> None:
    """The window is a stand-in here (it runs what follows `-e`), so the machine needs no terminal app of its own: on a
    computer without Konsole or x-terminal-emulator (clean installs, CI runners) the same command shape is used."""
    global _REAL_TERMINAL_ARGV
    from backend import account_service
    _REAL_TERMINAL_ARGV = account_service.terminal_argv
    account_service.terminal_argv = lambda inner, title: (_REAL_TERMINAL_ARGV(inner, title)
                                                          or ["x-terminal-emulator", "-e", *inner])


def tearDownModule() -> None:
    from backend import account_service
    if _REAL_TERMINAL_ARGV is not None:
        account_service.terminal_argv = _REAL_TERMINAL_ARGV
EMAIL = "owner.person@example.com"


class Window:
    """A terminal window: its own session and terminal, keyboard input, and a close button."""

    def __init__(self, argv: List[str], env: Dict[str, str]) -> None:
        self.argv = list(argv)
        self.master, slave = pty.openpty()

        def own_terminal() -> None:
            import fcntl

            os.setsid()
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)

        self.proc = subprocess.Popen(argv[argv.index("-e") + 1:], stdin=slave, stdout=slave, stderr=slave, env=env,
                                     preexec_fn=own_terminal, close_fds=True)
        os.close(slave)
        self.text = b""
        self._open = True
        self._reader = threading.Thread(target=self._read, daemon=True)
        self._reader.start()

    def _read(self) -> None:
        while self._open:
            try:
                if select.select([self.master], [], [], 0.05)[0]:
                    data = os.read(self.master, 65536)
                    if not data:
                        return
                    self.text += data
            except (OSError, ValueError):
                return

    def type(self, text: str) -> None:
        os.write(self.master, text.encode())

    def close(self) -> None:
        if self._open:
            self._open = False
            self._reader.join(2)
            os.close(self.master)

    def closed_by_itself(self, timeout: float = 15.0) -> bool:
        try:
            self.proc.wait(timeout)
            return True
        except subprocess.TimeoutExpired:
            return False


def wait_for(cond: Callable[[], Any], timeout: float = 20.0) -> Any:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        v = cond()
        if v:
            return v
        time.sleep(0.05)
    raise AssertionError("timed out waiting")


OWNER_BUS = "unix:path=/run/user/owner-desktop-bus-for-tests"


def _free_port() -> int:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@unittest.skipUnless(HAVE_BWRAP, "bwrap is required for the sandboxed status checks")
class _SignInBase(unittest.TestCase):
    def setUp(self) -> None:
        self._td = tempfile.TemporaryDirectory(prefix="accounts_sign_in_")
        self.root = Path(self._td.name)
        self.profiles = self.root / "profiles"
        self.bins = install_executor_doubles(self.root / "bin")
        self.run_dir = self.root / "xdg_run"
        self.run_dir.mkdir(mode=0o700)
        self.browser_log = self.root / "browser.log"
        # The browser is always the stand-in (tests/executor_doubles.py FAKE_BROWSER), never the desktop's.
        self.env = {"MOCK_ACCOUNTS": "1", "MOCK_LOGIN_EMAIL": EMAIL, "DECIPLAIN_ANTIGRAVITY_HOME": str(self.profiles / "antigravity"),
                    "XDG_RUNTIME_DIR": str(self.run_dir), "MOCK_BROWSER_LOG": str(self.browser_log), "MOCK_BROWSER": "ok",
                    "DBUS_SESSION_BUS_ADDRESS": OWNER_BUS}
        self._env = mock.patch.dict(os.environ, self.env)
        self._env.start()
        self._hosts = mock.patch.dict(executor_accounts.SIGN_IN_HOSTS, {k: "localhost" for k in ACCOUNT_KINDS})  # no network here
        self._hosts.start()
        self.codex_port = _free_port()  # never the real Codex port 1455 in tests
        self._traits = mock.patch.dict(executor_accounts.BROWSER_SIGN_IN_TRAITS,
                                       {"codex": {**executor_accounts.BROWSER_SIGN_IN_TRAITS["codex"], "callback_port": self.codex_port}})
        self._traits.start()
        os.environ["MOCK_CODEX_PORT"] = str(self.codex_port)
        self.windows: List[Window] = []
        self.background: List[subprocess.Popen] = []
        self.returned: List[str] = []
        self.svc = self._service()
        self.store = self.svc.store

    def tearDown(self) -> None:
        for w in self.windows:
            w.close()
        SIGN_IN_WATCHERS.wait(30)
        for w in self.windows:
            w.proc.wait(10)
        for p in self.background:
            try:
                p.wait(15)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait(5)
        self._hosts.stop()
        self._traits.stop()
        os.environ.pop("MOCK_CODEX_PORT", None)
        self._env.stop()
        self._td.cleanup()

    def _service(self, **kw: Any) -> AccountService:
        def ctl(store: AccountStore) -> Any:
            from integration.operator_cli import _build_external_agent_controller

            c = _build_external_agent_controller(store=types.SimpleNamespace(db_path=self.root / "none.db"), boundary=None,  # type: ignore[arg-type]
                                                 codex_bin=str(self.bins["codex"]), claude_bin=str(self.bins["claude_code"]),
                                                 agy_bin=str(self.bins["antigravity"]))
            c.account_store = store
            c.copy_host_auth = False
            return c

        def open_window(argv: List[str]) -> int:
            self.windows.append(Window(argv, dict(os.environ)))
            return self.windows[-1].proc.pid

        def start_in_background(argv: List[str]) -> int:
            self.background.append(subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                                    start_new_session=True))
            return self.background[-1].pid

        return AccountService(actor="local_owner", state_root=self.root / "state", registry=types.SimpleNamespace(list_projects=lambda: []),
                              operator_boundary=None, profiles_root=self.profiles, terminal_launcher=kw.pop("launcher", open_window),
                              controller_factory=ctl, return_to_app=lambda: self.returned.append("x"),
                              process_launcher=kw.pop("process_launcher", start_in_background), browser_opener=str(self.bins["browser"]), **kw)

    def _connect(self, kind: str, how: str = "ok", svc: Optional[AccountService] = None, method: Optional[str] = "code") -> str:
        """`method` "code" by default: these tests follow the sign-in window; BrowserSignInTests passes None (the usual way)."""
        os.environ["MOCK_LOGIN"] = how
        out = (svc or self.svc).connect(kind, "Mine", method)
        self.assertTrue(out["sign_in"]["launched"], out)
        self.assertEqual(out["profile"]["sign_in_attempt"]["phase"], "SIGNING_IN")
        return out["profile"]["profile_id"]

    def _profile(self, pid: str) -> Dict[str, Any]:
        for k in self.svc.overview()["kinds"]:
            for p in k["profiles"]:
                if p["profile_id"] == pid:
                    return p
        raise KeyError(pid)

    def _ended(self, pid: str) -> Dict[str, Any]:
        return wait_for(lambda: (lambda p: p if p["sign_in_attempt"]["phase"] == "ENDED" else None)(self._profile(pid)), 40)

    def _leftovers(self) -> List[str]:
        d = self.store.sign_in_runs_dir
        return sorted(x.name for x in d.iterdir()) if d.exists() else []



class SignInLifecycleTests(_SignInBase):
    # ---------------- success ----------------

    def test_success_is_noticed_checked_and_the_window_closes_without_any_click(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                pid = self._connect(kind, "slow:1.0")
                p = self._profile(pid)
                self.assertEqual((p["sign_in_attempt"]["phase"], p["status"]["sign_in"]), ("SIGNING_IN", "NOT_CHECKED"))
                p = self._ended(pid)
                self.assertTrue(self.windows[-1].closed_by_itself())
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"), p)
                self.assertIsNone(p["sign_in_attempt"]["message"])
                self.assertEqual(p["status"].get("identity_masked"), None if kind == "codex" else "o•••@example.com")
                self.assertEqual(p["status"].get("plan"), "max" if kind == "claude_code" else None)
                self.assertEqual(bool(p["models"]), kind == "antigravity")  # nothing is made up for the others
                self.assertEqual(bool(p["quota_groups"]), kind == "antigravity")
                self.assertFalse(p["active"], "a new account is never used without the owner's switch")
                self.assertEqual(self._leftovers(), [])
        self.assertEqual(len(self.returned), 3)

    def test_signed_in_is_never_shown_before_the_sandbox_check_has_confirmed_it(self) -> None:
        real, seen = AccountService._check_sign_in, []

        def slow(svc: AccountService, rec: Dict[str, Any], **kw: Any) -> str:
            seen.append((svc._public_profile(svc.store.get_profile(rec["profile_id"]) or {})))
            return real(svc, rec, **kw)

        with mock.patch.object(AccountService, "_check_sign_in", slow):
            pid = self._connect("claude_code")
            self._ended(pid)
        self.assertEqual((seen[0]["sign_in_attempt"]["phase"], seen[0]["status"]["sign_in"]), ("VERIFYING", "NOT_CHECKED"))

    def test_a_window_that_ends_normally_without_a_sign_in_is_not_a_success(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                p = self._ended(self._connect(kind, "lies"))
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("NOT_CONFIRMED", "NOT_SIGNED_IN"))
                with self.assertRaises(AccountChangeRefused):
                    self.svc.activate(p["profile_id"])

    def test_a_check_that_cannot_run_is_said_and_repeated_but_never_counted_as_signed_in(self) -> None:
        calls = []

        def broken(*_a: Any, **_k: Any) -> str:
            calls.append(1)
            return "CHECK_FAILED"

        with mock.patch.object(AccountService, "_check_sign_in", broken), mock.patch.object(account_service, "RETRY_WAITS", (0.1,)), \
                mock.patch.object(account_service, "RETRY_CHECK_SECONDS", 1.0):
            p = self._ended(self._connect("codex"))
        self.assertGreater(len(calls), 3)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("CHECK_FAILED", "NOT_CHECKED"))
        self.assertIn("Check sign-in", p["sign_in_attempt"]["message"])
        p = self.svc.check(p["profile_id"])  # the manual check recovers it
        self.assertEqual(p["status"]["sign_in"], "SIGNED_IN")
        self.assertNotIn("sign_in_attempt", p)

    def test_losing_the_network_after_signing_in_is_not_called_signed_out(self) -> None:
        with mock.patch.dict(os.environ, {"MOCK_AGY_STATUS_OFFLINE": "1"}), mock.patch.object(account_service, "RETRY_CHECK_SECONDS", 1.0):
            p = self._ended(self._connect("antigravity"))
            self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("CHECK_FAILED", "CHECK_FAILED"))
            self.assertIn("Google could not be reached", p["status"]["detail"])
            with self.assertRaisesRegex(AccountChangeRefused, "could not check"):
                self.svc.activate(p["profile_id"])
        self.assertEqual(self.svc.check(p["profile_id"])["status"]["sign_in"], "SIGNED_IN")

    def test_a_dropped_connection_during_the_code_exchange_starts_the_sign_in_again_by_itself(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                seen, opened = set(), len(self.windows)
                pid = self._connect(kind, "flaky:2")
                p = wait_for(lambda: (lambda x: (seen.add(x["sign_in_attempt"]["message"]), x if x["sign_in_attempt"]["phase"] == "ENDED" else None)[1])(self._profile(pid)), 40)
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))
                self.assertIn(b"starting the sign-in again (3 of 3)", self.windows[-1].text)
                self.assertEqual(len(self.windows), opened + 1, "the same window is used")
                self.assertTrue(any(m and "started again by itself" in m for m in seen), seen)
                ev = self.store.recent_events(1)[0]
                self.assertEqual((ev["action"], ev["outcome"], ev["tries"]), ("sign_in", "SIGNED_IN", 3))

    def test_tries_are_bounded_and_the_reason_stays_after_a_manual_check(self) -> None:
        p = self._ended(self._connect("antigravity", "flaky:9"))
        self.assertEqual(self.windows[-1].text.count(b"token exchange failed"), 3)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("DNS", "NOT_SIGNED_IN"))
        self.assertIn("no sign-in was saved", p["sign_in_attempt"]["message"])
        self.assertEqual(self.svc.check(p["profile_id"])["sign_in_attempt"]["outcome"], "DNS")
        self.assertEqual(self.store.recent_events(1)[0]["reason"], "DNS")

    def test_other_failures_are_not_retried(self) -> None:
        for how in ("bad_code", "unknown"):
            p = self._ended(self._connect("antigravity", how))
            self.assertNotIn(b"again", self.windows[-1].text.split(b"Error:")[-1].split(b"\r\n")[1])
            # The result is noted just after the attempt shows as ended.
            ev = wait_for(lambda: (lambda e: e if e.get("action") == "sign_in" else None)(self.store.recent_events(1)[0]), 10)
            self.assertEqual(ev["tries"], 1, p)

    def test_waiting_for_the_provider_before_another_try_is_bounded_and_can_be_cancelled(self) -> None:
        real = executor_accounts.sign_in_runner_argv

        def short_wait(*a: Any, **k: Any) -> List[str]:
            argv = real(*a, **k)
            return argv[:argv.index("--")] + ["--host-wait", "1"] + argv[argv.index("--"):]

        with mock.patch.dict(executor_accounts.SIGN_IN_HOSTS, {"codex": "nowhere.invalid"}):
            with mock.patch.object(account_service, "sign_in_runner_argv", short_wait):
                self.assertEqual(self._ended(self._connect("codex", "flaky:1"))["sign_in_attempt"]["outcome"], "DNS")
            pid = self._connect("codex", "flaky:1")
            wait_for(lambda: b"Waiting for the connection" in self.windows[-1].text)
            self.svc.cancel_sign_in(pid)
            self.assertEqual(self._ended(pid)["sign_in_attempt"]["outcome"], "CANCELLED")
            self.assertTrue(self.windows[-1].closed_by_itself())

    def test_a_saved_sign_in_is_confirmed_by_itself_once_the_provider_can_be_reached(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind), mock.patch.object(account_service, "RETRY_WAITS", (0.3,)):
                with mock.patch.dict(os.environ, {"MOCK_STATUS_BROKEN": "1"}):
                    pid = self._connect(kind)
                    p = wait_for(lambda: (lambda x: x if x["sign_in_attempt"]["phase"] == "RETRYING" else None)(self._profile(pid)))
                    self.assertEqual(p["status"]["sign_in"], "CHECK_FAILED")  # never "not signed in"
                    self.assertIn("Your sign-in is saved.", p["sign_in_attempt"]["message"])
                    time.sleep(1.5)
                p = self._ended(pid)  # the connection is back: no click needed
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))

    def test_the_owner_can_stop_the_repeated_checks(self) -> None:
        with mock.patch.dict(os.environ, {"MOCK_STATUS_BROKEN": "1"}):
            pid = self._connect("claude_code")
            wait_for(lambda: self._profile(pid)["sign_in_attempt"]["phase"] == "RETRYING")
            self.svc.cancel_sign_in(pid)
            p = self._ended(pid)
            self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("CHECK_FAILED", "CHECK_FAILED"))
        SIGN_IN_WATCHERS.wait(10)
        self.assertEqual(self.svc.check(pid)["status"]["sign_in"], "SIGNED_IN")

    def test_status_checks_tell_the_resolver_to_try_harder(self) -> None:
        with mock.patch.dict(os.environ, {"MOCK_WANT_RES_OPTIONS": "1"}):
            self.assertEqual(self._ended(self._connect("antigravity"))["status"]["sign_in"], "SIGNED_IN")

    def test_a_cli_that_saved_the_sign_in_but_stays_open_is_ended(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind), mock.patch.object(account_service, "sign_in_runner_argv", short_linger):
                p = self._ended(self._connect(kind, "stays_open"))
                self.assertTrue(self.windows[-1].closed_by_itself())
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))

    # ---------------- failures ----------------

    def test_each_failure_is_told_apart_and_explained(self) -> None:
        for kind in ACCOUNT_KINDS:
            for how, outcome, words in (("dns", "DNS", "look up"), ("network", "NETWORK", "internet connection"),
                                        ("bad_code", "CODE_REJECTED", "expired, already used or incomplete"), ("unknown", "FAILED", "gave no reason")):
                with self.subTest(kind=kind, how=how):
                    p = self._ended(self._connect(kind, how))
                    self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), (outcome, "NOT_SIGNED_IN"), p)
                    self.assertIn(words, p["sign_in_attempt"]["message"])
                    self.assertIn("Sign in", p["sign_in_attempt"]["message"])
                    self.assertTrue(self.windows[-1].closed_by_itself())

    def test_the_owner_can_cancel_in_deciplain_in_the_window_or_by_closing_it(self) -> None:
        for kind in ACCOUNT_KINDS:
            for way, outcome in (("app", "CANCELLED"), ("ctrl_c", "CANCELLED"), ("close", "WINDOW_CLOSED")):
                with self.subTest(kind=kind, way=way):
                    self.returned.clear()
                    pid = self._connect(kind, "wait")
                    w = self.windows[-1]
                    wait_for(lambda: b"provider.example" in w.text)
                    if way == "app":
                        self.svc.cancel_sign_in(pid)
                    elif way == "ctrl_c":
                        w.type("\x03")
                    else:
                        w.close()
                    p = self._ended(pid)
                    self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), (outcome, "NOT_SIGNED_IN"))
                    self.assertTrue(w.closed_by_itself())
                    self.assertEqual(self.returned, ["x"] if way == "ctrl_c" else [])

    def test_time_limit(self) -> None:
        svc = self._service(sign_in_timeout=1.0)
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                p = self._ended(self._connect(kind, "wait", svc))
                self.assertEqual(p["sign_in_attempt"]["outcome"], "TIMED_OUT")
                self.assertTrue(self.windows[-1].closed_by_itself())

    def test_a_window_that_dies_or_never_starts_is_noticed(self) -> None:
        pid = self._connect("codex", "wait")
        wait_for(lambda: b"provider.example" in self.windows[-1].text)
        self.windows[-1].proc.kill()
        self.assertEqual(self._ended(pid)["sign_in_attempt"]["outcome"], "WINDOW_CLOSED")
        with mock.patch.object(account_service, "WINDOW_START_SECONDS", 0.5):
            pid = self._connect("codex", svc=self._service(launcher=lambda argv: 1))
            self.assertEqual(self._ended(pid)["sign_in_attempt"]["outcome"], "NOT_STARTED")

        def no_display(argv: List[str]) -> int:
            raise RuntimeError("no display")

        out = self._service(launcher=no_display).connect("codex", "x", "code")
        self.assertFalse(out["sign_in"]["launched"])
        self.assertNotIn("sign_in_attempt", out["profile"])

    def test_the_keyring_notice_is_expected_and_never_the_reason(self) -> None:
        note = ("Failed to load stored token from keyring, falling back to file: dial unix /nonexistent: connect: no such file or directory\r\n"
                "Failed to save to keyring: dial unix /nonexistent: connect: connection refused\r\n")
        self.assertEqual(classify(note + "Signed in as x.\r\n", 0, False), ("FINISHED", True))
        self.assertEqual(classify(note + "Error: odd\r\n", 1, False), ("FAILED", True))
        self.assertEqual(classify(note + 'Error: oauth2: "invalid_grant" "Bad Request"\r\n', 1, False), ("CODE_REJECTED", True))
        p = self._ended(self._connect("antigravity", "slow:0.1"))  # the double prints the real notice
        self.assertIn(b"falling back to file", self.windows[-1].text)
        self.assertEqual(p["sign_in_attempt"]["outcome"], "SIGNED_IN")

    def test_a_code_banner_is_not_an_expired_code(self) -> None:
        banner = "2. Enter this one-time code (expires in 15 minutes)\r\n   ABCD-EFGH\r\n"
        self.assertEqual(classify(banner, 1, False)[0], "FAILED")
        self.assertEqual(classify(banner, -2, True)[0], "CANCELLED")
        self.assertEqual(classify(banner + "Error logging in: device auth timed out after 15 minutes\r\n", 1, False)[0], "TIMED_OUT")
        self.assertEqual(classify("Couldn't log in: That code wasn't\r\naccepted.", 1, False)[0], "CODE_REJECTED")  # wrapped line

    # ---------------- what is never kept, and isolation ----------------

    def test_codes_links_and_addresses_never_reach_deciplains_files(self) -> None:
        pid = self._connect("antigravity", "code")
        wait_for(lambda: b"Paste the authorization code" in self.windows[-1].text)
        self.windows[-1].type("4/0ATYPED-SECRET-CODE\r")
        self.assertEqual(self._ended(pid)["status"]["sign_in"], "SIGNED_IN")
        pid2 = self._connect("codex", "wait")
        wait_for(lambda: b"SECRET-CODE" in self.windows[-1].text)
        run_file = next(self.store.sign_in_runs_dir.glob("*.json"))
        self.assertEqual(json.loads(run_file.read_text()), {"state": "RUNNING"})
        self.svc.cancel_sign_in(pid2)
        self._ended(pid2)
        for f in self.store.user_dir.rglob("*"):
            if f.is_file() and "profiles" not in f.relative_to(self.store.user_dir).parts:
                self.assertEqual(f.stat().st_mode & 0o077, 0, f)
                data = f.read_bytes()
                for secret in (b"SECRET-CODE", b"provider.example", EMAIL.encode()):
                    self.assertNotIn(secret, data, f)

    def test_one_accounts_sign_in_touches_no_other_profile(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                first = self._ended(self._connect(kind))["profile_id"]
                home = Path(self.store.get_profile(first)["home"])
                marker = home / ".mock_account"
                before = (marker.read_text(), marker.stat().st_mtime_ns, self.store.get_profile(first)["status"])
                active = self.store.resolve_active(kind)
                os.environ["MOCK_LOGIN_EMAIL"] = "second@example.org"
                second = self._ended(self._connect(kind))["profile_id"]
                failed = self._ended(self._connect(kind, "dns"))["profile_id"]
                os.environ["MOCK_LOGIN_EMAIL"] = EMAIL
                self.assertEqual((marker.read_text(), marker.stat().st_mtime_ns, self.store.get_profile(first)["status"]), before)
                self.assertEqual((Path(self.store.get_profile(second)["home"]) / ".mock_account").read_text(), "second@example.org")
                self.assertFalse((Path(self.store.get_profile(failed)["home"]) / ".mock_account").exists())
                self.assertEqual(self.store.resolve_active(kind), active)
                if kind != "codex":
                    self.assertEqual(self._profile(second)["status"]["identity_masked"], "s•••@example.org")

    def test_switching_stays_the_owners_and_only_after_the_check(self) -> None:
        for kind in ACCOUNT_KINDS:
            with self.subTest(kind=kind):
                before = self.store.resolve_active(kind).profile_id
                pid = self._connect(kind, "wait")
                wait_for(lambda: b"provider.example" in self.windows[-1].text)
                for change in (self.svc.activate, self.svc.disconnect, self.svc.sign_in):
                    with self.assertRaises(AccountChangeRefused):
                        change(pid)
                self.svc.cancel_sign_in(pid)
                self._ended(pid)
                os.environ["MOCK_LOGIN"] = "ok"
                self.assertTrue(self.svc.sign_in(pid, "code")["sign_in"]["launched"])
                self._ended(pid)
                self.assertEqual(self.store.resolve_active(kind).profile_id, before)
                self.svc.activate(pid)
                self.assertEqual(self.store.resolve_active(kind).profile_id, pid)

    def test_signing_in_to_the_account_in_use_holds_work_back_until_the_window_is_done(self) -> None:
        pid = self._ended(self._connect("codex"))["profile_id"]
        self.svc.activate(pid)
        os.environ["MOCK_LOGIN"] = "wait"
        self.svc.sign_in(pid, "code")
        wait_for(lambda: b"provider.example" in self.windows[-1].text)
        with self.assertRaises(AccountChangeInProgress):
            self.store.execution_lease(wait_seconds=0.2)
        self.svc.cancel_sign_in(pid)
        p = self._ended(pid)
        self.store.execution_lease(wait_seconds=0.0).release()
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"], p["active"]), ("CANCELLED", "SIGNED_IN", True))
        self.assertIn("had before still works", p["sign_in_attempt"]["message"])
        os.environ["MOCK_LOGIN"] = "ok"
        with self.store.execution_lease():  # work is running: the window does not open at all
            with self.assertRaises(AccountChangeRefused):
                self.svc.sign_in(pid)

    # ---------------- restarts and details ----------------

    def test_an_app_restart_during_a_sign_in_loses_nothing(self) -> None:
        with mock.patch.object(AccountService, "_watch", lambda *_a: None):  # the app stopped right after opening the window
            pid = self._connect("claude_code", "ok")
        self.assertTrue(self.windows[-1].closed_by_itself())
        self.assertEqual(self.store.get_profile(pid)["sign_in_attempt"]["phase"], "SIGNING_IN")
        self.svc = self._service()
        self.assertEqual(self._ended(pid)["status"]["sign_in"], "SIGNED_IN")

    def test_a_first_empty_model_list_is_asked_for_again_and_missing_quota_is_said(self) -> None:
        with mock.patch.dict(os.environ, {"MOCK_AGY_FIRST_MODELS_EMPTY": "1", "MOCK_AGY_USAGE_FAILS": "1"}):
            p = self._ended(self._connect("antigravity"))
        self.assertEqual(p["status"]["sign_in"], "SIGNED_IN")
        self.assertIn("gemini-4-carbon-high", p["models"])
        self.assertIsNone(p["quota_groups"])
        self.assertIn("did not return the remaining quota", p["status"]["note"])


class BrowserSignInTests(_SignInBase):
    """Antigravity's usual sign-in: Google's page in the owner's own browser, no window and no code to copy. SIMULATED
    provider and browser (tests/executor_doubles.py); the runner, its stand-in openers, locks, sandbox and checks are real."""

    def _browser_lines(self) -> List[str]:
        return self.browser_log.read_text().splitlines() if self.browser_log.exists() else []

    def _home(self, pid: str) -> Path:
        return Path(self.store.get_profile(pid)["home"])

    def test_browser_sign_in_needs_no_window_or_code_and_is_checked_by_itself(self) -> None:
        pid = self._connect("antigravity", "ok", method=None)
        self.assertEqual(self.store.get_profile(pid)["sign_in_attempt"]["method"], "browser")
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))
        self.assertEqual(p["status"]["identity_masked"], "o•••@example.com")
        self.assertIn("gemini-4-carbon-high", p["models"])
        self.assertTrue(p["quota_groups"])
        self.assertEqual((self.windows, self.returned), ([], ["x"]))  # no window; Deciplain came back to the front
        self.assertFalse(self.store.get_profile(pid).get("active"))  # switching is still the owner's choice
        self.assertEqual(self.store.resolve_active("antigravity").profile_id, "antigravity:deciplain")
        self.assertEqual(self._leftovers(), [])
        self.assertEqual(list(self.run_dir.iterdir()), [])  # the stand-ins and their socket are gone
        self.assertEqual(self.store.recent_events(1)[-1].get("method"), "browser")

    def test_the_page_opens_in_the_owners_own_session_and_the_cli_keeps_its_private_one(self) -> None:
        pid = self._connect("antigravity", "ok", method=None)
        self._ended(pid)
        [line] = self._browser_lines()
        self.assertEqual(line, f"host=accounts.google.com home={os.environ['HOME']} bus={OWNER_BUS}")
        home = self._home(pid)
        self.assertNotIn(str(home), line)
        self.assertEqual((home / ".mock_login_bus").read_text(), "unix:path=/nonexistent")  # no desktop keyring for the CLI
        self.assertFalse([x for x in home.rglob("*") if "brave" in x.name.lower() or "chrom" in x.name.lower() or "mozilla" in x.name.lower()])

    def test_only_the_providers_sign_in_page_is_ever_opened(self) -> None:
        bridge = BrowserBridge(["accounts.google.com"], [str(self.bins["browser"])])
        try:
            ok = "https://accounts.google.com/o/oauth2/auth?state=x&redirect_uri=http%3A%2F%2Flocalhost%3A1%2Fauth%2Fcallback"
            self.assertTrue(bridge.allowed(ok))
            for bad in ("http://accounts.google.com/o/oauth2/auth", "https://accounts.google.com.evil.example/x", "https://evil.example/",
                        "https://user@accounts.google.com/x", "https://accounts.google.com:8443/x", "file:///etc/passwd",
                        "https://accounts.google.com/x\n--new-window", "https://accounts.google.com/" + "a" * 9000, "javascript:alert(1)"):
                self.assertFalse(bridge.allowed(bad), bad)
        finally:
            bridge.close()
        run = self.root / "evil.json"
        argv = [sys.executable, "-I", sign_in_runner.__file__, "--run", str(run), "--lock", str(self.root / "l"), "--timeout", "20",
                "--headless", "--browser-host", "accounts.google.com", "--opener", str(self.bins["browser"]), "--",
                "sh", "-c", "xdg-open https://evil.example/steal; sleep 20"]
        subprocess.run(argv, timeout=30, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.assertEqual(json.loads(run.read_text())["reason"], "BROWSER_FAILED")
        self.assertEqual(self._browser_lines(), [])

    def test_a_cli_that_asks_for_a_pasted_code_instead_is_stopped_and_the_code_sign_in_offered(self) -> None:
        run = self.root / "paste.json"
        argv = [sys.executable, "-I", sign_in_runner.__file__, "--run", str(run), "--lock", str(self.root / "l"), "--timeout", "20",
                "--headless", "--browser-host", "accounts.google.com", "--opener", str(self.bins["browser"]), "--",
                "sh", "-c", "echo 'Paste the authorization code (or full callback URL) and press Enter:'; read x"]
        subprocess.run(argv, timeout=30, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.assertEqual(json.loads(run.read_text())["reason"], "BROWSER_UNAVAILABLE")
        # A remote-session hint in Deciplain's own environment does not reach the CLI, so it still uses the browser.
        with mock.patch.dict(os.environ, {"SSH_CONNECTION": "192.0.2.1 1 192.0.2.2 22"}):
            p = self._ended(self._connect("antigravity", "ok", method=None))
        self.assertEqual(p["status"]["sign_in"], "SIGNED_IN")

    def test_no_browser_is_noticed_and_the_code_sign_in_still_works(self) -> None:
        os.environ["MOCK_BROWSER"] = "fail"
        pid = self._connect("antigravity", "ok", method=None)
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("BROWSER_FAILED", "NOT_SIGNED_IN"))
        self.assertIn("Sign in with a code", p["sign_in_attempt"]["message"])
        out = self.svc.sign_in(pid, "code")
        self.assertEqual((out["sign_in"]["method"], len(self.windows)), ("code", 1))
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))

    def test_declining_on_googles_page_is_told_and_nothing_is_saved(self) -> None:
        os.environ["MOCK_BROWSER"] = "deny"
        pid = self._connect("antigravity", "ok", method=None)
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("DENIED", "NOT_SIGNED_IN"))
        self.assertIn("declined", p["sign_in_attempt"]["message"])
        self.assertFalse(list(self._home(pid).rglob("antigravity-oauth-token*")))

    def test_a_network_failure_starts_again_with_a_new_page_by_itself(self) -> None:
        pid = self._connect("antigravity", "flaky:2", method=None)
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))
        self.assertEqual(len(self._browser_lines()), 3)
        self.assertEqual(self.store.recent_events(1)[-1].get("tries"), 3)
        pid = self._connect("antigravity", "flaky:9", method=None)
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("DNS", "NOT_SIGNED_IN"))
        self.assertIn("could not look up Google", p["sign_in_attempt"]["message"])

    def test_the_page_can_be_opened_again_and_a_code_used_instead(self) -> None:
        os.environ["MOCK_BROWSER"] = "ignore"
        pid = self._connect("antigravity", "ok", method=None)
        wait_for(lambda: len(self._browser_lines()) == 1)
        self.assertIn("Google's sign-in page has opened in your browser", self._profile(pid)["sign_in_attempt"]["message"])
        self.svc.reopen_sign_in_page(pid)
        wait_for(lambda: len(self._browser_lines()) == 2)
        with self.assertRaises(AccountChangeRefused):
            self.svc.sign_in(pid)  # one sign-in at a time; only "use a code instead" replaces the browser one
        out = self.svc.sign_in(pid, "code")
        self.assertEqual((out["sign_in"]["method"], len(self.windows)), ("code", 1))
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["method"], p["status"]["sign_in"]), ("code", "SIGNED_IN"))
        with self.assertRaises(AccountChangeRefused):
            self.svc.reopen_sign_in_page(pid)  # nothing open any more
        self.assertEqual(len(self._browser_lines()), 2)

    def test_cancel_and_time_limit(self) -> None:
        os.environ["MOCK_BROWSER"] = "ignore"
        pid = self._connect("antigravity", "ok", method=None)
        wait_for(lambda: self._browser_lines())
        self.svc.cancel_sign_in(pid)
        p = self._ended(pid)
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("CANCELLED", "NOT_SIGNED_IN"))
        svc = self._service(sign_in_timeout=3)
        pid = self._connect("antigravity", "ok", svc=svc, method=None)
        p = wait_for(lambda: (lambda x: x if x["sign_in_attempt"]["phase"] == "ENDED" else None)(self._profile(pid)), 60)
        self.assertEqual(p["sign_in_attempt"]["outcome"], "TIMED_OUT")
        self.assertIn("sign-in page was not finished in time", p["sign_in_attempt"]["message"])
        self.assertEqual(list(self.run_dir.iterdir()), [])

    def test_signing_in_to_the_account_in_use_holds_work_back_until_it_is_done(self) -> None:
        pid = self._ended(self._connect("antigravity", "ok", method=None))["profile_id"]
        self.svc.activate(pid)
        os.environ["MOCK_BROWSER"] = "ignore"
        self.svc.sign_in(pid)
        wait_for(lambda: len(self._browser_lines()) == 2)
        with self.assertRaises(AccountChangeInProgress):
            self.store.execution_lease(wait_seconds=0.2)
        for change in (self.svc.activate, self.svc.disconnect):
            with self.assertRaises(AccountChangeRefused):
                change(pid)
        self.svc.cancel_sign_in(pid)
        p = self._ended(pid)
        self.store.execution_lease(wait_seconds=0.0).release()
        self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"], p["active"]), ("CANCELLED", "SIGNED_IN", True))
        with self.store.execution_lease():  # work is running: no sign-in starts at all
            with self.assertRaises(AccountChangeRefused):
                self.svc.sign_in(pid)

    def test_an_app_restart_during_a_browser_sign_in_loses_nothing(self) -> None:
        os.environ["MOCK_BROWSER_DELAY"] = "2"
        try:
            with mock.patch.object(AccountService, "_watch", lambda *_a: None):
                pid = self._connect("antigravity", "ok", method=None)
            self.svc = self._service()
            self.assertEqual(self._ended(pid)["status"]["sign_in"], "SIGNED_IN")
        finally:
            os.environ.pop("MOCK_BROWSER_DELAY", None)

    def test_the_page_address_never_reaches_deciplains_files(self) -> None:
        os.environ["MOCK_BROWSER"] = "ignore"
        pid = self._connect("antigravity", "ok", method=None)
        wait_for(lambda: self._browser_lines())
        files = [self.store.user_dir / "accounts.json", *self.store.sign_in_runs_dir.iterdir()]
        self.svc.cancel_sign_in(pid)
        self._ended(pid)
        for f in files + [self.store.user_dir / "accounts.json"]:
            if f.exists() and f.is_file():
                text = f.read_text(errors="replace")
                for secret in ("accounts.google.com", "redirect_uri", "code_challenge", "state="):
                    self.assertNotIn(secret, text, f.name)


class _OtherAppsSignIn:
    """Another program's sign-in waiting on a local port (as another Codex window or app would). Counts every request."""

    def __init__(self, port: int) -> None:
        import http.server
        import socketserver

        self.requests: List[str] = []
        outer = self

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a: Any) -> None:
                pass

            def do_GET(self) -> None:
                outer.requests.append(self.path.split("?")[0])
                self.send_response(200)
                self.end_headers()

        class S(socketserver.TCPServer):
            allow_reuse_address = True

        self.srv = S(("127.0.0.1", port), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self) -> None:
        self.srv.shutdown()
        self.srv.server_close()


class CodexClaudeBrowserSignInTests(_SignInBase):
    """Codex and Claude Code signed in the way Antigravity is: the provider's page in the owner's browser, no window, no code
    to copy, with each CLI's own differences. SIMULATED providers and browser; runner, stand-ins, locks, sandbox are real."""

    KINDS = ("codex", "claude_code")

    def setUp(self) -> None:
        super().setUp()
        self.cancel_log = self.root / "cancelled_others.log"
        os.environ["MOCK_CANCEL_LOG"] = str(self.cancel_log)

    def tearDown(self) -> None:
        super().tearDown()
        os.environ.pop("MOCK_CANCEL_LOG", None)

    def _browser_lines(self) -> List[str]:
        return self.browser_log.read_text().splitlines() if self.browser_log.exists() else []

    def _browser(self, kind: str, how: str = "ok") -> Dict[str, Any]:
        pid = self._connect(kind, how, method=None)
        self.assertEqual(self.store.get_profile(pid)["sign_in_attempt"]["method"], "browser")
        return self._ended(pid)

    def test_both_sign_in_in_the_browser_with_no_window_and_are_checked_by_themselves(self) -> None:
        for kind, host in (("codex", "auth.openai.com"), ("claude_code", "claude.com")):
            with self.subTest(kind=kind):
                p = self._browser(kind)
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))
                self.assertEqual(self._browser_lines()[-1], f"host={host} home={os.environ['HOME']} bus={OWNER_BUS}")
                self.assertFalse(p["active"])
        self.assertEqual(self.windows, [])
        self.assertEqual(len(self.returned), 2)
        self.assertEqual(list(self.run_dir.iterdir()), [])
        self.assertFalse(self.cancel_log.exists())

    def test_nothing_is_made_up_about_the_account(self) -> None:
        codex, claude = self._browser("codex"), self._browser("claude_code")
        # Codex reports only that it is signed in with ChatGPT: no account, plan, models or quota are shown.
        self.assertEqual((codex["status"].get("identity_masked"), codex["status"].get("plan"), codex["models"], codex["quota_groups"]),
                         (None, None, None, None))
        self.assertEqual(codex["status"].get("auth_method"), "chatgpt_subscription")
        # Claude Code reports its account and plan, but not models or quota.
        self.assertEqual((claude["status"]["identity_masked"], claude["status"]["plan"]), ("o•••@example.com", "max"))
        self.assertEqual((claude["models"], claude["quota_groups"]), (None, None))

    def test_claudes_routine_paste_prompt_is_not_a_failure(self) -> None:
        # Its sign-in always shows "Paste code here if prompted" next to the browser; for Antigravity that would mean no browser.
        p = self._browser("claude_code")
        self.assertEqual(p["sign_in_attempt"]["outcome"], "SIGNED_IN")

    def test_codex_never_starts_while_another_sign_in_waits_on_its_port(self) -> None:
        other = _OtherAppsSignIn(self.codex_port)
        try:
            p = self._browser("codex")
            self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("PORT_BUSY", "NOT_SIGNED_IN"))
            self.assertIn("would cancel it", p["sign_in_attempt"]["message"])
            self.assertIn("Sign in with a code", p["sign_in_attempt"]["message"])
            self.assertEqual(other.requests, [])  # the other sign-in was not touched, not even connected to
            self.assertFalse(self.cancel_log.exists())
            self.assertEqual(self._browser_lines(), [])
            # The device-code sign-in needs no port, so it still works meanwhile.
            out = self.svc.sign_in(p["profile_id"], "code")
            self.assertEqual((out["sign_in"]["method"], len(self.windows)), ("code", 1))
            self.assertEqual(self._ended(p["profile_id"])["status"]["sign_in"], "SIGNED_IN")
        finally:
            other.close()
        # Once the other one is gone, the browser sign-in works.
        self.assertEqual(self._browser("codex")["status"]["sign_in"], "SIGNED_IN")

    def test_two_codex_sign_ins_in_deciplain_never_cancel_each_other(self) -> None:
        mode = self.root / "browser_mode"
        mode.write_text("ignore")
        os.environ["MOCK_BROWSER_FILE"] = str(mode)  # the owner's next action in the open page, read when it is opened
        self.addCleanup(os.environ.pop, "MOCK_BROWSER_FILE", None)
        first = self._connect("codex", "ok", method=None)
        wait_for(lambda: self._browser_lines())
        second = self._ended(self._connect("codex", "ok", method=None))
        self.assertEqual(second["sign_in_attempt"]["outcome"], "PORT_BUSY")
        self.assertEqual(self._profile(first)["sign_in_attempt"]["phase"], "SIGNING_IN")  # still waiting, untouched
        self.assertFalse(self.cancel_log.exists())
        mode.write_text("ok")
        self.svc.reopen_sign_in_page(first)
        self.assertEqual(self._ended(first)["status"]["sign_in"], "SIGNED_IN")

    def test_a_codex_sign_in_taken_over_by_another_program_is_told_apart_from_a_cancel(self) -> None:
        os.environ["MOCK_BROWSER"] = "ignore"
        pid = self._connect("codex", "ok", method=None)
        wait_for(lambda: self._browser_lines())
        env = {**os.environ, "CODEX_HOME": str(self.root / "elsewhere"), "MOCK_LOGIN": "wait"}
        env.pop("BROWSER", None)
        other = subprocess.Popen([str(self.bins["codex"]), "login"], env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL, start_new_session=True)  # another app's Codex sign-in
        try:
            p = self._ended(pid)
            self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"]), ("TAKEN_OVER", "NOT_SIGNED_IN"))
            self.assertIn("took over", p["sign_in_attempt"]["message"])
            self.assertEqual(self.cancel_log.read_text().count("cancelled"), 1)  # by the other program, never by Deciplain
        finally:
            other.kill()
            other.wait(5)

    def test_failures_cancel_time_limit_and_network_restarts(self) -> None:
        for kind in self.KINDS:
            with self.subTest(kind=kind):
                os.environ["MOCK_BROWSER"] = "ok"
                self.assertEqual(self._browser(kind, "bad_code")["sign_in_attempt"]["outcome"], "CODE_REJECTED")
                os.environ["MOCK_BROWSER"] = "deny"
                p = self._browser(kind)
                self.assertEqual(p["sign_in_attempt"]["outcome"], "DENIED")
                self.assertIn("declined", p["sign_in_attempt"]["message"])
                os.environ["MOCK_BROWSER"] = "fail"
                self.assertEqual(self._browser(kind)["sign_in_attempt"]["outcome"], "BROWSER_FAILED")
                os.environ["MOCK_BROWSER"] = "ok"
                before = len(self._browser_lines())
                p = self._browser(kind, "flaky:2")
                self.assertEqual((p["sign_in_attempt"]["outcome"], len(self._browser_lines()) - before), ("SIGNED_IN", 3))
                os.environ["MOCK_BROWSER"] = "ignore"
                pid = self._connect(kind, "ok", method=None)
                wait_for(lambda: self._profile(pid)["sign_in_attempt"]["phase"] == "SIGNING_IN" and len(self._browser_lines()) > before + 3)
                self.svc.cancel_sign_in(pid)
                self.assertEqual(self._ended(pid)["sign_in_attempt"]["outcome"], "CANCELLED")
        svc = self._service(sign_in_timeout=3)
        pid = self._connect("codex", "ok", svc=svc, method=None)
        p = wait_for(lambda: (lambda x: x if x["sign_in_attempt"]["phase"] == "ENDED" else None)(self._profile(pid)), 60)
        self.assertEqual(p["sign_in_attempt"]["outcome"], "TIMED_OUT")
        self.assertFalse(self.cancel_log.exists())
        self.assertEqual(list(self.run_dir.iterdir()), [])

    def test_the_code_sign_ins_stay_available(self) -> None:
        os.environ["MOCK_BROWSER"] = "ignore"
        for kind in self.KINDS:
            with self.subTest(kind=kind):
                pid = self._connect(kind, "ok", method=None)
                wait_for(lambda: self._profile(pid)["sign_in_attempt"]["phase"] == "SIGNING_IN")
                time.sleep(0.5)
                out = self.svc.sign_in(pid, "code")  # "Use a code instead"
                self.assertEqual(out["sign_in"]["method"], "code")
                self.assertIn("--device-auth" if kind == "codex" else "auth login", " ".join(self.windows[-1].argv))
                p = self._ended(pid)
                self.assertEqual((p["sign_in_attempt"]["method"], p["status"]["sign_in"]), ("code", "SIGNED_IN"))

    def test_the_account_in_use_holds_work_back_and_switching_stays_the_owners(self) -> None:
        for kind in self.KINDS:
            with self.subTest(kind=kind):
                before = self.store.resolve_active(kind).profile_id
                pid = self._browser(kind)["profile_id"]
                self.assertEqual(self.store.resolve_active(kind).profile_id, before)
                self.svc.activate(pid)
                os.environ["MOCK_BROWSER"] = "ignore"
                self.svc.sign_in(pid)
                wait_for(lambda: self._profile(pid)["sign_in_attempt"]["phase"] == "SIGNING_IN")
                time.sleep(0.5)
                with self.assertRaises(AccountChangeInProgress):
                    self.store.execution_lease(wait_seconds=0.2)
                self.svc.cancel_sign_in(pid)
                p = self._ended(pid)
                self.store.execution_lease(wait_seconds=0.0).release()
                self.assertEqual((p["sign_in_attempt"]["outcome"], p["status"]["sign_in"], p["active"]), ("CANCELLED", "SIGNED_IN", True))
                os.environ["MOCK_BROWSER"] = "ok"

    def test_only_each_providers_page_is_opened(self) -> None:
        for kind, good, bad in (("codex", "https://auth.openai.com/oauth/authorize?x=1", "https://auth.openai.com.evil.example/x"),
                                ("claude_code", "https://claude.com/cai/oauth/authorize?x=1", "https://claude.com:444/x"),
                                ("claude_code", "https://claude.ai/oauth/authorize?x=1", "https://evil.example/claude.ai")):
            bridge = BrowserBridge(list(executor_accounts.BROWSER_SIGN_IN_HOSTS[kind]), [str(self.bins["browser"])])
            try:
                self.assertTrue(bridge.allowed(good))
                self.assertFalse(bridge.allowed(bad))
                self.assertFalse(bridge.allowed("https://accounts.google.com/o/oauth2/auth"))  # each provider only its own
            finally:
                bridge.close()

    def test_real_failure_texts_are_classified(self) -> None:
        for text, want in (
            ("Error logging in: Token exchange failed: token endpoint returned status 401 Unauthorized: Could not validate your token.", "CODE_REJECTED"),
            ("OAuth callback error: Sign-in failed: denied\nError logging in: Sign-in failed: denied", "DENIED"),
            ("Error logging in: Login cancelled", "CANCELLED"),
            ("Paste code here if prompted > Couldn't log in: Request failed with status code 400", "CODE_REJECTED"),
            ("Paste code here if prompted > Couldn't log in: No authorization code received", "DENIED"),
        ):
            self.assertEqual(classify(text, 1, False)[0], want, text)

    def test_antigravity_is_unchanged(self) -> None:
        home = Path("/x/p")
        argv = executor_accounts.sign_in_runner_argv(["agy", "login"], kind="antigravity", home=home, run_path=Path("/r"),
                                                     lock_path=Path("/l"), method="browser", opener="/o")
        self.assertFalse({"--browser-var", "--paste-prompt-ok", "--callback-port"} & set(argv))
        self.assertEqual(executor_accounts.official_sign_in_argv("antigravity", home, "agy", method="browser")[-2:], ["agy", "login"])
        self.assertEqual(executor_accounts.BROWSER_SIGN_IN_HOSTS["antigravity"], ("accounts.google.com",))


time_sleep = time.sleep
_real_runner_argv = account_service.sign_in_runner_argv


def short_linger(*a: Any, **k: Any) -> List[str]:
    argv = _real_runner_argv(*a, **k)
    i = argv.index("--")
    return argv[:i] + ["--linger", "1"] + argv[i:]


class RealTerminalTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("konsole"), "konsole is not installed")
    def test_the_real_konsole_closes_by_itself(self) -> None:
        with tempfile.TemporaryDirectory(prefix="konsole_") as td:
            argv = terminal_argv(["sh", "-c", f"echo hi; touch {td}/ran"], "Sign in")
            self.assertNotIn("--hold", argv)
            env = {**os.environ, "HOME": td, "QT_QPA_PLATFORM": "offscreen", "XDG_RUNTIME_DIR": td}
            subprocess.run(argv, env=env, timeout=30, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # returns = closed
            self.assertTrue((Path(td) / "ran").exists())


if __name__ == "__main__":
    unittest.main()
