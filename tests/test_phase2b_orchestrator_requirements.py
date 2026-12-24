"""Targeted Phase 2B automated tests for original owner orchestrator requirements
and execution-integrity invariants.

Covers:
  1. Global Human Rejection (`GLOBAL_HUMAN_REJECTION_HOLD`): quiescing in-flight tasks,
     preserving checkpoints & unresolved external outcomes, persistence across restarts,
     non-release across 5-minute+ timeouts, clarification + changed requirements + DAG
     impact analysis + validated Luna replan, blocking model self-authorization, and
     explicit owner-authorized resume.
  2. Routine single-task rejection and routine verification failure NEVER becoming a
     global rejection hold.
  3. Primary model incident management (Luna R3 -> persistent attempt counters -> quality
     ranking preserved -> qualified fallback `glm-5.3-flash` -> credential-redacted
     support-ready incident report -> owner `RECOVERY_REQUESTED` -> separately authorized
     recovery verification -> safe-boundary-only Primary restoration).
  4. No qualified fallback (Sol `glm-5.4` unavailable, `gemini-4-argon` strictly disabled):
     blocks affected Sol tasks, continues unrelated authorized Luna tasks safely, never
     activates unqualified fallback, recovers cleanly at safe boundary with zero duplicate
     execution and preserved unresolved liabilities.
  5. Human intervention policy & revision/artifact-hash-bound approvals: autonomous
     execution of ordinary verified tasks, precise question context & consequences,
     stale approval rejection on task revision/scope/artifact hash change, and blocking
     model self-authorization.
  6. Execution integrity: persistent correction limits across restarts (cannot manufacture
     extra correction turn), artifact hash-bound verification rejecting tampered payloads,
     crash-safe atomic workspace promotion, and preservation/gating of unresolved paid
     financial liabilities.
  7. End-to-end Phase 2B offline demonstration entrypoint (`SIMULATED_OFFLINE_FIXTURE`,
     0 paid API calls).
"""

from __future__ import annotations

import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from integration.demo_local_workflow import (
    DEMO_CONSTRAINTS,
    DEMO_OBJECTIVE,
    SOL_T1_CORRECTION_FIXED,
    SOL_T1_ONESHOT_DEFECTIVE,
    SOL_T2_ONESHOT_FIXED,
    SOL_T3_ONESHOT_FIXED,
    SOL_T4_ONESHOT_FIXED,
    SimulatedLedgerLiteTransport,
    TaskScopedProjectVerifier,
    VirtualClock,
    run_phase2b_offline_demonstration,
    seed_disposable_ledgerlite_project,
)
from tests.synthetic_fixtures import synthetic_system_config
from integration.project_store import ProjectStateStore
from integration.project_verifier import compute_extracted_file_hashes, compute_text_sha256
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
)


class Phase2BFixtureTransport(SimulatedLedgerLiteTransport):
    """Configurable offline fixture transport (`SIMULATED_OFFLINE_FIXTURE`) for Phase 2B tests."""

    def __init__(self) -> None:
        super().__init__(inject_sol_outage=False)
        self.luna_primary_fail_remaining = 0
        self.luna_primary_error = (
            "HTTP 503 upstream outage (Authorization: Bearer sk-secret-token-1234567890abcdef "
            "api_key=fg_live_secret_value_99999)"
        )
        self.sol_primary_fail_remaining = 0
        self.sol_primary_error = (
            "Timeout error (Ambiguous outcome): gateway dropped SSE stream with Bearer sk-sol-secret-abcdef123456"
        )
        self.probe_succeeds = {"luna": False, "sol": False}
        self.replan_response_json: str = ""
        self.force_t1_always_defective = False
        self.t2_override_payload: str | None = None

    def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
        call_num = len(self.call_log) + 1
        aid = f"p2b_{role}_{model.model_id}_{turn_type}_{task_id or 'global'}_a{attempt_index}_{call_num}"

        if turn_type == "recovery_probe":
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            ok = bool(self.probe_succeeds.get(role, False))
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200 if ok else 503,
                completed=ok,
                response_text='{"probe_status":"healthy"}' if ok else "",
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                provider_request_id=f"fg_probe_{role}_{call_num}",
                error_message=None if ok else "503 still unhealthy",
            )

        if turn_type == "replan_after_global_rejection":
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200,
                completed=True,
                response_text=self.replan_response_json,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="test_phase2b:replan_response_json",
            )

        if role == "luna" and model.model_id == "deepseek-v4.1-flash" and self.luna_primary_fail_remaining > 0:
            self.luna_primary_fail_remaining -= 1
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=503,
                completed=False,
                response_text="",
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                provider_request_id=f"fg_luna_503_{call_num}",
                error_message=self.luna_primary_error,
            )

        if role == "sol" and model.model_id == "glm-5.4" and self.sol_primary_fail_remaining > 0:
            self.sol_primary_fail_remaining -= 1
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200,
                completed=False,
                response_text="",
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                provider_request_id=f"fg_sol_timeout_{call_num}",
                error_message=self.sol_primary_error,
            )

        if role == "luna" and turn_type in ("luna_relay", "oneshot"):  # Luna tasks are relay turns now
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200,
                completed=True,
                response_text=json.dumps({"task_id": task_id, "analysis": "Independent Luna task verified."}),
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="test_phase2b:luna_oneshot",
            )

        if role == "sol" and task_id == "T1" and self.force_t1_always_defective:
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200,
                completed=True,
                response_text=SOL_T1_ONESHOT_DEFECTIVE,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="test_phase2b:always_defective_t1",
            )

        if role == "sol" and task_id == "T2" and self.t2_override_payload is not None:
            self.call_log.append({
                "attempt_id": aid, "role": role, "model_id": model.model_id,
                "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index,
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=aid,
                http_status=200,
                completed=True,
                response_text=self.t2_override_payload,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="test_phase2b:t2_override",
            )

        return super().invoke(
            role=role,
            model=model,
            turn_type=turn_type,
            task_id=task_id,
            attempt_index=attempt_index,
            prompt_payload=prompt_payload,
        )


class Phase2BOrchestratorRequirementsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    def test_01_global_human_rejection_hold_restart_timeout_replan_and_explicit_resume(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_ghold_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            transport.replan_response_json = json.dumps({
                "updated_understanding": "Keep T1 pricing; tighten T2 fail-closed authz requirement and re-verify T4.",
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Fix integer ceiling pricing and negative-amount validation",
                        "description": "Update ledgerlite/pricing.py to use exact integer ceiling division and raise ValueError on negative inputs.",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["ledgerlite/pricing.py"],
                        "prerequisites": ["PricingAcceptanceTests"],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                    {
                        "task_id": "T2",
                        "title": "Enforce strict fail-closed tenant export authorization (revised)",
                        "description": "Revised after owner global rejection: fail closed for all tenant_admin requests.",
                        "assigned_role": "sol",
                        "dependencies": ["T1"],
                        "scope_paths": ["ledgerlite/authz.py"],
                        "prerequisites": ["Fresh revision-bound approval", "AuthzAcceptanceTests"],
                        "requires_human_approval": True,
                        "approval_gate_type": "unresolved_security_policy_vs_contract_conflict",
                    },
                    {
                        "task_id": "T3",
                        "title": "Implement independent CSV summary report generator",
                        "description": "Implement format_summary_csv in ledgerlite/reporting.py independently of T2 approval.",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["ledgerlite/reporting.py"],
                        "prerequisites": ["ReportingAcceptanceTests"],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                    {
                        "task_id": "T4",
                        "title": "Wire revised fail-closed authz and ceiling pricing into service facade",
                        "description": "Update ledgerlite/service.py after revised T2 completes.",
                        "assigned_role": "sol",
                        "dependencies": ["T1", "T2"],
                        "scope_paths": ["ledgerlite/service.py"],
                        "prerequisites": ["T1 completed", "Revised T2 approved and completed"],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                ],
            })
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_global_hold"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # Complete T1 cleanly
            r1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(r1["action"], "TASK_COMPLETED")
            self.assertEqual(r1["task_id"], "T1")

            # Put T3 IN_PROGRESS, approve T2 at rev=1, and record an unresolved external outcome
            store.start_task_execution(pid, "T3", "glm-5.4")
            dec_v1 = store.ensure_human_decision(
                project_id=pid, task_id="T2",
                gate_type="unresolved_security_policy_vs_contract_conflict",
                prompt_summary="Rev 1 T2 approval", now_epoch=clock(),
            )
            store.resolve_human_decision(
                decision_id=dec_v1["decision_id"], decision="APPROVED", resolved_by="owner_alice",
            )
            ext_id = store.record_external_outcome(
                project_id=pid, task_id="T3", role="sol", model_id="glm-5.4",
                attempt_id="ext_a1", outcome_status="UNRESOLVED_LIABILITY",
                provider_request_id="fg_req_ext_001", reserved_micro_usd=0,
            )

            # Owner globally rejects work: "I don't like that"
            hold = engine.trigger_global_human_rejection(
                project_id=pid, owner_statement="I don't like that", triggered_by="owner_alice",
            )
            self.assertEqual(hold["status"], "HOLD_ACTIVE")
            self.assertIn("T3", hold["quiesced_in_flight_tasks"])
            self.assertIn(ext_id, hold["preserved_external_outcomes"])
            self.assertIn("Why was the current work rejected", hold["clarification_question"])
            self.assertEqual(store.get_task(pid, "T3")["status"], "QUIESCED_ON_GLOBAL_HOLD")
            self.assertEqual(store.get_project(pid)["status"], "GLOBAL_HUMAN_REJECTION_HOLD")

            # Direct claim while hold is active MUST fail!
            with self.assertRaises(RuntimeError):
                store.start_task_execution(pid, "T2", "glm-5.4")

            # Simulate process restart AND advance clock by 3600s (12x the 5-minute timeout!)
            store2 = ProjectStateStore(db)
            engine2 = LunaSolWorkflowEngine(
                config=self.cfg, store=store2, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            rec = engine2.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            self.assertEqual(rec["recovery"]["preserved_global_rejection_hold_id"], hold["hold_id"])
            self.assertIn(ext_id, rec["recovery"]["preserved_unresolved_external_outcomes"])
            self.assertEqual(store2.get_task(pid, "T3")["status"], "QUIESCED_ON_GLOBAL_HOLD")

            clock.advance(3600.0)
            step_after_timeout = engine2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_after_timeout["action"], "GLOBAL_HUMAN_REJECTION_HOLD")
            self.assertFalse(step_after_timeout["timeout_releases_hold"])
            self.assertGreaterEqual(step_after_timeout["elapsed_seconds"], 3600.0)

            # Premature resume before clarification/plan MUST fail!
            with self.assertRaises(RuntimeError):
                engine2.authorize_global_rejection_resume(
                    project_id=pid, hold_id=hold["hold_id"], authorized_by="owner_alice",
                )

            # Record clarification + changed requirements -> DAG impact analysis + validated Luna plan
            updated_hold = engine2.record_global_rejection_clarification(
                project_id=pid,
                hold_id=hold["hold_id"],
                owner_clarification="Tighten T2 fail-closed semantics; keep completed T1.",
                changed_requirements=["Strict T2 deny-all for tenant_admin", "Re-verify T4"],
                contract=contract,
                affected_task_ids=["T2"],
            )
            self.assertEqual(updated_hold["status"], "UPDATED_PLAN_PROPOSED")
            self.assertIn("T2", updated_hold["affected_tasks"])
            self.assertIn("T4", updated_hold["affected_tasks"])  # transitive downstream dependency!
            self.assertIn(dec_v1["decision_id"], updated_hold["affected_approvals"])
            self.assertIn({"from_task_id": "T2", "to_task_id": "T4"}, updated_hold["affected_dependencies"])
            self.assertIsNotNone(updated_hold["updated_understanding"])

            # Still held BEFORE explicit owner authorization!
            still_held = engine2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(still_held["action"], "GLOBAL_HUMAN_REJECTION_HOLD")

            # Models / timeout CANNOT self-authorize releasing the global hold!
            for bad_actor in ("luna", "glm-5.4", "timeout", "auto:scheduler"):
                with self.assertRaises(PermissionError):
                    engine2.authorize_global_rejection_resume(
                        project_id=pid, hold_id=hold["hold_id"], authorized_by=bad_actor,
                    )

            # Explicit owner resume authorization
            resumed = engine2.authorize_global_rejection_resume(
                project_id=pid, hold_id=hold["hold_id"], authorized_by="owner_alice",
                resume_note="Approved updated plan.",
            )
            self.assertIn("T2", resumed["revised_task_ids"])
            self.assertIn("T4", resumed["revised_task_ids"])
            self.assertIn("T1", resumed["preserved_completed_task_ids"])
            self.assertIn(dec_v1["decision_id"], resumed["invalidated_approval_ids"])
            self.assertEqual(store2.get_task(pid, "T2")["task_revision"], 2)
            # Prior v1 approval was invalidated -> T2 MUST pause for fresh rev-2 approval while T3 completes!
            mid = engine2.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(mid["final_step"]["status"], "AWAITING_HUMAN_APPROVAL")
            self.assertEqual(store2.get_task(pid, "T1")["execution_count"], 1)  # Never re-executed!
            self.assertEqual(store2.get_task(pid, "T3")["status"], "COMPLETED")
            dec_v2 = store2.get_human_decision_for_task(pid, "T2")
            self.assertEqual(dec_v2["status"], "PENDING")
            self.assertEqual(dec_v2["bound_task_revision"], 2)

            # Approve rev-2 T2 -> completes T2 and T4 -> COMPLETED_VERIFIED; unresolved liability still preserved!
            store2.resolve_human_decision(
                decision_id=dec_v2["decision_id"], decision="APPROVED", resolved_by="owner_alice",
                expected_task_revision=2,
            )
            fin = engine2.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(fin["final_step"]["status"], "COMPLETED_VERIFIED")
            self.assertEqual(store2.get_task(pid, "T1")["execution_count"], 1)
            unresolved_after = store2.list_external_outcomes(pid, only_unresolved=True)
            self.assertTrue(any(o["outcome_id"] == ext_id for o in unresolved_after))

    def test_02_routine_task_rejection_and_failed_verification_never_trigger_global_hold(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_routine_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_routine_reject"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # Complete T1, then reject ONLY T2 via routine human decision
            engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            dec_t2 = store.ensure_human_decision(
                project_id=pid, task_id="T2",
                gate_type="unresolved_security_policy_vs_contract_conflict",
                prompt_summary="Approve T2?", now_epoch=clock(),
            )
            store.resolve_human_decision(
                decision_id=dec_t2["decision_id"], decision="REJECTED", resolved_by="owner_alice",
                decision_note="Defer T2 only.",
            )
            # Independent T3 MUST still run and complete; NO global rejection hold created!
            run_res = engine.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertNotEqual(run_res["final_step"]["status"], "GLOBAL_HUMAN_REJECTION_HOLD")
            self.assertEqual(store.get_task(pid, "T2")["status"], "FAILED_ESCALATED")
            self.assertEqual(store.get_task(pid, "T3")["status"], "COMPLETED")
            self.assertIsNone(store.get_active_global_rejection_hold(pid))

            # Also verify routine verification failure after bounded correction NEVER triggers global hold!
            ws2 = root / "proj2"
            db2 = root / "state2.db"
            contract2 = seed_disposable_ledgerlite_project(ws2)
            store2 = ProjectStateStore(db2)
            transport2 = Phase2BFixtureTransport()
            transport2.force_t1_always_defective = True
            engine2 = LunaSolWorkflowEngine(
                config=self.cfg, store=store2, transport=transport2, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid2 = "p2b_routine_verfail"
            engine2.initialize_or_resume_project(
                project_id=pid2, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws2, contract=contract2,
            )
            step1 = engine2.execute_single_step(project_id=pid2, workspace_dir=ws2, contract=contract2)
            self.assertEqual(step1["action"], "TASK_ESCALATED")
            self.assertEqual(store2.get_task(pid2, "T1")["status"], "FAILED_ESCALATED")
            self.assertIsNone(store2.get_active_global_rejection_hold(pid2))

    def test_03_primary_model_incident_luna_failover_redacted_report_and_safe_boundary_recovery(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_luna_inc_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            transport.luna_primary_fail_remaining = 3  # Trigger R3 3-attempt incident on deepseek-v4.1-flash
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_luna_incident"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # Sol plans (owner decision of 4 December 2026), so Luna's incident now comes from Luna's own coordination
            # work: two independent Luna relay tasks around one Sol task.
            def _luna_task(task_id, title):
                return {"task_id": task_id, "title": title, "description": "Independent Luna coordination task.",
                        "assigned_role": "luna", "dependencies": [], "scope_paths": [], "prerequisites": [],
                        "requires_human_approval": False, "approval_gate_type": None}
            store.save_planned_tasks(pid, [
                _luna_task("T_LUNA_A", "Summarize the pricing requirements"),
                {"task_id": "T1", "title": "Fix pricing", "description": "Sol engineering task.", "assigned_role": "sol",
                 "dependencies": [], "scope_paths": ["ledgerlite/pricing.py"], "prerequisites": [],
                 "requires_human_approval": False, "approval_gate_type": None},
                _luna_task("T_LUNA_B", "Relay the verified status"),
            ])
            # Step 1: Luna's relay hits 3 recoverable failures on deepseek-v4.1-flash -> switches to glm-5.3-flash!
            r1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(r1["action"], "TASK_COMPLETED")
            self.assertEqual(r1["task_id"], "T_LUNA_A")
            luna_a_calls = [c for c in transport.call_log if c["task_id"] == "T_LUNA_A"]
            self.assertEqual([c["model_id"] for c in luna_a_calls][-1], "glm-5.3-flash")

            # Verify persisted attempt counters, quality ranking preserved, and redacted support report!
            rs_prim = store.get_model_route_state(pid, "luna", "deepseek-v4.1-flash")
            rs_fb = store.get_model_route_state(pid, "luna", "glm-5.3-flash")
            self.assertEqual(rs_prim["quality_rank"], 1)
            self.assertEqual(rs_fb["quality_rank"], 2)
            self.assertEqual(rs_prim["consecutive_recoverable_failures"], 3)
            self.assertEqual(rs_prim["availability_status"], "TEMPORARILY_UNAVAILABLE")

            inc = store.get_open_model_incident(pid, "luna", "deepseek-v4.1-flash")
            self.assertIsNotNone(inc)
            self.assertEqual(inc["failover_model_id"], "glm-5.3-flash")
            self.assertFalse(inc["blocked_without_fallback"])
            rep_blob = json.dumps(inc["support_report"])
            self.assertNotIn("sk-secret-token-1234567890abcdef", rep_blob)
            self.assertNotIn("fg_live_secret_value_99999", rep_blob)
            self.assertIn("<REDACTED_CREDENTIAL>", rep_blob)
            self.assertEqual(inc["support_report"]["recorded_attempt_count"], 3)

            # Restart and verify persisted incident keeps routing to glm-5.3-flash without re-hammering primary!
            calls_before = len([c for c in transport.call_log if c["model_id"] == "deepseek-v4.1-flash"])
            self.assertEqual(calls_before, 3)
            store2 = ProjectStateStore(db)
            engine2 = LunaSolWorkflowEngine(
                config=self.cfg, store=store2, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            engine2.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            engine2.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(store2.get_task(pid, "T1")["status"], "COMPLETED")
            self.assertEqual(store2.get_task(pid, "T_LUNA_B")["status"], "COMPLETED")
            luna_b_models = [c["model_id"] for c in transport.call_log if c["task_id"] == "T_LUNA_B"]
            self.assertEqual(luna_b_models, ["glm-5.3-flash"])  # the next Luna task goes straight to the fallback
            calls_after = len([c for c in transport.call_log if c["model_id"] == "deepseek-v4.1-flash"])
            self.assertEqual(calls_after, 3)  # Still 3 — did not reset counter or hammer broken primary!

            # Cannot run recovery verification BEFORE RECOVERY_REQUESTED!
            with self.assertRaises(RuntimeError):
                engine2.verify_primary_recovery(
                    project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                    authorized_by="owner_alice", authorization_reference="AUTH-LUNA-01",
                )

            # Owner reports FloodGate repaired -> RECOVERY_REQUESTED
            inc_req = engine2.report_provider_repair(
                project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                reported_by="owner_alice", repair_note="FloodGate confirmed fix.",
            )
            self.assertEqual(inc_req["status"], "RECOVERY_REQUESTED")

            # Model self-authorization or empty authorization_reference MUST fail!
            with self.assertRaises(PermissionError):
                engine2.verify_primary_recovery(
                    project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                    authorized_by="deepseek-v4.1-flash", authorization_reference="AUTH-BAD",
                )
            with self.assertRaises(ValueError):
                engine2.verify_primary_recovery(
                    project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                    authorized_by="owner_alice", authorization_reference="",
                )

            # Separately authorized recovery verification succeeds
            transport.probe_succeeds["luna"] = True
            ver_res = engine2.verify_primary_recovery(
                project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                authorized_by="owner_alice", authorization_reference="AUTH-LUNA-01",
            )
            self.assertTrue(ver_res["verified"])
            self.assertTrue(ver_res["pending_safe_boundary_restore"])

            # Simulate an in-flight Luna task -> safe-boundary restore MUST REFUSE mid-task restoration!
            store2.save_planned_tasks(pid, [])  # no-op
            # Temporarily insert an in-flight Luna task via direct SQL to prove safe-boundary enforcement
            conn = sqlite3.connect(str(db))
            conn.execute(
                """
                INSERT INTO tasks (
                    project_id, task_id, title, description, assigned_role,
                    dependencies_json, scope_paths_json, prerequisites_json,
                    requires_human_approval, status, task_revision, scope_hash,
                    execution_count, correction_count, created_at_utc, updated_at_utc
                ) VALUES (?, 'T_INFLIGHT_LUNA', 'In-flight', 'desc', 'luna', '[]', '[]', '[]', 0,
                          'IN_PROGRESS', 1, 'h', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
                """,
                (pid,),
            )
            conn.commit()
            conn.close()
            blocked_mid = engine2.apply_safe_boundary_primary_restore(project_id=pid, role="luna")
            self.assertFalse(blocked_mid["restored"])
            self.assertEqual(blocked_mid["reason"], "IN_FLIGHT_TASK_ACTIVE")

            # Finish the in-flight Luna task (safe boundary!) -> Primary restores cleanly!
            store2.update_task_state(pid, "T_INFLIGHT_LUNA", "COMPLETED", verified_pass=True, human_gate_satisfied=True)
            restored = engine2.apply_safe_boundary_primary_restore(project_id=pid, role="luna")
            self.assertTrue(restored["restored"])
            self.assertEqual(store2.get_model_route_state(pid, "luna", "deepseek-v4.1-flash")["recovery_status"], "RESTORED")
            self.assertIsNone(store2.get_open_model_incident(pid, "luna", "deepseek-v4.1-flash"))

    def test_04_sol_no_qualified_fallback_blocks_sol_continues_unrelated_luna_task_and_recovers(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_sol_rec_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            transport.sol_primary_fail_remaining = 3  # glm-5.4 fails 3 R3 attempts; gemini-4-argon stays disabled!
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_sol_mixed_role"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            store.save_planned_tasks(pid, [
                {
                    "task_id": "T1",
                    "title": "Fix pricing",
                    "description": "Sol task blocked during outage.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["ledgerlite/pricing.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T_LUNA_IND",
                    "title": "Independent Luna risk review",
                    "description": "Unrelated authorized Luna task that MUST continue while Sol is unavailable.",
                    "assigned_role": "luna",
                    "dependencies": [],
                    "scope_paths": [],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ])
            # Run until blocked: T1 blocks on Sol R3 outage, T_LUNA_IND CONTINUES and completes,
            # then stops in SAFE_STOP_NO_QUALIFIED_FALLBACK!
            mid = engine.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(mid["final_step"]["status"], "SAFE_STOP_NO_QUALIFIED_FALLBACK")
            self.assertEqual(store.get_task(pid, "T1")["status"], "ROLE_UNAVAILABLE_BLOCKED")
            self.assertEqual(store.get_task(pid, "T_LUNA_IND")["status"], "COMPLETED")
            self.assertEqual(store.get_task(pid, "T_LUNA_IND")["execution_count"], 1)
            self.assertFalse(any(c["model_id"] == "gemini-4-argon" for c in transport.call_log))

            # Verify redacted Sol incident report has zero raw secrets
            sol_inc = store.get_open_model_incident(pid, "sol", "glm-5.4")
            self.assertIsNotNone(sol_inc)
            self.assertTrue(sol_inc["blocked_without_fallback"])
            self.assertNotIn("sk-sol-secret-abcdef123456", json.dumps(sol_inc["support_report"]))

            # Owner reports FloodGate fixed Sol -> RECOVERY_REQUESTED -> authorized verification -> safe restore
            engine.report_provider_repair(
                project_id=pid, role="sol", model_id="glm-5.4", reported_by="owner_alice",
            )
            transport.probe_succeeds["sol"] = True
            ver = engine.verify_primary_recovery(
                project_id=pid, role="sol", model_id="glm-5.4",
                authorized_by="owner_alice", authorization_reference="AUTH-SOL-01",
            )
            self.assertTrue(ver["verified"])

            # Resume: automatically restores glm-5.4 at safe boundary, unblocks T1, completes T1,
            # NEVER re-executes T_LUNA_IND, and preserves all 3 UNRESOLVED_LIABILITY records!
            fin = engine.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(fin["final_step"]["status"], "COMPLETED_VERIFIED")
            self.assertEqual(store.get_task(pid, "T1")["status"], "COMPLETED")
            self.assertEqual(store.get_task(pid, "T_LUNA_IND")["execution_count"], 1)
            self.assertEqual(len(store.list_external_outcomes(pid, only_unresolved=True)), 3)

    def test_05_revision_and_artifact_hash_bound_approvals_stale_rejection_and_autonomous_scope(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_approvals_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_approvals"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # Ordinary verified task T1 runs 100% autonomously with ZERO human_decisions created!
            r1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(r1["task_id"], "T1")
            self.assertIsNone(store.get_human_decision_for_task(pid, "T1"))

            # Next steps: T2 requests human decision (with precise context & consequences) while T3 runs autonomously
            mid = engine.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(mid["final_step"]["status"], "AWAITING_HUMAN_APPROVAL")
            self.assertIsNone(store.get_human_decision_for_task(pid, "T3"))
            dec_v1 = store.get_human_decision_for_task(pid, "T2")
            self.assertEqual(dec_v1["bound_task_revision"], 1)
            self.assertIn("scope_paths", dec_v1["question_context"])
            self.assertIn("APPROVE:", dec_v1["consequences_text"])
            self.assertIn("silence is NEVER interpreted as approval", dec_v1["consequences_text"])

            # Model self-authorization MUST fail!
            with self.assertRaises(PermissionError):
                store.resolve_human_decision(
                    decision_id=dec_v1["decision_id"], decision="APPROVED", resolved_by="luna",
                )

            # Wrong expected_task_revision MUST fail!
            with self.assertRaises(RuntimeError):
                store.resolve_human_decision(
                    decision_id=dec_v1["decision_id"], decision="APPROVED", resolved_by="owner_alice",
                    expected_task_revision=99,
                )

            # Approve rev 1, THEN mutate T2 definition (bumping task_revision to 2 & changing scope_hash)!
            store.resolve_human_decision(
                decision_id=dec_v1["decision_id"], decision="APPROVED", resolved_by="owner_alice",
                expected_task_revision=1,
            )
            store.update_task_definition(
                pid, "T2", description="Changed policy requirement AFTER rev-1 approval!",
            )
            # Scheduler MUST reject stale rev-1 approval and create a fresh rev-2 PENDING decision!
            stale_run = engine.run_until_blocked_or_done(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(stale_run["final_step"]["status"], "AWAITING_HUMAN_APPROVAL")
            all_t2_decs = store.list_human_decisions_for_task(pid, "T2")
            self.assertEqual(len(all_t2_decs), 2)
            self.assertEqual(all_t2_decs[0]["status"], "STALE_REJECTED")
            self.assertEqual(all_t2_decs[1]["status"], "PENDING")
            self.assertEqual(all_t2_decs[1]["bound_task_revision"], 2)
            alerts = store.export_project_snapshot(pid)["operator_alerts"]
            self.assertTrue(any(a["alert_code"] == "STALE_APPROVAL_REJECTED" for a in alerts))

            # Also verify artifact-hash-bound approval rejects mismatched artifact hash BEFORE promotion!
            # Bind a rev-2 approval to a DIFFERENT artifact sha256 than what Sol produces!
            store.mark_human_decision_stale(all_t2_decs[1]["decision_id"], "test_replace_with_artifact_bound")
            t2_cur = store.get_task(pid, "T2")
            art_bound_dec = store.ensure_human_decision(
                project_id=pid,
                task_id="T2",
                gate_type="unresolved_security_policy_vs_contract_conflict",
                prompt_summary="Artifact-hash-bound T2 approval",
                now_epoch=clock(),
                bound_task_revision=t2_cur["task_revision"],
                bound_scope_hash=t2_cur["scope_hash"],
                bound_artifact_sha256="0" * 64,  # Does NOT match actual SOL_T2_ONESHOT_FIXED sha256!
            )
            store.resolve_human_decision(
                decision_id=art_bound_dec["decision_id"], decision="APPROVED", resolved_by="owner_alice",
            )
            orig_authz = (ws / "ledgerlite" / "authz.py").read_text(encoding="utf-8")
            step_stale_art = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_stale_art["action"], "STALE_APPROVAL_REJECTED")
            self.assertIn("STALE_ARTIFACT_SHA256", step_stale_art["reason"])
            # Workspace authz.py MUST remain completely untouched!
            self.assertEqual((ws / "ledgerlite" / "authz.py").read_text(encoding="utf-8"), orig_authz)

    def test_06_execution_integrity_persistent_correction_limit_hash_verification_atomic_promotion_and_liabilities(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_integrity_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            store = ProjectStateStore(db)
            transport = Phase2BFixtureTransport()
            transport.force_t1_always_defective = True
            engine = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            pid = "p2b_integrity"
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # 1. Persistent correction limit across crash/restart:
            #    Simulate T1 already used 1 correction turn (`correction_count=1`) and crashed during NEEDS_CORRECTION.
            engine.ensure_validated_plan(project_id=pid, contract=contract)
            store.update_task_state(pid, "T1", "NEEDS_CORRECTION", increment_correction=True)
            self.assertEqual(store.get_task(pid, "T1")["correction_count"], 1)

            store2 = ProjectStateStore(db)
            engine2 = LunaSolWorkflowEngine(
                config=self.cfg, store=store2, transport=transport, verifier=TaskScopedProjectVerifier(),
                clock_fn=clock, replay_only=True,
            )
            engine2.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # Persisted correction_count MUST remain 1; running T1 MUST NOT dispatch a 2nd correction turn!
            step_t1 = engine2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_t1["action"], "TASK_ESCALATED")
            sol_corr_calls = [c for c in transport.call_log if c["task_id"] == "T1" and c["turn_type"] == "correction"]
            self.assertEqual(len(sol_corr_calls), 0)  # Zero extra correction turns manufactured!
            self.assertTrue(
                any(
                    a["alert_code"] == "CORRECTION_LIMIT_EXHAUSTED_PERSISTENT"
                    for a in store2.export_project_snapshot(pid)["operator_alerts"]
                )
            )

            # 2. Artifact hash-bound verification & tamper rejection
            art_id = store2.record_artifact(
                project_id=pid, task_id="T3", role="sol", model_id="glm-5.4", turn_type="oneshot",
                response_origin="SIMULATED_OFFLINE_FIXTURE", decision_summary="valid",
                payload_text=SOL_T3_ONESHOT_FIXED,
            )
            # Tamper with payload_text in SQLite without updating content_sha256
            conn = sqlite3.connect(str(db))
            conn.execute("UPDATE model_artifacts SET payload_text = ? WHERE artifact_id = ?", ("# tampered", art_id))
            conn.commit()
            conn.close()
            with self.assertRaises(RuntimeError) as ctx:
                store2.get_artifact_with_hash_check(art_id)
            self.assertIn("ARTIFACT_HASH_MISMATCH", str(ctx.exception))

            verifier = TaskScopedProjectVerifier()
            vr_mismatch = verifier.verify_proposal(
                workspace_dir=ws, contract=contract, model_output=SOL_T3_ONESHOT_FIXED,
                task_scope_paths=["ledgerlite/reporting.py"],
                expected_artifact_sha256="f" * 64,
            )
            self.assertFalse(vr_mismatch.passed)
            self.assertEqual(vr_mismatch.apply_status, "ARTIFACT_HASH_MISMATCH")

            # 3. Crash-safe atomic promotion rejects mismatched hashes & leaves zero temp files
            with self.assertRaises(RuntimeError):
                verifier.promote_verified_files(
                    ws, contract, {"ledgerlite/reporting.py": "x = 1\n"},
                    task_scope_paths=["ledgerlite/reporting.py"],
                    expected_file_hashes={"ledgerlite/reporting.py": "0" * 64},
                )
            ok_files = {"ledgerlite/reporting.py": "# atomic ok\n"}
            promoted = verifier.promote_verified_files(
                ws, contract, ok_files,
                task_scope_paths=["ledgerlite/reporting.py"],
                expected_file_hashes=compute_extracted_file_hashes(ok_files),
            )
            self.assertEqual(promoted, ["ledgerlite/reporting.py"])
            self.assertEqual(list((ws / "ledgerlite").glob(".tmp_promote_*")), [])

            # 4. Unresolved paid financial liability preservation & duplicate-charge guard
            paid_out_id = store2.record_external_outcome(
                project_id=pid, task_id="T3", role="sol", model_id="glm-5.4",
                attempt_id="paid_ambig_1", outcome_status="UNRESOLVED_LIABILITY",
                provider_request_id="fg_req_paid_001", reserved_micro_usd=5000,
            )
            # Restart preserves liability; scheduler blocks T3 from duplicate paid execution!
            rec2 = store2.recover_on_restart(pid)
            self.assertIn(paid_out_id, rec2["preserved_unresolved_external_outcomes"])
            halted_liab = engine2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(halted_liab["status"], "HALTED_UNRESOLVED_FINANCIAL_LIABILITY")
            self.assertIn("T3", halted_liab["liability_blocked_tasks"])

            # Model CANNOT reconcile its own financial liability!
            with self.assertRaises(PermissionError):
                store2.reconcile_external_outcome(
                    outcome_id=paid_out_id, reconciled_status="RECONCILED_ZERO_COST", reconciled_by="sol",
                )
            # Human operator reconciles -> T3 executes and completes cleanly!
            reconciled = store2.reconcile_external_outcome(
                outcome_id=paid_out_id, reconciled_status="RECONCILED_ZERO_COST",
                reconciled_by="owner_alice", actual_billed_micro_usd=0,
                reconciliation_note="Confirmed 0-unit billing on FloodGate ledger.",
            )
            self.assertEqual(reconciled["outcome_status"], "RECONCILED_ZERO_COST")
            step_t3 = engine2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_t3["action"], "TASK_COMPLETED")
            self.assertEqual(step_t3["task_id"], "T3")

    def test_07_phase2b_offline_demonstration_entrypoint_end_to_end(self) -> None:
        with tempfile.TemporaryDirectory(prefix="test_p2b_demo_") as tmp:
            out = run_phase2b_offline_demonstration(base_dir=Path(tmp), config=self.cfg)
            self.assertIn("SIMULATED_OFFLINE_FIXTURE", out["provenance_notice"])

            gr = out["global_rejection_demo"]
            self.assertEqual(gr["quiesced_in_flight_tasks"], ["T3"])
            self.assertEqual(gr["held_after_600s_timeout"]["action"], "GLOBAL_HUMAN_REJECTION_HOLD")
            self.assertFalse(gr["held_after_600s_timeout"]["timeout_releases_hold"])
            self.assertIn("T2", gr["impact_analysis"]["affected_tasks"])
            self.assertIn("T4", gr["impact_analysis"]["affected_tasks"])
            self.assertEqual(gr["final_status"], "COMPLETED_VERIFIED")
            self.assertEqual(gr["live_api_dispatches"], 0)

            ir = out["incident_recovery_demo"]
            self.assertEqual(ir["degraded_run_status"], "SAFE_STOP_NO_QUALIFIED_FALLBACK")
            self.assertEqual(ir["mid_task_statuses"]["T1"][0], "ROLE_UNAVAILABLE_BLOCKED")
            self.assertEqual(ir["mid_task_statuses"]["T_LUNA_AUDIT"], ("COMPLETED", 1))
            self.assertFalse(ir["argon_dispatched"])
            self.assertTrue(all(i["redaction_applied"] for i in ir["incidents_opened"]))
            self.assertEqual(ir["recovery_requested_statuses"], {"luna": "RECOVERY_REQUESTED", "sol": "RECOVERY_REQUESTED"})
            self.assertEqual(ir["recovery_verified"], {"luna": True, "sol": True})
            self.assertEqual(ir["final_status"], "COMPLETED_VERIFIED")
            self.assertEqual(ir["final_task_statuses"]["T1"][0], "COMPLETED")
            self.assertEqual(ir["final_task_statuses"]["T_LUNA_AUDIT"], ("COMPLETED", 1))
            self.assertEqual(ir["unresolved_liabilities_preserved"], 6)  # 3 Luna + 3 Sol simulated failures preserved!
            self.assertEqual(ir["live_api_dispatches"], 0)


if __name__ == "__main__":
    unittest.main()

