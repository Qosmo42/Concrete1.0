"""The platform layer (cross-platform Step X1): one place for everything that depends on the operating system.

Two kinds of tests, kept apart on purpose:

- `RealLinuxTests` run the real mechanisms on this Linux machine and check that they behave as before Step X1.
- `SimulatedOtherSystemsTests` only pretend to be Windows or macOS (by changing `sys.platform` inside the test). They
  prove that Deciplain refuses what it cannot yet do safely there; they prove nothing about real Windows or macOS
  behaviour, and they are never evidence of support.

`LayerBoundaryTests` keep the operating-system calls inside the layer.
"""
import os
import re
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from backend import platform_support as ps
from backend.platform_support import capabilities, desktop, file_security, local_ipc, locks, processes, sandbox, secrets
from backend.kde_keyring import FreedesktopSecretServiceKeyring, KeyringUnavailableError

ROOT = Path(__file__).resolve().parents[1]
ON_LINUX = sys.platform.startswith("linux")


@unittest.skipUnless(ON_LINUX, "real Linux mechanisms")
class RealLinuxTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_platform_is_linux_and_fully_implemented(self):
        self.assertEqual(ps.host_platform(), ps.LINUX)
        info = capabilities.summary()
        self.assertTrue(info["supported"])
        for f in info["features"]:
            self.assertTrue(f["implemented"], f["feature"])
            self.assertIn("Debian 13", f["verified_on"])

    def test_exclusive_lock_blocks_a_second_holder_until_released(self):
        path = self.dir / "x.lock"
        a = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        b = os.open(path, os.O_RDWR)
        try:
            locks.lock_fd(a, exclusive=True, blocking=False)
            with self.assertRaises(BlockingIOError):
                locks.lock_fd(b, exclusive=True, blocking=False)
            with self.assertRaises(BlockingIOError):
                locks.lock_fd(b, exclusive=False, blocking=False)
            locks.unlock_fd(a)
            locks.lock_fd(b, exclusive=False, blocking=False)
            locks.lock_fd(a, exclusive=False, blocking=False)  # shared locks coexist
        finally:
            os.close(a)
            os.close(b)

    def test_detached_process_leads_its_own_group_and_the_group_can_be_stopped(self):
        self.assertEqual(processes.detached_popen_kwargs(), {"start_new_session": True})
        p = subprocess.Popen(["sleep", "30"], **processes.detached_popen_kwargs())
        try:
            self.assertEqual(os.getsid(p.pid), p.pid)
            self.assertTrue(processes.pid_alive_same_user(p.pid))
            processes.signal_process_group(p.pid, signal.SIGTERM)
            p.wait(timeout=5)
            self.assertFalse(processes.pid_alive_same_user(p.pid))
        finally:
            if p.poll() is None:
                p.kill()
        self.assertEqual(processes.kill_signal(), signal.SIGKILL)

    def test_liveness_rules(self):
        self.assertTrue(processes.pid_alive_same_user(os.getpid()))
        self.assertFalse(processes.pid_alive_same_user(1))
        self.assertFalse(processes.pid_alive_same_user(0))

    def test_boot_time_and_unlock_signal(self):
        bt = processes.boot_time_epoch()
        self.assertGreater(bt, 0)
        self.assertLess(bt, time.time())
        self.assertEqual(processes.unlock_code_signal(), signal.SIGUSR1)

    def test_owner_only_check(self):
        f = self.dir / "key"
        f.write_text("x")
        os.chmod(f, 0o600)
        self.assertIsNone(file_security.owner_only_problem(f))
        os.chmod(f, 0o644)
        self.assertEqual(file_security.owner_only_problem(f), "0o644")

    def test_operator_key_check_is_unchanged(self):
        from integration.live_project_auth import OperatorAuthenticationError, TrustedLocalOperatorBoundary

        b = TrustedLocalOperatorBoundary(key_path=self.dir / "operator.key")
        b.ensure_key_initialized()
        self.assertTrue(b.issue_proof(actor_id="local_owner", action="x", target_id="p"))
        os.chmod(self.dir / "operator.key", 0o640)
        with self.assertRaisesRegex(OperatorAuthenticationError,
                                    r"Insecure operator key permissions \(0o640\) on .*; must be owner-only 0600\."):
            b.issue_proof(actor_id="local_owner", action="x", target_id="p")

    def test_nofollow_refuses_a_symbolic_link(self):
        self.assertEqual(file_security.nofollow_flag(), os.O_NOFOLLOW)
        (self.dir / "real").write_text("x")
        (self.dir / "link").symlink_to(self.dir / "real")
        with self.assertRaises(OSError):
            os.open(self.dir / "link", os.O_RDONLY | file_security.nofollow_flag())

    def test_peer_credentials_identify_this_process(self):
        self.assertTrue(local_ipc.unix_sockets_available())
        self.assertTrue(local_ipc.peer_credentials_available())
        a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            self.assertEqual(local_ipc.peer_credentials(a), (os.getpid(), os.getuid(), os.getgid()))
        finally:
            a.close()
            b.close()

    def test_sandbox_and_keyring_backends(self):
        self.assertEqual(sandbox.isolation_backend(sandbox.CANDIDATE_CODE), "bubblewrap")
        self.assertEqual(sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS), "bubblewrap")
        self.assertTrue(sandbox.unisolated_test_runs_allowed())
        self.assertIs(type(secrets.default_keyring()), FreedesktopSecretServiceKeyring)

    def test_terminal_choice_is_unchanged(self):
        def which(names):
            return lambda n: f"/usr/bin/{n}" if n in names else None
        with mock.patch("backend.platform_support.desktop.shutil.which", which({"konsole", "x-terminal-emulator"})):
            self.assertEqual(desktop.terminal_argv(["a"], "T"), ["konsole", "--separate", "-p", "tabtitle=T", "-e", "a"])
        with mock.patch("backend.platform_support.desktop.shutil.which", which({"x-terminal-emulator"})):
            self.assertEqual(desktop.terminal_argv(["a"], "T"), ["x-terminal-emulator", "-e", "a"])
        with mock.patch("backend.platform_support.desktop.shutil.which", which(set())):
            self.assertIsNone(desktop.terminal_argv(["a"], "T"))


class SimulatedOtherSystemsTests(unittest.TestCase):
    """SIMULATED: `sys.platform` is changed inside each test. Shows refusals only; never evidence of support."""

    SYSTEMS = (("win32", ps.WINDOWS), ("darwin", ps.MACOS))

    def _as(self, value):
        return mock.patch.object(sys, "platform", value)

    def test_platform_detection(self):
        for value, expected in self.SYSTEMS + (("freebsd14", ps.OTHER),):
            with self._as(value):
                self.assertEqual(ps.host_platform(), expected)

    def test_model_written_code_is_refused_without_a_native_sandbox(self):
        from integration.candidate_isolation import IsolationUnavailable
        from integration.project_verifier import IsolatedProjectVerifier, _import_sandbox

        for value, _ in self.SYSTEMS:
            # On a real Windows or Mac the host's own sandbox would be found; this test is about a system without one.
            with self._as(value), mock.patch.object(sandbox, "_native_module", return_value=None):
                with self.assertRaises(ps.PlatformFeatureUnavailable):
                    sandbox.isolation_backend(sandbox.CANDIDATE_CODE)
                with self.assertRaisesRegex(IsolationUnavailable, "PLATFORM_FEATURE_UNAVAILABLE"):
                    _import_sandbox()
                with self.assertRaises(IsolationUnavailable):
                    IsolatedProjectVerifier().require_isolation()

    def test_coding_agents_are_refused_without_a_native_sandbox(self):
        from integration.external_agent_controller import ExternalAgentController, build_bwrap_isolated_argv

        for value, _ in self.SYSTEMS:
            with self._as(value):
                with mock.patch("integration.external_agent_controller.shutil.which") as which:
                    with self.assertRaises(ps.PlatformFeatureUnavailable):
                        build_bwrap_isolated_argv(inner_argv=["codex"], agent_kind="codex", staging_dir=Path("/w"),
                                                  output_dir=Path("/o"), isolated_agent_home=Path("/h"),
                                                  binary_path=Path("/usr/bin/codex"))
                    which.assert_not_called()  # refused before looking for any sandbox tool
                self.assertFalse(sandbox.unisolated_test_runs_allowed())
                with self.assertRaises(ps.PlatformFeatureUnavailable):  # the test-only "no isolation" mode is Linux-only
                    ExternalAgentController(store=mock.Mock(), adapters={}, require_bwrap_isolation=False)

    def test_keyring_uses_the_native_store_or_reports_unavailable(self):
        # Step X2: Windows and macOS get their own stores (exercised with fakes in tests/test_platform_x2.py); a system
        # without one still reports the keyring unavailable and reads or writes nothing.
        with self._as("win32"):
            self.assertIs(type(secrets.default_keyring()), secrets.WindowsCredentialManagerKeyring)
        with self._as("darwin"):
            self.assertIs(type(secrets.default_keyring()), secrets.MacKeychainKeyring)
        with self._as("freebsd14"):
            kr = secrets.default_keyring()
            with self.assertRaisesRegex(KeyringUnavailableError, "KEYRING_BACKEND_NOT_IMPLEMENTED"):
                kr.load_provider_credential(state_root=Path("/s"), provider="p")
            with self.assertRaisesRegex(KeyringUnavailableError, "KEYRING_BACKEND_NOT_IMPLEMENTED"):
                kr.store_provider_credential(state_root=Path("/s"), provider="p", secret_value="sk-test-not-a-real-key")

    def test_windows_never_trusts_a_secret_on_a_weaker_check(self):
        from integration.live_project_auth import OperatorAuthenticationError, TrustedLocalOperatorBoundary

        with tempfile.TemporaryDirectory() as d:
            b = TrustedLocalOperatorBoundary(key_path=Path(d) / "operator.key")
            b.ensure_key_initialized()
            with self._as("win32"):
                # Step X2: Windows reads the real access list. When that check cannot be made (here: no Windows),
                # the key is refused, never trusted on a weaker check.
                if os.name == "nt":
                    # A real Windows host makes the real check: the key was created owner-only, so it is trusted
                    # only because that access-list check passes. (Broad access being refused is checked by the
                    # Windows security gates in tools/windows_device_test.)
                    self.assertIsNone(file_security.owner_only_problem(Path(d) / "operator.key"))
                    self.assertTrue(b.issue_proof(actor_id="local_owner", action="x", target_id="p"))
                else:
                    with self.assertRaisesRegex(OperatorAuthenticationError, "cannot be checked here|must be owner-only"):
                        b.issue_proof(actor_id="local_owner", action="x", target_id="p")
                with self.assertRaises(ps.PlatformFeatureUnavailable):
                    file_security.nofollow_flag()  # POSIX-only flag; Windows callers use open_nofollow()
                self.assertIsNone(processes.unlock_code_signal())
                self.assertFalse(local_ipc.unix_sockets_available())
                self.assertFalse(local_ipc.peer_credentials_available())

    def test_capabilities_and_doctor_never_claim_support(self):
        from backend.doctor import _platform_status

        for value, name in self.SYSTEMS:
            with self._as(value):
                info = capabilities.summary()
                self.assertFalse(info["supported"])
                feats = {f["feature"]: f for f in info["features"]}
                self.assertTrue(feats["sandbox_candidate_code"]["implemented"])  # X5; evidence stays "simulated"
                # X6: macOS implemented but experimental; Windows refused (measured: Codex and Claude Code cannot
                # run in an AppContainer). No evidence beyond simulation in this list either way.
                agents = feats["sandbox_external_agents"]
                if name == ps.MACOS:
                    self.assertTrue(agents["implemented"])
                    self.assertIn("experimental", agents["mechanism"])
                else:
                    self.assertFalse(agents["implemented"])
                    self.assertIn("refused", agents["mechanism"])
                self.assertEqual(agents["evidence"], ["simulated"] if name == ps.MACOS else [])
                self.assertFalse(feats["sign_in_window"]["implemented"])
                self.assertTrue(all(f["verified_on"] == "" for f in info["features"]), "nothing is verified there")
                self.assertTrue(all("real-device" not in f["evidence"] and "ci" not in f["evidence"]
                                    for f in info["features"]), "no real-device or CI evidence yet")
                st = _platform_status()
                self.assertEqual(st["status"], "warning")
                self.assertIn("in development", st["title"])
                self.assertIn("never run without one", st["detail"])
            with self._as("win32"), self.assertRaises(ps.PlatformFeatureUnavailable):
                local_ipc.peer_credentials(mock.Mock())  # Windows identifies peers through the named pipe instead


class LayerBoundaryTests(unittest.TestCase):
    """Operating-system calls live in backend/platform_support/ only. Exceptions, each for a stated reason:
    integration/sign_in_runner.py runs as a standalone POSIX pty helper (`python -I`, cannot import the layer);
    integration/candidate_isolation.py and candidate_sandbox.py run inside, or are frozen copies of, the Linux sandbox."""

    PATTERNS = (r"fcntl\.flock\(", r"start_new_session\s*=\s*True", r"os\.killpg\(", r"socket\.SO_PEERCRED",
                r"os\.O_NOFOLLOW", r"FreedesktopSecretServiceKeyring\(\)", r"Path\(f?\"/proc/", r"open\(\"/proc/",
                r"os\.kill\(", r"os\.getuid\(", r"os\.geteuid\(", r"os\.O_CLOEXEC")
    ALLOWED = {"integration/sign_in_runner.py", "integration/candidate_isolation.py", "integration/candidate_sandbox.py"}

    def test_no_direct_operating_system_calls_outside_the_layer(self):
        found = []
        for top in ("backend", "integration", "runner", "storage", "client"):
            for path in sorted((ROOT / top).rglob("*.py")):
                rel = path.relative_to(ROOT).as_posix()
                if rel.startswith("backend/platform_support/") or rel in self.ALLOWED:
                    continue
                for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                    code = re.sub(r"`[^`]*`", "", line.split("#", 1)[0])  # backtick-quoted text is prose
                    if any(re.search(p, code) for p in self.PATTERNS) and not code.strip().startswith(('"', "'", "-", "f\"")):
                        found.append(f"{rel}:{n}: {line.strip()}")
        self.assertEqual(found, [], "move these behind backend/platform_support/")


if __name__ == "__main__":
    unittest.main()
