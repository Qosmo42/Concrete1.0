"""Automated test suite verifying safety remediation (SEC-01 through SEC-09).

Tests:
1. Integer micro-USD financial ledger correctness & zero double-counting.
2. Atomic SQLite reservation & budget ceiling halt.
3. Prevention of duplicate run dispatch.
4. Multiprocess concurrency serialization on SQLite.
5. Crash recovery distinguishing pre-dispatch vs post-dispatch liabilities.
6. Crash recovery never touching living processes.
7. Ambiguous 504/timeout settling as unresolved liabilities without retries.
8. Fail-closed cost upper-bound on unverified catalog rates.
9. Local operator authorization and ticket scope binding.
10. Rejection of unauthorized API and CLI attempts.
11. Preservation of existing offline mock workflows.
"""

import os
import sys
import time
import shutil
import tempfile
import unittest
import multiprocessing
import requests
from typing import Any
from unittest.mock import MagicMock, patch
from pathlib import Path
from decimal import Decimal

from storage.db import BenchmarkDB, is_pid_alive, get_system_boot_time
from client.floodgate import FloodgateClient
from models import ModelCandidate, Scenario, RunRecord, UsageMetrics, CostBreakdown
from runner.guard import (
    usd_to_micro_usd,
    micro_usd_to_usd,
    BudgetExceededException,
    DuplicateDispatchException,
    IndeterminateCostCeilingError,
    UnauthorizedExecutionException,
    SafetyBoundaryViolationError,
    calculate_request_cost_upper_bound_micro_usd,
    issue_execution_ticket,
    validate_execution_ticket,
    get_or_create_operator_secret,
    verify_operator_secret
)
from config import BenchmarkConfig
from starlette.testclient import TestClient
from tests.synthetic_fixtures import private_benchmark, private_benchmark_present  # benchmark tooling: private tree only


def _concurrent_reservation_worker(
    db_path: str,
    ticket_id: str,
    budget_micro: int,
    cost_micro: int,
    start_barrier: Any,
    hold_event: Any,
    result_queue: multiprocessing.Queue
):
    """Worker process attempting atomic reservation while synchronized with peer process."""
    db = BenchmarkDB(db_path)
    session_id = f"proc-{os.getpid()}"
    try:
        start_barrier.wait(timeout=5.0)
        res_id = db.acquire_reservation(
            ticket_id=ticket_id,
            session_id=session_id,
            model_id=f"model-p{os.getpid()}",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            worst_case_micro_usd=cost_micro,
            budget_ceiling_micro_usd=budget_micro
        )
        result_queue.put(("SUCCESS", res_id))
    except BudgetExceededException as e:
        result_queue.put(("BUDGET_EXCEEDED", str(e)))
    except Exception as e:
        result_queue.put(("ERROR", str(e)))
    finally:
        # Keep worker process alive until parent inspects both reservations
        hold_event.wait(timeout=5.0)


class TestSafetyRemediation(unittest.TestCase):
    """Test suite validating all safety remediations."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.db_path = str(Path(self.temp_dir) / "test_safety.db")
        self.key_path = Path(self.temp_dir) / "operator.key"
        os.environ["BENCHMARK_DB_PATH"] = self.db_path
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
        if hasattr(self, 'service') and self.service:
            self.service.stop_benchmark()
            self.service.wait_for_completion(timeout=1.0)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_1_integer_micro_usd_and_no_double_counting(self):
        """Verifies integer micro-USD conversion and non-overlapping liability calculation."""
        # 1. USD conversions
        self.assertEqual(usd_to_micro_usd(1.0), 1_000_000)
        self.assertEqual(usd_to_micro_usd(0.01035), 10350)
        self.assertEqual(micro_usd_to_usd(1_000_000), 1.0)
        self.assertEqual(micro_usd_to_usd(10350), 0.01035)

        # 2. Insert legacy completed run in costs (without spending_reservations row)
        legacy_run = RunRecord(
            run_id="legacy-run-1",
            group="A",
            model_name="Legacy Model",
            model_id="legacy-model",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            is_mock=False,
            cost=CostBreakdown(actual_billed_cost_usd=0.05, is_actual_billed=True)
        )
        self.db.save_run(legacy_run)

        # 3. Insert a COMMITTED reservation (linked to a new run)
        res_committed = self.db.acquire_reservation(
            ticket_id="ticket-1", session_id="s1", model_id="m1", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=100_000, budget_ceiling_micro_usd=1_000_000
        )
        new_run = RunRecord(
            run_id="new-run-1",
            group="A",
            model_name="New Model",
            model_id="m1",
            scenario_id="s1",
            repetition_index=1,
            status="completed",
            is_mock=False,
            cost=CostBreakdown(actual_billed_cost_usd=0.04, is_actual_billed=True)
        )
        self.db.save_run(new_run)
        self.db.settle_reservation(res_committed, "COMMITTED", actual_billed_micro_usd=40_000, run_id="new-run-1")

        # 4. Insert an active PENDING reservation
        self.db.acquire_reservation(
            ticket_id="ticket-1", session_id="s1", model_id="m2", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )

        # 5. Insert an UNRESOLVED_LIABILITY reservation
        res_unresolved = self.db.acquire_reservation(
            ticket_id="ticket-1", session_id="s1", model_id="m3", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=120_000, budget_ceiling_micro_usd=1_000_000
        )
        self.db.settle_reservation(res_unresolved, "UNRESOLVED_LIABILITY", actual_billed_micro_usd=None)

        # Total expected:
        # Legacy: 50,000 micro-USD ($0.05)
        # Committed: 40,000 micro-USD ($0.04)
        # Pending: 80,000 micro-USD ($0.08)
        # Unresolved: 120,000 micro-USD ($0.12)
        # Sum = 290,000 micro-USD ($0.29)
        total_liability = self.db.get_effective_liability_micro_usd()
        self.assertEqual(total_liability, 290_000, f"Expected 290,000 micro-USD, got {total_liability}")
        self.assertAlmostEqual(self.db.get_real_spent_usd(), 0.29, places=4)

    def test_2_atomic_reservation_halts_when_budget_exceeded(self):
        """Verifies reservation is rejected before execution when worst-case cost exceeds ceiling."""
        budget_micro = 100_000  # $0.10
        # Acquire reservation consuming 80,000 micro-USD ($0.08)
        self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id="m1", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=80_000, budget_ceiling_micro_usd=budget_micro
        )

        # Next reservation requires 30,000 micro-USD ($0.03) -> Total 110,000 > 100,000 -> must raise BudgetExceededException
        with self.assertRaises(BudgetExceededException):
            self.db.acquire_reservation(
                ticket_id="t1", session_id="s1", model_id="m2", scenario_id="s1",
                repetition_index=1, worst_case_micro_usd=30_000, budget_ceiling_micro_usd=budget_micro
            )

        # Verify liability remains 80,000 micro-USD
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 80_000)

    def test_3_duplicate_dispatch_prevention(self):
        """Verifies that an item with active reservation or completed run cannot be reserved again."""
        # Acquire reservation for (m1, s1, rep 1)
        self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id="m1", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=10_000, budget_ceiling_micro_usd=1_000_000
        )

        # Attempt to acquire duplicate reservation for same item
        with self.assertRaises(DuplicateDispatchException):
            self.db.acquire_reservation(
                ticket_id="t1", session_id="s1", model_id="m1", scenario_id="s1",
                repetition_index=1, worst_case_micro_usd=10_000, budget_ceiling_micro_usd=1_000_000
            )

    def test_4_multiprocess_concurrency_serialization(self):
        """Spawns 2 separate OS processes to test SQLite cross-process transaction locking."""
        budget_micro = 100_000  # $0.10
        cost_micro = 60_000    # $0.06 each (only 1 can fit)
        queue = multiprocessing.Queue()
        start_barrier = multiprocessing.Barrier(2)
        hold_event = multiprocessing.Event()

        p1 = multiprocessing.Process(
            target=_concurrent_reservation_worker,
            args=(self.db_path, "ticket-mp", budget_micro, cost_micro, start_barrier, hold_event, queue)
        )
        p2 = multiprocessing.Process(
            target=_concurrent_reservation_worker,
            args=(self.db_path, "ticket-mp", budget_micro, cost_micro, start_barrier, hold_event, queue)
        )

        p1.start()
        p2.start()

        try:
            results = [queue.get(timeout=5) for _ in range(2)]
            # While both workers are alive (held on hold_event), verify active liability is 60,000
            self.assertEqual(self.db.get_effective_liability_micro_usd(), 60_000)
        finally:
            hold_event.set()
            p1.join(timeout=5)
            p2.join(timeout=5)

        statuses = [r[0] for r in results]
        self.assertIn("SUCCESS", statuses, f"One process must successfully reserve, got {results}")
        self.assertIn("BUDGET_EXCEEDED", statuses, f"Second process must fail closed due to budget ceiling, got {results}")

        # Now that both workers have exited without network dispatch, reconcile_orphaned_reservations releases it
        reconciled = self.db.reconcile_orphaned_reservations()
        self.assertEqual(reconciled, 1)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 0)

    def test_5_crash_recovery_pre_dispatch_vs_post_dispatch(self):
        """Verifies pre-dispatch crash recovers to RELEASED, post-dispatch to UNRESOLVED_LIABILITY."""
        dead_pid = 999999  # Guaranteed non-existent PID
        now = time.time()

        with self.db._get_connection() as conn:
            # Pre-dispatch (dispatched=0)
            conn.execute("""
                INSERT INTO spending_reservations (
                    reservation_id, ticket_id, session_id, owner_pid, owner_boot_time,
                    model_id, scenario_id, repetition_index, reserved_micro_usd,
                    status, dispatched_to_network, created_at, updated_at
                ) VALUES ('res-crashed-pre', 't1', 's1', ?, 0.0, 'm1', 's1', 1, 50000, 'PENDING', 0, '2026-01-01', '2026-01-01')
            """, (dead_pid,))
            # Post-dispatch (dispatched=1)
            conn.execute("""
                INSERT INTO spending_reservations (
                    reservation_id, ticket_id, session_id, owner_pid, owner_boot_time,
                    model_id, scenario_id, repetition_index, reserved_micro_usd,
                    status, dispatched_to_network, created_at, updated_at
                ) VALUES ('res-crashed-post', 't1', 's1', ?, 0.0, 'm2', 's1', 1, 75000, 'PENDING', 1, '2026-01-01', '2026-01-01')
            """, (dead_pid,))
            conn.commit()

        reconciled = self.db.reconcile_orphaned_reservations()
        self.assertEqual(reconciled, 2)

        with self.db._get_connection() as conn:
            c = conn.cursor()
            c.execute("SELECT status FROM spending_reservations WHERE reservation_id = 'res-crashed-pre'")
            self.assertEqual(c.fetchone()["status"], "RELEASED")
            c.execute("SELECT status FROM spending_reservations WHERE reservation_id = 'res-crashed-post'")
            self.assertEqual(c.fetchone()["status"], "UNRESOLVED_LIABILITY")

        # Effective liability must include the post-dispatch liability (75,000 micro-USD)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 75_000)

    def test_6_crash_recovery_preserves_living_process(self):
        """Verifies that an active reservation owned by the current living PID is never released."""
        my_pid = os.getpid()
        self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id="m-alive", scenario_id="s1",
            repetition_index=1, worst_case_micro_usd=25_000, budget_ceiling_micro_usd=1_000_000
        )

        reconciled = self.db.reconcile_orphaned_reservations()
        self.assertEqual(reconciled, 0, "Living process reservation must not be reconciled")
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 25_000)

    def test_7_ambiguous_504_settles_as_unresolved_liability_no_retry(self):
        """Verifies timeout settles as UNRESOLVED_LIABILITY and does not retry blindly."""
        model = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=8.279, output_rate_per_m=8.279
        )
        scenario = Scenario(
            id="scenario_a1_normal", group="A", category="normal", title="T",
            description="D", system_prompt="Sys", user_prompt="User", expected_output_format="json"
        )
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        client = MockFloodgateClient(inject_timeout_on=["deepseek-v4.1-flash:scenario_a1_normal"])

        res_id = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id, scenario_id=scenario.id,
            repetition_index=1, worst_case_micro_usd=50_000, budget_ceiling_micro_usd=1_000_000
        )

        run = client.generate_response(
            model=model, scenario=scenario, repetition_index=1,
            reservation_id=res_id, db=self.db, worst_case_micro_usd=50_000
        )

        self.assertEqual(run.status, "failed_unresolved")
        self.assertIsNotNone(run.cost.estimated_cost_usd, "Must retain estimated cost liability")

        # Verify reservation status in DB
        with self.db._get_connection() as conn:
            c = conn.cursor()
            c.execute("SELECT status FROM spending_reservations WHERE reservation_id = ?", (res_id,))
            self.assertEqual(c.fetchone()["status"], "UNRESOLVED_LIABILITY")

        # Spend ledger must retain liability
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 50_000)

    def test_8_fail_closed_on_unverified_model_rates(self):
        """Verifies calculate_request_cost_upper_bound_micro_usd refuses unverified candidates."""
        unverified_model = ModelCandidate(
            name="Unverified Model", group="A", candidate_id="unverified-model",
            verified_model_id=None, is_verified=False,
            input_rate_per_m=None, output_rate_per_m=None
        )
        scenario = Scenario(
            id="scenario_a1_normal", group="A", category="normal", title="T",
            description="D", system_prompt="Sys", user_prompt="User", expected_output_format="json"
        )

        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(unverified_model, scenario)

    def test_9_local_operator_authorization_and_ticket_binding(self):
        """Verifies ticket issuance and strict scope validation."""
        secret = get_or_create_operator_secret(self.key_path)
        self.assertTrue(verify_operator_secret(secret, self.key_path))
        self.assertFalse(verify_operator_secret("bad-secret", self.key_path))

        models = ["DeepSeek V4.1 Flash", "GPT-6 Luna"]
        scenarios = ["scenario_a1_normal"]
        budget_micro = 5_000_000  # $5.00

        # Issue ticket
        ticket = issue_execution_ticket(
            operator_secret=secret,
            mode="real",
            group="A",
            budget_micro_usd=budget_micro,
            models=models,
            scenarios=scenarios,
            repetitions=3,
            custom_key_path=self.key_path
        )
        self.assertIsNotNone(ticket)

        # Validate ticket: exact match succeeds
        valid, msg = validate_execution_ticket(
            ticket=ticket,
            expected_mode="real",
            expected_group="A",
            budget_micro_usd=budget_micro,
            models=models,
            scenarios=scenarios,
            repetitions=3,
            custom_key_path=self.key_path
        )
        self.assertTrue(valid, msg)

        # Validate ticket: altered budget ($6.00 > $5.00) fails
        valid_budget, _ = validate_execution_ticket(
            ticket=ticket,
            expected_mode="real",
            expected_group="A",
            budget_micro_usd=6_000_000,
            models=models,
            scenarios=scenarios,
            repetitions=3,
            custom_key_path=self.key_path
        )
        self.assertFalse(valid_budget)

        # Validate ticket: altered scope (extra model) fails
        valid_scope, _ = validate_execution_ticket(
            ticket=ticket,
            expected_mode="real",
            expected_group="A",
            budget_micro_usd=budget_micro,
            models=models + ["Rogue Model"],
            scenarios=scenarios,
            repetitions=3,
            custom_key_path=self.key_path
        )
        self.assertFalse(valid_scope)

    def test_10_unauthorized_api_access_blocked(self):
        """Verifies that API start without valid ticket is rejected."""
        private_benchmark("backend.app")
        # 1. Start with confirm_paid=True but no ticket -> 400
        resp = self.client.post("/api/benchmark/start", json={
            "mode": "real",
            "group": "A",
            "budget_usd": 10.0,
            "confirm_paid": True
        })
        self.assertEqual(resp.status_code, 400)
        self.assertIn("execution ticket", resp.json()["detail"].lower())

        # 2. Authorize endpoint with invalid secret -> 403
        resp_auth = self.client.post("/api/benchmark/authorize", json={
            "operator_key": "wrong-secret-key",
            "mode": "real",
            "group": "A",
            "budget_usd": 10.0
        })
        self.assertEqual(resp_auth.status_code, 403)

    def test_11_mock_workflow_isolation(self):
        """Verifies offline mock workflow runs without paid calls and with $0 real spend."""
        config = BenchmarkConfig(max_budget_usd=10.0)
        BenchmarkExecutor = private_benchmark("runner.executor").BenchmarkExecutor
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        PlannedRun = private_benchmark("runner.planner").PlannedRun
        mock_client = MockFloodgateClient()
        executor = BenchmarkExecutor(client=mock_client, db=self.db, config=config)

        planned = [
            PlannedRun(1, "A", "GPT-6 Luna", "gpt-6-luna", "scenario_a1_normal", 1),
            PlannedRun(2, "A", "DeepSeek V4.1 Flash", "deepseek-v4.1-flash", "scenario_a1_normal", 1),
        ]

        summary = executor.run_plan(planned)
        self.assertEqual(summary["executed"], 2)
        self.assertEqual(self.db.get_real_spent_usd(), 0.0, "Mock execution must incur strictly $0 real spend")
        self.assertGreater(self.db.get_mock_simulated_spent_usd(), 0.0, "Mock simulated spend should be recorded")

    def test_12_f01_mock_to_real_namespace_isolation(self):
        """F-01: Completed mock runs must never block real runs, while duplicate real dispatch remains blocked."""
        config = BenchmarkConfig(max_budget_usd=10.0)
        BenchmarkExecutor = private_benchmark("runner.executor").BenchmarkExecutor
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        PlannedRun = private_benchmark("runner.planner").PlannedRun
        mock_client = MockFloodgateClient()
        executor = BenchmarkExecutor(client=mock_client, db=self.db, config=config)

        planned = [
            PlannedRun(1, "A", "DeepSeek V4.1 Flash", "deepseek-v4.1-flash", "scenario_a1_normal", 1),
        ]
        summary_mock = executor.run_plan(planned)
        self.assertEqual(summary_mock["executed"], 1)

        # Mock namespace sees it as completed
        mock_exists, mock_reason = self.db.has_completed_or_pending_run(
            model_name="DeepSeek V4.1 Flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            candidate_id="deepseek-v4.1-flash",
            is_mock=True,
            is_cache_experiment=False
        )
        self.assertTrue(mock_exists)
        self.assertEqual(mock_reason, "completed_run")

        # Real namespace must NOT be blocked by the completed mock run
        real_exists, real_reason = self.db.has_completed_or_pending_run(
            model_name="DeepSeek V4.1 Flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            candidate_id="deepseek-v4.1-flash",
            is_mock=False,
            is_cache_experiment=False
        )
        self.assertFalse(real_exists, f"Real run was blocked by mock run: {real_reason}")

        # Real reservation acquisition must succeed despite completed mock run
        res_id = self.db.acquire_reservation(
            ticket_id="ticket-real-1",
            session_id="sess-real-1",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=1_000_000,
            is_cache_experiment=False
        )
        self.assertIsNotNone(res_id)

        # Duplicate real reservation for the same item must remain blocked
        with self.assertRaises(DuplicateDispatchException):
            self.db.acquire_reservation(
                ticket_id="ticket-real-1",
                session_id="sess-real-1",
                model_id="deepseek-v4.1-flash",
                scenario_id="scenario_a1_normal",
                repetition_index=1,
                worst_case_micro_usd=50_000,
                budget_ceiling_micro_usd=1_000_000,
                is_cache_experiment=False
            )

    def test_13_f01_baseline_to_cache_namespace_isolation(self):
        """F-01: Cache experiments (rep 1 & 2) must never collide with baseline runs (rep 1 & 2)."""
        # 1. Acquire and settle a real baseline run for (deepseek-v4.1-flash, scenario_a1_normal, rep 1)
        base_res = self.db.acquire_reservation(
            ticket_id="t-base",
            session_id="s-base",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=1_000_000,
            is_cache_experiment=False
        )
        self.db.settle_reservation(base_res, "COMMITTED", actual_billed_micro_usd=12_000)
        base_run = RunRecord(
            run_id="real-base-1",
            group="A",
            model_name="DeepSeek V4.1 Flash",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            is_mock=False,
            is_cache_experiment=False,
            cost=CostBreakdown(actual_billed_cost_usd=0.012, is_actual_billed=True)
        )
        self.db.save_run(base_run, reservation_id=base_res)

        # 2. Cache experiment reservation for the same (model, scenario, rep 1) must NOT collide
        cache_res = self.db.acquire_reservation(
            ticket_id="t-cache",
            session_id="s-cache",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=1_000_000,
            is_cache_experiment=True
        )
        self.assertIsNotNone(cache_res)
        self.assertNotEqual(base_res, cache_res)

        # 3. Also acquire cache warm pass (rep 2) BEFORE baseline rep 2, then verify baseline rep 2 succeeds
        cache_warm_res = self.db.acquire_reservation(
            ticket_id="t-cache",
            session_id="s-cache",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=2,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=1_000_000,
            is_cache_experiment=True
        )
        self.assertIsNotNone(cache_warm_res)

        base_rep2_exists, _ = self.db.has_completed_or_pending_run(
            model_name="DeepSeek V4.1 Flash",
            scenario_id="scenario_a1_normal",
            repetition_index=2,
            candidate_id="deepseek-v4.1-flash",
            is_mock=False,
            is_cache_experiment=False
        )
        self.assertFalse(base_rep2_exists, "Cache experiment rep 2 must not block baseline rep 2")

        base_rep2_res = self.db.acquire_reservation(
            ticket_id="t-base",
            session_id="s-base",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=2,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=1_000_000,
            is_cache_experiment=False
        )
        self.assertIsNotNone(base_rep2_res)

    def test_14_f02_f11_http_200_null_and_malformed_response_settlement(self):
        """F-02 & F-11: Explicit JSON nulls, missing usage/quota, and malformed HTTP 200 responses."""
        cfg = BenchmarkConfig(floodgate_api_key="test-disposable-key")
        model = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=10.0, output_rate_per_m=10.0, minimum_usd=0.0,
            pricing_source="floodgate_catalog_verified"
        )
        scenario = Scenario(
            id="scenario_a1_normal", group="A", category="normal", title="T",
            description="D", system_prompt="Sys", user_prompt="User", expected_output_format="json"
        )

        # Case A: HTTP 200 with explicit JSON null for completion_tokens_details, prompt_tokens_details, and quota,
        # but valid prompt_tokens (1000) and completion_tokens (500) -> settles as COMMITTED ($0.015 = 15,000 micro-USD)
        mock_session_a = MagicMock()
        resp_a = MagicMock()
        resp_a.status_code = 200
        resp_a.headers = {}
        resp_a.json.return_value = {
            "choices": [{"message": {"content": "{\"ok\": true}"}}],
            "usage": {
                "prompt_tokens": 1000,
                "completion_tokens": 500,
                "total_tokens": 1500,
                "completion_tokens_details": None,
                "prompt_tokens_details": None
            },
            "quota": None
        }
        mock_session_a.post.return_value = resp_a
        client_a = FloodgateClient(config=cfg, session=mock_session_a)

        res_a = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=1,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        run_a = client_a.generate_response(
            model=model, scenario=scenario, repetition_index=1,
            reservation_id=res_a, db=self.db, worst_case_micro_usd=80_000
        )
        self.assertEqual(run_a.status, "completed")
        self.assertEqual(run_a.metrics.input_tokens, 1000)
        self.assertEqual(run_a.metrics.output_tokens, 500)
        self.assertIsNone(run_a.metrics.reasoning_tokens)
        self.assertIsNone(run_a.metrics.cache_read_tokens)
        self.assertFalse(run_a.cost.is_actual_billed)
        self.assertIsNone(run_a.cost.actual_billed_cost_usd)
        self.assertAlmostEqual(run_a.cost.estimated_cost_usd, 0.015, places=6)

        # Verify request payload uses single max_tokens parameter without max_completion_tokens (F-11)
        sent_payload = mock_session_a.post.call_args.kwargs["json"]
        self.assertEqual(sent_payload["max_tokens"], 4096)
        self.assertNotIn("max_completion_tokens", sent_payload)

        with self.db._get_connection() as conn:
            row_a = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_a,)).fetchone()
            self.assertEqual(row_a["status"], "COMMITTED")
            self.assertEqual(row_a["actual_billed_micro_usd"], 15_000)

        # Case B: HTTP 200 with missing/null usage AND missing/null quota -> must NOT invent synthetic 1000/500 tokens;
        # must settle as UNRESOLVED_LIABILITY retaining full 80,000 micro-USD ceiling
        mock_session_b = MagicMock()
        resp_b = MagicMock()
        resp_b.status_code = 200
        resp_b.headers = {}
        resp_b.json.return_value = {
            "choices": [{"message": {"content": "{\"ok\": true}"}}],
            "usage": None,
            "quota": None
        }
        mock_session_b.post.return_value = resp_b
        client_b = FloodgateClient(config=cfg, session=mock_session_b)

        res_b = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=2,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        run_b = client_b.generate_response(
            model=model, scenario=scenario, repetition_index=2,
            reservation_id=res_b, db=self.db, worst_case_micro_usd=80_000
        )
        self.assertEqual(run_b.status, "failed_unresolved")
        self.assertEqual(mock_session_b.post.call_count, 1, "Must not retry after ambiguous HTTP 200")
        with self.db._get_connection() as conn:
            row_b = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_b,)).fetchone()
            self.assertEqual(row_b["status"], "UNRESOLVED_LIABILITY")
            self.assertIsNone(row_b["actual_billed_micro_usd"])

        # Case C: HTTP 200 with malformed quota string ("quota": "not-a-float") -> UNRESOLVED_LIABILITY
        mock_session_c = MagicMock()
        resp_c = MagicMock()
        resp_c.status_code = 200
        resp_c.headers = {}
        resp_c.json.return_value = {
            "choices": [{"message": {"content": "{\"ok\": true}"}}],
            "usage": {"prompt_tokens": 100, "completion_tokens": 50},
            "quota": "malformed-quota"
        }
        mock_session_c.post.return_value = resp_c
        client_c = FloodgateClient(config=cfg, session=mock_session_c)

        res_c = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=3,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        run_c = client_c.generate_response(
            model=model, scenario=scenario, repetition_index=3,
            reservation_id=res_c, db=self.db, worst_case_micro_usd=80_000
        )
        self.assertEqual(run_c.status, "failed_unresolved")
        with self.db._get_connection() as conn:
            row_c = conn.execute("SELECT status FROM spending_reservations WHERE reservation_id = ?", (res_c,)).fetchone()
            self.assertEqual(row_c["status"], "UNRESOLVED_LIABILITY")

        # Total liability = 15,000 (res_a COMMITTED) + 80,000 (res_b UNRESOLVED) + 80,000 (res_c UNRESOLVED) = 175,000
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 175_000)

    def test_15_f02_f11_http_429_500_504_timeout_and_retry_latency(self):
        """F-02 & F-11: Verify HTTP 429 retry latency reset, HTTP 500, HTTP 504, and Timeout liability retention."""
        cfg = BenchmarkConfig(floodgate_api_key="test-disposable-key", retry_backoff_base=0.05)
        model = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=10.0, output_rate_per_m=10.0, minimum_usd=0.0,
            pricing_source="floodgate_catalog_verified"
        )
        scenario = Scenario(
            id="scenario_a1_normal", group="A", category="normal", title="T",
            description="D", system_prompt="Sys", user_prompt="User", expected_output_format="json"
        )

        # 1. HTTP 429 (unbilled) followed by HTTP 200: retries once and resets attempt timer after backoff
        resp_429 = MagicMock()
        resp_429.status_code = 429
        resp_429.headers = {}
        resp_429.text = '{"error": "rate_limited"}'
        resp_429.json.return_value = {"error": "rate_limited"}

        resp_200 = MagicMock()
        resp_200.status_code = 200
        resp_200.headers = {"x-quota-used": "5000"}  # $0.01 = 10,000 micro-USD
        resp_200.json.return_value = {
            "choices": [{"message": {"content": "{\"ok\": true}"}}],
            "usage": {"prompt_tokens": 500, "completion_tokens": 500, "total_tokens": 1000}
        }

        mock_session_429 = MagicMock()
        mock_session_429.post.side_effect = [resp_429, resp_200]
        client_429 = FloodgateClient(config=cfg, session=mock_session_429)

        res_1 = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=1,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        with patch("client.floodgate.time.sleep") as mock_sleep:
            run_1 = client_429.generate_response(
                model=model, scenario=scenario, repetition_index=1,
                reservation_id=res_1, db=self.db, worst_case_micro_usd=80_000
            )
            self.assertEqual(mock_sleep.call_count, 1)

        self.assertEqual(run_1.status, "completed")
        self.assertEqual(run_1.metrics.retry_count, 1)
        self.assertLess(run_1.metrics.execution_latency_ms, 50.0)

        # 2. HTTP 500: ambiguous server error -> zero retries, UNRESOLVED_LIABILITY
        resp_500 = MagicMock()
        resp_500.status_code = 500
        resp_500.headers = {}
        resp_500.text = "Internal Server Error"
        mock_session_500 = MagicMock()
        mock_session_500.post.return_value = resp_500
        client_500 = FloodgateClient(config=cfg, session=mock_session_500)

        res_2 = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=2,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        run_2 = client_500.generate_response(
            model=model, scenario=scenario, repetition_index=2,
            reservation_id=res_2, db=self.db, worst_case_micro_usd=80_000
        )
        self.assertEqual(run_2.status, "failed_unresolved")
        self.assertEqual(mock_session_500.post.call_count, 1, "HTTP 500 must never automatically retry")

        # 3. HTTP 504: gateway timeout -> zero retries, UNRESOLVED_LIABILITY
        resp_504 = MagicMock()
        resp_504.status_code = 504
        resp_504.headers = {}
        resp_504.text = "Gateway Timeout"
        mock_session_504 = MagicMock()
        mock_session_504.post.return_value = resp_504
        client_504 = FloodgateClient(config=cfg, session=mock_session_504)

        res_3 = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=model.candidate_id,
            scenario_id=scenario.id, repetition_index=3,
            worst_case_micro_usd=80_000, budget_ceiling_micro_usd=1_000_000
        )
        run_3 = client_504.generate_response(
            model=model, scenario=scenario, repetition_index=3,
            reservation_id=res_3, db=self.db, worst_case_micro_usd=80_000
        )
        self.assertEqual(run_3.status, "failed_unresolved")
        self.assertEqual(mock_session_504.post.call_count, 1, "HTTP 504 must never automatically retry")

        # 4. requests.exceptions.Timeout -> zero retries, UNRESOLVED_LIABILITY
        mock_session_to = MagicMock()
        mock_session_to.post.side_effect = requests.exceptions.ReadTimeout("Read timed out")
        client_to = FloodgateClient(config=cfg, session=mock_session_to)

        res_4 = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id="gpt-6-luna",
            scenario_id=scenario.id, repetition_index=1,
            worst_case_micro_usd=90_000, budget_ceiling_micro_usd=1_000_000
        )
        luna_model = ModelCandidate(
            name="GPT-6 Luna", group="A", candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna", is_verified=True,
            input_rate_per_m=5.0, output_rate_per_m=15.0, minimum_usd=0.0,
            pricing_source="floodgate_catalog_verified"
        )
        run_4 = client_to.generate_response(
            model=luna_model, scenario=scenario, repetition_index=1,
            reservation_id=res_4, db=self.db, worst_case_micro_usd=90_000
        )
        self.assertEqual(run_4.status, "failed_unresolved")
        self.assertEqual(mock_session_to.post.call_count, 1, "Timeout must never automatically retry")

        # Liability = 10,000 (res_1) + 80,000 (res_2) + 80,000 (res_3) + 90,000 (res_4) = 260,000
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 260_000)

    def test_16_f08_reservation_model_id_mismatch_rejection(self):
        """F-08: FloodgateClient must reject dispatch if reserved model_id != ModelCandidate.candidate_id."""
        cfg = BenchmarkConfig(floodgate_api_key="test-disposable-key")
        mock_session = MagicMock()
        client = FloodgateClient(config=cfg, session=mock_session)

        cheap_model = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=1.0, output_rate_per_m=1.0,
            pricing_source="floodgate_catalog_verified"
        )
        expensive_model = ModelCandidate(
            name="Claude Opus 5.5", group="B", candidate_id="claude-opus-5.5",
            verified_model_id="claude-opus-5.5", is_verified=True,
            input_rate_per_m=15.0, output_rate_per_m=75.0,
            pricing_source="floodgate_catalog_verified"
        )
        scenario = Scenario(
            id="scenario_a1_normal", group="A", category="normal", title="T",
            description="D", system_prompt="Sys", user_prompt="User", expected_output_format="json"
        )

        # Reserve for cheap_model
        res_id = self.db.acquire_reservation(
            ticket_id="t1", session_id="s1", model_id=cheap_model.candidate_id,
            scenario_id=scenario.id, repetition_index=1,
            worst_case_micro_usd=10_000, budget_ceiling_micro_usd=1_000_000
        )

        # Attempt to dispatch expensive_model using cheap_model's reservation -> MUST REJECT pre-dispatch
        with self.assertRaises(SafetyBoundaryViolationError) as ctx:
            client.generate_response(
                model=expensive_model,
                scenario=scenario,
                repetition_index=1,
                reservation_id=res_id,
                db=self.db,
                worst_case_micro_usd=10_000
            )
        self.assertIn("model mismatch", str(ctx.exception).lower())
        self.assertEqual(mock_session.post.call_count, 0, "Mismatch must be rejected before any network call")

        with self.db._get_connection() as conn:
            row = conn.execute(
                "SELECT status, dispatched_to_network FROM spending_reservations WHERE reservation_id = ?",
                (res_id,)
            ).fetchone()
            self.assertEqual(row["status"], "PENDING")
            self.assertEqual(row["dispatched_to_network"], 0)

    def test_17_f15_offline_network_isolation_and_no_external_fonts(self):
        """F-15: Verifies Selenium telemetry suppression env vars and absence of external font URLs in frontend HTML."""
        # Every test module that drives a browser through Selenium turns its telemetry and downloads off before it
        # imports Selenium. (Checked in the sources: whether this process has imported one of them depends on order.)
        import re

        tests_dir = Path(__file__).parent
        users = [f for f in sorted(tests_dir.glob("*.py"))
                 if re.search(r"^\s*(from|import) selenium", f.read_text(encoding="utf-8"), re.M)]
        for f in users:  # none in the public source tree, which has no browser-driven tests
            text = f.read_text(encoding="utf-8")
            first_import = re.search(r"^\s*(from|import) selenium", text, re.M).start()
            for var in ("SE_AVOID_STATS", "SE_OFFLINE"):
                setting = text.find(f'os.environ["{var}"] = "true"')
                self.assertTrue(0 <= setting < first_import, f"{f.name} must set {var} before importing Selenium")

        repo_root = Path(__file__).parent.parent
        for rel_html in ("frontend/index.html", "frontend/dist/index.html"):
            html_path = repo_root / rel_html
            self.assertTrue(html_path.exists(), f"Missing {rel_html}")
            content = html_path.read_text(encoding="utf-8")
            self.assertNotIn("fonts.googleapis.com", content)
            self.assertNotIn("fonts.gstatic.com", content)
            self.assertNotIn("plausible.io", content)
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)

    def test_18_90_run_baseline_and_roster_preservation(self):
        """Verifies all 10 models (4 Luna + 6 Sol), 6 scenarios, and 90-run baseline plan are preserved and do not block real runs."""
        private_benchmark("runner.planner")  # benchmark planner, loader and reports: private tree only
        from runner.planner import RunPlanner
        from registry import ModelRegistry
        from scenarios.loader import ScenarioLoader
        from reports.generator import BenchmarkReportGenerator

        registry = ModelRegistry()
        loader = ScenarioLoader()
        self.assertEqual(len(registry.list_all()), 10)
        self.assertEqual(len(registry.list_group_a()), 4)
        self.assertEqual(len(registry.list_group_b()), 6)
        self.assertIsNone(registry.get("qwen3.8-flash"))
        self.assertEqual(len(loader.list_all()), 6)

        planner = RunPlanner(registry=registry, scenario_loader=loader, db=self.db)
        plan = planner.generate_plan()
        summary = planner.summarize_plan(plan)
        self.assertEqual(summary["total_runs"], 90)
        self.assertEqual(summary["group_a_runs"], 36)
        self.assertEqual(summary["group_b_runs"], 54)
        self.assertTrue(all(p.candidate_id != "qwen3.8-flash" for p in plan))

        # Execute full 90-run mock baseline on isolated DB
        BenchmarkExecutor = private_benchmark("runner.executor").BenchmarkExecutor
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        executor = BenchmarkExecutor(
            client=MockFloodgateClient(),
            db=self.db,
            config=BenchmarkConfig(max_budget_usd=10.0)
        )
        exec_summary = executor.run_plan(plan)
        self.assertEqual(exec_summary["executed"], 90)
        self.assertEqual(exec_summary["failed"], 0)
        self.assertEqual(self.db.get_real_spent_usd(), 0.0)

        report_md = BenchmarkReportGenerator(self.db).generate_report(output_path=None, is_mock=True)
        self.assertIn("10 Candidates (4 Luna + 6 Sol)", report_md)
        self.assertIn("90 Runs (36 Luna + 54 Sol)", report_md)
        self.assertNotIn("Qwen3.8 Flash", report_md)

        # Even after all 90 mock baseline runs are completed, real runs must remain unblocked (F-01)
        first_item = plan[0]
        real_blocked, _ = self.db.has_completed_or_pending_run(
            model_name=first_item.model_name,
            scenario_id=first_item.scenario_id,
            repetition_index=first_item.repetition_index,
            candidate_id=first_item.candidate_id,
            is_mock=False,
            is_cache_experiment=False
        )
        self.assertFalse(real_blocked)


if __name__ == "__main__":
    unittest.main()
