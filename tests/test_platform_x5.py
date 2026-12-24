"""Step X5: cross-platform defects found by the full suite on Windows and macOS, fixed at their root."""
from __future__ import annotations

import os
from pathlib import Path
import socket
import stat
import sys
import tempfile
import unittest
from unittest import mock

from backend.platform_support import host_platform, WINDOWS


@unittest.skipIf(os.name == "nt", "symlinks need extra rights on Windows")
class StateRootSpelledThroughALinkTests(unittest.TestCase):
    """macOS keeps temporary and some user folders behind /var -> /private/var; Fedora Silverblue links /home. A path
    spelled through such a link is still inside the state folder."""

    def setUp(self) -> None:
        self.td = tempfile.TemporaryDirectory()
        base = Path(self.td.name).resolve()
        (base / "real" / "state" / "projects").mkdir(parents=True)
        (base / "alias").symlink_to(base / "real")
        (base / "outside").mkdir()
        self.root = (base / "real" / "state").resolve()
        self.alias_root = base / "alias" / "state"
        self.base = base

    def tearDown(self) -> None:
        self.td.cleanup()

    def test_a_link_above_the_state_folder_is_not_an_escape(self) -> None:
        from backend.orchestrator_security import _path_has_escaping_symlink

        self.assertFalse(_path_has_escaping_symlink(self.alias_root / "projects" / "p.db", self.root))
        self.assertFalse(_path_has_escaping_symlink(self.root / "projects" / "p.db", self.root))

    def test_a_link_inside_the_state_folder_that_leads_out_is_still_refused(self) -> None:
        from backend.orchestrator_security import _path_has_escaping_symlink

        (self.root / "projects" / "evil").symlink_to(self.base / "outside")
        self.assertTrue(_path_has_escaping_symlink(self.alias_root / "projects" / "evil" / "p.db", self.root))
        self.assertTrue(_path_has_escaping_symlink(self.root / "projects" / "evil" / "p.db", self.root))
        (self.root / "projects" / "to_fs_root").symlink_to("/")
        self.assertTrue(_path_has_escaping_symlink(self.root / "projects" / "to_fs_root" / "etc" / "passwd", self.root))

    def test_a_link_back_into_the_state_folder_is_harmless(self) -> None:
        from backend.orchestrator_security import _path_has_escaping_symlink

        (self.root / "projects" / "loop").symlink_to(self.root)
        self.assertFalse(_path_has_escaping_symlink(self.root / "projects" / "loop" / "p.db", self.root))

    def test_the_registry_accepts_a_database_registered_through_the_link(self) -> None:
        from backend.orchestrator_security import ExplicitProjectRegistry

        reg = ExplicitProjectRegistry(self.alias_root)
        got = reg._validate_contained_path(self.alias_root / "projects" / "p.db", kind="db_path")
        self.assertEqual(got, self.root / "projects" / "p.db")
        (self.root / "projects" / "evil").symlink_to(self.base / "outside")
        with self.assertRaisesRegex(PermissionError, "SYMLINK_ESCAPE_FORBIDDEN"):
            reg._validate_contained_path(self.alias_root / "projects" / "evil" / "p.db", kind="db_path")


@unittest.skipIf(host_platform() == WINDOWS, "Windows uses named pipes")
class LocalSocketPathTests(unittest.TestCase):
    """A Unix socket path may be at most 107 bytes on Linux and 103 on macOS. A deeper state folder keeps its sockets
    in a private per-user folder that must be a real, owner-only directory of this user."""

    def setUp(self) -> None:
        # a short base, as /run/user/<uid> or macOS's per-user temporary folder would be
        self.td = tempfile.TemporaryDirectory(prefix="x5s_", dir="/tmp")
        self.tmp = Path(self.td.name).resolve()
        self.env = mock.patch.dict(os.environ, {"XDG_RUNTIME_DIR": ""})
        self.env.start()
        self.gettmp = mock.patch("tempfile.gettempdir", return_value=str(self.tmp))
        self.gettmp.start()

    def tearDown(self) -> None:
        self.gettmp.stop()
        self.env.stop()
        self.td.cleanup()

    def test_a_short_state_folder_keeps_its_socket(self) -> None:
        from backend.platform_support.local_ipc import private_socket_path

        self.assertEqual(private_socket_path(self.tmp / "s", "launcher.sock"), self.tmp / "s" / "launcher.sock")

    def test_a_deep_state_folder_uses_a_private_folder_that_server_and_client_agree_on(self) -> None:
        from backend.orchestrator_server import launcher_socket_path
        from backend.platform_support.local_ipc import socket_path_limit

        deep = self.tmp / ("d" * 120) / "state"
        client = launcher_socket_path(deep)  # clients never create the folder
        self.assertFalse(client.parent.exists())
        server = launcher_socket_path(deep, create=True)
        self.assertEqual(client, server)
        self.assertNotEqual(server.parent, deep)
        self.assertLessEqual(len(os.fsencode(str(server))), socket_path_limit())
        st = os.lstat(server.parent)
        self.assertTrue(stat.S_ISDIR(st.st_mode))
        self.assertEqual(st.st_mode & 0o077, 0)
        self.assertEqual(st.st_uid, os.getuid())
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.bind(str(server))  # the system accepts it

    def test_a_folder_someone_else_prepared_is_refused(self) -> None:
        from backend.platform_support.local_ipc import private_socket_path

        deep = self.tmp / ("d" * 120) / "state"
        folder = private_socket_path(deep, "x.sock", create=False).parent
        folder.mkdir(mode=0o777)
        os.chmod(folder, 0o777)
        with self.assertRaisesRegex(PermissionError, "SOCKET_DIR_INSECURE"):
            private_socket_path(deep, "x.sock")
        folder.rmdir()
        (self.tmp / "elsewhere").mkdir(mode=0o700)
        folder.symlink_to(self.tmp / "elsewhere")
        with self.assertRaisesRegex(PermissionError, "SOCKET_DIR_INSECURE"):
            private_socket_path(deep, "x.sock")

    def test_the_wakeup_socket_uses_the_same_rule(self) -> None:
        from integration.local_execution_service import _resolve_wake_socket_path

        deep = self.tmp / ("d" * 120) / "state"
        deep.mkdir(parents=True)
        p = _resolve_wake_socket_path(deep)
        self.assertEqual(p.name, "service.wake.sock")
        self.assertTrue(p.parent.name.startswith(f"deciplain-{os.getuid()}-"))
        self.assertEqual(os.lstat(p.parent).st_mode & 0o077, 0)


class SystemFoldersAreNeverProjectsTests(unittest.TestCase):
    """macOS keeps /etc, /var and /tmp under /private; Windows has drive roots, its system and program folders. None
    of them may be registered as a project, on any system."""

    def test_the_lists_cover_each_system(self) -> None:
        from backend import orchestrator_security as sec

        with mock.patch.object(sys, "platform", "darwin"):
            roots, fold = sec._forbidden_pick_roots()
            self.assertTrue(fold)
            for p in ("/private/etc", "/private/var", "/private/tmp", "/system", "/library", "/users", "/etc"):
                self.assertIn(p, roots)
        env = {"SystemRoot": r"C:\Windows", "ProgramFiles": r"C:\Program Files", "ProgramData": r"C:\ProgramData",
               "USERPROFILE": r"C:\Users\someone", "SystemDrive": "C:"}
        with mock.patch.object(sys, "platform", "win32"), mock.patch.dict(os.environ, env):
            roots, fold = sec._forbidden_pick_roots()
            self.assertTrue(fold)
            for p in (r"C:\Windows", r"C:\Program Files", r"C:\ProgramData", r"C:\Users"):
                import ntpath

                self.assertIn(ntpath.normcase(ntpath.normpath(p)), roots)
        with mock.patch.object(sys, "platform", "linux"):
            roots, fold = sec._forbidden_pick_roots()
            self.assertFalse(fold)
            self.assertIn("/etc", roots)

    @unittest.skipUnless(sys.platform == "darwin", "macOS only")
    def test_macos_system_folders_are_refused(self) -> None:
        from backend.orchestrator_security import validate_native_picked_folder

        with tempfile.TemporaryDirectory() as td:
            for p in ("/etc", "/var", "/tmp", "/private/etc", "/System", "/Library", "/Users", "/"):
                with self.subTest(p), self.assertRaisesRegex(PermissionError, "FORBIDDEN_SYSTEM_DIRECTORY"):
                    validate_native_picked_folder(p, state_root=Path(td) / "state")
            ok = Path(td) / "project"
            ok.mkdir()
            self.assertEqual(validate_native_picked_folder(ok, state_root=Path(td) / "state"), ok.resolve())

    @unittest.skipUnless(sys.platform == "win32", "Windows only")
    def test_windows_system_folders_are_refused(self) -> None:
        from backend.orchestrator_security import validate_native_picked_folder

        with tempfile.TemporaryDirectory() as td:
            drive = os.environ.get("SystemDrive", "C:") + "\\"
            for p in (drive, os.environ["SystemRoot"], os.environ["ProgramFiles"], os.environ["ProgramData"],
                      str(Path(os.environ["USERPROFILE"]).parent)):
                with self.subTest(p), self.assertRaisesRegex(PermissionError, "FORBIDDEN_SYSTEM_DIRECTORY"):
                    validate_native_picked_folder(p, state_root=Path(td) / "state")
            ok = Path(td) / "project"
            ok.mkdir()
            self.assertEqual(validate_native_picked_folder(ok, state_root=Path(td) / "state"), ok.resolve())


NATIVE = sys.platform in ("win32", "darwin")


@unittest.skipUnless(NATIVE, "runs only on a real Windows or macOS system (CI or a real computer)")
class NativeSandboxTests(unittest.TestCase):
    """The Windows (AppContainer + Job Object) and macOS (Seatbelt) sandboxes for model-written code."""

    def setUp(self) -> None:
        from backend.platform_support.sandbox import candidate_sandbox_module

        self.box = candidate_sandbox_module()
        self.td = tempfile.TemporaryDirectory(prefix="x5n_")
        self.repo = Path(self.td.name) / "repo"
        self.repo.mkdir()

    def tearDown(self) -> None:
        self.td.cleanup()

    def _run(self, code: str, timeout: float = 60):
        (self.repo / "main.py").write_text(code, encoding="utf-8")
        return self.box.run([(str(self.repo), "/work/repo", False)], ["python3", "/work/repo/main.py"], timeout,
                            chdir="/work/repo")

    def test_the_probe_finds_nothing_reachable(self) -> None:
        self.assertEqual(self.box.isolation_problems(self.repo), [])

    def test_the_verifier_accepts_the_sandbox_before_running_anything(self) -> None:
        from integration.project_verifier import IsolatedProjectVerifier

        IsolatedProjectVerifier().require_isolation()

    def test_ordinary_code_runs_and_its_output_comes_back(self) -> None:
        res = self._run("import json, os, sys\nprint(json.dumps({'cwd': os.getcwd(), 'ok': 1}))\n"
                        "sys.stderr.write('to stderr')\n")
        self.assertEqual(res["returncode"], 0, res["stderr"])
        self.assertIn('"ok": 1', res["stdout"])
        self.assertIn("to stderr", res["stderr"])

    def test_a_run_that_takes_too_long_is_ended(self) -> None:
        import time

        t0 = time.monotonic()
        res = self._run("import time\ntime.sleep(60)\n", timeout=3)
        self.assertTrue(res["timed_out"])
        self.assertIsNone(res["returncode"])
        self.assertLess(time.monotonic() - t0, 30)

    def test_nothing_the_run_started_outlives_it(self) -> None:
        import time

        marker = Path(self.td.name) / "alive.txt"  # outside the sandbox: only the parent can look
        res = self._run(
            "import subprocess, sys\n"
            "p = subprocess.Popen([sys.executable, '-c', 'import time, os\\nwhile True: time.sleep(0.2)'])\n"
            "print(p.pid, flush=True)\n")
        self.assertEqual(res["returncode"], 0, res["stderr"])
        child = int(res["stdout"].split()[0])
        time.sleep(1.5)
        from backend.platform_support.processes import pid_alive_same_user

        self.assertFalse(pid_alive_same_user(child), "a process started in the sandbox survived the run")
        self.assertFalse(marker.exists())

    def test_the_project_copy_is_read_only_and_the_temporary_folder_is_private(self) -> None:
        res = self._run(
            "import os, tempfile\n"
            "try:\n    open('written.txt', 'w').write('x'); print('repo-writable')\nexcept OSError: print('repo-ro')\n"
            "d = tempfile.mkdtemp(); open(os.path.join(d, 'a'), 'w').write('x'); print('tmp-ok')\n")
        self.assertEqual(res["returncode"], 0, res["stderr"])
        self.assertIn("repo-ro", res["stdout"])
        self.assertIn("tmp-ok", res["stdout"])
        self.assertFalse((self.repo / "written.txt").exists())


@unittest.skipUnless(sys.platform == "win32", "Windows only")
class WindowsSandboxDetailTests(unittest.TestCase):
    def test_each_run_gets_its_own_appcontainer_and_leaves_no_profile_behind(self) -> None:
        from backend.platform_support import sandbox_windows as sw

        seen = []
        real = sw._AppContainer

        class Recording(real):
            def __init__(self) -> None:
                super().__init__()
                seen.append(self.sid_string)

        with tempfile.TemporaryDirectory() as td, mock.patch.object(sw, "_AppContainer", Recording):
            for _ in range(2):
                res = sw.run([(td, "/work/repo", False)], ["python3", "-c", "print(1)"], 60, chdir="/work/repo")
                self.assertEqual(res["returncode"], 0, res["stderr"])
        self.assertEqual(len(set(seen)), 2)
        self.assertEqual(sw.remove_leftover_profiles(), 0)

    def test_the_job_limits_memory(self) -> None:
        from backend.platform_support import sandbox_windows as sw

        with tempfile.TemporaryDirectory() as td:
            res = sw.run([(td, "/work/repo", False)],
                         ["python3", "-c", "b = bytearray(3 * 1024 ** 3); print('allocated')"], 120, chdir="/work/repo")
        self.assertNotEqual(res["returncode"], 0)
        self.assertNotIn("allocated", res["stdout"])


@unittest.skipUnless(sys.platform == "darwin", "macOS only")
class MacSandboxDetailTests(unittest.TestCase):
    def test_the_profile_denies_by_default_and_names_no_user_folder(self) -> None:
        from backend.platform_support import sandbox_macos as sm

        prof = sm.profile(["/private/tmp/ro"], ["/private/tmp/rw"])
        self.assertIn("(deny default)", prof)
        self.assertNotIn("network", prof)
        self.assertNotIn(str(Path.home()), prof.replace(str(Path(sys.base_prefix).resolve()), ""))



class PromotionIsByteExactTests(unittest.TestCase):
    """What was verified is what lands in the project, byte for byte, and a rollback restores the original exactly.
    (Windows' text mode used to turn every \\n of a promoted file into \\r\\n; reading with newline translation
    made backups of files with \\r\\n endings inexact on every system.)"""

    def test_promotion_and_rollback_keep_the_exact_bytes(self):
        from integration.project_verifier import (IsolatedProjectVerifier, ProjectVerificationContract,
                                                  compute_extracted_file_hashes, rollback_promoted_files,
                                                  verify_workspace_matches_manifest)

        with tempfile.TemporaryDirectory() as td:
            ws, backups = Path(td) / "ws", Path(td) / "backups"
            (ws / "pkg").mkdir(parents=True)
            original = b"a = 1\r\nb = 2\r\n"
            (ws / "pkg" / "m.py").write_bytes(original)
            files = {"pkg/m.py": "x = 1\n", "pkg/n.py": "y = 2\r\nz = 3\n"}
            scope = sorted(files)
            contract = ProjectVerificationContract(project_name="t", allowed_write_paths=tuple(scope), forbidden_paths=(),
                                                   acceptance_criteria=(), test_commands=(("python3", "-m", "unittest"),))
            v = IsolatedProjectVerifier
            manifest = v.build_promotion_manifest_and_backups(ws, contract, files, backups, task_scope_paths=scope,
                                                              expected_file_hashes=compute_extracted_file_hashes(files))
            v.promote_verified_files(ws, contract, files, task_scope_paths=scope,
                                     expected_file_hashes=compute_extracted_file_hashes(files), backup_manifest=manifest)
            self.assertEqual((ws / "pkg" / "m.py").read_bytes(), b"x = 1\n")
            self.assertEqual((ws / "pkg" / "n.py").read_bytes(), b"y = 2\r\nz = 3\n")
            self.assertEqual(verify_workspace_matches_manifest(ws, manifest), (True, []))
            rollback_promoted_files(ws, manifest)
            self.assertEqual((ws / "pkg" / "m.py").read_bytes(), original)
            self.assertFalse((ws / "pkg" / "n.py").exists())

    def test_every_text_file_the_verifier_opens_keeps_its_line_endings(self):
        """Linux never translates line endings, so the test above cannot see a text-mode open() there: this check
        can. Every open() in the verifier that is not binary must pass newline=\"\"."""
        import ast
        src = Path(__file__).resolve().parent.parent / "integration" / "project_verifier.py"
        tree = ast.parse(src.read_text(encoding="utf-8"))
        offenders = []
        for node in ast.walk(tree):
            if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "open"):
                continue
            mode = node.args[1] if len(node.args) > 1 else next((k.value for k in node.keywords if k.arg == "mode"), None)
            mode = mode.value if isinstance(mode, ast.Constant) else "r"
            if "b" in mode:
                continue
            newline = next((k.value for k in node.keywords if k.arg == "newline"), None)
            if not (isinstance(newline, ast.Constant) and newline.value == ""):
                offenders.append(node.lineno)
        self.assertEqual(offenders, [], "text-mode open() without newline=\"\" in project_verifier.py")


if __name__ == "__main__":
    unittest.main()
