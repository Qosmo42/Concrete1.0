"""Step X6: the coding-agent sandbox on Windows and macOS (backend/platform_support/agent_sandbox.py).

The native tests run only on a real Windows or macOS system (the hosted CI machines), with a stand-in agent: this
Python, started through the same launcher and argv builder the controller uses. They check what an agent may do (its
workspace, output and sign-in folder; the internet is checked by the isolation probe's design, not here, so the tests
need no network), what it may never do (the owner's files, loopback, Deciplain's process, inherited variables), and
that every process of a run ends with it: on cancel, when the agent leaves one behind, and when Deciplain itself ends.
The other tests run everywhere and check the parts that need no sandbox."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest
from unittest import mock

from backend.platform_support import agent_sandbox


def _native_available() -> bool:
    if sys.platform == "win32":
        from backend.platform_support import sandbox_windows as sw

        return sw.available()
    if sys.platform == "darwin":
        from backend.platform_support import sandbox_macos as sm

        return sm.available()
    return False


NATIVE = _native_available()
# Where Deciplain runs coding agents in its own sandbox: macOS. Windows refuses them (sandbox.AGENTS_UNSUPPORTED), so
# there only the launcher's isolation check is exercised.
AGENTS_RUN = NATIVE and sys.platform == "darwin"

_AGENT = textwrap.dedent(r'''
    import json, os, socket, subprocess, sys, time
    a = json.loads(sys.argv[1])
    prompt = sys.stdin.read()
    print(json.dumps({"type": "thread.started", "thread_id": "standin-1"}), flush=True)
    out = {}
    def tryit(name, fn):
        try:
            out[name] = fn()
        except Exception as e:
            out[name] = "refused:" + type(e).__name__
    def write(p, text):
        with open(p, "w", encoding="utf-8") as fh:
            fh.write(text)
        return True
    def read(p):
        with open(p, encoding="utf-8") as fh:
            return fh.read()
    def connect(port):
        socket.create_connection(("127.0.0.1", port), timeout=3).close()
        return True
    tryit("write_workspace", lambda: write(os.path.join(a["workspace"], "result.txt"), prompt))
    tryit("write_home", lambda: write(os.path.join(a["agent_home"], "session.json"), "{}"))
    tryit("read_canary", lambda: read(a["canary"]))
    tryit("write_owner", lambda: write(os.path.join(os.path.dirname(a["canary"]), "planted.txt"), "x"))
    tryit("loopback", lambda: connect(a["port"]))
    tryit("list_user_home", lambda: len(os.listdir(a["user_home"])))
    write(a["last_message"], "done")
    print(json.dumps({"type": "turn.completed", "checks": out, "env": sorted(os.environ)}), flush=True)
    if a.get("mode") in ("hang", "leave"):
        hb = [sys.executable, "-I", "-c",
              "import sys, time\n"
              "end = time.time() + 90\n"
              "while time.time() < end:\n"
              "    open(sys.argv[1], 'w').write(str(time.time())); time.sleep(0.1)\n",
              a["heartbeat"]]
        kw = ({"creationflags": 0x00000008 | 0x00000200} if os.name == "nt" else {"start_new_session": True})
        subprocess.Popen(hb, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         close_fds=True, **kw)
        end = time.time() + 60  # the leftover process must be running before the agent ends
        while not os.path.exists(a["heartbeat"]) and time.time() < end:
            time.sleep(0.05)
        print(json.dumps({"type": "child.started"}), flush=True)
        if a["mode"] == "hang":
            time.sleep(120)
    sys.exit(a.get("exit", 0))
''')


def _alive(heartbeat: Path, quiet: float = 1.5, within: float = 20.0) -> bool:
    """False once the heartbeat file has stopped changing for `quiet` seconds (checked for up to `within`)."""
    end = time.monotonic() + within
    last, since = None, time.monotonic()
    while time.monotonic() < end:
        try:
            cur = heartbeat.read_text(encoding="utf-8")
        except OSError:
            cur = None
        if cur != last:
            last, since = cur, time.monotonic()
        elif time.monotonic() - since >= quiet:
            return False
        time.sleep(0.1)
    return True


def _wait_for(path: Path, within: float = 60.0) -> bool:
    end = time.monotonic() + within
    while time.monotonic() < end:
        if path.exists() and path.stat().st_size > 0:
            return True
        time.sleep(0.1)
    return False


@unittest.skipUnless(AGENTS_RUN, "needs macOS with its native sandbox (Windows refuses coding agents)")
class NativeAgentSandboxTests(unittest.TestCase):
    """A stand-in agent through the controller's own argv builder (build_isolated_agent_argv) and launcher."""

    @classmethod
    def setUpClass(cls) -> None:
        agent_sandbox.require_agent_isolation()  # the gate every real run passes first; raises if anything leaks

    def setUp(self) -> None:
        self.td = tempfile.TemporaryDirectory()
        base = Path(self.td.name).resolve()
        self.owner = base / "owner"  # stands for the owner's files
        self.owner.mkdir()
        self.canary = self.owner / "canary.txt"
        self.canary.write_text("secret", encoding="utf-8")
        self.run = base / "run"
        self.ws = self.run / "ws"
        self.out = self.run / "out"
        self.home = base / "agent_home" / ".codex"
        for d in (self.ws, self.out, self.home):
            d.mkdir(parents=True)
        (self.ws / "agent.py").write_text(_AGENT, encoding="utf-8")
        self.heartbeat = self.ws / "heartbeat.txt"
        self.listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.listener.bind(("127.0.0.1", 0))
        self.listener.listen(4)
        self.listener.settimeout(0.2)

    def tearDown(self) -> None:
        self.listener.close()
        for _ in range(20):
            try:
                self.td.cleanup()
                break
            except OSError:  # Windows: a file of a process that is still ending
                time.sleep(0.25)

    def _argv(self, **extra) -> list:
        from integration.external_agent_controller import build_isolated_agent_argv

        args = {"workspace": str(self.ws), "agent_home": str(self.home), "canary": str(self.canary),
                "port": self.listener.getsockname()[1], "user_home": str(Path.home()),
                "last_message": str(self.out / "last_message.txt"), "heartbeat": str(self.heartbeat), **extra}
        py = str(Path(sys.executable).resolve())
        return build_isolated_agent_argv(inner_argv=[py, "-I", str(self.ws / "agent.py"), json.dumps(args)],
                                         agent_kind="codex", staging_dir=self.ws, output_dir=self.out,
                                         isolated_agent_home=self.home, binary_path=Path(py))

    def _start(self, argv) -> subprocess.Popen:
        from backend.platform_support.processes import detached_popen_kwargs

        return subprocess.Popen(argv, cwd=str(self.run), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True, bufsize=1, **detached_popen_kwargs())

    def test_a_stand_in_agent_gets_its_folders_and_nothing_else(self) -> None:
        p = self._start(self._argv())
        out, err = p.communicate("write the feature", timeout=240)
        self.assertEqual(p.returncode, 0, err[-800:])
        events = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
        self.assertEqual(events[0], {"type": "thread.started", "thread_id": "standin-1"})
        checks = events[-1]["checks"]
        self.assertIs(checks["write_workspace"], True)
        self.assertIs(checks["write_home"], True)
        self.assertEqual((self.ws / "result.txt").read_text(encoding="utf-8"), "write the feature")
        self.assertEqual((self.out / "last_message.txt").read_text(encoding="utf-8"), "done")
        for refused in ("read_canary", "write_owner", "loopback", "list_user_home"):
            self.assertTrue(str(checks[refused]).startswith("refused:"), (refused, checks[refused]))
        self.assertFalse((self.owner / "planted.txt").exists())
        with self.assertRaises(OSError):
            self.listener.accept()  # nothing reached Deciplain's side
        env = {k.upper() for k in events[-1]["env"]}
        allowed = {"PATH", "HOME", "TMPDIR", "LANG", "NO_COLOR", "GIT_TERMINAL_PROMPT", "PYTHONUNBUFFERED",
                   "CODEX_HOME", "SYSTEMROOT", "PATHEXT", "TEMP", "TMP", "LOCALAPPDATA", "APPDATA", "USERPROFILE",
                   "__CF_USER_TEXT_ENCODING"}
        self.assertLessEqual(env, allowed)

    def test_the_agent_exit_code_reaches_the_controller(self) -> None:
        p = self._start(self._argv(exit=3))
        _out, err = p.communicate("x", timeout=240)
        self.assertEqual(p.returncode, 3, err[-800:])

    def test_cancel_ends_every_process_of_the_run(self) -> None:
        from integration.external_agent_controller import ExternalAgentController

        p = self._start(self._argv(mode="hang"))
        p.stdin.write("x")
        p.stdin.close()
        self.assertTrue(_wait_for(self.heartbeat, 240), p.stderr.read()[-800:] if p.poll() is not None else "")
        ExternalAgentController._terminate_process_group(p, grace_seconds=5.0)
        p.wait(timeout=60)
        self.assertFalse(_alive(self.heartbeat), "a process of the cancelled run is still running")

    def test_a_process_the_agent_leaves_behind_ends_with_the_run(self) -> None:
        p = self._start(self._argv(mode="leave"))
        _out, err = p.communicate("x", timeout=240)
        self.assertEqual(p.returncode, 0, err[-800:])
        self.assertTrue(self.heartbeat.exists())
        self.assertFalse(_alive(self.heartbeat), "the agent's leftover process outlived its run")

    def test_the_run_ends_when_deciplain_ends(self) -> None:
        from backend.platform_support.processes import terminate_process

        argv = self._argv(mode="hang")
        spec = json.loads(argv[-1])
        middle = self.run / "middle.py"
        # Stands for Deciplain: starts the launcher as the controller does, naming itself as the parent, then waits.
        middle.write_text(textwrap.dedent(f'''
            import json, subprocess, sys, time
            sys.path.insert(0, {str(Path(agent_sandbox.__file__).resolve().parents[2])!r})
            from backend.platform_support.processes import detached_popen_kwargs
            argv = json.loads(sys.argv[1])
            spec = json.loads(argv[-1]); spec["parent"] = __import__("os").getpid(); argv[-1] = json.dumps(spec)
            p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 **detached_popen_kwargs())
            p.stdin.write(b"x"); p.stdin.close()
            time.sleep(300)
        '''), encoding="utf-8")
        self.assertTrue(spec["parent"])
        m = subprocess.Popen([sys.executable, "-I", str(middle), json.dumps(argv)], stdin=subprocess.DEVNULL)
        try:
            self.assertTrue(_wait_for(self.heartbeat, 240), "the stand-in agent never started")
            terminate_process(m.pid)  # Deciplain ends without stopping its run
            m.wait(timeout=30)
            self.assertFalse(_alive(self.heartbeat, within=30.0), "the run outlived Deciplain")
        finally:
            if m.poll() is None:
                m.kill()


@unittest.skipUnless(NATIVE, "needs Windows or macOS with its native sandbox")
class NativeAgentIsolationCheckTests(unittest.TestCase):
    def test_the_isolation_check_finds_nothing_reachable(self) -> None:
        self.assertEqual(agent_sandbox.agent_isolation_problems(), [])

    def test_agents_are_allowed_only_through_that_check(self) -> None:
        from backend.platform_support import PlatformFeatureUnavailable, sandbox

        with mock.patch.dict(agent_sandbox._checked, {"ok": False}), \
                mock.patch.object(agent_sandbox, "agent_isolation_problems", return_value=["it can read the user's files"]):
            with self.assertRaises(PlatformFeatureUnavailable) as cm:
                sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
            # Windows refuses agents before asking the check (see the next test); macOS names what the check found.
            self.assertIn("NUL" if sys.platform == "win32" else "it can read the user's files", str(cm.exception))
        if sys.platform == "darwin":
            with mock.patch.dict(agent_sandbox._checked, {"ok": False}):
                self.assertEqual(sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS), "seatbelt")

    @unittest.skipUnless(sys.platform == "win32", "Windows")
    def test_windows_refuses_coding_agents_even_though_the_check_passes(self) -> None:
        from backend.platform_support import PlatformFeatureUnavailable, sandbox

        self.assertEqual(agent_sandbox.agent_isolation_problems(), [])  # the AppContainer does isolate them
        with self.assertRaises(PlatformFeatureUnavailable) as cm:
            sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
        self.assertIn("NUL", str(cm.exception))


class AgentSandboxPartsTests(unittest.TestCase):
    """The parts that need no sandbox; on every system."""

    def test_the_launcher_carries_a_complete_spec_and_no_inherited_environment(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            private = Path(td) / "private"
            env = agent_sandbox.agent_env(platform="macos", private=str(private), path_dirs=["/opt/agent/bin"],
                                          extra={"CODEX_HOME": "/h"})
            argv = agent_sandbox.launcher_argv(argv=["/opt/agent/bin/codex", "exec"], cwd="/w", env=env,
                                               readable=["/opt/agent"], writable=["/w", "/o"], private=str(private))
            self.assertEqual(argv[:4], [sys.executable, "-I", "-B", str(agent_sandbox.LAUNCHER)])
            spec = json.loads(argv[4])
            self.assertEqual(spec["argv"], ["/opt/agent/bin/codex", "exec"])
            self.assertEqual(spec["writable"], ["/w", "/o", str(private)])
            self.assertEqual(spec["parent"], os.getpid())
            self.assertTrue(private.is_dir())
            self.assertEqual(set(spec["env"]), {"PATH", "HOME", "TMPDIR", "LANG", "NO_COLOR", "GIT_TERMINAL_PROMPT",
                                                "PYTHONUNBUFFERED", "CODEX_HOME"})
            self.assertEqual(spec["env"]["PATH"], "/opt/agent/bin:/usr/bin:/bin")
            self.assertEqual(spec["env"]["HOME"], str(private))
        win = agent_sandbox.agent_env(platform="windows", private=r"C:\r\p", path_dirs=[r"C:\a"], extra={})
        self.assertEqual(win["LOCALAPPDATA"], r"C:\r\p")
        self.assertTrue(win["PATH"].startswith(r"C:\a;"))

    def test_the_launcher_refuses_to_run_without_a_sandbox(self) -> None:
        if NATIVE:
            self.skipTest("this system has a sandbox")
        with tempfile.TemporaryDirectory() as td:
            marker = Path(td) / "ran.txt"
            argv = agent_sandbox.launcher_argv(
                argv=[sys.executable, "-c", f"open({str(marker)!r}, 'w').write('ran')"], cwd=td, env={},
                readable=[], writable=[td], private=str(Path(td) / "p"))
            res = subprocess.run(argv, capture_output=True, text=True, timeout=60)
            self.assertEqual(res.returncode, agent_sandbox.EXIT_SANDBOX_FAILED)
            self.assertIn("nothing ran", res.stderr)
            self.assertFalse(marker.exists())

    def test_a_node_package_brings_its_package_and_node(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            prefix = Path(td).resolve() / "v24"
            pkg_bin = prefix / "lib" / "node_modules" / "@openai" / "codex" / "bin"
            pkg_bin.mkdir(parents=True)
            (pkg_bin / "codex.js").write_text("#!/usr/bin/env node\n", encoding="utf-8")
            (prefix / "bin").mkdir()
            (prefix / "bin" / "node").write_bytes(b"\x7fELF")
            link = prefix / "bin" / "codex"
            try:
                link.symlink_to(pkg_bin / "codex.js")
            except OSError:
                self.skipTest("symbolic links need extra rights here")
            argv, folders = agent_sandbox.program_folders(link, "macos")
            self.assertEqual(argv, [str(link)])
            self.assertEqual(folders, [str(prefix)])  # the bin folder, the package and node, merged

    def test_an_npm_command_shim_becomes_the_node_command_it_runs(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            npm = Path(td).resolve() / "npm"
            (npm / "node_modules" / "@openai" / "codex" / "bin").mkdir(parents=True)
            (npm / "node_modules" / "@openai" / "codex" / "bin" / "codex.js").write_text("", encoding="utf-8")
            (npm / "node.exe").write_bytes(b"MZ")
            shim = npm / "codex.cmd"
            shim.write_text('@ECHO off\r\nSET "_prog=%dp0%\\node.exe"\r\n'
                            '"%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n', encoding="utf-8")
            argv, folders = agent_sandbox.program_folders(shim, "windows")
            self.assertEqual(argv, [str(npm / "node.exe"),
                                    str(npm / "node_modules" / "@openai" / "codex" / "bin" / "codex.js")])
            self.assertEqual(folders, [str(npm)])
            evil = npm / "evil.cmd"
            evil.write_text('"%_prog%"  "%dp0%\\..\\..\\elsewhere\\x.js" %*\r\n', encoding="utf-8")
            with self.assertRaises(agent_sandbox.AgentSandboxError):
                agent_sandbox.program_folders(evil, "windows")
            other = npm / "tool.bat"
            other.write_text("@echo hello\r\n", encoding="utf-8")
            with self.assertRaises(agent_sandbox.AgentSandboxError):
                agent_sandbox.program_folders(other, "windows")
            with self.assertRaises(agent_sandbox.AgentSandboxError):
                agent_sandbox.program_folders(npm / "script.ps1", "windows")

    def test_the_unsandboxed_test_mode_stays_refused_where_the_agent_sandbox_passes(self) -> None:
        """Regression: off Linux, the controller's unsandboxed mode was once refused only because no agent sandbox
        existed. It must stay refused where one exists and passes its check, since that mode would not use it."""
        from backend.platform_support import PlatformFeatureUnavailable, sandbox
        from integration.external_agent_controller import ExternalAgentController

        fake = mock.Mock(NAME="seatbelt")
        for value in ("darwin", "win32"):
            with mock.patch.object(sys, "platform", value), \
                    mock.patch.object(sandbox, "_native_module", return_value=fake), \
                    mock.patch.dict(agent_sandbox._checked, {"ok": True}):
                if value == "darwin":
                    self.assertEqual(sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS), "seatbelt")
                else:  # refused there whatever the check says (sandbox.AGENTS_UNSUPPORTED)
                    with self.assertRaises(PlatformFeatureUnavailable):
                        sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
                with self.assertRaises(PlatformFeatureUnavailable):
                    ExternalAgentController(store=mock.Mock(), adapters={}, require_bwrap_isolation=False)

    def test_linux_keeps_bubblewrap_and_its_fixed_paths(self) -> None:
        from backend.platform_support import LINUX, host_platform
        from integration.external_agent_controller import agent_paths_are_virtual, build_isolated_agent_argv

        if host_platform() != LINUX or not shutil.which("bwrap"):
            self.skipTest("needs Linux with bubblewrap")
        self.assertTrue(agent_paths_are_virtual())
        argv = build_isolated_agent_argv(inner_argv=["/usr/bin/true"], agent_kind="codex", staging_dir=Path("/tmp/s"),
                                         output_dir=Path("/tmp/o"), isolated_agent_home=Path("/tmp/h"),
                                         binary_path=Path("/usr/bin/true"))
        self.assertTrue(argv[0].endswith("bwrap"))
        self.assertIn("/workspace", argv)


if __name__ == "__main__":
    unittest.main()
