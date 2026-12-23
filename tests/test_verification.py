import hashlib
import ctypes
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import venv
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4
from zipfile import ZipFile

from ahdh.core import Journal, Task, apply_proposal, execute, verify, verify_task
from ahdh.credentials import sanitized_output_tail
from ahdh.metrics import read_metrics
from ahdh.repository import git
from ahdh.scheduler import tasks


class VerificationTests(unittest.TestCase):
    def test_dependency_gate_waits_then_dispatches_in_order_and_rejects_failed_parent(self):
        from dataclasses import replace
        from ahdh.lifecycle import prepare
        from ahdh.scheduler import process_queue

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = root / "repo"
            repo.mkdir()
            git(repo, "init", "-q")
            (repo / "rate.py").write_text("RATE = 6\n")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Base")
            journal = Journal(root / "state")
            task = replace(Task.from_data({
                "version": 1, "repo": "repo", "objective": "Verify rate", "files": ["rate.py"],
                "verify": [sys.executable, "-c", "raise SystemExit(0)"],
            }, root), verification_only=True)
            parent = prepare(task, journal)
            child = prepare(replace(task, depends_on=(parent,)), journal)
            self.assertEqual(process_queue(journal, until=child), [])
            self.assertEqual(tasks(journal)[1]["waiting_for"], [parent])
            self.assertEqual([row["id"] for row in process_queue(journal)], [parent, child])
            stamp = lambda run, event: next(t for e, t in journal.timed_events(run) if e["event"] == event)
            self.assertLessEqual(stamp(parent, "checked"), stamp(child, "dispatched"))
            failed = prepare(replace(task, verify=(sys.executable, "-c", "raise SystemExit(1)")), journal)
            blocked = prepare(replace(task, depends_on=(failed,)), journal)
            results = process_queue(journal)
            self.assertEqual([row["status"] for row in results], ["verification_failed", "dependency_failed"])
            self.assertNotIn("dispatched", [event["event"] for event in journal.events(blocked)])
            self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")

    def test_active_time_budget_stops_verifier_and_child_process(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = root / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "rate.py").write_text("RATE = 6\n", encoding="utf-8")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Base")
            marker = root / "pids.json"
            code = ("import json, os, subprocess, sys, time; from pathlib import Path; "
                    "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); "
                    "Path(sys.argv[1]).write_text(json.dumps([os.getpid(), child.pid])); time.sleep(60)")
            manifest = root / "task.json"
            manifest.write_text(json.dumps({
                "version": 1, "repo": "repo", "objective": "Verify rate", "files": ["rate.py"],
                "verify": [sys.executable, "-c", code, str(marker)], "max_seconds": 5,
            }), encoding="utf-8")
            journal = Journal(root / "state")
            cmd = [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(journal.root)]
            result = subprocess.run([*cmd, "check", str(manifest)], capture_output=True,
                                    encoding="utf-8", timeout=30)
            self.assertEqual(result.returncode, 1, result.stderr)
            run = json.loads(result.stdout)
            self.assertEqual(run["status"], "timed_out")
            self.assertTrue(marker.exists(), "Verifier never started")
            for pid in json.loads(marker.read_text()):
                kernel = ctypes.WinDLL("kernel32", use_last_error=True)
                kernel.OpenProcess.argtypes = [ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
                kernel.OpenProcess.restype = ctypes.c_void_p
                handle = kernel.OpenProcess(0x00100000, False, pid)
                if handle:
                    kernel.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
                    kernel.CloseHandle.argtypes = [ctypes.c_void_p]
                    try:
                        self.assertEqual(kernel.WaitForSingleObject(handle, 0), 0)
                    finally:
                        kernel.CloseHandle(handle)
                else:
                    self.assertEqual(ctypes.get_last_error(), 87)
            self.assertEqual(read_metrics(journal, run["id"])["result"], "timed_out")
            self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")

    def test_cli_check_reports_revision_result_without_inference(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = root / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "rate.py").write_text("RATE = 6\n", encoding="utf-8")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                "commit", "-qm", "Base")
            revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
            journal = Journal(root / "state")
            manifest = root / "task.json"
            command = [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(journal.root)]
            manifest.write_text(json.dumps({
                "version": 1, "repo": "repo", "objective": "Edit rate", "files": ["rate.py"],
                "verify": [sys.executable, "-c", "raise SystemExit(0)"],
            }), encoding="utf-8")
            queued = subprocess.run([*command, "enqueue", str(manifest)], capture_output=True,
                                    encoding="utf-8", timeout=15, check=True)
            edit_id = json.loads(queued.stdout)["id"]

            for code, status in ((0, "checked"), (1, "verification_failed")):
                manifest.write_text(json.dumps({
                    "version": 1, "repo": "repo", "objective": "Verify rate",
                    "files": ["rate.py"], "planner": "codex-plus", "endpoint": "http://127.0.0.1:1",
                    "verify": [sys.executable, "-c", f"raise SystemExit({code})"],
                }), encoding="utf-8")
                result = subprocess.run([*command, "check", str(manifest), "--expect-revision", revision],
                                        capture_output=True, encoding="utf-8", timeout=30)
                self.assertEqual(result.returncode, code, result.stderr)
                run = json.loads(result.stdout)
                self.assertEqual(run["status"], status)
                events = {event["event"] for event in journal.events(run["id"])}
                self.assertFalse(events & {"planning", "editing", "patch"})
                metrics = read_metrics(journal, run["id"])
                self.assertEqual(metrics["verification"]["exit_code"], code)
                self.assertEqual(metrics["mimo"]["calls"], 0)
                self.assertEqual(metrics["codex"]["calls"], 0)

            self.assertEqual(tasks(journal)[0]["status"], "queued")
            self.assertEqual([event["event"] for event in journal.events(edit_id)], ["queued"])
            self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")

    def test_mixed_proposal_is_rejected_before_any_file_is_written(self):
        with tempfile.TemporaryDirectory() as directory:
            checkout = Path(directory).resolve()
            original = {"rate.py": "RATE = 5\n", "shipping.py": "FEE = 3\n",
                        "reference.md": "The reference stays read-only.\n"}
            for path, content in original.items():
                (checkout / path).write_bytes(content.encode("utf-8"))
            proposal = [{"path": "rate.py", "content": "RATE = 6\n"},
                        {"path": "reference.md", "content": "Changed without authorization.\n"}]

            with self.assertRaisesRegex(ValueError, "fuera de alcance"):
                apply_proposal(checkout, {path: original[path] for path in ("rate.py", "shipping.py")}, proposal)

            for path, content in original.items():
                self.assertEqual((checkout / path).read_bytes(), content.encode("utf-8"))

    def test_unavailable_local_model_stops_before_verifier_or_planner(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = root / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Base")
            task = Task.from_data({
                "version": 1, "repo": "repo", "objective": "Update rate", "files": ["rate.py"],
                "verify": ["verify.exe"], "planner": "codex-plus", "endpoint": "http://127.0.0.1:1",
            }, root)
            journal = Journal(root / "state")
            with (patch("ahdh.core.verify_task") as verifier, patch("ahdh.core.plan") as planner):
                run, status = execute(task, journal)
            self.assertEqual(status, "failed")
            self.assertIn("No se pudo consultar Ollama", journal.events(run)[-1]["error"])
            verifier.assert_not_called()
            planner.assert_not_called()

    def test_verifier_process_does_not_inherit_model_credentials(self):
        variables = {
            "OPENAI_API_KEY": "synthetic",
            "AZURE_OPENAI_API_KEY": "synthetic",
            "CODEX_HOME": "synthetic",
            "CHATGPT_TOKEN": "synthetic",
            "OLLAMA_API_KEY": "synthetic",
            "GIT_WORK_TREE": "synthetic",
            "AHDH_TEST_VALUE": "preserved",
        }
        env = SimpleNamespace(environ={**os.environ, **variables})
        with tempfile.TemporaryDirectory() as directory, patch("ahdh.repository.os", env):
            code = (
                "import os; "
                f"assert not set({tuple(variables)[:-1]!r}).intersection(os.environ); "
                "assert os.environ['AHDH_TEST_VALUE'] == 'preserved'"
            )
            status, output = verify(Path(directory), [sys.executable, "-c", code])
        self.assertEqual(status, 0, output)

    def test_verifier_redacts_credentials_before_shortening_output(self):
        token = "ghp_" + "Z" * 36
        private_body = "synthetic-body-that-must-not-leak"
        key_header = "-----BEGIN PRIVATE KEY-----"
        key_footer = "-----END PRIVATE KEY-----"
        code = (
            f"print({key_header!r}); print('A' * 17000); print({private_body!r}); "
            f"print({key_footer!r}); print({token!r}); print('Expected 7, got 6')"
        )
        with tempfile.TemporaryDirectory() as directory:
            status, output = verify(Path(directory), [sys.executable, "-c", code])
        self.assertEqual(status, 0)
        self.assertNotIn(token, output)
        self.assertNotIn(private_body, output)
        self.assertIn("Expected 7, got 6", output)
        self.assertEqual(output.count("[credencial omitida]"), 2)

    def test_diagnostic_over_scan_limit_omits_entire_output(self):
        output = io.BytesIO(b"A" * (1024 * 1024) + b"synthetic secret")
        self.assertIn("Salida omitida", sanitized_output_tail(output, 2000))
        self.assertNotIn("synthetic secret", sanitized_output_tail(output, 2000))

    @unittest.skipUnless(os.name == "nt", "AppContainer requires Windows")
    def test_virtualenv_is_supported_in_trusted_mode_and_rejected_in_appcontainer(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            environment = root / "venv"
            venv.EnvBuilder(with_pip=False).create(environment)
            executable = environment / "Scripts" / "python.exe"
            command = [str(executable), "-c", "import sys; assert sys.prefix != sys.base_prefix"]
            status, output = verify(root, command)
            self.assertEqual(status, 0, output)
            with self.assertRaisesRegex(ValueError, "entorno virtual"):
                verify(root, command, isolated_revision="unused", verification_run=uuid4().hex)

    @unittest.skipUnless(os.name == "nt", "AppContainer requires Windows")
    def test_appcontainer_imports_pinned_python_zip_and_rejects_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            repo = root / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "verify.py").write_text(
                "from ahdh_fixture_dependency import VALUE\nassert VALUE == 7\n", encoding="utf-8")
            git(repo, "add", "verify.py")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                "commit", "-qm", "Base")
            revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
            archive = root / "fixture.zip"
            with ZipFile(archive, "x") as package:
                package.writestr("ahdh_fixture_dependency.py", "VALUE = 7\n")
            spec = {"path": str(archive), "sha256": hashlib.sha256(archive.read_bytes()).hexdigest()}
            command = [sys.executable, "verify.py"]
            status, output = verify(repo, command, isolated_revision=revision,
                                    verification_run=uuid4().hex, python_zip=spec)
            self.assertEqual(status, 0, output)
            with archive.open("ab") as package:
                package.write(b"changed")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                verify(repo, command, isolated_revision=revision, verification_run=uuid4().hex, python_zip=spec)

    def test_detects_workspace_change_before_next_verifier(self):
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory)
            git(repo, "init", "-q", "--template=")
            target = repo / "price.py"
            target.write_bytes(b"PRICE = 1\n")
            git(repo, "add", "price.py")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                "commit", "-qm", "Base")
            revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
            task = SimpleNamespace(verify=("first.exe",), verify_additional=(("second.exe",),))

            def changed(checkout, command):
                (checkout / "price.py").write_bytes(b"PRICE = 2\n")
                return 0, "OK"

            with patch("ahdh.core.verify", side_effect=changed) as verifier:
                with self.assertRaisesRegex(ValueError, "control 1"):
                    verify_task(repo, task, lambda *args, **kwargs: None, 0, revision)
                verifier.assert_called_once_with(repo, ("first.exe",))

            target.write_bytes(b"PRICE = 1\n")

            target.write_bytes(b"PRICE = 2\n")
            candidate = git(repo, "diff", "--no-ext-diff", "--no-textconv", "--binary", revision).stdout

            def staged(checkout, command):
                git(checkout, "add", "price.py")
                return 0, "OK"

            with patch("ahdh.core.verify", side_effect=staged) as verifier:
                with self.assertRaisesRegex(ValueError, "ndice Git"):
                    verify_task(repo, task, lambda *args, **kwargs: None, 1, revision, candidate)
                verifier.assert_called_once_with(repo, ("first.exe",))
            git(repo, "restore", "--staged", "--", "price.py")
            target.write_bytes(b"PRICE = 1\n")

            def committed(checkout, command):
                git(checkout, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                    "commit", "--allow-empty", "-qm", "Unexpected revision")
                return 0, "OK"

            with patch("ahdh.core.verify", side_effect=committed) as verifier:
                with self.assertRaisesRegex(ValueError, "copia"):
                    verify_task(repo, task, lambda *args, **kwargs: None, 0, revision)
                verifier.assert_called_once_with(repo, ("first.exe",))
