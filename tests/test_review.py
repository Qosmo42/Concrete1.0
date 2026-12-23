import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ahdh.core import Journal
from ahdh.metrics import format_metrics, read_metrics
from ahdh.repository import digest, git
from ahdh.review import ReviewError, apply_review


class ReviewTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        home = Path(directory.name)
        self.repo = home / "repo"
        self.repo.mkdir()
        git(self.repo, "init", "-q", "--template=")
        git(self.repo, "config", "core.autocrlf", "false")
        self.target = self.repo / "price.py"
        self.target.write_bytes(b"PRICE = 1\n")
        git(self.repo, "add", "price.py")
        self.commit("Base")
        self.revision = git(self.repo, "rev-parse", "HEAD").stdout.decode().strip()
        self.target.write_bytes(b"PRICE = 2\n")
        patch = git(self.repo, "diff", "--no-ext-diff", "--no-textconv").stdout
        self.target.write_bytes(b"PRICE = 1\n")
        self.journal = Journal(home / "state")
        self.run_id = "a" * 32
        self.fingerprint = digest(patch)
        artifacts = self.journal.root / "artifacts"
        artifacts.mkdir()
        self.artifact = artifacts / f"{self.run_id}.patch"
        self.artifact.write_bytes(patch)
        for event, details in (
            ("started", {"repo": str(self.repo), "revision": self.revision}),
            ("context", {"editable": ["price.py"]}),
            ("patch", {"sha256": self.fingerprint}),
            ("verified", {"exit_code": 0, "output": "OK"}),
            ("review", {}),
        ):
            self.journal.record(self.run_id, event, **details)

    def commit(self, message):
        git(self.repo, "-c", "user.name=Evaluation", "-c", "user.email=ahdh@example.invalid",
            "commit", "--allow-empty", "-qm", message)

    def test_ai_review_requires_consent_and_caches_without_approval(self):
        from ahdh.ai_review import REVIEW_MODEL, review_with_codex

        self.journal.record(self.run_id, "baseline", exit_code=1, output="private baseline diagnostic")

        with patch("ahdh.ai_review.run_structured", return_value=(
                {"summary": "Check the rate.", "findings": []},
                {"paid_credits": False, "usage": {"input_tokens": 131, "output_tokens": 17}})) as send:
            with self.assertRaisesRegex(ReviewError, "Autoriza"):
                review_with_codex(self.journal, self.run_id, allow_cloud_source=False)
            with self.assertRaisesRegex(ReviewError, "parche cambió"):
                review_with_codex(self.journal, self.run_id, allow_cloud_source=True,
                                  expected_sha256="0" * 64)
            send.assert_not_called()
            first = review_with_codex(self.journal, self.run_id, allow_cloud_source=True)
            again = review_with_codex(self.journal, self.run_id, allow_cloud_source=True)
        self.assertEqual(first, again)
        self.assertEqual(first["model"], REVIEW_MODEL)
        send.assert_called_once()
        prompt = send.call_args.args[0]
        payload = json.loads(prompt.split("\n", 1)[1])
        self.assertEqual(payload["verification"], {"patch_passed": True, "baseline_exit_code": 1})
        self.assertNotIn("private baseline diagnostic", prompt)
        events = [row["event"] for row in self.journal.events(self.run_id)]
        self.assertEqual(events.count("ai_review"), 1)
        metrics = read_metrics(self.journal, self.run_id)
        self.assertEqual(metrics["codex"]["calls"], 0)
        self.assertEqual(metrics["ai_review"]["calls"], 1)
        self.assertIsNotNone(metrics["ai_review"]["seconds"])
        rendered = format_metrics([metrics])
        self.assertIn("Revisión con IA", rendered)
        self.assertIn("131/17", rendered)
        self.assertFalse({"approved", "applied"}.intersection(events))
        self.assertEqual(git(self.repo, "status", "--porcelain").stdout, b"")

    def test_ai_review_blocks_synthetic_credentials_even_when_removed_by_patch(self):
        from ahdh.ai_review import review_with_codex
        from ahdh.codex_planner import CloudPreflightBlocked

        marker = "ghp_" + "Z" * 36
        sensitive = f'PRICE = 1\nEXAMPLE = "{marker}"\n'.encode()
        self.target.write_bytes(sensitive)
        git(self.repo, "add", "price.py")
        self.commit("Synthetic credential fixture")
        revision = git(self.repo, "rev-parse", "HEAD").stdout.decode().strip()
        self.target.write_bytes(b"PRICE = 1\n")
        diff = git(self.repo, "diff", "--no-ext-diff", "--no-textconv").stdout
        self.target.write_bytes(sensitive)
        self.assertIn(b'-EXAMPLE = "', diff)
        self.artifact.write_bytes(diff)
        self.journal.record(self.run_id, "started", repo=str(self.repo), revision=revision)
        self.journal.record(self.run_id, "patch", sha256=digest(diff))

        with patch("ahdh.codex_planner.executable") as find_binary:
            with self.assertRaises(CloudPreflightBlocked) as blocked:
                review_with_codex(self.journal, self.run_id, allow_cloud_source=True)
            find_binary.assert_not_called()
        self.assertNotIn(marker, str(blocked.exception))
        events = {entry["event"] for entry in self.journal.events(self.run_id)}
        self.assertTrue(events.isdisjoint({"ai_review", "approved", "applied"}))
        self.assertEqual(git(self.repo, "status", "--porcelain").stdout, b"")

    def test_requires_matching_approval_and_applies_only_once(self):
        with self.assertRaises(ReviewError):
            apply_review(self.journal, self.run_id, "0" * 64)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")
        self.assertEqual(apply_review(self.journal, self.run_id, self.fingerprint), ["price.py"])
        self.assertEqual(self.target.read_bytes(), b"PRICE = 2\n")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only").stdout, b"")
        with self.assertRaises(ReviewError):
            apply_review(self.journal, self.run_id, self.fingerprint)

    def test_concurrent_cli_approvals_apply_verified_patch_once(self):
        command = [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(self.journal.root),
                   "apply", self.run_id, "--approve-sha256", self.fingerprint]
        with (subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as first,
              subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as second):
            first.communicate(timeout=20)
            second.communicate(timeout=20)

        self.assertEqual(sorted([first.returncode, second.returncode]), [0, 1])
        events = [row["event"] for row in self.journal.events(self.run_id)]
        self.assertEqual(events.count("approved"), 1)
        self.assertEqual(events.count("applied"), 1)
        self.assertEqual(events.count("apply_rejected"), 1)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 2\n")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only").stdout, b"")
        self.assertEqual(git(self.repo, "rev-parse", "HEAD").stdout.decode().strip(), self.revision)

    def test_review_applies_patch_with_windows_autocrlf(self):
        git(self.repo, "config", "core.autocrlf", "true")
        self.assert_applied_with_crlf()

    def test_review_applies_patch_with_git_eol_attribute(self):
        attributes = self.repo / ".git" / "info" / "attributes"
        attributes.parent.mkdir(exist_ok=True)
        attributes.write_bytes(b"price.py text eol=crlf\n")
        self.assert_applied_with_crlf()

    def assert_applied_with_crlf(self):
        self.target.write_bytes(b"PRICE = 1\r\n")

        self.assertEqual(apply_review(self.journal, self.run_id, self.fingerprint), ["price.py"])
        self.assertEqual(self.target.read_bytes(), b"PRICE = 2\r\n")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only").stdout, b"")
        self.assertEqual(git(self.repo, "rev-parse", "HEAD").stdout.decode().strip(), self.revision)

    def test_review_preserves_local_git_filter_and_checks_canonical_content(self):
        attributes = self.repo / ".git" / "info" / "attributes"
        attributes.parent.mkdir(exist_ok=True)
        attributes.write_bytes(b"price.py filter=ahdh-fixture\n")
        git(self.repo, "config", "filter.ahdh-fixture.clean", "sed s/^LOCAL_PRICE/PRICE/")
        git(self.repo, "config", "filter.ahdh-fixture.smudge", "sed s/^PRICE/LOCAL_PRICE/")
        git(self.repo, "config", "filter.ahdh-fixture.required", "true")
        self.target.write_bytes(b"LOCAL_PRICE = 9\n")
        with self.assertRaisesRegex(ReviewError, "cambios locales"):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(self.target.read_bytes(), b"LOCAL_PRICE = 9\n")

        self.target.write_bytes(b"LOCAL_PRICE = 1\n")
        self.assertEqual(apply_review(self.journal, self.run_id, self.fingerprint), ["price.py"])
        self.assertEqual(self.target.read_bytes(), b"LOCAL_PRICE = 2\n")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only").stdout, b"")
        self.assertEqual(git(self.repo, "rev-parse", "HEAD").stdout.decode().strip(), self.revision)

    def test_rejects_artifact_altered_after_verification(self):
        self.artifact.write_bytes(self.artifact.read_bytes() + b"\n")
        with self.assertRaises(ReviewError):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")

    def test_rejects_changed_git_revision(self):
        self.commit("New revision")
        with self.assertRaises(ReviewError):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")
        self.assertEqual(git(self.repo, "status", "--porcelain").stdout, b"")

    def test_gui_declines_and_blocks_approval_after_revision_changes(self):
        import tkinter as tk
        from tkinter import ttk
        from unittest.mock import patch

        from ahdh.gui import launch

        try:
            window = tk.Tk()
        except tk.TclError as error:
            self.skipTest(f"Tk is unavailable: {error}")
        window.withdraw()
        errors = []
        statuses = []

        def widgets(parent):
            for child in parent.winfo_children():
                yield child
                yield from widgets(child)

        def start():
            buttons = {widget.cget("text"): widget for widget in widgets(window)
                       if isinstance(widget, ttk.Button)}
            status = next(widget.cget("textvariable") for widget in widgets(window)
                          if isinstance(widget, ttk.Label) and widget.cget("textvariable"))
            buttons["Abrir revisión…"].invoke()
            approve = buttons["Aprobar y aplicar…"]
            approve.invoke()
            statuses.append(window.getvar(status))
            self.commit("Revision changed after GUI review")
            approve.invoke()

            def check_rejection():
                message = window.getvar(status)
                if "La revisión Git cambió" in message:
                    statuses.append(message)
                    window.destroy()
                else:
                    window.after(50, check_rejection)

            check_rejection()

        def drive():
            try:
                start()
            except Exception as error:
                errors.append(error)
                window.destroy()

        window.after(0, drive)
        window.after(5000, window.destroy)
        with (patch("ahdh.gui.tk.Tk", return_value=window),
              patch("ahdh.gui.simpledialog.askstring", return_value=self.run_id),
              patch("ahdh.gui.messagebox.askyesno", side_effect=[False, True]) as confirm):
            launch(self.journal)

        self.assertFalse(errors)
        self.assertEqual(confirm.call_count, 2)
        self.assertEqual(len(statuses), 2)
        self.assertEqual(statuses[0], "Aplicación cancelada.")
        self.assertIn(self.fingerprint, confirm.call_args.args[1])
        self.assertFalse({"approved", "applied"} & {event["event"] for event in self.journal.events(self.run_id)})
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")
        self.assertEqual(git(self.repo, "status", "--porcelain").stdout, b"")

    def test_preserves_local_work_in_an_affected_file(self):
        self.target.write_bytes(b"PRICE = 3\n")
        with self.assertRaises(ReviewError):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 3\n")

    def test_multi_file_patch_is_rejected_before_touching_any_file(self):
        second = self.repo / "shipping.py"
        second.write_bytes(b"FEE = 3\n")
        git(self.repo, "add", "shipping.py")
        self.commit("Add shipping")
        revision = git(self.repo, "rev-parse", "HEAD").stdout.decode().strip()
        self.target.write_bytes(b"PRICE = 2\n")
        second.write_bytes(b"FEE = 4\n")
        patch = git(self.repo, "diff", "--no-ext-diff", "--no-textconv").stdout
        self.target.write_bytes(b"PRICE = 1\n")
        second.write_bytes(b"FEE = 5\n")
        fingerprint = digest(patch)
        self.artifact.write_bytes(patch)
        self.journal.record(self.run_id, "started", repo=str(self.repo), revision=revision)
        self.journal.record(self.run_id, "context", editable=["price.py", "shipping.py"])
        self.journal.record(self.run_id, "patch", sha256=fingerprint)
        self.journal.record(self.run_id, "verified", exit_code=0, output="OK")
        self.journal.record(self.run_id, "review")

        with self.assertRaisesRegex(ReviewError, "cambios locales en shipping.py"):
            apply_review(self.journal, self.run_id, fingerprint)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")
        self.assertEqual(second.read_bytes(), b"FEE = 5\n")
        self.assertFalse(any(row["event"] == "approved" for row in self.journal.events(self.run_id)))

        second.write_bytes(b"FEE = 3\n")
        self.assertEqual(apply_review(self.journal, self.run_id, fingerprint), ["price.py", "shipping.py"])
        self.assertEqual(self.target.read_bytes(), b"PRICE = 2\n")
        self.assertEqual(second.read_bytes(), b"FEE = 4\n")
        self.assertEqual(git(self.repo, "rev-parse", "HEAD").stdout.decode().strip(), revision)

    def test_preserves_staged_work_in_an_affected_file(self):
        self.target.write_bytes(b"PRICE = 3\n")
        git(self.repo, "add", "price.py")
        self.target.write_bytes(b"PRICE = 1\n")
        with self.assertRaisesRegex(ReviewError, "cambios preparados"):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(self.target.read_bytes(), b"PRICE = 1\n")
        self.assertEqual(git(self.repo, "show", ":price.py").stdout, b"PRICE = 3\n")

    def test_rejects_patch_outside_reviewed_scope(self):
        self.journal.record(self.run_id, "context", editable=["other.py"])
        with self.assertRaisesRegex(ReviewError, "fuera del alcance"):
            apply_review(self.journal, self.run_id, self.fingerprint)
        self.assertEqual(git(self.repo, "status", "--porcelain").stdout, b"")
        self.assertFalse(any(row["event"] == "approved" for row in self.journal.events(self.run_id)))
