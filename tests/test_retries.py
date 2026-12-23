import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ahdh.core import Journal, Task, execute
from ahdh.repository import git
from ahdh.metrics import read_metrics


class RetryTests(unittest.TestCase):
    def test_failed_checks_stop_at_limit_without_replanning_or_touching_repo(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            repo = home / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            target = repo / "rate.py"
            target.write_bytes(b"RATE = 10\n")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Base")
            task = Task.from_data({
                "version": 1, "repo": str(repo), "objective": "Set RATE to 11",
                "files": ["rate.py"], "verify": ["verify.exe"],
                "planner": "codex-plus", "max_attempts": 2,
            }, home)
            journal = Journal(home / "state")
            with (patch("ahdh.core.plan", return_value=("Change the rate", {})) as planner,
                  patch("ahdh.core.Ollama") as ollama,
                  patch("ahdh.core.verify", side_effect=[(1, "Baseline"), (1, "Expected 11, got 12"),
                                                        (1, "Expected 11, got 13")]) as verify):
                editor = ollama.return_value
                editor.resident_vram.return_value = None
                editor.propose.side_effect = [
                    ([{"path": "rate.py", "content": "RATE = 12\n"}], {}),
                    ([{"path": "rate.py", "content": "RATE = 13\n"}], {}),
                ]
                run, status = execute(task, journal)
                planner.assert_called_once()
                self.assertEqual(editor.propose.call_count, 2)
                self.assertEqual(verify.call_count, 3)
                retry = editor.propose.call_args.kwargs
                self.assertEqual(retry["planner_instruction"], "Change the rate")
                self.assertEqual(retry["diagnostic"], {"exit_code": 1, "output": "Expected 11, got 12"})
            self.assertEqual(status, "verification_failed")
            self.assertEqual(read_metrics(journal, run)["retries"], 1)
            self.assertEqual(target.read_bytes(), b"RATE = 10\n")
            self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")

    def test_empty_hybrid_proposal_retries_with_baseline_and_reuses_plan(self):
        for proposal in ([], [{"path": "rate.py", "content": "RATE = 10\n"}]):
            with self.subTest(proposal=proposal):
                self.check_empty_proposal_retry(proposal)

    def test_invalid_multi_edit_proposal_retries_without_expanding_scope(self):
        self.check_empty_proposal_retry(
            [{"path": "rate.py", "content": "RATE = 99\n"},
             {"path": "reference.py", "content": "UNEXPECTED = 1\n"}],
            invalid=True,
        )

    def test_syntax_error_retries_from_original_file(self):
        self.check_empty_proposal_retry([{"path": "rate.py", "content": "RATE = }\n"}], syntax_error=True)

    def test_recovery_reuses_plan_only_with_the_same_context_order(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            repo = home / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "rate.py").write_text("RATE = 10\n", encoding="utf-8")
            (repo / "contract.md").write_text("Change only the rate.\n", encoding="utf-8")
            git(repo, "add", ".")
            git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Base")
            task = Task.from_data({
                "version": 1, "repo": "repo", "objective": "Set RATE to 11",
                "files": ["rate.py"], "read_only": ["contract.md"], "verify": ["verify.exe"],
                "planner": "codex-plus", "max_attempts": 1,
            }, home)
            journal = Journal(home / "state")
            with (patch("ahdh.core.plan", return_value=("Change the rate", {})) as planner,
                  patch("ahdh.core.Ollama") as ollama,
                  patch("ahdh.core.verify", side_effect=[(1, "Base"), (0, "OK")] * 3)):
                ollama.return_value.resident_vram.return_value = None
                ollama.return_value.propose.return_value = ([{"path": "rate.py", "content": "RATE = 11\n"}], {})
                first, status = execute(task, journal)
                self.assertEqual(status, "review")
                previous = journal.events(first)

                same, status = execute(task, journal, previous=previous)
                self.assertEqual(status, "review")
                self.assertTrue(read_metrics(journal, same)["codex"]["reused_plan"])
                planner.assert_called_once()

                context = next(e for e in previous if e["event"] == "context")
                context["files"] = dict(reversed(list(context["files"].items())))
                reordered, status = execute(task, journal, previous=previous)
                self.assertEqual(status, "review")
                self.assertFalse(read_metrics(journal, reordered)["codex"]["reused_plan"])
                self.assertEqual(planner.call_count, 2)

    def check_empty_proposal_retry(self, proposal, syntax_error=False, invalid=False):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            repo = home / "repo"
            repo.mkdir()
            git(repo, "init", "-q", "--template=")
            (repo / "rate.py").write_bytes(b"RATE = 10\n")
            git(repo, "add", "rate.py")
            git(repo, "-c", "user.name=Evaluation", "-c", "user.email=ahdh@example.invalid",
                "commit", "-qm", "Fixture")
            task = Task.from_data({
                "version": 1, "repo": str(repo), "objective": "Set RATE to 11",
                "files": ["rate.py"], "verify": ["verify.exe"], "planner": "codex-plus",
                "max_attempts": 2,
            }, home)
            journal = Journal(home / "state")
            results = [(1, "expected 11"), (0, "OK")]
            if syntax_error:
                results.insert(1, (1, "SyntaxError: expected 11"))
            with (patch("ahdh.core.plan", return_value=("Change the constant in rate.py", {})) as planner,
                  patch("ahdh.core.Ollama") as ollama,
                  patch("ahdh.core.verify", side_effect=results)):
                editor = ollama.return_value
                editor.resident_vram.return_value = None
                proposals = iter([proposal, [{"path": "rate.py", "content": "RATE = 11\n"}]])
                prompt_files = []

                def propose(_objective, files, *_args, **_kwargs):
                    prompt_files.append(dict(files))
                    return next(proposals), {}

                editor.propose.side_effect = propose
                run, status = execute(task, journal)
            self.assertEqual(status, "review")
            planner.assert_called_once()
            self.assertEqual(editor.propose.call_count, 2)
            for attempt in editor.propose.call_args_list:
                self.assertEqual(attempt.args[0], "Set RATE to 11")
                self.assertEqual(attempt.kwargs["planner_instruction"], "Change the constant in rate.py")
            self.assertIn("previous proposal was rejected" if invalid else "expected 11",
                          editor.propose.call_args.kwargs["diagnostic"]["output"])
            events = [e["event"] for e in journal.events(run)]
            self.assertIn("retry_context_restored" if syntax_error else "proposal_rejected", events)
            self.assertEqual(prompt_files[1]["rate.py"], "RATE = 10\n")
            if syntax_error:
                self.assertIn("restored", editor.propose.call_args.kwargs["diagnostic"]["output"])
            self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")
            self.assertEqual(read_metrics(journal, run)["context"], {
                "selected_bytes": 10, "editor_prepared_bytes": 20, "editor_repeated_bytes": 10,
            })
