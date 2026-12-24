"""Step X6: connected-account sign-in windows on Windows and macOS.

Windows: the sign-in runner shares a new console window with the CLI (no pseudo-terminal there); macOS: Terminal runs
a private one-time `.command` file and the runner keeps its pseudo-terminal. Only the link-and-code sign-in is offered
there; the browser sign-in stays Linux-only. The window tests run on the hosted Windows and macOS machines; the rest
everywhere. No real CLI is signed in to: stand-in commands play the CLI."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest
from unittest import mock

from integration import sign_in_runner as sr

RUNNER = Path(sr.__file__).resolve()

_CLI = textwrap.dedent('''
    import os, sys, time
    mode = sys.argv[1]
    home = os.environ.get("CODEX_HOME", "")
    open(os.path.join(sys.argv[2], "env.txt"), "w").write(home + "|" + os.environ.get("OPENAI_API_KEY", "<unset>"))
    if mode == "sign-in":
        open(os.path.join(home, "auth.json"), "w").write("{}")
        sys.exit(0)
    if mode == "fail":
        sys.exit(1)
    time.sleep(120)
''')


def _wait(path: Path, within: float = 60.0) -> bool:
    end = time.monotonic() + within
    while time.monotonic() < end:
        if path.exists() and path.stat().st_size > 0:
            return True
        time.sleep(0.1)
    return False


class EnvPrefixTests(unittest.TestCase):
    def test_the_env_prefix_is_applied_without_the_env_program(self) -> None:
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "k", "Anthropic_Api_Key": "k2", "KEEP": "1"}):
            env, cmd = sr.split_env_prefix(["env", "-u", "OPENAI_API_KEY", "-u", "ANTHROPIC_API_KEY",
                                            "CODEX_HOME=C:\\p\\a=b", "codex", "login", "X=1"])
        self.assertEqual(cmd, ["codex", "login", "X=1"])  # assignments after the program are its own arguments
        self.assertNotIn("OPENAI_API_KEY", env)
        self.assertFalse(any(k.upper() == "ANTHROPIC_API_KEY" for k in env))
        self.assertEqual(env["CODEX_HOME"], "C:\\p\\a=b")
        self.assertEqual(env["KEEP"], "1")
        env2, cmd2 = sr.split_env_prefix(["codex", "login"])
        self.assertEqual(cmd2, ["codex", "login"])


class ConsoleRunTests(unittest.TestCase):
    """run_console, the Windows way of running the CLI (no pseudo-terminal); it works the same anywhere."""

    def setUp(self) -> None:
        self.td = tempfile.TemporaryDirectory()
        self.base = Path(self.td.name).resolve()
        self.home = self.base / "home"
        self.home.mkdir()
        (self.base / "cli.py").write_text(_CLI, encoding="utf-8")

    def tearDown(self) -> None:
        self.td.cleanup()

    def _cmd(self, mode: str) -> list:
        return ["env", "-u", "OPENAI_API_KEY", f"CODEX_HOME={self.home}", sys.executable, "-I",
                str(self.base / "cli.py"), mode, str(self.base)]

    def _run(self, mode: str, **kw) -> dict:
        args = {"cancel_file": str(self.base / "r.cancel"), "timeout": 60.0,
                "saved_patterns": [str(self.home / "auth.json")], "linger": 20.0, **kw}
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "must-not-pass"}):
            return sr.run_console(self._cmd(mode), **args)

    def test_a_sign_in_that_saves_and_ends(self) -> None:
        res = self._run("sign-in")
        self.assertEqual(res["reason"], "FINISHED")
        self.assertEqual(res["exit_code"], 0)
        self.assertTrue(res["saved"])
        self.assertEqual((self.base / "env.txt").read_text(), f"{self.home}|<unset>")

    def test_a_failed_sign_in(self) -> None:
        res = self._run("fail")
        self.assertEqual(res["reason"], "FAILED")
        self.assertFalse(res["saved"])

    def test_cancel_in_deciplain_stops_the_cli(self) -> None:
        (self.base / "r.cancel").write_text("", encoding="utf-8")
        t0 = time.monotonic()
        res = self._run("wait")
        self.assertEqual(res["reason"], "CANCELLED_IN_APP")
        self.assertLess(time.monotonic() - t0, 30)

    def test_the_time_limit_stops_the_cli(self) -> None:
        res = self._run("wait", timeout=1.0)
        self.assertEqual(res["reason"], "TIMED_OUT")

    def test_a_missing_cli_is_not_started(self) -> None:
        res = sr.run_console([str(self.base / "no-such-cli")], cancel_file=str(self.base / "c"), timeout=5,
                             saved_patterns=[], linger=1)
        self.assertEqual(res["reason"], "NOT_STARTED")


@unittest.skipUnless(os.name == "nt", "the runner takes the console path on Windows only")
class WindowsRunnerTests(unittest.TestCase):
    """The whole runner on Windows: Deciplain's own lock check sees it, the result file says how it ended."""

    def setUp(self) -> None:
        self.td = tempfile.TemporaryDirectory()
        self.base = Path(self.td.name).resolve()
        self.home = self.base / "home"
        self.home.mkdir()
        (self.base / "cli.py").write_text(_CLI, encoding="utf-8")
        self.run_path = self.base / "attempt.json"
        self.lock = self.base / "account.lock"

    def tearDown(self) -> None:
        for _ in range(20):
            try:
                self.td.cleanup()
                break
            except OSError:
                time.sleep(0.25)

    def _runner(self, mode: str) -> list:
        return [sys.executable, "-I", str(RUNNER), "--run", str(self.run_path), "--lock", str(self.lock),
                "--timeout", "60", "--saved", str(self.home / "auth.json"), "--",
                "env", f"CODEX_HOME={self.home}", sys.executable, "-I", str(self.base / "cli.py"), mode,
                str(self.base)]

    def test_a_sign_in_ends_with_its_result_and_releases_the_lock(self) -> None:
        from integration.executor_accounts import try_flock

        res = subprocess.run(self._runner("sign-in"), capture_output=True, text=True, timeout=120)
        self.assertEqual(res.returncode, 0, res.stderr[-800:])
        doc = json.loads(self.run_path.read_text(encoding="utf-8"))
        self.assertEqual((doc["state"], doc["reason"], doc["saved"]), ("ENDED", "FINISHED", True))
        held = try_flock(self.lock, exclusive=True)
        self.assertIsNotNone(held, "the account lock outlived the sign-in")
        held.release()

    def test_a_held_account_lock_means_busy(self) -> None:
        from integration.executor_accounts import try_flock

        held = try_flock(self.lock, exclusive=True)
        try:
            res = subprocess.run(self._runner("sign-in"), capture_output=True, text=True, timeout=120)
        finally:
            held.release()
        self.assertEqual(res.returncode, 0, res.stderr[-800:])
        self.assertEqual(json.loads(self.run_path.read_text(encoding="utf-8"))["reason"], "BUSY")
        self.assertFalse((self.home / "auth.json").exists(), "the CLI ran although the account was busy")

    def test_while_it_runs_deciplain_sees_it_alive(self) -> None:
        from integration.executor_accounts import try_flock

        p = subprocess.Popen(self._runner("wait"), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL)
        try:
            self.assertTrue(_wait(self.base / "env.txt"), "the stand-in CLI never started")
            self.assertIsNone(try_flock(Path(str(self.run_path) + ".alive"), exclusive=True))
            self.assertIsNone(try_flock(self.lock, exclusive=True))
            Path(str(self.run_path) + ".cancel").write_text("", encoding="utf-8")
            p.wait(timeout=60)
            self.assertEqual(json.loads(self.run_path.read_text(encoding="utf-8"))["reason"], "CANCELLED_IN_APP")
        finally:
            if p.poll() is None:
                p.kill()

    def test_the_browser_sign_in_is_refused_here(self) -> None:
        argv = self._runner("sign-in")
        argv[argv.index("--"):argv.index("--")] = ["--headless", "--browser-host", "auth.openai.com"]
        res = subprocess.run(argv, capture_output=True, text=True, timeout=60)
        self.assertEqual(res.returncode, 0, res.stderr[-800:])
        self.assertEqual(json.loads(self.run_path.read_text(encoding="utf-8"))["reason"], "BROWSER_UNAVAILABLE")
        self.assertFalse((self.home / "auth.json").exists())


class SignInWindowTests(unittest.TestCase):
    def test_methods_per_system(self) -> None:
        from backend.account_service import sign_in_methods

        with mock.patch.object(sys, "platform", "linux"):
            self.assertEqual(sign_in_methods("codex"), ("browser", "code"))
        for value in ("win32", "darwin"):
            with mock.patch.object(sys, "platform", value):
                for kind in ("codex", "claude_code", "antigravity"):
                    self.assertEqual(sign_in_methods(kind), ("code",))

    def test_macos_runs_a_private_one_time_command_file(self) -> None:
        from backend.platform_support import desktop

        inner = ["/App/python3", "-I", "/App/runner.py", "--", "env", "CODEX_HOME=/a b/$(x)", "codex", "login"]
        real_exists, real_isdir = os.path.exists, os.path.isdir
        with mock.patch.object(sys, "platform", "darwin"), \
                mock.patch("os.path.exists", side_effect=lambda p: p == "/usr/bin/open" or real_exists(p)), \
                mock.patch("os.path.isdir", side_effect=lambda p: p.endswith("Terminal.app") or real_isdir(p)):
            argv = desktop.terminal_argv(inner, "Sign in to Codex for Deciplain")
            self.assertTrue(desktop.terminal_returns_at_once())
        try:
            self.assertEqual(argv[:3], ["/usr/bin/open", "-a", "Terminal"])
            script = Path(argv[3])
            if os.name != "nt":
                self.assertEqual(script.stat().st_mode & 0o777, 0o700)
                self.assertEqual(script.parent.stat().st_mode & 0o777, 0o700)
            text = script.read_text(encoding="utf-8")
            self.assertIn("exec /App/python3 -I /App/runner.py -- env 'CODEX_HOME=/a b/$(x)' codex login", text)
            self.assertIn('rm -rf -- "$(dirname -- "$0")"', text)
        finally:
            shutil.rmtree(Path(argv[3]).parent, ignore_errors=True)

    def test_windows_runs_the_runner_in_a_new_console(self) -> None:
        from backend.platform_support import desktop

        with mock.patch.object(sys, "platform", "win32"):
            self.assertEqual(desktop.terminal_argv(["py", "-I", "r.py"], "t"), ["py", "-I", "r.py"])
            self.assertEqual(desktop.terminal_popen_kwargs(), {"creationflags": 0x10 | 0x200})
            self.assertFalse(desktop.terminal_returns_at_once())

    @unittest.skipUnless(os.name == "nt", "a real Windows console window")
    def test_a_real_console_window_runs_the_command(self) -> None:
        from backend.account_service import _default_terminal_launcher
        from backend.platform_support import desktop

        with tempfile.TemporaryDirectory() as td:
            marker = Path(td) / "ran.txt"
            code = f"import time; open({str(marker)!r}, 'w').write('ran'); time.sleep(3)"
            pid = _default_terminal_launcher(desktop.terminal_argv([sys.executable, "-I", "-c", code], "t"))
            self.assertGreater(pid, 0)
            self.assertTrue(_wait(marker, 30), "the console window did not run the command")
            time.sleep(3.5)

    @unittest.skipUnless(sys.platform == "darwin", "a real Terminal window")
    def test_a_real_terminal_window_runs_the_command(self) -> None:
        from backend.account_service import _default_terminal_launcher
        from backend.platform_support import desktop

        with tempfile.TemporaryDirectory() as td:
            marker = Path(td).resolve() / "ran.txt"
            argv = desktop.terminal_argv([sys.executable, "-I", "-c", f"open({str(marker)!r}, 'w').write('ran')"],
                                         "Deciplain test")
            if argv is None:
                self.skipTest("Terminal is not installed here")
            try:
                _default_terminal_launcher(argv)
            except RuntimeError as exc:
                self.fail(f"Terminal could not be opened: {exc}")
            self.assertTrue(_wait(marker, 60), "Terminal did not run the command")
            for _ in range(50):  # the one-time file removes itself
                if not Path(argv[3]).exists():
                    break
                time.sleep(0.1)
            self.assertFalse(Path(argv[3]).exists())


_SANDBOXED_CLI = textwrap.dedent(r"""
    import json, os, sys, termios, tty
    home = os.environ["CLAUDE_CONFIG_DIR"]
    checks = {"tty": all(os.isatty(fd) for fd in (0, 1, 2))}
    try:
        attrs = termios.tcgetattr(0)
        tty.setraw(0)  # as an interactive CLI does: an ioctl on its terminal
        termios.tcsetattr(0, termios.TCSADRAIN, attrs)
        checks["raw_mode"] = True
    except Exception as e:
        checks["raw_mode"] = "refused:" + type(e).__name__
    def read(p):
        try:
            open(p, "rb").read(1); return "read"
        except OSError as e:
            return "refused:" + type(e).__name__
    checks["canary"] = read(sys.argv[1])
    checks["owner_terminal"] = read(sys.argv[2]) if sys.argv[2] else "none"
    sys.stdout.write("Paste code here > "); sys.stdout.flush()
    code = sys.stdin.readline().strip()
    checks["code"] = code
    with open(os.path.join(home, "checks.json"), "w") as fh:
        json.dump(checks, fh)
    with open(os.path.join(home, ".credentials.json"), "w") as fh:
        fh.write("{}")
""")


class MacSandboxedSignInTests(unittest.TestCase):
    """macOS: Claude Code's own sign-in runs in the coding-agent sandbox, so it is kept in the profile folder (the
    sandbox has no Keychain) where its checks and runs find it. Everywhere: how the command is put together and that the
    sign-in is refused, never run another way, when that sandbox is not available."""

    def test_the_sign_in_terminal_is_one_named_pseudo_terminal_and_only_for_a_sign_in(self) -> None:
        from backend.platform_support import sandbox_macos as sm

        plain = sm.agent_profile(["/opt/claude"], ["/h"])
        self.assertNotIn("/dev/tty", plain)
        signing = sm.agent_profile(["/opt/claude"], ["/h"], terminal="/dev/ttys004")
        self.assertIn('(allow file-read* file-write* file-ioctl (literal "/dev/ttys004") (literal "/dev/tty"))', signing)
        self.assertTrue(signing.startswith(plain))  # everything else is the agent run's profile, unchanged
        for bad in ("/dev/disk0", "/dev/ttys004/../disk0", "/dev/console", "/dev/ttys"):
            with self.assertRaises(sm.SandboxError):
                sm.agent_profile([], [], terminal=bad)

    @unittest.skipIf(os.name == "nt", "pseudo-terminals")
    def test_the_launcher_names_its_own_pseudo_terminal_or_refuses(self) -> None:
        import pty

        code = ("import sys; sys.path.insert(0, sys.argv[1]); from backend.platform_support import agent_sandbox as a\n"
                "try:\n    print('OK', a.own_terminal())\nexcept a.AgentSandboxError as e:\n    print('REFUSED', e)\n")
        root = str(Path(__file__).resolve().parents[1])
        piped = subprocess.run([sys.executable, "-I", "-c", code, root], capture_output=True, text=True, stdin=subprocess.DEVNULL,
                               timeout=60)
        self.assertTrue(piped.stdout.startswith("REFUSED"), piped.stdout + piped.stderr)
        master, slave = pty.openpty()
        try:
            p = subprocess.Popen([sys.executable, "-I", "-c", code, root], stdin=slave, stdout=slave, stderr=slave, close_fds=True)
            os.close(slave)
            out = b""
            while True:
                try:
                    chunk = os.read(master, 4096)
                except OSError:
                    break
                if not chunk:
                    break
                out += chunk
            p.wait(60)
        finally:
            os.close(master)
        text = out.decode("utf-8", "replace")
        if sys.platform == "darwin":
            self.assertRegex(text, r"OK /dev/ttys[0-9]{3,4}")
        else:  # /dev/pts/N: not a macOS pseudo-terminal name, so never put in a profile
            self.assertIn("REFUSED", text)

    BINARY = str(Path("/opt/claude/bin/claude"))
    HOME = str(Path("/profiles/claude/p1"))

    def _sign_in_argv(self, backend: str, kind: str = "claude_code", binary: str = BINARY) -> list:
        from backend.platform_support import sandbox
        from integration.external_agent_controller import build_isolated_sign_in_argv

        with mock.patch.object(sandbox, "isolation_backend", return_value=backend), \
                mock.patch("integration.external_agent_controller.isolation_backend", return_value=backend), \
                tempfile.TemporaryDirectory() as td:
            self.work = Path(td) / "a1b2.sandbox"
            return build_isolated_sign_in_argv(inner_argv=[binary, "auth", "login", "--claudeai"], agent_kind=kind,
                                               home=Path(self.HOME), binary_path=Path(binary), work_dir=self.work)

    def test_the_sandboxed_sign_in_is_the_agent_launcher_with_the_profile_folder_and_a_terminal(self) -> None:
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "sk-not-real", "TERM": "xterm-256color"}):
            argv = self._sign_in_argv("seatbelt")
        from backend.platform_support import agent_sandbox

        self.assertEqual(argv[:4], [sys.executable, "-I", "-B", str(agent_sandbox.LAUNCHER)])
        spec = json.loads(argv[4])
        self.assertIs(spec["terminal"], True)
        self.assertEqual(spec["argv"], [self.BINARY, "auth", "login", "--claudeai"])
        self.assertEqual(spec["env"]["CLAUDE_CONFIG_DIR"], self.HOME)
        self.assertEqual(spec["env"]["TERM"], "xterm-256color")
        self.assertNotIn("ANTHROPIC_API_KEY", spec["env"])  # nothing is inherited
        self.assertEqual(spec["writable"], [str(self.work / "ws"), self.HOME, str(self.work / "agent_private")])
        self.assertEqual(spec["cwd"], str(self.work / "ws"))

    def test_there_is_no_sandboxed_sign_in_elsewhere_or_for_other_tools(self) -> None:
        with self.assertRaises(ValueError):
            self._sign_in_argv("bubblewrap")
        with self.assertRaises(ValueError):
            self._sign_in_argv("seatbelt", kind="codex")
        with self.assertRaises(ValueError):  # only the CLI's own command
            from integration.external_agent_controller import build_isolated_sign_in_argv

            with mock.patch("integration.external_agent_controller.isolation_backend", return_value="seatbelt"):
                build_isolated_sign_in_argv(inner_argv=["/bin/sh", "-c", "x"], agent_kind="claude_code", home=Path("/h"),
                                            binary_path=Path(self.BINARY), work_dir=Path("/w"))

    def _service(self, root: Path, launched: list):
        import types
        from backend.account_service import AccountService

        binary = str(Path(sys.executable).resolve())
        adapter = mock.Mock()
        adapter.binary_path.return_value = binary
        ctl = mock.Mock()
        ctl.get_adapter.return_value = adapter
        svc = AccountService(actor="local_owner", state_root=root / "state", registry=types.SimpleNamespace(list_projects=lambda: []),
                             operator_boundary=None, profiles_root=root / "profiles", terminal_launcher=lambda a: launched.append(a) or 1,
                             controller_factory=lambda store: ctl, return_to_app=lambda: None)
        svc._watch = lambda *a: None  # type: ignore[method-assign]
        return svc, binary

    def test_on_a_mac_claude_code_signs_in_through_the_sandbox_and_never_without_it(self) -> None:
        from backend import account_service
        from backend.platform_support import PlatformFeatureUnavailable

        with tempfile.TemporaryDirectory() as td, \
                mock.patch.object(account_service, "host_platform", return_value="macos"), \
                mock.patch.object(account_service, "terminal_argv", side_effect=lambda inner, title: ["TERMINAL", *inner]):
            launched: list = []
            svc, binary = self._service(Path(td), launched)
            with mock.patch("integration.external_agent_controller.build_isolated_sign_in_argv",
                            side_effect=PlatformFeatureUnavailable("external_agents", "The agent sandbox check has not passed.")):
                out = svc.connect("claude_code", "Mine")
            self.assertFalse(out["sign_in"]["launched"])
            self.assertIn("not started", out["sign_in"]["reason"])
            self.assertIn("check has not passed", out["sign_in"]["reason"])
            self.assertEqual(launched, [])  # no window, and no sign-in outside the sandbox
            self.assertNotIn("sign_in_attempt", out["profile"])
            self.assertNotIn("sign_in_command", out["profile"])  # typed by hand it would go to the Keychain

            seen = {}

            def fake(**kw):
                seen.update(kw)
                return ["SANDBOXED", *kw["inner_argv"]]
            with mock.patch("integration.external_agent_controller.build_isolated_sign_in_argv", side_effect=fake):
                out = svc.sign_in(out["profile"]["profile_id"])
            self.assertTrue(out["sign_in"]["launched"], out)
            term = launched[-1]
            cli = term[term.index("--") + 1:]
            self.assertEqual(cli, ["SANDBOXED", binary, "auth", "login", "--claudeai"])
            self.assertEqual(seen["agent_kind"], "claude_code")
            self.assertEqual(seen["work_dir"].suffix, ".sandbox")
            self.assertEqual(seen["work_dir"].parent, svc.store.sign_in_runs_dir)

            other = svc.connect("codex", "Mine")  # Codex keeps its sign-in in its file by itself
            self.assertTrue(other["sign_in"]["launched"])
            self.assertNotIn("SANDBOXED", launched[-1])
            self.assertIn("sign_in_command", other["profile"])

    def test_where_agents_cannot_run_no_sign_in_starts_and_a_check_says_why(self) -> None:
        from backend import account_service
        from backend.platform_support import PlatformFeatureUnavailable, sandbox
        from integration.executor_accounts import AccountChangeRefused

        with tempfile.TemporaryDirectory() as td, \
                mock.patch.object(account_service, "host_platform", return_value="windows"), \
                mock.patch("backend.platform_support.sandbox.host_platform", return_value="windows"):
            launched: list = []
            svc, _binary = self._service(Path(td), launched)
            for kind in ("codex", "claude_code", "antigravity"):
                with self.assertRaises(AccountChangeRefused) as caught:
                    svc.connect(kind, "Mine")
                self.assertIn("NUL", str(caught.exception))
            self.assertEqual(launched, [])
            self.assertEqual(svc.store.list_profiles() and [p for p in svc.store.list_profiles() if not p.get("builtin")], [])
            # An account made earlier (or this computer's own sign-in) is shown as not confirmable, with the reason.
            rec = svc.store.create_profile("codex", "Earlier")
            svc._controller().verify_subscription_auth_in_sandbox.side_effect = PlatformFeatureUnavailable(
                sandbox.EXTERNAL_AGENTS, sandbox.AGENTS_UNSUPPORTED["windows"])
            out = svc.check(rec["profile_id"])
            self.assertEqual(out["status"]["sign_in"], "UNVERIFIABLE")
            self.assertIn("cannot run on this computer", out["status"]["detail"])
            with self.assertRaises(AccountChangeRefused):
                svc.sign_in(rec["profile_id"])

    def test_on_a_mac_this_computers_claude_code_sign_in_is_said_to_be_out_of_reach(self) -> None:
        from backend import account_service

        with tempfile.TemporaryDirectory() as td, mock.patch.object(account_service, "host_platform", return_value="macos"):
            svc, _binary = self._service(Path(td), [])
            host = next(p for p in svc.store.list_profiles() if p["kind"] == "claude_code" and p.get("use_host_copy"))
            svc._controller().verify_subscription_auth_in_sandbox.side_effect = RuntimeError(
                "SUBSCRIPTION_AUTH_REQUIRED: not logged in")
            out = svc.check(host["profile_id"])
            self.assertEqual(out["status"]["sign_in"], "UNVERIFIABLE")  # shown with its reason, not "sign in with Claude Code"
            self.assertIn("Keychain", out["status"]["detail"])

    @unittest.skipUnless(sys.platform == "darwin", "the macOS coding-agent sandbox")
    def test_a_sandboxed_sign_in_takes_a_pasted_code_and_saves_to_the_profile_only(self) -> None:
        """The real sign-in window code, launcher and Seatbelt profile, in a private terminal, with a stand-in CLI."""
        import pty

        from backend.platform_support import agent_sandbox
        from integration.executor_accounts import sign_in_runner_argv
        from integration.external_agent_controller import build_isolated_sign_in_argv

        agent_sandbox.require_agent_isolation()
        with tempfile.TemporaryDirectory() as td:
            base = Path(td).resolve()
            home = base / "profiles" / "claude" / "p1"
            home.mkdir(parents=True, mode=0o700)
            (home / "cli.py").write_text(_SANDBOXED_CLI, encoding="utf-8")
            canary = base / "owner" / "canary.txt"
            canary.parent.mkdir()
            canary.write_text("secret", encoding="utf-8")
            runs = base / "runs"
            runs.mkdir(mode=0o700)
            run_path = runs / "0123456789abcdef.json"
            owner_tty = os.ttyname(0) if os.isatty(0) else ""
            py = str(Path(sys.executable).resolve())
            cli = build_isolated_sign_in_argv(inner_argv=[py, "-I", str(home / "cli.py"), str(canary), owner_tty],
                                              agent_kind="claude_code", home=home, binary_path=Path(py),
                                              work_dir=run_path.with_suffix(".sandbox"))
            argv = sign_in_runner_argv(cli, kind="claude_code", home=home, run_path=run_path, lock_path=runs / "p1.lock",
                                       timeout=120)
            master, slave = pty.openpty()
            p = subprocess.Popen(argv, stdin=slave, stdout=slave, stderr=slave, close_fds=True, start_new_session=True)
            os.close(slave)
            seen, sent = b"", False
            end = time.monotonic() + 120
            try:
                import select

                while time.monotonic() < end and p.poll() is None:
                    ready, _, _ = select.select([master], [], [], 0.2)
                    if ready:
                        try:
                            seen += os.read(master, 4096)
                        except OSError:
                            break
                    if not sent and b"Paste code here" in seen:
                        os.write(master, b"CODE-123\r")
                        sent = True
                p.wait(30)
            finally:
                if p.poll() is None:
                    p.kill()
                os.close(master)
            self.assertTrue(sent, seen.decode("utf-8", "replace")[-1500:])
            result = json.loads(run_path.read_text(encoding="utf-8"))
            self.assertEqual(result["state"], "ENDED")
            self.assertIs(result["saved"], True, result)
            checks = json.loads((home / "checks.json").read_text(encoding="utf-8"))
            self.assertIs(checks["tty"], True)
            self.assertIs(checks["raw_mode"], True, checks)
            self.assertEqual(checks["code"], "CODE-123")
            self.assertTrue(checks["canary"].startswith("refused:"), checks)
            if owner_tty:
                self.assertTrue(checks["owner_terminal"].startswith("refused:"), checks)
            self.assertTrue((home / ".credentials.json").exists())


if __name__ == "__main__":
    unittest.main()
