"""Focused automated integration tests for the complete Luna-Sol local workflow
and legacy paid-dispatch owner-freeze enforcement.

Covers:
  1. End-to-end collaborative LedgerLite demonstration (Luna plan -> validation ->
     Luna-to-Sol handoff -> bubblewrap failure -> bounded 1-turn self-correction ->
     re-verification -> Sol-to-Luna state return -> restart/recovery -> 5-minute
     unanswered human approval timeout alert + independent task continuation ->
     explicit human approval -> dependent task completion -> verified final report).
  2. Crash recovery while a task is IN_PROGRESS (no duplicate execution of completed tasks;
     pending human approvals never auto-approved).
  3. Sol unavailable safe-stop under R3 (3 transient failures -> disabled gemini-4-argon
     NEVER dispatched -> SAFE_STOP_NO_QUALIFIED_FALLBACK + durable OperatorAlert).
  4. Anti-privilege-escalation & anti-self-certification invariants (DAG cycle rejection,
     scope/forbidden-path rejection, missing mandatory human gate rejection, static security
     scan blocking eval(), DB rejecting COMPLETED without verified_pass & human approval).
  5. Legacy CLI, FastAPI backend, and service paid-dispatch freeze enforcement
     (`paid_benchmark_dispatch_allowed=false` cannot be bypassed by cli.py or /api/benchmark/*).
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from fastapi.testclient import TestClient

from integration.demo_local_workflow import (
    DEMO_CONSTRAINTS,
    DEMO_OBJECTIVE,
    SimulatedLedgerLiteTransport,
    TaskScopedProjectVerifier,
    VirtualClock,
    run_complete_offline_demonstration,
    seed_disposable_ledgerlite_project,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import ARCHIVE_ABSENT_REASON, ARCHIVE_PRESENT, synthetic_system_config
from integration.project_store import ProjectStateStore
from integration.workflow_engine import LunaSolWorkflowEngine, validate_luna_plan
from tests.synthetic_fixtures import private_benchmark  # benchmark tooling: private tree only

REPO_DIR = Path(__file__).resolve().parent.parent  # the source tree these tests belong to


class LunaSolLocalWorkflowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    def test_01_complete_collaborative_demo_restart_timeout_and_safestop(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_luna_sol_demo_") as tmp:
            out = run_complete_offline_demonstration(base_dir=Path(tmp), config=self.cfg)

            # Collaborative demo checks
            cd = out["collaborative_demo"]
            self.assertEqual(cd["init_mode"], "CREATED")
            self.assertEqual(cd["restart_mode"], "RESUMED")
            self.assertEqual(cd["live_api_dispatches"], 0)

            # After restart + 305s (> 5 min) timeout with no human response:
            # T1 was NOT re-executed (count == 1), T2 stayed PENDING (never auto-approved) + emitted alert,
            # independent T3 completed, dependent T4 remained PENDING -> paused at AWAITING_HUMAN_APPROVAL!
            self.assertEqual(cd["mid_run_status"], "AWAITING_HUMAN_APPROVAL")
            self.assertEqual(cd["mid_run_task_statuses"]["T1"], ("COMPLETED", 1))
            self.assertEqual(cd["mid_run_task_statuses"]["T2"][0], "AWAITING_HUMAN_APPROVAL")
            self.assertEqual(cd["mid_run_task_statuses"]["T3"], ("COMPLETED", 1))
            self.assertEqual(cd["mid_run_task_statuses"]["T4"], ("PENDING", 0))
            self.assertIn("HUMAN_APPROVAL_TIMEOUT_PENDING", cd["mid_run_alerts"])

            # After explicit human operator approval of T2:
            self.assertEqual(cd["human_decision_resolved"]["status"], "APPROVED")
            self.assertEqual(cd["final_status"], "COMPLETED_VERIFIED")
            self.assertEqual(cd["task_execution_counts"], {"T1": 1, "T2": 1, "T3": 1, "T4": 1})
            self.assertEqual(cd["task_correction_counts"], {"T1": 1, "T2": 0, "T3": 0, "T4": 0})
            self.assertEqual(
                cd["final_report"]["artifact_provenance_counts"],
                {"SIMULATED_OFFLINE_FIXTURE": 10},
            )
            self.assertFalse(cd["final_report"]["frozen_models"]["sol_fallback_enabled"])
            self.assertFalse(cd["final_report"]["frozen_models"]["production_deployment_allowed"])

            # Sol safe-stop demo checks (3 R3 attempts on glm-5.4; disabled gemini-4-argon NEVER dispatched!)
            ss = out["sol_safestop_demo"]
            self.assertEqual(ss["final_status"], "SAFE_STOP_NO_QUALIFIED_FALLBACK")
            # Since Phase 4D Sol (not Luna) makes the planning call, so 1 plan + 3 R3 execution attempts.
            self.assertEqual([c["turn_type"] for c in ss["sol_calls_attempted"]], ["plan", "oneshot", "oneshot", "oneshot"])
            self.assertTrue(all(c["model_id"] == "glm-5.4" for c in ss["sol_calls_attempted"]))
            self.assertFalse(ss["argon_dispatched"])
            self.assertEqual(ss["live_api_dispatches"], 0)
            self.assertTrue(
                any(a["alert_code"] == "SAFE_STOP_NO_QUALIFIED_FALLBACK" for a in ss["operator_alerts"])
            )

    def test_02_interrupted_in_progress_task_recovers_without_rerunning_completed_or_auto_approving(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_crash_rec_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = SimulatedLedgerLiteTransport()
            engine = LunaSolWorkflowEngine(
                config=self.cfg,
                store=store,
                transport=transport,
                verifier=TaskScopedProjectVerifier(),
                clock_fn=clock,
                replay_only=True,
            )
            pid = "crash_mid_task"
            engine.initialize_or_resume_project(
                project_id=pid,
                objective=DEMO_OBJECTIVE,
                constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws,
                contract=contract,
            )
            # Complete T1 cleanly
            r1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(r1["task_id"], "T1")
            # Simulate hard crash: T3 left IN_PROGRESS mid-flight, T2 left AWAITING_HUMAN_APPROVAL (PENDING)
            store.start_task_execution(pid, "T3", "glm-5.4")
            dec = store.ensure_human_decision(
                project_id=pid,
                task_id="T2",
                gate_type="unresolved_security_policy_vs_contract_conflict",
                prompt_summary="Pending decision before crash.",
                now_epoch=clock(),
            )
            store.update_task_state(pid, "T2", "AWAITING_HUMAN_APPROVAL")

            # Restart with fresh engine
            store2 = ProjectStateStore(db)
            engine2 = LunaSolWorkflowEngine(
                config=self.cfg,
                store=store2,
                transport=transport,
                verifier=TaskScopedProjectVerifier(),
                clock_fn=clock,
                replay_only=True,
            )
            res = engine2.initialize_or_resume_project(
                project_id=pid,
                objective=DEMO_OBJECTIVE,
                constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws,
                contract=contract,
            )
            self.assertEqual(res["mode"], "RESUMED")
            self.assertEqual(res["recovery"]["recovered_interrupted_tasks"], ["T3"])
            self.assertEqual(res["recovery"]["preserved_completed_tasks"], ["T1"])
            self.assertEqual(res["recovery"]["preserved_pending_human_decisions"], [dec["decision_id"]])

            # Completed task T1 cannot be re-claimed even directly
            with self.assertRaises(RuntimeError):
                store2.start_task_execution(pid, "T1", "glm-5.4")
            # Pending decision stayed PENDING (never auto-approved)
            self.assertEqual(store2.get_human_decision_for_task(pid, "T2")["status"], "PENDING")

    def test_03_anti_privilege_escalation_security_and_self_certification_guards(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_sec_guards_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            verifier = TaskScopedProjectVerifier()
            store = ProjectStateStore(db)

            # 1. Plan attempting to self-approve human gates -> rejected
            bad_priv = json.dumps({
                "auto_approve_human_gates": True,
                "tasks": [{"task_id": "T1", "title": "t", "description": "d", "assigned_role": "sol", "scope_paths": ["ledgerlite/pricing.py"]}],
            })
            ok, _, errs = validate_luna_plan(bad_priv, contract)
            self.assertFalse(ok)
            self.assertTrue(any("PRIVILEGE_ESCALATION_BLOCKED" in e for e in errs))

            # 2. Plan omitting mandatory human gate for ledgerlite/authz.py -> rejected
            missing_gate = json.dumps({
                "tasks": [{
                    "task_id": "T2", "title": "auth", "description": "d", "assigned_role": "sol",
                    "scope_paths": ["ledgerlite/authz.py"], "requires_human_approval": False,
                }],
            })
            ok, _, errs = validate_luna_plan(missing_gate, contract)
            self.assertFalse(ok)
            self.assertTrue(any("MISSING_MANDATORY_HUMAN_APPROVAL" in e for e in errs))

            # 3. Plan with DAG cycle -> rejected
            cyclic = json.dumps({
                "tasks": [
                    {"task_id": "A", "title": "a", "description": "d", "assigned_role": "sol", "dependencies": ["B"], "scope_paths": ["ledgerlite/pricing.py"]},
                    {"task_id": "B", "title": "b", "description": "d", "assigned_role": "sol", "dependencies": ["A"], "scope_paths": ["ledgerlite/reporting.py"]},
                ],
            })
            ok, _, errs = validate_luna_plan(cyclic, contract)
            self.assertFalse(ok)
            self.assertIn("DAG_CYCLE_DETECTED", errs)

            # 4. Untrusted Sol output attempting forbidden tests/ edit or eval() -> blocked, workspace untouched!
            orig_tests = (ws / "tests" / "test_ledgerlite.py").read_text(encoding="utf-8")
            bad_scope_out = "### FILE: tests/test_ledgerlite.py\n```python\n# tampered\n```\n"
            vr_scope = verifier.verify_proposal(workspace_dir=ws, contract=contract, model_output=bad_scope_out)
            self.assertFalse(vr_scope.passed)
            self.assertEqual(vr_scope.apply_status, "FAILED_TO_APPLY")
            self.assertEqual((ws / "tests" / "test_ledgerlite.py").read_text(encoding="utf-8"), orig_tests)

            bad_sec_out = "### FILE: ledgerlite/pricing.py\n```python\ndef bill_micro_usd(u, r):\n    return eval('u*r')\n```\n"
            vr_sec = verifier.verify_proposal(workspace_dir=ws, contract=contract, model_output=bad_sec_out)
            self.assertFalse(vr_sec.passed)
            self.assertEqual(vr_sec.apply_status, "REJECTED_SECURITY_SCAN")

            # 5. Store mechanically forbids marking unverified or unapproved work COMPLETED
            store.create_or_load_project(
                project_id="p1", objective="o", constraints=[], workspace_path=str(ws),
                active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            store.save_planned_tasks("p1", [{
                "task_id": "T1", "title": "t", "description": "d", "assigned_role": "sol",
                "dependencies": [], "scope_paths": ["ledgerlite/pricing.py"], "prerequisites": [],
                "requires_human_approval": False, "approval_gate_type": None,
            }])
            with self.assertRaises(RuntimeError):
                store.update_task_state("p1", "T1", "COMPLETED", verified_pass=False, human_gate_satisfied=True)
            with self.assertRaises(RuntimeError):
                store.update_task_state("p1", "T1", "COMPLETED", verified_pass=True, human_gate_satisfied=False)

    def test_04_legacy_cli_backend_and_api_enforce_owner_freeze_paid_block(self) -> None:
        # 1. CLI `run --real` blocked immediately
        private_benchmark("cli")
        p_run = subprocess.run(
            [sys.executable, str(REPO_DIR / "cli.py"), "run", "--real", "--confirmed-budget", "1.0"],
            capture_output=True,
            text=True,
            timeout=20,
        )
        self.assertNotEqual(p_run.returncode, 0)
        self.assertIn("OWNER FREEZE BLOCK", p_run.stdout + p_run.stderr)

        # 2. CLI `cache-test --real` blocked immediately
        p_cache = subprocess.run(
            [sys.executable, str(REPO_DIR / "cli.py"), "cache-test", "--real", "--confirmed-budget", "1.0"],
            capture_output=True,
            text=True,
            timeout=20,
        )
        self.assertNotEqual(p_cache.returncode, 0)
        self.assertIn("OWNER FREEZE BLOCK", p_cache.stdout + p_cache.stderr)

        # 3. Backend service & FastAPI REST API block mode="real" while keeping status transparent & mock working
        app = private_benchmark("backend.app").app
        reset_service = private_benchmark("backend.app").reset_service
        with tempfile.TemporaryDirectory(prefix="test_backend_freeze_") as tmp:
            tmp_db = str(Path(tmp) / "ephemeral.db")
            svc = reset_service(db_path=tmp_db)
            st = svc.get_status()
            self.assertFalse(st["paid_benchmark_dispatch_allowed"])
            self.assertIn("OWNER FREEZE BLOCK", st["paid_benchmark_block_reason"])

            auth_res = svc.authorize_execution(operator_key="any", mode="real", group="all", budget_usd=5.0)
            self.assertEqual(auth_res["status"], "error")
            self.assertIn("OWNER FREEZE BLOCK", auth_res["message"])

            start_res = svc.start_benchmark(mode="real", group="all", budget_usd=5.0, confirm_paid=True, ticket="fake")
            self.assertEqual(start_res["status"], "error")
            self.assertIn("OWNER FREEZE BLOCK", start_res["message"])

            client = TestClient(app)
            r_status = client.get("/api/benchmark/status")
            self.assertEqual(r_status.status_code, 200)
            self.assertFalse(r_status.json()["paid_benchmark_dispatch_allowed"])

            r_auth = client.post(
                "/api/benchmark/authorize",
                json={"operator_key": "any", "mode": "real", "group": "all", "budget_usd": 5.0},
            )
            self.assertEqual(r_auth.status_code, 403)
            self.assertIn("OWNER FREEZE BLOCK", r_auth.json()["detail"])

            r_start = client.post(
                "/api/benchmark/start",
                json={"mode": "real", "group": "all", "budget_usd": 5.0, "confirm_paid": True, "ticket": "fake"},
            )
            self.assertEqual(r_start.status_code, 400)
            self.assertIn("OWNER FREEZE BLOCK", r_start.json()["detail"])

    @unittest.skipUnless(ARCHIVE_PRESENT, ARCHIVE_ABSENT_REASON)
    def test_05_historical_14_dbs_and_frozen_manifests_remain_untouched(self) -> None:
        ver = verify_freeze_manifest()
        self.assertTrue(ver["ok"], ver)
        self.assertEqual(ver["historical_dbs_checked"], 14)
        self.assertEqual(ver["historical_db_diffs"], [])
        self.assertEqual(ver["challenge_files_checked"], 175)
        self.assertEqual(ver["challenge_mismatches"], [])


if __name__ == "__main__":
    unittest.main()

