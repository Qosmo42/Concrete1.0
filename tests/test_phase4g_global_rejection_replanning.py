"""Focused offline regression tests for Phase 4G: Global Rejection & Sol-Owned Replanning.

Strictly offline (0 FloodGate calls, 0 paid inference, 0 real Codex/Claude subprocesses,
0 mutations to historical DBs, frozen configs, or ~/.local/state/system_orchestrator):
  1. Explicit owner rejection detection in natural conversation immediately activates durable
     GLOBAL_HUMAN_REJECTION_HOLD with 0 paid model calls, halts autonomous execution,
     quiesces in-flight tasks, preserves checkpoints/artifacts/unresolved liabilities, and
     revokes active execution/external-agent derived grants.
  2. Owner explanation in chat (or /clarify) is forwarded deterministically via Luna bridge
     (0 paid Luna inference) to Sol (glm-5.4), Sol produces a validated revised plan & DAG,
     identical retries never cause duplicate paid dispatches, new clarifications allow fresh
     Sol replanning, and Sol unavailability fails closed without substituting Luna.
  3. Explicit owner hold release enforces single-use step-up / OperatorAuthProof and exact
     plan_revision + proposed_plan_hash binding, invalidates ALL outdated approvals on
     affected/revised/dropped tasks (STALE_REJECTED), marks dropped tasks SUPERSEDED (never
     runnable, audit trail preserved), preserves unaffected COMPLETED tasks, rotates standing
     policy grants to the new plan revision, and allows execution to resume cleanly.
  4. Full restart persistence across every hold lifecycle stage (HOLD_ACTIVE,
     CLARIFICATION_RECORDED, UPDATED_PLAN_PROPOSED, AUTHORIZED_TO_RESUME) via fresh
     ProjectStateStore / OrchestratorRuntime / reconcile_after_restart().
  5. Strict preservation of PAUSED, STOPPED, REVOKE, frozen model routing, canonical freeze
     manifest (0 diffs), and UI presentation of Sol's revised understanding & plan.
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from integration.role_names import ARCHITECT
from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from integration.conversation_context import (
    classify_conversation_intent,
    detect_explicit_owner_rejection,
)
from integration.freeze_selection import verify_freeze_manifest
from integration.frozen_config import RoleModelConfig
from tests.synthetic_fixtures import ARCHIVE_PRESENT, benchmark_archive_integrity, install_synthetic_configuration, synthetic_system_config
from integration.live_floodgate_transport import LiveFloodgateWorkflowTransport, VerifiedModelTariff
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
)
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.project_store import ProjectStateStore, compute_task_scope_hash
from integration.project_verifier import (
    IsolatedProjectVerifier,
    ProjectVerificationContract,
    ProjectVerificationResult,
)
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
)

REPO_DIR = Path(__file__).resolve().parent.parent  # the source tree these tests belong to


class _ScriptedSolTransport:
    """Strictly offline synthetic transport recording every dispatch (0 network)."""

    def __init__(
        self,
        handler: Callable[[str, RoleModelConfig, str, Optional[str], int, Dict[str, Any]], WorkflowTransportResponse],
    ) -> None:
        self.handler = handler
        self.calls: List[Dict[str, Any]] = []

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
    ) -> WorkflowTransportResponse:
        self.calls.append({
            "role": role,
            "model_id": model.model_id,
            "turn_type": turn_type,
            "task_id": task_id,
            "attempt_index": attempt_index,
            "prompt_payload": dict(prompt_payload),
        })
        resp = self.handler(role, model, turn_type, task_id, attempt_index, prompt_payload)
        if on_text_delta is not None and resp.completed and resp.response_text:
            on_text_delta(resp.response_text)
        return resp


class _PassingOfflineVerifier(IsolatedProjectVerifier):
    def verify_proposal(
        self,
        *,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        task_scope_paths: Any,
        model_output: str,
        allowed_extra_paths: Any = (),
        **kwargs: Any,
    ) -> ProjectVerificationResult:
        return ProjectVerificationResult(
            passed=True,
            apply_status="APPLIED",
            extracted_files={},
            test_passed_count=1,
            test_total_count=1,
            regression_count=0,
            security_checks_passed=True,
            blockers=(),
            sanitized_feedback="Offline synthetic verification passed.",
            details={},
        )


def _seed_workspace(ws: Path) -> ProjectVerificationContract:
    (ws / "src").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "src" / "core.py").write_text("def core(): return 1\n", encoding="utf-8")
    (ws / "src" / "storage.py").write_text("def save(): return True\n", encoding="utf-8")
    (ws / "src" / "api.py").write_text("def route(): return 'ok'\n", encoding="utf-8")
    (ws / "src" / "legacy.py").write_text("def old(): return 0\n", encoding="utf-8")
    (ws / "src" / "security.py").write_text("def guard(): return True\n", encoding="utf-8")
    (ws / "PROJECT_BRIEF.md").write_text("# Phase 4G Test Project\nModular storage + API.\n", encoding="utf-8")
    doc = {
        "project_name": "phase4g_sample",
        "allowed_write_paths": [
            "src/core.py",
            "src/storage.py",
            "src/api.py",
            "src/legacy.py",
            "src/security.py",
        ],
        "forbidden_paths": ["tests/", "verification_contract.json", "PROJECT_BRIEF.md"],
        "acceptance_criteria": ["Clean modular split", "Security gate preserved"],
        "test_commands": [["python3", "-m", "unittest", "discover", "-s", "tests"]],
        "human_authorization_triggers": {"src/security.py": "security_sensitive_change"},
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    return ProjectVerificationContract.from_json_file(cpath)


def _make_runtime_client(
    tmp: Path,
    ws: Path,
    *,
    project_id: str = "proj_4g",
    transport: Optional[_ScriptedSolTransport] = None,
    clock_box: Optional[List[float]] = None,
    state_root_override: Optional[Path] = None,
) -> Tuple[TestClient, OrchestratorRuntime, ProjectStateStore, Path, Dict[str, str]]:
    clock = clock_box if clock_box is not None else [1_810_000_000.0]
    state_root = state_root_override or (tmp / "state_root")
    state_root.mkdir(parents=True, exist_ok=True)
    key_path = state_root / "operator.key"
    boundary = TrustedLocalOperatorBoundary(key_path=key_path, clock_fn=lambda: clock[0])
    boundary.ensure_key_initialized()

    install_synthetic_configuration(state_root, boundary=boundary)
    rt = OrchestratorRuntime(
        state_root=state_root,
        operator_boundary=boundary,
        allow_testclient=True,
        live_conversation_enabled=False,
        allow_synthetic_offline_transport=False,
        transport_factory=(lambda _e, _s: transport) if transport is not None else None,
        clock_fn=lambda: clock[0],
        auto_preflight_enabled=False,
    )
    proj_dir = state_root / "projects" / project_id
    proj_dir.mkdir(parents=True, exist_ok=True)
    db_path = proj_dir / "orchestrator.db"
    store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
    if store.get_project(project_id) is None:
        store.create_or_load_project(
            project_id=project_id,
            objective="Build modular storage and API cleanly",
            constraints=["Offline only", "Preserve core"],
            workspace_path=str(ws.resolve()),
            active_luna_model=rt.frozen_config.luna.primary.model_id,
            active_sol_model=rt.frozen_config.sol.primary.model_id,
        )
    if not any(p.project_id == project_id for p in rt.registry.list_projects()):
        rt.registry.register_project(
            project_id=project_id,
            db_path=db_path,
            workspace_path=ws,
            state_dir=proj_dir,
            label="Phase 4G Sample",
            read_only_workspace=False,
        )

    app = FastAPI()
    app.include_router(create_orchestrator_router(lambda: rt))
    client = TestClient(app)

    unlock_tok, _exp = rt.session_manager.issue_unlock_token(ttl_seconds=300.0)
    r_unlock = client.post("/api/orchestrator/auth/unlock", json={"unlock_token": unlock_tok})
    assert r_unlock.status_code == 200, r_unlock.text
    csrf = r_unlock.json()["csrf_token"]
    headers = {
        "X-Orchestrator-CSRF": csrf,
        "Origin": "http://testserver",
        "Sec-Fetch-Site": "same-origin",
    }
    return client, rt, store, proj_dir, headers


def _step_up(client: TestClient, headers: Dict[str, str], action: str, target_id: str) -> Dict[str, Any]:
    r = client.post(
        "/api/orchestrator/auth/step-up/challenge",
        json={"action": action, "target_id": target_id},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ch = r.json()
    return {"challenge_id": ch["challenge_id"], "confirmation_token": ch["confirmation_token"]}


def _activate_standing_policy(
    client: TestClient,
    headers: Dict[str, str],
    project_id: str,
    *,
    approved_actions: Optional[List[str]] = None,
    approved_external_agents: Optional[List[str]] = None,
) -> str:
    su = _step_up(client, headers, "create_project_execution_policy", project_id)
    r = client.post(
        f"/api/orchestrator/projects/{project_id}/policy",
        json={
            "approved_actions": approved_actions
            or [
                "conversation",
                "plan",
                "plan_correction",
                "replan_after_global_rejection",
                "sol_review",
                "post_execution_eval",
                "oneshot",
                "correction",
            ],
            "approved_external_agents": approved_external_agents if approved_external_agents is not None else ["codex"],
            "max_total_spend_micro_usd": 200_000,
            "max_request_micro_usd": 15_000,
            "max_total_dispatches": 25,
            "max_external_agent_runs": 4 if (approved_external_agents is None or approved_external_agents) else 0,
            "ttl_seconds": 7200,
            "step_up": su,
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return str(r.json()["policy"]["policy_id"])


def _seed_initial_tasks(store: ProjectStateStore, project_id: str) -> None:
    initial_tasks = [
        {
            "task_id": "T1",
            "title": "Core foundation",
            "description": "Keep core helper intact",
            "assigned_role": "sol",
            "dependencies": [],
            "scope_paths": ["src/core.py"],
            "prerequisites": [],
            "requires_human_approval": False,
            "approval_gate_type": None,
            "recommended_execution_agent": "codex",
        },
        {
            "task_id": "T2",
            "title": "Storage monolith",
            "description": "Original monolithic storage design",
            "assigned_role": "sol",
            "dependencies": ["T1"],
            "scope_paths": ["src/storage.py"],
            "prerequisites": [],
            "requires_human_approval": True,
            "approval_gate_type": "architecture_gate",
            "recommended_execution_agent": "codex",
        },
        {
            "task_id": "T3",
            "title": "Legacy shim",
            "description": "Legacy compatibility shim to be dropped",
            "assigned_role": "sol",
            "dependencies": ["T2"],
            "scope_paths": ["src/legacy.py"],
            "prerequisites": [],
            "requires_human_approval": True,
            "approval_gate_type": "legacy_gate",
            "recommended_execution_agent": "codex",
        },
        {
            "task_id": "T4",
            "title": "Security boundary",
            "description": "Initial security guard v1",
            "assigned_role": "sol",
            "dependencies": ["T1"],
            "scope_paths": ["src/security.py"],
            "prerequisites": [],
            "requires_human_approval": True,
            "approval_gate_type": "security_sensitive_change",
            "recommended_execution_agent": "claude_code",
        },
    ]
    store.save_planned_tasks(project_id, initial_tasks)
    store.update_task_state(project_id, "T1", "COMPLETED", verified_pass=True, human_gate_satisfied=True)
    store.update_task_state(project_id, "T2", "IN_PROGRESS")


class Phase4GGlobalRejectionReplanningTests(unittest.TestCase):
    def test_01_explicit_owner_rejection_in_chat_activates_durable_hold_zero_paid_calls(self) -> None:
        # 1A. Rejection phrase detection: true positives & false-positive safety
        for phrase in (
            "Stop everything — I reject this architecture",
            "I don't like that approach",
            "Please scrap this plan and rethink it",
            "Reject the current design immediately",
            "Halt everything now",
        ):
            res = detect_explicit_owner_rejection(phrase)
            self.assertTrue(res["detected"], f"Expected rejection detection for {phrase!r}")
            self.assertEqual(classify_conversation_intent(phrase)["intent"], "global_rejection_signal")

        for safe_msg in (
            "Can we explain how storage.py interacts with api.py?",
            "Please clarify the dependency graph for T2.",
            "Looks good so far, keep going on T1.",
        ):
            self.assertFalse(detect_explicit_owner_rejection(safe_msg)["detected"], f"False positive on {safe_msg!r}")

        # 1B. Live-policy project receives explicit rejection in chat -> durable hold, 0 paid calls!
        clock = [1_810_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4g_t1_") as td:
            tmp = Path(td)
            ws = tmp / "ws"
            contract = _seed_workspace(ws)
            transport = _ScriptedSolTransport(
                lambda *_a: self.fail("Transport MUST NOT be called when explicit owner rejection triggers hold!")
            )
            client, rt, store, proj_dir, headers = _make_runtime_client(
                tmp, ws, project_id="p4g_1", transport=transport, clock_box=clock
            )
            _seed_initial_tasks(store, "p4g_1")
            _activate_standing_policy(client, headers, "p4g_1")

            # Seed existing checkpoint, artifact, and unresolved financial liability to verify preservation
            ck_id = store.record_checkpoint(
                project_id="p4g_1", phase="EXECUTING_T2", active_task_id="T2", state_snapshot={"step": 2}
            )
            art_id = store.record_artifact(
                project_id="p4g_1",
                task_id="T2",
                role="sol",
                model_id="glm-5.4",
                turn_type="oneshot",
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="offline://t2",
                decision_summary="T2 initial draft",
                payload_text="draft",
            )
            out_id = store.record_external_outcome(
                project_id="p4g_1",
                task_id="T2",
                role="sol",
                model_id="glm-5.4",
                attempt_id="att_unres_1",
                outcome_status="UNRESOLVED_LIABILITY",
                reserved_micro_usd=4200,
                actual_billed_micro_usd=None,
            )

            # Create conversation & send explicit owner rejection
            r_conv = client.post("/api/orchestrator/projects/p4g_1/conversations", json={"title": "Main"}, headers=headers)
            self.assertEqual(r_conv.status_code, 201, r_conv.text)
            cid = r_conv.json()["conversation"]["conversation_id"]

            r_rej = client.post(
                f"/api/orchestrator/projects/p4g_1/conversations/{cid}/messages",
                json={"content": "Stop everything — I reject this architecture!"},
                headers=headers,
            )
            self.assertEqual(r_rej.status_code, 200, r_rej.text)
            body = r_rej.json()
            self.assertTrue(body["global_hold_activated"])
            self.assertFalse(body["dispatched_to_model"])
            self.assertEqual(body["reason"], "GLOBAL_HUMAN_REJECTION_HOLD_ACTIVATED")
            self.assertEqual(body["bridge_role"], "luna")
            self.assertEqual(body["luna_bridge_paid_calls"], 0)
            self.assertEqual(len(transport.calls), 0)

            hold_id = body["hold"]["hold_id"]
            self.assertEqual(body["hold"]["status"], "HOLD_ACTIVE")
            self.assertEqual(body["hold"]["quiesced_in_flight_tasks"], ["T2"])
            self.assertEqual(body["hold"]["preserved_external_outcomes"], [out_id])

            # Verify in-flight T2 quiesced, T1 completed, and all prior evidence preserved
            self.assertEqual(store.get_task("p4g_1", "T1")["status"], "COMPLETED")
            self.assertEqual(store.get_task("p4g_1", "T2")["status"], "QUIESCED_ON_GLOBAL_HOLD")
            snap = store.export_project_snapshot("p4g_1")
            self.assertTrue(any(c["checkpoint_id"] == ck_id for c in snap["recovery_checkpoints"]))
            self.assertTrue(any(a["artifact_id"] == art_id for a in snap["model_artifacts"]))
            self.assertTrue(any(o["outcome_id"] == out_id for o in snap["external_outcomes"]))

            # Active execution & external-agent grants revoked/restricted immediately on hold entry
            self.assertIsNone(store.get_active_external_agent_authorization("p4g_1"))
            wf_g = store.get_active_live_project_authorization("p4g_1", grant_category="workflow")
            self.assertIsNotNone(wf_g)
            self.assertEqual(wf_g["approved_actions"], ["replan_after_global_rejection"])

            # LocalExecutionService halts autonomous execution immediately under GLOBAL_HOLD
            entry, _ = rt.registry.open_project_store("p4g_1")
            eng = rt.build_engine(entry, store)
            svc = LocalExecutionService(
                config=ServiceConfig(
                    project_id="p4g_1",
                    state_dir=proj_dir,
                    workspace_dir=ws,
                    install_signal_handlers=False,
                ),
                store=store,
                engine=eng,
                contract=contract,
            )
            svc.start()
            try:
                cyc = svc.run_single_cycle()
                self.assertEqual(cyc["cycle_state"], "GLOBAL_HOLD")
                self.assertEqual(cyc["hold_id"], hold_id)
                self.assertTrue(cyc["should_wait"])
            finally:
                svc.shutdown(reason="test_done")

            # Overview enriches active_global_hold with base_plan_revision & timeout invariant
            ov = client.get("/api/orchestrator/projects/p4g_1/overview").json()
            self.assertIsNotNone(ov["active_global_hold"])
            self.assertEqual(ov["active_global_hold"]["hold_id"], hold_id)
            self.assertEqual(ov["active_global_hold"]["base_plan_revision"], 1)
            self.assertFalse(ov["active_global_hold"]["five_minute_timeout_releases_hold"])

    def test_02_luna_forwards_chat_explanation_to_sol_replanning_with_dedup_and_no_luna_fallback(self) -> None:
        clock = [1_810_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4g_t2_") as td:
            tmp = Path(td)
            ws = tmp / "ws"
            _seed_workspace(ws)

            replan_plan_v1 = [
                {
                    "task_id": "T1",
                    "title": "Core foundation",
                    "description": "Keep core helper intact",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/core.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "codex",
                },
                {
                    "task_id": "T2",
                    "title": "Modular storage",
                    "description": "Split storage cleanly without legacy monolith",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/storage.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "codex",
                },
                {
                    "task_id": "T5",
                    "title": "Clean API layer",
                    "description": "Expose modular API backed by storage",
                    "assigned_role": "sol",
                    "dependencies": ["T2"],
                    "scope_paths": ["src/api.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "claude_code",
                },
            ]
            fail_sol = [False]

            def _handler(role: str, model: RoleModelConfig, turn_type: str, _tid: Optional[str], _att: int, payload: Dict[str, Any]) -> WorkflowTransportResponse:
                if fail_sol[0]:
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="sol_down",
                        http_status=503,
                        completed=False,
                        response_text="",
                        error_message="Sol temporary outage",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline://outage",
                    )
                if turn_type == "conversation":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="conv_1",
                        http_status=200,
                        completed=True,
                        response_text="Understood — I recorded your architectural requirements for replanning.",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline://conv",
                    )
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=f"rep_{len(payload.get('clarification_turns') or [])}",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({
                        "updated_understanding": (
                            f"Revised architecture based on owner explanation: {payload.get('owner_clarification')}"
                        ),
                        "tasks": replan_plan_v1,
                    }),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline://sol_replan",
                )

            transport = _ScriptedSolTransport(_handler)
            client, _rt, store, _proj_dir, headers = _make_runtime_client(
                tmp, ws, project_id="p4g_2", transport=transport, clock_box=clock
            )
            _seed_initial_tasks(store, "p4g_2")
            _activate_standing_policy(client, headers, "p4g_2", approved_external_agents=["codex", "claude_code"])

            r_conv = client.post("/api/orchestrator/projects/p4g_2/conversations", json={"title": "Design"}, headers=headers)
            cid = r_conv.json()["conversation"]["conversation_id"]

            # 1. Trigger hold via explicit rejection in chat (0 paid calls)
            r_rej = client.post(
                f"/api/orchestrator/projects/p4g_2/conversations/{cid}/messages",
                json={"content": "Reject the plan — stop everything."},
                headers=headers,
            )
            hold_id = r_rej.json()["hold"]["hold_id"]
            self.assertEqual(len(transport.calls), 0)

            # 2. Owner explains rejection naturally in chat -> mirrored into hold.clarification_turns!
            r_exp = client.post(
                f"/api/orchestrator/projects/p4g_2/conversations/{cid}/messages",
                json={"content": "Drop legacy.py and split storage.py and api.py cleanly."},
                headers=headers,
            )
            self.assertEqual(r_exp.status_code, 200, r_exp.text)
            hold_mid = store.get_global_rejection_hold(hold_id)
            self.assertIsNotNone(hold_mid)
            self.assertEqual(hold_mid["status"], "CLARIFICATION_RECORDED")
            self.assertEqual(len(hold_mid["clarification_turns"]), 1)
            self.assertIn("Drop legacy.py", hold_mid["clarification_turns"][0]["text"])

            # 3. Ask Sol to replan (empty body -> pulls chat clarification automatically via Luna bridge!)
            calls_before_replan = len(transport.calls)
            r_rep1 = client.post(
                f"/api/orchestrator/projects/p4g_2/holds/{hold_id}/replan",
                json={"owner_clarification": "", "changed_requirements": ["Drop legacy.py", "Modular split"]},
                headers=headers,
            )
            self.assertEqual(r_rep1.status_code, 200, r_rep1.text)
            self.assertEqual(len(transport.calls), calls_before_replan + 1)
            rep_call = transport.calls[-1]
            self.assertEqual(rep_call["role"], "sol")
            self.assertEqual(rep_call["model_id"], "glm-5.4")
            self.assertEqual(rep_call["turn_type"], "replan_after_global_rejection")
            self.assertIn("Drop legacy.py", rep_call["prompt_payload"]["owner_clarification"])
            self.assertEqual(rep_call["prompt_payload"]["handoff_bridge"]["bridge_role"], "luna")
            self.assertFalse(rep_call["prompt_payload"]["handoff_bridge"]["paid_luna_inference_used"])
            self.assertTrue(r_rep1.json()["hold_remains_active"])
            self.assertEqual(r_rep1.json()["hold"]["status"], "UPDATED_PLAN_PROPOSED")

            # Verify ZERO paid Luna calls across the entire flow!
            self.assertEqual([c for c in transport.calls if c["role"] == "luna"], [])

            # Verify Luna deterministically relayed Sol's revised plan into conversation thread
            msgs = client.get(f"/api/orchestrator/projects/p4g_2/conversations/{cid}/messages").json()["messages"]
            relay_msgs = [m for m in msgs if m.get("turn_type") == "hold_revised_plan"]
            self.assertEqual(len(relay_msgs), 1)
            self.assertEqual(relay_msgs[0]["sender_role"], "luna")
            self.assertIn("T5", relay_msgs[0]["content_text"])

            # 4. Duplicate replan click with identical clarification state MUST NOT trigger duplicate paid Sol call!
            r_rep_dup = client.post(
                f"/api/orchestrator/projects/p4g_2/holds/{hold_id}/replan",
                json={"owner_clarification": "", "changed_requirements": ["Drop legacy.py", "Modular split"]},
                headers=headers,
            )
            self.assertEqual(r_rep_dup.status_code, 200, r_rep_dup.text)
            self.assertEqual(len(transport.calls), calls_before_replan + 1)

            # 5. Adding a NEW clarification changes replan_input_sha256; if Sol is down -> fail closed, NO Luna fallback!
            client.post(
                f"/api/orchestrator/projects/p4g_2/holds/{hold_id}/clarify",
                json={"text": "Also add strict error handling in api.py.", "new_constraints": ["Strict errors"]},
                headers=headers,
            )
            fail_sol[0] = True
            r_sol_down = client.post(
                f"/api/orchestrator/projects/p4g_2/holds/{hold_id}/replan",
                json={"owner_clarification": "Also add strict error handling in api.py."},
                headers=headers,
            )
            self.assertEqual(r_sol_down.status_code, 409)
            self.assertIn(f"Blocked because {ARCHITECT} is unavailable", r_sol_down.text)  # public role name (18 Dec 2026)
            self.assertEqual([c for c in transport.calls if c["role"] == "luna"], [])

    def test_03_approval_invalidation_dropped_task_superseding_and_explicit_release_resume(self) -> None:
        clock = [1_810_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4g_t3_") as td:
            tmp = Path(td)
            ws = tmp / "ws"
            contract = _seed_workspace(ws)

            revised_plan = [
                # T1 unchanged -> preserved COMPLETED!
                {
                    "task_id": "T1",
                    "title": "Core foundation",
                    "description": "Keep core helper intact",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/core.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "codex",
                },
                # T2 revised (new description, approval no longer needed) -> old APPROVED D2 invalidated!
                {
                    "task_id": "T2",
                    "title": "Modular storage v2",
                    "description": "Clean modular storage implementation",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/storage.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "codex",
                },
                # T3 DROPPED completely -> MUST become SUPERSEDED and D3 STALE_REJECTED!
                # T4 modified even though NOT originally seeded in affected_tasks -> old APPROVED D4 MUST become STALE_REJECTED!
                {
                    "task_id": "T4",
                    "title": "Security boundary v2",
                    "description": "Hardened security guard v2 with revised policy",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/security.py"],
                    "prerequisites": [],
                    "requires_human_approval": True,
                    "approval_gate_type": "security_sensitive_change",
                    "recommended_execution_agent": "claude_code",
                },
                # T5 newly added task!
                {
                    "task_id": "T5",
                    "title": "Modular API layer",
                    "description": "Add clean API endpoints over storage v2",
                    "assigned_role": "sol",
                    "dependencies": ["T1", "T2"],
                    "scope_paths": ["src/api.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "claude_code",
                },
            ]

            def _handler(role: str, model: RoleModelConfig, turn_type: str, task_id: Optional[str], _att: int, _p: Dict[str, Any]) -> WorkflowTransportResponse:
                if turn_type == "replan_after_global_rejection":
                    txt = json.dumps({"updated_understanding": "Drop T3, revise T2 & T4, add T5.", "tasks": revised_plan})
                elif turn_type == "post_execution_eval":
                    txt = json.dumps({
                        "evaluated_task_id": task_id,
                        "outcome_assessment": "passed",
                        "next_step_decision": "continue_next_task",
                        "recommended_next_task_id": None,
                        "summary": f"Evaluated {task_id}",
                        "owner_message": f"{task_id} verified.",
                    })
                else:
                    txt = f"### FILE: src/storage.py\n```python\ndef save(): return True\n```\n"
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=f"ok_{turn_type}_{task_id}",
                    http_status=200,
                    completed=True,
                    response_text=txt,
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline://test3",
                )

            transport = _ScriptedSolTransport(_handler)
            client, rt, store, _proj_dir, headers = _make_runtime_client(
                tmp, ws, project_id="p4g_3", transport=transport, clock_box=clock
            )
            _seed_initial_tasks(store, "p4g_3")
            _activate_standing_policy(client, headers, "p4g_3", approved_external_agents=["codex", "claude_code"])

            # Seed approvals bound to OLD plan revision on T2 (APPROVED), T3 (PENDING), and T4 (APPROVED, NOT in quiesced set!)
            t2 = store.get_task("p4g_3", "T2")
            t3 = store.get_task("p4g_3", "T3")
            t4 = store.get_task("p4g_3", "T4")
            d2 = store.ensure_human_decision(
                project_id="p4g_3", task_id="T2", gate_type="architecture_gate", prompt_summary="Approve old T2",
                now_epoch=clock[0], bound_task_revision=t2["task_revision"], bound_scope_hash=t2["scope_hash"],
            )
            store.resolve_human_decision(decision_id=d2["decision_id"], decision="APPROVED", resolved_by="local_owner", decision_note="Old T2 ok")
            d3 = store.ensure_human_decision(
                project_id="p4g_3", task_id="T3", gate_type="legacy_gate", prompt_summary="Approve old T3",
                now_epoch=clock[0], bound_task_revision=t3["task_revision"], bound_scope_hash=t3["scope_hash"],
            )
            d4 = store.ensure_human_decision(
                project_id="p4g_3", task_id="T4", gate_type="security_sensitive_change", prompt_summary="Approve old T4",
                now_epoch=clock[0], bound_task_revision=t4["task_revision"], bound_scope_hash=t4["scope_hash"],
            )
            store.resolve_human_decision(decision_id=d4["decision_id"], decision="APPROVED", resolved_by="local_owner", decision_note="Old T4 ok")

            # Seed pending external handoff on T2
            hoff = store.create_external_agent_handoff(
                project_id="p4g_3",
                task_id="T2",
                task_revision=t2["task_revision"],
                scope_hash=t2["scope_hash"],
                source_agent_kind="codex",
                target_agent_kind="claude_code",
                reason="USAGE_LIMITED",
                reason_detail="quota",
                source_final_message="old T2 handoff",
            )

            # Trigger hold via explicit step-up endpoint
            su_trig = _step_up(client, headers, "trigger_global_human_rejection", "p4g_3")
            r_trig = client.post(
                "/api/orchestrator/projects/p4g_3/holds/trigger",
                json={"owner_statement": "Drop T3 and redesign storage & security.", "step_up": su_trig},
                headers=headers,
            )
            self.assertEqual(r_trig.status_code, 201, r_trig.text)
            hold_id = r_trig.json()["hold"]["hold_id"]

            # Sol replans (affected_tasks seeded from quiesced T2 -> T2 & T3; T4 was NOT seeded!)
            r_rep = client.post(
                f"/api/orchestrator/projects/p4g_3/holds/{hold_id}/replan",
                json={"owner_clarification": "Drop T3, rewrite T2 & T4, add T5."},
                headers=headers,
            )
            self.assertEqual(r_rep.status_code, 200, r_rep.text)
            rep_hold = r_rep.json()["hold"]

            # Silence / timeout (24 hours!) MUST NEVER release hold!
            clock[0] += 86_400.0
            entry, _ = rt.registry.open_project_store("p4g_3")
            eng_chk = rt.build_engine(entry, store)
            self.assertEqual(
                eng_chk.execute_single_step(project_id="p4g_3", workspace_dir=ws, contract=contract)["status"],
                "GLOBAL_HUMAN_REJECTION_HOLD",
            )
            # Restore clock within session/policy TTL so API auth boundary tests exercise active session
            clock[0] = 1_810_000_100.0

            # Release without step-up -> 403; with stale plan hash -> 409; with non-human actor -> PermissionError!
            r_no_auth = client.post(
                f"/api/orchestrator/projects/p4g_3/holds/{hold_id}/release",
                json={
                    "expected_plan_revision": rep_hold["base_plan_revision"],
                    "expected_proposed_plan_hash": rep_hold["proposed_plan_hash"],
                },
                headers=headers,
            )
            self.assertEqual(r_no_auth.status_code, 403)

            su_bad_hash = _step_up(client, headers, "authorize_global_rejection_resume", hold_id)
            r_stale_hash = client.post(
                f"/api/orchestrator/projects/p4g_3/holds/{hold_id}/release",
                json={
                    "expected_plan_revision": rep_hold["base_plan_revision"],
                    "expected_proposed_plan_hash": "0" * 64,
                    "step_up": su_bad_hash,
                },
                headers=headers,
            )
            self.assertEqual(r_stale_hash.status_code, 409)

            with self.assertRaises(PermissionError):
                store.authorize_global_rejection_hold_resume(
                    project_id="p4g_3", hold_id=hold_id, authorized_by="sol"
                )

            # Now explicit owner release with exact binding succeeds!
            su_rel = _step_up(client, headers, "authorize_global_rejection_resume", hold_id)
            r_rel = client.post(
                f"/api/orchestrator/projects/p4g_3/holds/{hold_id}/release",
                json={
                    "expected_plan_revision": rep_hold["base_plan_revision"],
                    "expected_proposed_plan_hash": rep_hold["proposed_plan_hash"],
                    "resume_note": "Approved Sol's revised DAG.",
                    "step_up": su_rel,
                },
                headers=headers,
            )
            self.assertEqual(r_rel.status_code, 200, r_rel.text)
            rel_body = r_rel.json()

            # Verify task outcomes: T1 preserved COMPLETED, T2 & T4 revised PENDING, T3 SUPERSEDED, T5 added PENDING!
            self.assertIn("T1", rel_body["preserved_completed_task_ids"])
            self.assertIn("T2", rel_body["revised_task_ids"])
            self.assertIn("T4", rel_body["revised_task_ids"])
            self.assertEqual(rel_body["superseded_task_ids"], ["T3"])
            self.assertEqual(rel_body["added_task_ids"], ["T5"])
            self.assertEqual(store.get_task("p4g_3", "T1")["status"], "COMPLETED")
            self.assertEqual(store.get_task("p4g_3", "T2")["status"], "PENDING")
            self.assertEqual(store.get_task("p4g_3", "T3")["status"], "SUPERSEDED")
            self.assertEqual(store.get_task("p4g_3", "T4")["status"], "PENDING")
            self.assertEqual(store.get_task("p4g_3", "T5")["status"], "PENDING")

            # Verify ALL outdated approvals (D2, D3, AND unseeded-but-revised D4!) were invalidated to STALE_REJECTED!
            self.assertEqual(
                set(rel_body["invalidated_approval_ids"]),
                {d2["decision_id"], d3["decision_id"], d4["decision_id"]},
            )
            snap_after = store.export_project_snapshot("p4g_3")
            decs_by_id = {d["decision_id"]: d for d in snap_after["human_decisions"]}
            for did in (d2["decision_id"], d3["decision_id"], d4["decision_id"]):
                self.assertEqual(decs_by_id[did]["status"], "STALE_REJECTED")

            # Stale external handoff on T2 marked STALE_REJECTED
            hoffs = store.list_external_agent_handoffs("p4g_3")
            self.assertEqual(next(h for h in hoffs if h["handoff_id"] == hoff["handoff_id"])["status"], "STALE_REJECTED")

            # Project plan_revision incremented & grants rotated to new revision
            proj_after = store.get_project("p4g_3")
            self.assertEqual(proj_after["plan_revision"], 2)
            wf_after = store.get_active_live_project_authorization("p4g_3", grant_category="workflow")
            self.assertIsNotNone(wf_after)
            self.assertEqual(wf_after["plan_revision"], 2)

            # Scheduler skips SUPERSEDED T3 and executes revised T2 cleanly (offline synthetic verifier)!
            eng_run = LunaSolWorkflowEngine(
                config=rt.frozen_config,
                store=store,
                transport=transport,
                verifier=_PassingOfflineVerifier(),
                clock_fn=lambda: clock[0],
                replay_only=True,
                allow_authorized_live_project_dispatch=False,
                operator_boundary=rt.operator_boundary,
                require_trusted_operator_proof=True,
            )
            step1 = eng_run.execute_single_step(project_id="p4g_3", workspace_dir=ws, contract=contract, target_task_id="T2")
            self.assertEqual(step1["action"], "TASK_COMPLETED")
            self.assertEqual(store.get_task("p4g_3", "T2")["status"], "COMPLETED")
            # T3 is SUPERSEDED so attempting to schedule it directly returns TARGET_TASK_NOT_SCHEDULABLE!
            step_t3 = eng_run.execute_single_step(project_id="p4g_3", workspace_dir=ws, contract=contract, target_task_id="T3")
            self.assertEqual(step_t3["status"], "TARGET_TASK_NOT_SCHEDULABLE")
            # T4 requires fresh human approval bound to its new task_revision=2!
            step_t4 = eng_run.execute_single_step(project_id="p4g_3", workspace_dir=ws, contract=contract, target_task_id="T4")
            self.assertEqual(step_t4["status"], "AWAITING_HUMAN_APPROVAL")
            self.assertEqual(step_t4["pending_decisions"][0]["bound_task_revision"], 2)

    def test_04_restart_persistence_across_every_hold_stage(self) -> None:
        clock = [1_810_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4g_t4_") as td:
            tmp = Path(td)
            ws = tmp / "ws"
            _seed_workspace(ws)
            state_root = tmp / "state_root"

            revised_plan = [
                {
                    "task_id": "T1",
                    "title": "Core foundation",
                    "description": "Keep core helper intact",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/core.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T2",
                    "title": "Storage v2",
                    "description": "Restart-safe revised storage",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/storage.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ]
            transport = _ScriptedSolTransport(
                lambda _r, m, _tt, _tid, _a, _p: WorkflowTransportResponse(
                    model_id=m.model_id,
                    attempt_id="sol_restart",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({"updated_understanding": "Restart-safe Sol plan", "tasks": revised_plan}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline://restart",
                )
            )

            # Process 1: enter hold & record clarification
            c1, _rt1, s1, _pdir1, h1 = _make_runtime_client(
                tmp, ws, project_id="p4g_4", transport=transport, clock_box=clock, state_root_override=state_root
            )
            _seed_initial_tasks(s1, "p4g_4")
            _activate_standing_policy(c1, h1, "p4g_4")
            conv_id = c1.post("/api/orchestrator/projects/p4g_4/conversations", json={"title": "R"}, headers=h1).json()["conversation"]["conversation_id"]
            hold_id = c1.post(
                f"/api/orchestrator/projects/p4g_4/conversations/{conv_id}/messages",
                json={"content": "Stop everything, reject the plan"},
                headers=h1,
            ).json()["hold"]["hold_id"]
            c1.post(
                f"/api/orchestrator/projects/p4g_4/holds/{hold_id}/clarify",
                json={"text": "Persist across restart.", "new_constraints": ["Restart safe"]},
                headers=h1,
            )

            # Process 2 (fresh restart after CLARIFICATION_RECORDED): reconcile & replan
            c2, _rt2, s2, _pdir2, h2 = _make_runtime_client(
                tmp, ws, project_id="p4g_4", transport=transport, clock_box=clock, state_root_override=state_root
            )
            rec1 = s2.recover_on_restart("p4g_4")
            self.assertEqual(rec1["preserved_global_rejection_hold_id"], hold_id)
            h_after_r1 = s2.get_active_global_rejection_hold("p4g_4")
            self.assertEqual(h_after_r1["status"], "CLARIFICATION_RECORDED")
            self.assertEqual(len(h_after_r1["clarification_turns"]), 1)

            r_rep = c2.post(f"/api/orchestrator/projects/p4g_4/holds/{hold_id}/replan", json={}, headers=h2)
            self.assertEqual(r_rep.status_code, 200, r_rep.text)

            # Process 3 (fresh restart after UPDATED_PLAN_PROPOSED): verify proposal & hash survive restart!
            c3, _rt3, s3, _pdir3, h3 = _make_runtime_client(
                tmp, ws, project_id="p4g_4", transport=transport, clock_box=clock, state_root_override=state_root
            )
            rec2 = s3.recover_on_restart("p4g_4")
            self.assertEqual(rec2["preserved_global_rejection_hold_id"], hold_id)
            ov3 = c3.get("/api/orchestrator/projects/p4g_4/overview").json()
            hold3 = ov3["active_global_hold"]
            self.assertEqual(hold3["status"], "UPDATED_PLAN_PROPOSED")
            self.assertIsNotNone(hold3["proposed_plan_hash"])
            self.assertEqual(len(hold3["updated_plan"]), 2)

            # Retry replan after restart with same inputs -> STILL deduplicated (no duplicate paid call!)
            c3.post(f"/api/orchestrator/projects/p4g_4/holds/{hold_id}/replan", json={}, headers=h3)
            self.assertEqual(len(transport.calls), 1)

            # Explicit release in Process 3
            su_rel = _step_up(c3, h3, "authorize_global_rejection_resume", hold_id)
            r_rel = c3.post(
                f"/api/orchestrator/projects/p4g_4/holds/{hold_id}/release",
                json={
                    "expected_plan_revision": hold3["base_plan_revision"],
                    "expected_proposed_plan_hash": hold3["proposed_plan_hash"],
                    "step_up": su_rel,
                },
                headers=h3,
            )
            self.assertEqual(r_rel.status_code, 200, r_rel.text)

            # Process 4 (fresh restart after AUTHORIZED_TO_RESUME): hold stays released, T3/T4 stay SUPERSEDED!
            _c4, _rt4, s4, _pdir4, _h4 = _make_runtime_client(
                tmp, ws, project_id="p4g_4", transport=transport, clock_box=clock, state_root_override=state_root
            )
            rec3 = s4.recover_on_restart("p4g_4")
            self.assertIsNone(rec3["preserved_global_rejection_hold_id"])
            self.assertEqual(s4.get_project("p4g_4")["plan_revision"], 2)
            self.assertEqual(s4.get_task("p4g_4", "T3")["status"], "SUPERSEDED")
            self.assertEqual(s4.get_task("p4g_4", "T4")["status"], "SUPERSEDED")

    def test_05_preserves_paused_stopped_revoke_frozen_routing_and_ui_presentation(self) -> None:
        clock = [1_810_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4g_t5_") as td:
            tmp = Path(td)
            ws = tmp / "ws"
            contract = _seed_workspace(ws)
            revised_plan = [
                {
                    "task_id": "T1",
                    "title": "Core foundation v2",
                    "description": "Revised core",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/core.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }
            ]
            transport = _ScriptedSolTransport(
                lambda _r, m, _tt, _tid, _a, _p: WorkflowTransportResponse(
                    model_id=m.model_id,
                    attempt_id="sol_sem",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({"updated_understanding": "Semantics check", "tasks": revised_plan}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline://sem",
                )
            )

            # 5A. Releasing hold while PAUSED / STOPPED / REVOKED MUST preserve those controls!
            for mode in ("PAUSED", "STOPPED", "REVOKED"):
                pid = f"p4g_{mode.lower()}"
                client, rt, store, _proj_dir, headers = _make_runtime_client(
                    tmp, ws, project_id=pid, transport=transport, clock_box=clock
                )
                _seed_initial_tasks(store, pid)
                pol_id = _activate_standing_policy(client, headers, pid)
                su_t = _step_up(client, headers, "trigger_global_human_rejection", pid)
                hid = client.post(
                    f"/api/orchestrator/projects/{pid}/holds/trigger",
                    json={"owner_statement": "Reject plan", "step_up": su_t},
                    headers=headers,
                ).json()["hold"]["hold_id"]
                rep = client.post(
                    f"/api/orchestrator/projects/{pid}/holds/{hid}/replan",
                    json={"owner_clarification": "Simplify to T1"},
                    headers=headers,
                ).json()["hold"]

                if mode == "PAUSED":
                    client.post(f"/api/orchestrator/projects/{pid}/worker/pause", json={}, headers=headers)
                elif mode == "STOPPED":
                    client.post(f"/api/orchestrator/projects/{pid}/worker/stop", json={}, headers=headers)
                elif mode == "REVOKED":
                    client.post(f"/api/orchestrator/projects/{pid}/policy/{pol_id}/revoke", json={}, headers=headers)

                su_r = _step_up(client, headers, "authorize_global_rejection_resume", hid)
                r_rel = client.post(
                    f"/api/orchestrator/projects/{pid}/holds/{hid}/release",
                    json={
                        "expected_plan_revision": rep["base_plan_revision"],
                        "expected_proposed_plan_hash": rep["proposed_plan_hash"],
                        "step_up": su_r,
                    },
                    headers=headers,
                )
                self.assertEqual(r_rel.status_code, 200, r_rel.text)

                entry, _ = rt.registry.open_project_store(pid)
                eng = rt.build_engine(entry, store)
                if mode in ("PAUSED", "STOPPED"):
                    self.assertEqual(
                        eng.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)["status"],
                        f"OPERATOR_{mode}",
                    )
                else:
                    self.assertIsNone(store.get_active_live_project_authorization(pid, grant_category="workflow"))
                    self.assertIsNone(store.get_active_live_project_authorization(pid, grant_category="conversation"))
                    self.assertIsNone(store.get_active_external_agent_authorization(pid))

        # 5B. Frozen routing & canonical freeze manifest untouched
        frozen = synthetic_system_config()
        self.assertEqual(frozen.sol.primary.model_id, "glm-5.4")
        self.assertIsNone(frozen.sol.fallback)
        self.assertEqual(frozen.luna.primary.model_id, "deepseek-v4.1-flash")
        self.assertEqual(frozen.luna.fallback.model_id, "glm-5.3-flash")
        freeze = benchmark_archive_integrity()
        self.assertTrue(freeze["ok"], freeze)
        if ARCHIVE_PRESENT:
            self.assertEqual(freeze["repo_artifact_diffs"], [])
            self.assertEqual(freeze["historical_db_diffs"], [])
            self.assertEqual(freeze["challenge_mismatches"], [])

        # 5C. Frontend source & built bundle present Sol's revised plan & Superseded task status
        ws_tsx = (REPO_DIR / "frontend" / "src" / "components" / "WorkspaceView.tsx").read_text(encoding="utf-8")
        self.assertIn("sol-revised-plan-preview", ws_tsx)
        self.assertIn("Revised plan ready for review", ws_tsx)
        self.assertIn("Outdated approvals to invalidate on release", ws_tsx)
        tasks_tsx = (REPO_DIR / "frontend" / "src" / "components" / "TasksGraphView.tsx").read_text(encoding="utf-8")
        self.assertIn("SUPERSEDED", tasks_tsx)
        dist_js = sorted((REPO_DIR / "frontend" / "dist" / "assets").glob("index-*.js"))
        self.assertEqual(len(dist_js), 1)
        bundle = dist_js[0].read_text(encoding="utf-8")
        self.assertIn("sol-revised-plan-preview", bundle)
        self.assertIn("Revised plan ready for review", bundle)
        self.assertIn("Superseded", bundle)


if __name__ == "__main__":
    unittest.main()
