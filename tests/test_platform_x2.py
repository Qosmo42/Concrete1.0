"""Step X2 (native portable core): Windows and macOS code paths, tested on Linux.

Everything here is SIMULATED: `sys.platform` is changed inside a test and the Windows or macOS system calls are replaced
by fakes, so these tests show that Deciplain's own logic around those calls is right (what is stored where, what is
refused, what text reaches a dialog). They are not evidence that the real Windows or macOS calls work: that needs the
Windows device test (`tools/windows_device_test/`) and, for macOS, a Mac or a CI run.
The pure parts (the access-list reader, item naming, the wake-up token check, link refusal) run for real.
"""
import os
import socket
import tempfile
import threading
import types
import unittest
from pathlib import Path
from unittest import mock

import sys

from backend import platform_support as ps
from backend.kde_keyring import KeyringUnavailableError
from backend.platform_support import _win32, desktop, file_security, local_ipc, locks, paths, processes, secrets

USER = "S-1-5-21-1111111111-2222222222-3333333333-1001"
OTHER = "S-1-5-21-1111111111-2222222222-3333333333-1002"


def as_windows():
    return mock.patch.object(sys, "platform", "win32")


def as_macos():
    return mock.patch.object(sys, "platform", "darwin")


class FakeCredentialManager:
    """In-memory stand-in for the four Credential Manager calls (CredWrite/Read/Enumerate/Delete)."""

    def __init__(self):
        self.items = {}

    def cred_write(self, target, blob, *, comment, user_name):
        assert isinstance(blob, bytes) and len(blob) <= _win32.CRED_MAX_BLOB
        self.items[target] = (comment, user_name, bytes(blob))

    def cred_read(self, target):
        if target not in self.items:
            return None
        c, u, b = self.items[target]
        return (target, c, u, b)

    def cred_list(self, prefix):
        return [(t, c, u) for t, (c, u, _b) in self.items.items() if t.startswith(prefix)]

    def cred_delete(self, target):
        return self.items.pop(target, None) is not None


class FakeKeychain:
    def __init__(self):
        self.items = {}

    def put(self, service, account, secret, *, label, comment):
        self.items[(service, account)] = (label, comment, bytes(secret))

    def get(self, service, account):
        it = self.items.get((service, account))
        return None if it is None else it[2]

    def list(self, service):
        return [(a, l, c) for (s, a), (l, c, _b) in self.items.items() if s == service]

    def delete(self, service, account):
        return self.items.pop((service, account), None) is not None


class NativeKeyringContractTests(unittest.TestCase):
    """The Windows and macOS keyrings keep the Linux keyring's contract (SIMULATED native store)."""

    def stores(self):
        win_native, mac_native = FakeCredentialManager(), FakeKeychain()
        return [(secrets.WindowsCredentialManagerKeyring(win_native), win_native),
                (secrets.MacKeychainKeyring(mac_native), mac_native)]

    def test_provider_keys_are_bound_to_state_folder_and_provider_address(self):
        for kr, native in self.stores():
            root_a, root_b = Path("/state/a"), Path("/state/b")
            kr.store_provider_credential(state_root=root_a, provider="openrouter",
                                         endpoint_origin="https://openrouter.ai", secret_value="sk-test-aaaa")
            self.assertEqual(kr.load_provider_credential(state_root=root_a, provider="openrouter",
                                                         endpoint_origin="https://openrouter.ai"), "sk-test-aaaa")
            # another address, another state folder, or the address-less legacy entry: never the same key
            self.assertIsNone(kr.load_provider_credential(state_root=root_a, provider="openrouter",
                                                          endpoint_origin="https://evil.example"))
            self.assertIsNone(kr.load_provider_credential(state_root=root_b, provider="openrouter",
                                                          endpoint_origin="https://openrouter.ai"))
            self.assertIsNone(kr.load_provider_credential(state_root=root_a, provider="openrouter"))
            kr.store_provider_credential(state_root=root_a, provider="floodgate", secret_value="fg-legacy")
            self.assertEqual(kr.load_provider_credential(state_root=root_a, provider="floodgate"), "fg-legacy")
            # re-storing replaces; deleting removes only that item
            kr.store_provider_credential(state_root=root_a, provider="openrouter",
                                         endpoint_origin="https://openrouter.ai", secret_value="sk-test-bbbb")
            self.assertEqual(kr.load_provider_credential(state_root=root_a, provider="openrouter",
                                                         endpoint_origin="https://openrouter.ai"), "sk-test-bbbb")
            self.assertTrue(kr.delete_provider_credential(state_root=root_a, provider="openrouter",
                                                          endpoint_origin="https://openrouter.ai"))
            self.assertFalse(kr.delete_provider_credential(state_root=root_a, provider="openrouter",
                                                           endpoint_origin="https://openrouter.ai"))
            self.assertEqual(kr.load_provider_credential(state_root=root_a, provider="floodgate"), "fg-legacy")

    def test_secrets_appear_only_in_the_secret_field(self):
        for kr, native in self.stores():
            kr.store_provider_credential(state_root=Path("/s"), provider="p1", endpoint_origin="https://x.example",
                                         secret_value="sk-test-SECRET-123")
            seed = bytes(range(32))
            kr.store_device_private_key(state_root=Path("/s"), device_id="dev-1", device_label="Laptop",
                                        private_key_bytes=seed, created_at_epoch=1797638400)
            for key, value in native.items.items():
                names = " ".join(map(str, key if isinstance(key, tuple) else (key,)))
                labels = " ".join(str(v) for v in value if not isinstance(v, bytes))
                self.assertNotIn("SECRET", names + labels)
                self.assertNotIn("x.example", names + labels, "the provider address is hashed into the name")

    def test_device_keys_round_trip_and_list_without_secrets(self):
        for kr, _native in self.stores():
            root = Path("/state")
            seed = os.urandom(32)
            kr.store_device_private_key(state_root=root, device_id="dev-abc", device_label="Work laptop",
                                        private_key_bytes=seed, created_at_epoch=1797638400.7)
            self.assertEqual(kr.load_device_private_key(state_root=root, device_id="dev-abc"), seed)
            entries = kr.list_device_entries(state_root=root)
            self.assertEqual([(e.device_id, int(e.created_at_epoch)) for e in entries], [("dev-abc", 1797638400)])
            self.assertIn("Luna/Sol Trusted Device", entries[0].label)
            self.assertEqual(kr.list_device_entries(state_root=Path("/other")), [])
            self.assertTrue(kr.delete_device_private_key(state_root=root, device_id="dev-abc"))
            self.assertIsNone(kr.load_device_private_key(state_root=root, device_id="dev-abc"))
            with self.assertRaises(ValueError):
                kr.store_device_private_key(state_root=root, device_id="d", device_label="x", private_key_bytes=b"short")
            with self.assertRaises(ValueError):
                kr.store_provider_credential(state_root=root, provider="p", secret_value="  ")

    def test_native_failures_fail_closed(self):
        broken = mock.Mock()
        broken.cred_read.side_effect = OSError(5, "Access is denied")
        broken.cred_write.side_effect = OSError(1312, "A specified logon session does not exist")
        kr = secrets.WindowsCredentialManagerKeyring(broken)
        with self.assertRaisesRegex(KeyringUnavailableError, "KEYRING_LOAD_FAILED: Windows Credential Manager"):
            kr.load_provider_credential(state_root=Path("/s"), provider="p")
        with self.assertRaisesRegex(KeyringUnavailableError, "KEYRING_STORE_FAILED"):
            kr.store_provider_credential(state_root=Path("/s"), provider="p", secret_value="sk-test-x")
        corrupt = FakeKeychain()
        mk = secrets.MacKeychainKeyring(corrupt)
        service, account = secrets.item_address({"schema": "trusted-device-v2",
                                                 "state_root_sha256": __import__("backend.trusted_device_store",
                                                                                 fromlist=["x"]).state_root_sha256(Path("/s")),
                                                 "device_id": "d1", "app": "luna-sol-orchestrator"})
        corrupt.items[(service, account)] = ("l", "c", b"!!not-base64!!")
        with self.assertRaises(KeyringUnavailableError):
            mk.load_device_private_key(state_root=Path("/s"), device_id="d1")

    def test_item_names_are_stable_and_distinct(self):
        base = {"app": "luna-sol-orchestrator", "schema": "provider-credential-v1", "state_root_sha256": "ab" * 32,
                "provider": "custom"}
        a = secrets.item_address(dict(base, endpoint_origin="https://a.example"))
        b = secrets.item_address(dict(base, endpoint_origin="https://b.example"))
        self.assertEqual(a, secrets.item_address(dict(base, endpoint_origin="https://a.example")))
        self.assertNotEqual(a, b)
        self.assertEqual(a[0], f"luna-sol-orchestrator/provider-credential-v1/{'ab' * 32}")
        dev = secrets.item_address({"schema": "trusted-device-v2", "state_root_sha256": "cd" * 32, "device_id": "a/b c"})
        self.assertTrue(dev[1].startswith("h-"), "unsafe characters in a device id are hashed, never put in a name")


class WindowsAccessListTests(unittest.TestCase):
    """The owner-only check reads real SDDL text (pure logic, runs for real)."""

    def test_owner_only_lists_pass(self):
        sddl = f"O:{USER}D:PAI(A;;FA;;;{USER})(A;;FA;;;SY)(A;;FA;;;BA)"
        self.assertIsNone(_win32.sddl_access_problem(sddl, USER))
        inherited = f"O:{USER}D:AI(A;ID;FA;;;{USER})(A;ID;FA;;;SY)(A;ID;FA;;;BA)"
        self.assertIsNone(_win32.sddl_access_problem(inherited, USER))
        self.assertIsNone(_win32.sddl_access_problem(f"O:{USER}" + _win32.owner_only_sddl(USER, directory=True), USER))
        self.assertIsNone(_win32.sddl_access_problem(f"O:{USER}" + _win32.owner_only_sddl(USER, directory=False), USER))

    def test_anyone_else_is_reported(self):
        for extra, expect in (("(A;;FR;;;BU)", "BU:FR"), ("(A;;0x1200a9;;;AU)", "AU:0x1200a9"), ("(A;;FA;;;WD)", "WD:FA"),
                              (f"(A;;FA;;;{OTHER})", f"{OTHER}:FA")):
            sddl = f"O:{USER}D:P(A;;FA;;;{USER}){extra}"
            self.assertEqual(_win32.sddl_access_problem(sddl, USER), expect)
        self.assertIn("everyone", _win32.sddl_access_problem(f"O:{USER}D:NO_ACCESS_CONTROL", USER))
        self.assertIn("owner", _win32.sddl_access_problem(f"O:{OTHER}D:P(A;;FA;;;{USER})", USER))

    def test_aliases_are_compared_as_full_sids(self):
        """Windows writes the built-in Administrator account (RID 500, the user on GitHub's Windows runners) as 'LA'
        even when it is the current user. The alias must count as that user, and only when it really is that user."""
        sddl = "O:BAD:PAI(A;OICI;FA;;;LA)(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"
        is_user = {"LA": USER}.get
        self.assertIsNone(_win32.sddl_access_problem(sddl, USER, resolve=lambda t: is_user(t) or _win32.resolve_sddl_sid(t)))
        self.assertIsNone(_win32.sddl_access_problem("O:LAD:P(A;;FA;;;LA)", USER, resolve=lambda t: is_user(t) or t))
        someone_else = {"LA": OTHER}.get
        self.assertEqual(_win32.sddl_access_problem(sddl, USER, resolve=lambda t: someone_else(t) or _win32.resolve_sddl_sid(t)),
                         "LA:FA")
        self.assertIn("owner", _win32.sddl_access_problem("O:LAD:P(A;;FA;;;LA)", USER, resolve=lambda t: someone_else(t) or t))
        # An alias that cannot be resolved is never taken for the user.
        self.assertEqual(_win32.sddl_access_problem(f"O:{USER}D:P(A;;FA;;;{USER})(A;;FA;;;LA)", USER, resolve=lambda t: t),
                         "LA:FA")
        self.assertEqual(_win32.resolve_sddl_sid("SY"), _win32.SYSTEM_SID)
        self.assertEqual(_win32.resolve_sddl_sid(USER), USER)

    def test_entries_that_do_not_grant_access_here_are_ignored(self):
        sddl = f"O:{USER}D:P(A;;FA;;;{USER})(D;;FA;;;WD)(A;OICIIO;FA;;;CO)(A;;FA;;;OW)"
        self.assertIsNone(_win32.sddl_access_problem(sddl, USER))

    def test_windows_file_check_uses_the_real_access_list(self):
        with as_windows(), mock.patch.object(_win32, "get_sddl", return_value=f"O:{USER}D:P(A;;FA;;;{USER})(A;;FR;;;BU)"), \
                mock.patch.object(_win32, "current_user_sid", return_value=USER):
            self.assertEqual(file_security.owner_only_problem("C:/x/operator.key"), "BU:FR")
        with as_windows(), mock.patch.object(_win32, "set_owner_only") as setter, \
                tempfile.TemporaryDirectory() as d:
            file_security.ensure_private_dir(Path(d) / "state")
            setter.assert_called_once_with(str(Path(d) / "state"), directory=True)

    def test_user_numbers_are_stable(self):
        self.assertEqual(_win32.user_id_from_sid(USER), _win32.user_id_from_sid(USER))
        self.assertNotEqual(_win32.user_id_from_sid(USER), _win32.user_id_from_sid(OTHER))
        self.assertLess(_win32.user_id_from_sid(USER), 2 ** 31)


class WindowsLinkRefusalTests(unittest.TestCase):
    """open_nofollow's Windows path (SIMULATED platform, real files and links on this machine)."""

    def setUp(self):
        self._t = tempfile.TemporaryDirectory()
        self.d = Path(self._t.name)

    def tearDown(self):
        self._t.cleanup()

    def test_refuses_a_link_and_protects_a_new_file(self):
        (self.d / "real").write_text("x")
        (self.d / "link").symlink_to(self.d / "real")
        with as_windows(), mock.patch.object(file_security, "make_owner_only") as protect:
            with self.assertRaises(OSError):
                file_security.open_nofollow(self.d / "link", os.O_RDWR)
            fd = file_security.open_nofollow(self.d / "new.lock", os.O_RDWR | os.O_CREAT)
            os.close(fd)
            protect.assert_called_once_with(str(self.d / "new.lock"))
            fd = file_security.open_nofollow(self.d / "new.lock", os.O_RDWR)  # existing file: not re-protected
            os.close(fd)
            self.assertEqual(protect.call_count, 1)

    def test_detects_a_file_swapped_while_opening(self):
        (self.d / "f").write_text("x")
        real_lstat = os.lstat
        calls = {"n": 0}

        def swapping_lstat(p, *a, **k):
            calls["n"] += 1
            st = real_lstat(p, *a, **k)
            if calls["n"] == 2:  # the check after opening sees another file
                return os.stat_result((st.st_mode, st.st_ino + 1) + tuple(st)[2:])
            return st

        with as_windows(), mock.patch.object(file_security.os, "lstat", side_effect=swapping_lstat):
            with self.assertRaises(OSError):
                file_security.open_nofollow(self.d / "f", os.O_RDWR)


class WindowsProcessTests(unittest.TestCase):
    """SIMULATED Windows process calls: os.kill must never be used to probe (it would end the process)."""

    def test_liveness_never_uses_os_kill(self):
        with as_windows(), mock.patch.object(os, "kill", side_effect=AssertionError("os.kill used")), \
                mock.patch.object(_win32, "process_state", side_effect=lambda pid: {1234: "running", 99: "unknown"}.get(pid, "exited")):
            self.assertTrue(processes.pid_alive(1234))
            self.assertTrue(processes.pid_alive(99), "another user's process exists")
            self.assertFalse(processes.pid_alive(5678))
            from storage.db import is_pid_alive
            from integration.local_execution_service import _pid_is_alive

            self.assertTrue(is_pid_alive(1234))
            self.assertFalse(_pid_is_alive(5678))

    def test_same_user_compares_sids(self):
        with as_windows(), mock.patch.object(_win32, "process_state", return_value="running"), \
                mock.patch.object(_win32, "current_user_sid", return_value=USER):
            with mock.patch.object(_win32, "process_user_sid", return_value=USER):
                self.assertTrue(processes.pid_alive_same_user(4321))
            with mock.patch.object(_win32, "process_user_sid", return_value=OTHER):
                self.assertFalse(processes.pid_alive_same_user(4321))
            with mock.patch.object(_win32, "process_user_sid", return_value=None):
                self.assertFalse(processes.pid_alive_same_user(4321))

    def test_detached_stop_and_boot_time(self):
        with as_windows():
            self.assertEqual(processes.detached_popen_kwargs(),
                             {"creationflags": _win32.DETACHED_PROCESS | _win32.CREATE_NEW_PROCESS_GROUP})
            with mock.patch.object(_win32, "terminate_process", return_value=True) as term:
                processes.terminate_process(4321)
                term.assert_called_once_with(4321)
            with mock.patch.object(_win32, "terminate_process", return_value=False):
                with self.assertRaises(ProcessLookupError):
                    processes.terminate_process(4321)
            with mock.patch.object(processes.subprocess, "run") as run:
                processes.signal_process_group(4321, 15)
                self.assertEqual(run.call_args[0][0], ["taskkill", "/PID", "4321", "/T", "/F"])
            with mock.patch.object(_win32, "uptime_seconds", return_value=3600.4), \
                    mock.patch.object(processes.time, "time", return_value=1797640000.0):
                self.assertEqual(processes.boot_time_epoch(), 1797636400)
            self.assertIsNone(processes.unlock_code_signal())

    def test_stopping_the_server_ends_only_the_server(self):
        from backend import orchestrator_launcher as L

        with as_windows(), mock.patch.object(L, "verify_running_server_identity", return_value={"pid": 4321}), \
                mock.patch.object(L, "terminate_process") as term, mock.patch.object(L, "_is_pid_alive_same_uid", return_value=False):
            out = L.stop_verified_server(state_root=Path("/s"))
            term.assert_called_once_with(4321)
            self.assertTrue(out["workers_untouched"])


class WindowsLockTests(unittest.TestCase):
    def test_lock_conversion_releases_first_like_flock(self):
        calls = []
        with as_windows(), mock.patch.object(locks, "_windows_handle", side_effect=lambda fd: 1000 + fd), \
                mock.patch.object(_win32, "lock_handle", side_effect=lambda h, **k: calls.append(("lock", h, k["exclusive"]))), \
                mock.patch.object(_win32, "unlock_handle", side_effect=lambda h: calls.append(("unlock", h))):
            locks.lock_fd(7, exclusive=False, blocking=False)
            locks.lock_fd(7, exclusive=True, blocking=False)
            locks.unlock_fd(7)
        self.assertEqual(calls, [("lock", 1007, False), ("unlock", 1007), ("lock", 1007, True), ("unlock", 1007)])


class LocalIpcTests(unittest.TestCase):
    def test_pipe_names_follow_the_state_folder(self):
        a = local_ipc.pipe_name_for(Path("/state/a"))
        self.assertTrue(a.startswith("\\\\.\\pipe\\deciplain-") and a.endswith("-launcher"))
        self.assertNotEqual(a, local_ipc.pipe_name_for(Path("/state/b")))
        with as_windows():
            self.assertTrue(local_ipc.named_pipes_available())
            self.assertFalse(local_ipc.unix_sockets_available())
            with mock.patch.object(_win32, "current_user_sid", return_value=USER):
                self.assertEqual(local_ipc.current_user_id(), _win32.user_id_from_sid(USER))
        if hasattr(socket, "AF_UNIX"):  # simulating macOS needs Unix sockets on the host (absent on Windows)
            with as_macos():
                self.assertTrue(local_ipc.peer_credentials_available())

    def test_macos_peer_credentials_decoding(self):
        from backend.platform_support import _macos
        import struct

        raw = struct.pack("=IIhxx16I", 0, 501, 3, *([20] + [0] * 15))
        self.assertEqual(len(raw), _macos.XUCRED_SIZE)
        self.assertEqual(_macos.decode_xucred(raw), (501, 20))
        with self.assertRaises(ValueError):
            _macos.decode_xucred(struct.pack("=IIhxx16I", 7, 501, 0, *([0] * 16)))

    def _server(self):
        from backend.orchestrator_server import LauncherIpcServer

        rt = types.SimpleNamespace(state_root=Path("/state"), state_root_hash="h", server_instance_id="i",
                                   live_conversation_enabled=False, session_manager=mock.Mock())
        return LauncherIpcServer(rt, expected_uid=_win32.user_id_from_sid(USER))

    def test_pipe_server_checks_the_client_user(self):
        srv = self._server()

        class Conn:
            def __init__(self, peer):
                self._peer, self.sent = peer, []

            def peer(self):
                if isinstance(self._peer, Exception):
                    raise self._peer
                return self._peer

            def recv_message(self, timeout, max_bytes=65536):
                return b'{"op":"ping"}'

            def send_message(self, data):
                self.sent.append(data)

        ok = Conn((4321, _win32.user_id_from_sid(USER)))
        srv._handle_pipe_conn(ok)
        self.assertIn(b'"ok":true', ok.sent[0])
        other = Conn((4321, _win32.user_id_from_sid(OTHER)))
        srv._handle_pipe_conn(other)
        self.assertIn(b"PEER_UID_FORBIDDEN", other.sent[0])
        rejected = Conn(local_ipc.PipePeerRejected("PEER_USER_FORBIDDEN"))
        srv._handle_pipe_conn(rejected)
        self.assertIn(b"PEERCRED_UNAVAILABLE", rejected.sent[0])

    def test_windows_client_uses_the_pipe(self):
        from backend import orchestrator_server as S

        with as_windows(), mock.patch.object(S, "pipe_request", return_value={"ok": True}) as req:
            self.assertEqual(S.send_launcher_ipc_request(Path("/state/launcher.sock"), {"op": "ping"}), {"ok": True})
            self.assertEqual(req.call_args[0][0], local_ipc.pipe_name_for(Path("/state")))

    def test_wakeup_channel_requires_its_token(self):
        ch = local_ipc.WakeupChannel()
        try:
            self.assertEqual(ch.sock.getsockname()[0], "127.0.0.1")
            self.assertTrue(local_ipc.send_udp_wakeup(ch.pointer_text(), {"reason": "operator_paused"}))
            forged = ch.pointer_text().rsplit(":", 1)[0] + ":" + "0" * 32
            self.assertTrue(local_ipc.send_udp_wakeup(forged, {"reason": "forged"}))
            got = []
            ch.sock.settimeout(2.0)
            for _ in range(2):
                got.append(ch.accept_packet(ch.sock.recv(1024)))
            reasons = [g.get("reason") for g in got if g]
            self.assertEqual(reasons, ["operator_paused"])
        finally:
            ch.close()
        self.assertFalse(local_ipc.send_udp_wakeup("udp:10.0.0.5:9999:abc", {}), "loopback only")

    def test_worker_wakes_without_unix_sockets(self):
        from integration import local_execution_service as L

        with tempfile.TemporaryDirectory() as d:
            svc = L.LocalExecutionService.__new__(L.LocalExecutionService)
            svc._wake_pipe_r = svc._wake_pipe_w = svc._wake_sock = svc._wake_sock_path = None
            svc.config = types.SimpleNamespace(state_dir=Path(d))
            svc._shutdown_event = threading.Event()
            svc._wait_calls = 0
            with mock.patch.object(L, "unix_sockets_available", return_value=False):
                svc._setup_wakeup_channels()
                try:
                    self.assertTrue((Path(d) / "service.wake.path").read_text().startswith("udp:127.0.0.1:"))
                    svc.notify_wakeup()
                    self.assertEqual(svc._wait_event_driven(timeout_seconds=2.0), ["internal_signal"])
                    self.assertTrue(L.notify_local_service_wakeup(d, reason="operator_resumed"))
                    self.assertEqual(svc._wait_event_driven(timeout_seconds=2.0), ["operator_resumed"])
                    self.assertEqual(svc._wait_event_driven(timeout_seconds=0.05), ["deadline"])
                finally:
                    svc._teardown_wakeup_channels()
            self.assertFalse((Path(d) / "service.wake.path").exists())


class DesktopTests(unittest.TestCase):
    INJECT = "Proj'); Remove-Item -Recurse C:\\ #\" & do shell script \"rm -rf ~\""

    def test_windows_browsers_in_standard_folders_chrome_first(self):
        env = {"PROGRAMFILES": "C:\\Program Files", "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
               "LOCALAPPDATA": "C:\\Users\\me\\AppData\\Local"}
        with as_windows():
            cands = desktop.browser_candidates("chromium", environ=env)
            self.assertIn("chrome.exe", cands[0])
            self.assertTrue(any(c.endswith("msedge.exe") for c in cands))
            edge = [c for c in cands if c.endswith("msedge.exe")][0]
            self.assertEqual(desktop.find_browser("chromium", environ=env, exists=lambda p: p == edge), edge)
            from backend import orchestrator_launcher as L

            with mock.patch.object(L.platform_desktop, "find_browser", return_value=edge), \
                    mock.patch.object(_win32, "set_owner_only"):
                cmd = L.build_chrome_launch_command(state_root=Path(tempfile.mkdtemp()), url="http://127.0.0.1:8000")
            self.assertEqual(cmd[0], edge)
            self.assertFalse(any(a.startswith("--class=") for a in cmd), "--class is a Linux window-manager hint")
        with as_macos():
            self.assertIn(str(Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")),
                          desktop.browser_candidates("chromium", home=Path("/Users/me")))

    def test_dialog_and_notification_text_is_data_not_script(self):
        with as_windows(), mock.patch.object(desktop.shutil, "which", return_value="C:\\ps\\powershell.exe"):
            for argv, env in desktop.folder_picker_commands(self.INJECT, "C:\\Users\\me"):
                self.assertFalse(any(self.INJECT in a for a in argv))
                self.assertEqual(env["DECIPLAIN_PICKER_TITLE"], self.INJECT)
            argv, env = desktop.notification_command(self.INJECT, "body")
            self.assertFalse(any(self.INJECT in a for a in argv))
            self.assertEqual(env["DECIPLAIN_NOTIFY_TITLE"], self.INJECT)
        with as_macos():
            (argv, env), = desktop.folder_picker_commands(self.INJECT, "/Users/me")
            scripts = [argv[i + 1] for i, a in enumerate(argv) if a == "-e"]
            self.assertFalse(any(self.INJECT in s for s in scripts))
            self.assertEqual(argv[-2:], [self.INJECT, "/Users/me"])
            argv, _ = desktop.notification_command(self.INJECT, "body")
            self.assertEqual(argv[-2:], [self.INJECT, "body"])

    def test_folder_dialog_outcomes(self):
        with tempfile.TemporaryDirectory() as d:
            def runner_with(results):
                it = iter(results)

                def run(argv, **kw):
                    rc, out, err = next(it)
                    return types.SimpleNamespace(returncode=rc, stdout=out, stderr=err)
                return run

            with as_windows(), mock.patch.object(desktop.shutil, "which", return_value="C:\\ps\\powershell.exe"):
                self.assertEqual(desktop.pick_folder(title="t", start_dir=d, runner=runner_with([(0, d + "\n", "")])), d)
                self.assertIsNone(desktop.pick_folder(title="t", start_dir=d, runner=runner_with([(0, "", "")])))
                # no tkinter: falls back to the Windows Forms dialog
                self.assertEqual(desktop.pick_folder(title="t", start_dir=d, runner=runner_with(
                    [(1, "", "ModuleNotFoundError: No module named 'tkinter'"), (0, d, "")])), d)
                with self.assertRaisesRegex(RuntimeError, "NATIVE_FOLDER_PICKER_UNAVAILABLE"):
                    desktop.pick_folder(title="t", start_dir=d, runner=runner_with(
                        [(1, "", "No module named 'tkinter'"), (1, "", "boom")]))
            with as_macos():
                self.assertEqual(desktop.pick_folder(title="t", start_dir=d, runner=runner_with([(0, d + "/\n", "")])), d)
                self.assertIsNone(desktop.pick_folder(title="t", start_dir=d, runner=runner_with([(1, "", "User canceled. (-128)")])))

    def test_api_folder_route_uses_the_system_dialog_off_linux(self):
        from backend import orchestrator_api as A

        with as_windows(), mock.patch.object(A.platform_desktop, "pick_folder", return_value="C:\\work\\proj") as pick:
            self.assertEqual(A._invoke_kde_kdialog_folder_picker(), "C:\\work\\proj")
            self.assertIn("Read-Only", pick.call_args.kwargs["title"])

    def test_notifications_use_the_system_off_linux(self):
        from integration.desktop_notifications import DesktopNotificationDispatcher

        with as_windows(), mock.patch.object(desktop, "notify", return_value=True) as n:
            self.assertTrue(DesktopNotificationDispatcher()._send_via_notify_send("normal", "Deciplain: Input needed", "b"))
            n.assert_called_once_with("Deciplain: Input needed", "b")


class StateFolderTests(unittest.TestCase):
    def test_native_state_folders(self):
        # Absolute paths in the host's own form (a drive letter on a real Windows host).
        root = "C:/" if os.name == "nt" else "/c/"
        home, local = Path(root + "Users/me"), root + "Users/me/AppData/Local"
        with as_windows():
            self.assertEqual(paths.native_state_root({"LOCALAPPDATA": local}, home), Path(local) / "Deciplain" / "state")
            self.assertEqual(paths.native_state_root({}, home), home / "AppData" / "Local" / "Deciplain" / "state")
            from integration.runtime_config import default_state_root

            self.assertEqual(default_state_root({"LOCALAPPDATA": root + "L"}, home), Path(root + "L") / "Deciplain" / "state")
        with as_macos():
            self.assertEqual(paths.native_state_root({}, Path("/Users/me")),
                             Path("/Users/me/Library/Application Support/Deciplain/state"))
        if ps.host_platform() == ps.LINUX:
            self.assertIsNone(paths.native_state_root({}, Path("/home/me")))  # Linux keeps its own rule

    def test_launcher_and_diagnostics_use_the_same_state_folder(self):
        """The launcher and server default (project_store) and diagnostics (runtime_config) name one folder. On
        Windows and macOS that is the native folder; before this check the launcher used ~/.local/state/deciplain
        there (found by the installer round trip on a real Windows runner)."""
        from integration import project_store
        from integration.runtime_config import default_state_root

        root = "C:/" if os.name == "nt" else "/c/"
        local = root + "Users/me/AppData/Local"
        with as_windows(), mock.patch.dict(os.environ, {"LOCALAPPDATA": local}), \
                mock.patch.object(Path, "home", return_value=Path(root + "Users/me")):
            got = project_store._default_orchestrator_state_root()
            self.assertEqual(got, (Path(local) / "Deciplain" / "state").resolve())
            self.assertEqual(got, default_state_root(os.environ, Path(root + "Users/me")))
        with as_macos(), mock.patch.object(Path, "home", return_value=Path("/Users/me")):
            self.assertEqual(project_store._default_orchestrator_state_root(),
                             Path("/Users/me/Library/Application Support/Deciplain/state").resolve())

    def test_doctor_names_the_native_keyring(self):
        from backend.doctor import _secret_service_status

        with as_windows():
            self.assertIn("Windows Credential Manager", _secret_service_status()["title"])
        with as_macos():
            self.assertIn("macOS Keychain", _secret_service_status()["title"])


class SandboxStillRefusedTests(unittest.TestCase):
    def test_x2_adds_no_sandbox(self):
        from backend.platform_support import capabilities, sandbox

        for plat in (as_windows, as_macos):
            with plat():
                with mock.patch.object(sandbox, "_native_module", return_value=None):  # a system without one
                    for purpose in (sandbox.CANDIDATE_CODE, sandbox.EXTERNAL_AGENTS):
                        with self.assertRaises(ps.PlatformFeatureUnavailable):
                            sandbox.isolation_backend(purpose)
                # Coding agents stay refused where a native sandbox exists but the agent sandbox's own isolation check
                # does not pass. (On a real Mac or Windows machine the real check would pass, so it is made to fail.)
                from backend.platform_support import agent_sandbox

                with mock.patch.object(sandbox, "_native_module", return_value=object()), \
                        mock.patch.dict(agent_sandbox._checked, {"ok": False}), \
                        mock.patch.object(agent_sandbox, "agent_isolation_problems",
                                          return_value=["it can read the user's files"]):
                    with self.assertRaises(ps.PlatformFeatureUnavailable):
                        sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
                feats = {f["feature"]: f for f in capabilities.capabilities()}
                # X5 adds the Windows and macOS sandboxes for model-written code; they still refuse to run where
                # the system itself is only simulated (here); coding agents (X6) also need their own isolation check to pass.
                self.assertTrue(feats["sandbox_candidate_code"]["implemented"])
                # X6: macOS behind its isolation check; Windows refused (Codex and Claude Code cannot run in an
                # AppContainer), whatever its check says
                self.assertEqual(feats["sandbox_external_agents"]["implemented"], ps.host_platform() == ps.MACOS)
                if ps.host_platform() == ps.WINDOWS:
                    with mock.patch.object(sandbox, "_native_module", return_value=object()), \
                            mock.patch.dict(agent_sandbox._checked, {"ok": True}):
                        with self.assertRaisesRegex(ps.PlatformFeatureUnavailable, "NUL"):
                            sandbox.isolation_backend(sandbox.EXTERNAL_AGENTS)
                self.assertEqual(feats["credential_store"]["evidence"], ["simulated"])


if __name__ == "__main__":
    unittest.main()
