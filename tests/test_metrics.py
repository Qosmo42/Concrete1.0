import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ahdh.core import Journal
from ahdh.metrics import format_metrics, read_metrics


class MetricsTests(unittest.TestCase):
    def test_requirements_metrics_show_sources_even_before_the_worker_starts(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            requirements = {"REQ-001": "contract.md", "REQ-002": "contract.md"}
            journal.record("trace", "queued", task={"requirements": requirements})
            initial = read_metrics(journal, "trace")
            self.assertIsNone(initial["requirements"]["REQ-001"]["sha256"])
            journal.record("trace", "started")
            journal.record("trace", "context", requirements=requirements,
                           files={"contract.md": {"sha256": "a" * 64}})
            journal.record("trace", "review")
            report = read_metrics(journal, "trace")
            self.assertEqual(report["requirements"]["REQ-001"]["sha256"], "a" * 64)
            self.assertEqual(report["requirements"]["REQ-002"], report["requirements"]["REQ-001"])
            rendered = format_metrics([report])
            self.assertIn("REQ-001", rendered)
            self.assertIn("REQ-002", rendered)
            self.assertIn("a" * 64, rendered)

    def test_cloud_total_includes_review_and_preserves_partial_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            journal.record("hybrid", "started", planner="codex-plus")
            journal.record("hybrid", "planning", provider="codex-plus")
            journal.record("hybrid", "plan", usage={"input_tokens": 100, "output_tokens": 20})
            journal.record("hybrid", "planner_timing", elapsed_ns=1_000_000_000)
            journal.record("hybrid", "review")
            journal.record("hybrid", "ai_review", model="astra", elapsed_ns=2_000_000_000,
                           codex={"usage": {"input_tokens": 50, "output_tokens": 7},
                                  "used_percent": {"primary": 23}, "paid_credits": False})
            metrics = read_metrics(journal, "hybrid")
            self.assertEqual(metrics["codex"]["input_tokens"], 100)
            self.assertEqual(metrics["cloud_total"]["input_tokens"], 150)
            self.assertEqual(metrics["cloud_total"]["output_tokens"], 27)
            self.assertEqual(metrics["cloud_total"]["seconds"], 3)
            self.assertEqual(metrics["cloud_total"]["calls"], 2)
            output = format_metrics([metrics])
            self.assertIn("150/27", output)
            self.assertIn("primary 23 %", output)
            journal.record("hybrid", "ai_review", model="astra", elapsed_ns=1_000_000_000, codex={})
            report = read_metrics(journal, "hybrid")
            self.assertIn("150/27*", format_metrics([report]))

    def test_codex_preflight_block_is_not_an_inference_call(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            for stage in ("planning", "editing"):
                with self.subTest(stage=stage):
                    journal.record(stage, "started", planner="codex-plus")
                    journal.record(stage, stage, attempt=1, provider="codex-plus")
                    journal.record(stage, "cloud_preflight_blocked", stage=stage, attempt=1)
                    journal.record(stage, "planner_timing" if stage == "planning" else "editor_timing",
                                   attempt=1, provider="codex-plus", elapsed_ns=1000)
                    journal.record(stage, "planner_blocked")
                    self.assertEqual(read_metrics(journal, stage)["codex"]["calls"], 0)

    def test_formats_observed_codex_account_quota_separately_from_tokens(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            journal.record("hybrid", "started", planner="codex-plus")
            journal.record("hybrid", "planning", provider="codex-plus")
            journal.record("hybrid", "plan", used_percent={"primary": 23.5}, paid_credits=False)
            journal.record("hybrid", "review")
            report = format_metrics([read_metrics(journal, "hybrid")])
        self.assertIn("Cupo de la cuenta Codex al consultar", report)
        self.assertIn("Planificación", report)
        self.assertIn("primary 23.5 %", report)

    def test_search_tokens_count_toward_mimo_but_not_editor_retries(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            run = "example"
            journal.record(run, "started", planner="local")
            journal.record(run, "semantic_context", calls=2, requests_with_token_counts=1,
                           input_tokens=24, output_tokens=3, elapsed_ns=2_000_000_000)
            for attempt in (1, 2):
                journal.record(run, "editing", attempt=attempt)
                journal.record(run, "proposal", prompt_tokens=50, generated_tokens=7)
                journal.record(run, "editor_timing", elapsed_ns=1_000_000_000)
            journal.record(run, "review")
            metrics = read_metrics(journal, run)

        self.assertEqual(metrics["mimo"]["calls"], 4)
        self.assertEqual(metrics["mimo"]["requests_with_token_counts"], 3)
        self.assertEqual(metrics["mimo"]["input_tokens"], 124)
        self.assertEqual(metrics["mimo"]["output_tokens"], 17)
        self.assertEqual(metrics["mimo"]["seconds"], 4)
        self.assertEqual(metrics["retries"], 1)
        self.assertIn("124/17*", format_metrics([metrics]))

    def test_interrupted_search_preserves_completed_response_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            run = "interrupted"
            journal.record(run, "started", planner="local")
            journal.record(run, "semantic_request", stage="expansion")
            journal.record(run, "semantic_response", stage="expansion",
                           input_tokens=25, output_tokens=7)
            journal.record(run, "semantic_request", stage="ranking")
            journal.record(run, "cancelled")
            metrics = read_metrics(journal, run)

        self.assertEqual(metrics["result"], "cancelled")
        self.assertEqual(metrics["mimo_search"]["calls"], 2)
        self.assertEqual(metrics["mimo_search"]["requests_with_token_counts"], 1)
        self.assertEqual(metrics["mimo"]["input_tokens"], 25)
        self.assertIsNone(metrics["mimo_search"]["seconds"])
        self.assertEqual(metrics["retries"], 0)
        self.assertIn("25/7*", format_metrics([metrics]))

    def test_reports_first_attempt_outcome_and_rejected_proposals(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            journal.record("retry", "started")
            journal.record("retry", "baseline", exit_code=1, elapsed_ns=1000)
            journal.record("retry", "proposal_rejected", attempt=1, reason="empty_patch")
            journal.record("retry", "attempt_verification", attempt=2, exit_code=0, elapsed_ns=1000)
            journal.record("retry", "review")
            current = read_metrics(journal, "retry")
            journal.record("legacy", "started")
            journal.record("legacy", "verified", attempts=2, exit_code=0)
            legacy = read_metrics(journal, "legacy")
            journal.record("blocked", "planner_blocked")
            blocked = read_metrics(journal, "blocked")

        self.assertEqual(current["verification"]["baseline_exit_code"], 1)
        self.assertFalse(current["verification"]["first_attempt_passed"])
        self.assertEqual(current["verification"]["rejected_proposals"], [{"number": 1, "reason": "empty_patch"}])
        self.assertEqual(legacy["verification"]["attempts"][0]["number"], 2)
        self.assertFalse(legacy["verification"]["first_attempt_passed"])
        self.assertIsNone(blocked["verification"]["first_attempt_passed"])
        self.assertIn("Pasó al primer intento", format_metrics([current, legacy, blocked]))

    def test_records_review_wait_and_time_to_apply_separately(self):
        with tempfile.TemporaryDirectory() as directory:
            journal = Journal(Path(directory))
            run = "review-timing"
            with patch("ahdh.metrics.time.time", side_effect=[10, 12, 20, 25, 30, 32, 99]):
                for event in ("queued", "started", "review", "approved", "approved", "applied"):
                    journal.record(run, event)
                metrics = read_metrics(journal, run)
        timing = metrics["timing"]
        self.assertEqual(timing["execution_seconds"], 8)
        self.assertEqual(timing["review_wait_seconds"], 10)
        self.assertEqual(timing["submitted_to_applied_seconds"], 22)
