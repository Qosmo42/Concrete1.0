"""Automated tests for Result Persistence and SQLite Storage."""

import unittest
import tempfile
import shutil
from pathlib import Path
from storage.db import BenchmarkDB
from models import RunRecord, UsageMetrics, CostBreakdown, EvaluationResult


class TestStorage(unittest.TestCase):
    """Verifies SQLite storage, foreign keys, and query methods."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.db_path = str(Path(self.temp_dir) / "test_benchmark.db")
        self.db = BenchmarkDB(self.db_path)

    def tearDown(self):
        shutil.rmtree(self.temp_dir)

    def test_save_and_retrieve_run(self):
        run = RunRecord(
            run_id="test-run-123",
            group="A",
            model_name="DeepSeek V4.1 Flash",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            response_text='{"test": true}',
            metrics=UsageMetrics(
                input_tokens=100,
                output_tokens=50,
                total_tokens=150,
                execution_latency_ms=120.5
            ),
            cost=CostBreakdown(
                estimated_cost_usd=0.0015,
                actual_billed_cost_usd=0.0015,
                billed_quota_units=750.0,
                is_actual_billed=True
            )
        )
        self.db.save_run(run)

        self.assertTrue(self.db.has_completed_run("DeepSeek V4.1 Flash", "scenario_a1_normal", 1))
        self.assertFalse(self.db.has_completed_run("DeepSeek V4.1 Flash", "scenario_a1_normal", 2))

        all_runs = self.db.get_all_run_data()
        self.assertEqual(len(all_runs), 1)
        r = all_runs[0]
        self.assertEqual(r["run_id"], "test-run-123")
        self.assertEqual(r["model_name"], "DeepSeek V4.1 Flash")
        self.assertEqual(r["input_tokens"], 100)
        self.assertEqual(r["actual_billed_cost_usd"], 0.0015)
        self.assertEqual(r["is_actual_billed"], 1)

    def test_save_and_retrieve_evaluation(self):
        run = RunRecord(
            run_id="run-eval-456",
            group="B",
            model_name="GPT-6.1 Sol",
            model_id="gpt-6.1-sol",
            scenario_id="scenario_b1_normal",
            repetition_index=1,
            status="completed",
            response_text="Remediation plan..."
        )
        self.db.save_run(run)

        eval_res = EvaluationResult(
            run_id="run-eval-456",
            model_name="GPT-6.1 Sol",
            group="B",
            scenario_id="scenario_b1_normal",
            repetition_index=1,
            objective_passed=True,
            objective_score=95.0,
            rubric_score=92.0,
            composite_score=93.5,
            is_disqualified=False,
            criteria_scores={"reasoning_quality": 95.0},
            assertion_results=[{"rule": "is_valid_json", "passed": True}]
        )
        self.db.save_evaluation(eval_res)

        records = self.db.get_all_run_data("B")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["composite_score"], 93.5)
        self.assertEqual(records[0]["is_disqualified"], 0)


if __name__ == "__main__":
    unittest.main()

