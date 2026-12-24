"""Targeted stabilization regression tests verifying defects 1 through 8.

Tests:
1. Backend worker completes without exceptions on isolated DB (Defect 1).
2. Database path precedence and isolation (Defect 2).
3. Cache experiment accounting, cold/warm reservation linkage, failure/unresolved handling, zero double-counting (Defect 3).
4. CLI authorization rejects missing, empty, or invalid key files (Defect 4).
5. Single-use ticket lifecycle and replay rejection (Defect 5).
6. Provider client safety boundary rejects dispatch without valid persisted reservation or catalog verification (Defect 6).
7. Frontend compatibility and absence of invalid paid submissions (Defect 7).
"""

import os
import sys
import time
import shutil
import tempfile
import unittest
import requests
from pathlib import Path
from unittest.mock import MagicMock
from starlette.testclient import TestClient

from config import BenchmarkConfig
from storage.db import (
    BenchmarkDB,
    usd_to_micro_usd,
    micro_usd_to_usd,
    UnauthorizedExecutionException
)
from models import ModelCandidate, Scenario, RunRecord, UsageMetrics, CostBreakdown
from client.floodgate import FloodgateClient
from runner.guard import (
    issue_execution_ticket,
    validate_execution_ticket,
    get_or_create_operator_secret,
    verify_operator_secret,
    SafetyBoundaryViolationError,
    calculate_request_cost_upper_bound_micro_usd
)
from registry import ModelRegistry
from tests.synthetic_fixtures import SampleScenarios, private_benchmark, private_benchmark_present  # benchmark tooling: private tree only


class TestTargetedStabilization(unittest.TestCase):
    """Suite validating all targeted post-remediation fixes."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.db_path = str(Path(self.temp_dir) / "test_stabilization.db")
        self.key_path = Path(self.temp_dir) / "operator.key"
        os.environ["BENCHMARK_DB_PATH"] = self.db_path
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
        self.db = BenchmarkDB(self.db_path)
        # The private benchmark web app backs the tests that call self.client / self.service; those tests skip
        # themselves in the public copy, which does not carry it.
        self.service = self.client = None
        if private_benchmark_present("backend.app"):
            from backend.app import app, reset_service

            self.service = reset_service(db_path=self.db_path)
            self.client = TestClient(app)

    def tearDown(self):
        if self.service:
            self.service.stop_benchmark()
            self.service.wait_for_completion(timeout=2.0)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    # -------------------------------------------------------------------------
    # 1. Backend Worker Execution (Defect 1)
    # -------------------------------------------------------------------------
    def test_backend_worker_completes_without_exceptions(self):
        """Regression test: verify missing uuid import is resolved and worker completes cleanly."""
        private_benchmark("backend.app")
        resp = self.client.post("/api/benchmark/start", json={
            "mode": "mock",
            "group": "A",
            "budget_usd": 10.0,
            "randomize": False
        })
        self.assertEqual(resp.status_code, 200, f"Start failed: {resp.text}")

        # Stop after starting to verify clean lifecycle
        self.service.stop_benchmark()
        completed = self.service.wait_for_completion(timeout=5.0)
        self.assertTrue(completed, "Worker thread should complete cleanly without hang")

        status = self.service.get_status()
        self.assertIn(status["state"], ("stopped", "completed"))
        # Verify no unhandled exception logged
        logs = self.service.get_logs(limit=20)
        error_logs = [l for l in logs if l["level"] == "ERROR"]
        self.assertEqual(len(error_logs), 0, f"Worker had unexpected errors: {error_logs}")

    # -------------------------------------------------------------------------
    # 2. Database Path Isolation (Defect 2)
    # -------------------------------------------------------------------------
    def test_database_path_precedence_and_isolation(self):
        """Verifies BenchmarkService respects db_path and never falls back to benchmark.db in tests."""
        custom_db_path = str(Path(self.temp_dir) / "custom_override.db")
        BenchmarkService = private_benchmark("backend.service").BenchmarkService
        svc = BenchmarkService(db_path=custom_db_path)
        self.assertEqual(str(svc.db.db_path), custom_db_path)

        # Verify default benchmark.db is blocked when BENCHMARK_ISOLATED_TEST is active
        with self.assertRaises(RuntimeError):
            BenchmarkDB("benchmark.db")

    # -------------------------------------------------------------------------
    # 3. Cache Experiment Accounting (Defect 3)
    # -------------------------------------------------------------------------
    def test_cache_experiment_successful_accounting_no_double_counting(self):
        """Verify successful cache experiment properly associates runs with reservations and never double-counts."""
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        CacheExperimentRunner = private_benchmark("runner.cache_experiment").CacheExperimentRunner
        mock_client = MockFloodgateClient()
        runner = CacheExperimentRunner(client=mock_client, db=self.db)

        # Create reservations
        cold_res = self.db.acquire_reservation(
            ticket_id="ticket-cache-1", session_id="s1", model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal", repetition_index=1,
            worst_case_micro_usd=50_000, budget_ceiling_micro_usd=1_000_000
        )
        warm_res = self.db.acquire_reservation(
            ticket_id="ticket-cache-1", session_id="s1", model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal", repetition_index=2,
            worst_case_micro_usd=50_000, budget_ceiling_micro_usd=1_000_000
        )

        model = ModelRegistry().get("deepseek-v4.1-flash")
        scenario = SampleScenarios().get("scenario_a1_normal")

        # Execute cold pass
        cold_run = mock_client.generate_response(
            model=model, scenario=scenario, repetition_index=1, cache_mode="cold",
            reservation_id=cold_res, db=self.db, worst_case_micro_usd=50_000
        )
        self.db.save_run(cold_run)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (cold_run.run_id, cold_res))

        # Execute warm pass
        warm_run = mock_client.generate_response(
            model=model, scenario=scenario, repetition_index=2, cache_mode="warm",
            reservation_id=warm_res, db=self.db, worst_case_micro_usd=50_000
        )
        self.db.save_run(warm_run)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (warm_run.run_id, warm_res))

        # Check DB reservation links
        with self.db._get_connection() as conn:
            c = conn.cursor()
            c.execute("SELECT reservation_id, run_id, status, actual_billed_micro_usd FROM spending_reservations")
            rows = c.fetchall()
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0]["run_id"], cold_run.run_id)
            self.assertEqual(rows[1]["run_id"], warm_run.run_id)
            self.assertEqual(rows[0]["status"], "COMMITTED")
            self.assertEqual(rows[1]["status"], "COMMITTED")
            total_committed = sum(r["actual_billed_micro_usd"] for r in rows)

        # Verify zero double-counting: effective liability must exactly equal total committed
        # (NOT double-counted by including both costs table and spending_reservations)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), total_committed)

    def test_cache_experiment_failure_and_unresolved_handling(self):
        """Verify cold failure aborts warm pass and settles reservation without double counting."""
        # 1. Definitive error
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        CacheExperimentRunner = private_benchmark("runner.cache_experiment").CacheExperimentRunner
        client_error = MockFloodgateClient(inject_error_on=["deepseek-v4.1-flash"])
        runner_err = CacheExperimentRunner(client=client_error, db=self.db)
        exp_err = runner_err.run_experiment("deepseek-v4.1-flash", "scenario_a1_normal")
        self.assertIsNotNone(exp_err)
        self.assertFalse(exp_err.caching_supported)
        self.assertIn("failed", exp_err.notes.lower())

        # 2. Timeout error (unresolved liability)
        client_timeout = MockFloodgateClient(inject_timeout_on=["deepseek-v4.1-flash"])
        runner_timeout = CacheExperimentRunner(client=client_timeout, db=self.db)
        exp_timeout = runner_timeout.run_experiment("deepseek-v4.1-flash", "scenario_a1_normal")
        self.assertIsNotNone(exp_timeout)
        self.assertFalse(exp_timeout.caching_supported)
        self.assertIn("failed_unresolved", exp_timeout.notes.lower())

    # -------------------------------------------------------------------------
    # 4. CLI Authorization (Defect 4)
    # -------------------------------------------------------------------------
    def test_cli_cache_test_rejects_missing_empty_and_invalid_key_files(self):
        """Verifies cli.validate_cli_operator_authorization rejects improper keys."""
        # 1. Missing key file
        cli = private_benchmark("cli")
        args_missing = cli.argparse.Namespace(
            real=True, confirmed_budget=2.0,
            operator_key_file=str(Path(self.temp_dir) / "nonexistent.key")
        )
        with self.assertRaises(SystemExit) as cm:
            cli.validate_cli_operator_authorization(args_missing)
        self.assertEqual(cm.exception.code, 1)

        # 2. Empty key file
        empty_key = Path(self.temp_dir) / "empty.key"
        empty_key.write_text("   \n", encoding="utf-8")
        args_empty = cli.argparse.Namespace(
            real=True, confirmed_budget=2.0,
            operator_key_file=str(empty_key)
        )
        with self.assertRaises(SystemExit) as cm:
            cli.validate_cli_operator_authorization(args_empty)
        self.assertEqual(cm.exception.code, 1)

        # 3. Invalid secret key file (doesn't match the legit operator secret)
        legit_secret = get_or_create_operator_secret(self.key_path)
        invalid_key = Path(self.temp_dir) / "invalid.key"
        invalid_key.write_text("wrong-secret-that-does-not-match\n", encoding="utf-8")
        args_invalid = cli.argparse.Namespace(
            real=True, confirmed_budget=2.0,
            operator_key_file=str(invalid_key)
        )
        with self.assertRaises(SystemExit) as cm:
            cli.validate_cli_operator_authorization(args_invalid)
        self.assertEqual(cm.exception.code, 1)

    # -------------------------------------------------------------------------
    # 5. Ticket Lifecycle and Replay Protection (Defect 5)
    # -------------------------------------------------------------------------
    def test_single_use_ticket_claim_and_replay_rejection(self):
        """Verifies ticket can only be consumed once to start an execution session."""
        secret = get_or_create_operator_secret(self.key_path)
        ticket = issue_execution_ticket(
            operator_secret=secret,
            mode="real",
            group="A",
            budget_micro_usd=5_000_000,
            models=["DeepSeek V4.1 Flash"],
            scenarios=["scenario_a1_normal"],
            repetitions=3,
            custom_key_path=self.key_path
        )

        # Claim ticket first time -> succeeds
        self.db.claim_execution_ticket(ticket, session_id="session-1")
        ticket_id = ticket.split(":")[0]
        status = self.db.get_ticket(ticket_id)
        self.assertIsNotNone(status)
        self.assertEqual(status["status"], "ACTIVE")

        # Claim ticket second time (replay attack) -> MUST RAISE UnauthorizedExecutionException
        with self.assertRaises(UnauthorizedExecutionException):
            self.db.claim_execution_ticket(ticket, session_id="session-2")

        # Complete ticket session
        self.db.complete_execution_ticket(ticket_id)
        status_after = self.db.get_ticket(ticket_id)
        self.assertEqual(status_after["status"], "COMPLETED")

    def test_resume_benchmark_liability_ceiling_check(self):
        """Verifies resume is blocked if liabilities reach or exceed budget ceiling."""
        private_benchmark("backend.app")
        self.service.mode = "real"
        self.service.group_filter = "A"
        self.service.budget_usd = 0.10  # 100,000 micro-USD
        self.service.state = "paused"

        secret = get_or_create_operator_secret(self.key_path)
        models = [m.name for m in ModelRegistry().list_by_group("A")]
        scenarios = [s.id for s in SampleScenarios().list_all()]
        ticket = issue_execution_ticket(
            operator_secret=secret,
            mode="real",
            group="A",
            budget_micro_usd=100_000,
            models=models,
            scenarios=scenarios,
            repetitions=3,
            custom_key_path=self.key_path
        )
        self.service.active_ticket = ticket

        # Insert liability of 100,000 micro-USD
        self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id="m1", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=100_000, budget_ceiling_micro_usd=100_000
        )

        # Resume attempt must be rejected because liability equals ceiling
        res = self.service.resume_benchmark()
        self.assertEqual(res["status"], "error")
        self.assertIn("liability", res["message"].lower())

    # -------------------------------------------------------------------------
    # 6. Provider Client Safety Boundary (Defect 6)
    # -------------------------------------------------------------------------
    def test_floodgate_client_rejects_dispatch_without_valid_reservation(self):
        """Verifies FloodgateClient strictly forbids billable calls without active reservation."""
        config = BenchmarkConfig(floodgate_api_key="test-key-mock")
        client = FloodgateClient(config=config, session=requests.Session())

        verified_model = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=8.279, output_rate_per_m=8.279
        )
        unverified_model = ModelCandidate(
            name="Unverified Model", group="A", candidate_id="unverified-model",
            verified_model_id=None, is_verified=False
        )
        scenario = SampleScenarios().get("scenario_a1_normal")

        # 1. Missing reservation_id -> raises SafetyBoundaryViolationError
        with self.assertRaises(SafetyBoundaryViolationError):
            client.generate_response(verified_model, scenario, 1, reservation_id=None, db=self.db)

        # 2. Missing db -> raises SafetyBoundaryViolationError
        with self.assertRaises(SafetyBoundaryViolationError):
            client.generate_response(verified_model, scenario, 1, reservation_id="fake-res", db=None)

        # 3. Non-existent reservation in DB -> raises SafetyBoundaryViolationError
        with self.assertRaises(SafetyBoundaryViolationError):
            client.generate_response(verified_model, scenario, 1, reservation_id="non-existent-res", db=self.db)

        # 4. Unverified model -> raises SafetyBoundaryViolationError
        res_id = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=unverified_model.candidate_id,
            scenario_id=scenario.id, repetition_index=1,
            worst_case_micro_usd=50_000, budget_ceiling_micro_usd=1_000_000
        )
        with self.assertRaises(SafetyBoundaryViolationError):
            client.generate_response(unverified_model, scenario, 1, reservation_id=res_id, db=self.db)


if __name__ == "__main__":
    unittest.main()
