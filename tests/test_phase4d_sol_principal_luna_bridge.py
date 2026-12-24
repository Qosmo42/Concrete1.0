"""Phase 4D Focused Offline Acceptance Tests: Sol Principal Intelligence & Luna Bridge.

Verifies all 12 Phase 4D acceptance requirements using strictly offline synthetic fixtures
and isolated disposable temp directories:
  - Zero FloodGate/provider HTTP calls.
  - Zero real Codex/Claude subprocess execution.
  - Zero mutations to historical databases, frozen configs, or canonical freeze artifacts.
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import time
import unittest

from tests.synthetic_fixtures import public_role_text
from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from integration.external_agent_controller import ExternalAgentRunResult, ExternalAgentStatus
from integration.freeze_selection import verify_freeze_manifest
from integration.frozen_config import (
    FrozenSystemConfig,
    PaidDispatchBlockedError,
    RoleModelConfig,
)
from tests.synthetic_fixtures import ARCHIVE_ABSENT_REASON, ARCHIVE_PRESENT, install_synthetic_configuration, synthetic_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    VerifiedModelTariff,
    build_workflow_prompts,
    validate_live_model_output,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_live_project_grant,
    create_signed_project_execution_policy,
    default_frozen_live_routes,
    derive_role_action_scopes,
    sync_grants_from_active_project_policy,
    verify_live_authorization_for_dispatch,
)
from integration.project_store import ProjectStateStore, utc_now_iso
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
    validate_sol_plan,
)


class _RecordingSyntheticTransport:
    """Strictly offline synthetic transport that records every (role, model_id, turn_type) call."""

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


class _StubExternalAgentController:
    """Strictly offline stub for ExternalAgentController (zero real Codex/Claude processes)."""

    def __init__(self, script: List[Dict[str, str]], *, agent_kind: str = "codex") -> None:
        self.script = list(script)
        self.agent_kind = agent_kind
        self.calls: List[Dict[str, Any]] = []
        self.require_owner_authorization = False
        self.operator_boundary = None
        self.adapters = {agent_kind: object()}

    def run_task(
        self,
        *,
        agent_kind: str,
        spec: Any,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        allow_dirty_git_override: bool = False,
    ) -> ExternalAgentRunResult:
        idx = len(self.calls)
        proposed = self.script[min(idx, len(self.script) - 1)]
        self.calls.append({
            "agent_kind": agent_kind,
            "task_id": spec.task_id,
            "previous_feedback": spec.previous_feedback,
            "proposed_files": dict(proposed),
        })
        now = utc_now_iso()
        return ExternalAgentRunResult(
            run_id=f"stub_run_{idx + 1}",
            project_id=spec.project_id,
            task_id=spec.task_id,
            agent_kind=agent_kind,
            status=ExternalAgentStatus.COMPLETED,
            exit_code=0,
            session_id=f"stub_sess_{idx + 1}",
            checkpoint_id=f"stub_cp_{idx + 1}",
            started_at_utc=now,
            finished_at_utc=now,
            duration_seconds=0.05,
            events_count=2,
            final_message=f"Stub {agent_kind} attempt {idx + 1}",
            usage_limit_detected=False,
            usage_limit_reset_hint=None,
            proposed_files=dict(proposed),
            unauthorized_modified_paths=[],
            git_state_preserved=True,
            git_head_before=None,
            git_head_after=None,
        )


def _make_sample_workspace(root: Path, *, with_contract: bool = True) -> Tuple[Path, ProjectVerificationContract]:
    ws = root / "workspace"
    (ws / "src").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "PROJECT_BRIEF.md").write_text("# Sample Isolated Pilot\nImplement greeting module.\n", encoding="utf-8")
    (ws / "src" / "greet.py").write_text("def greet(name: str) -> str:\n    return ''\n", encoding="utf-8")
    (ws / "src" / "helper.py").write_text("def version() -> int:\n    return 0\n", encoding="utf-8")
    (ws / "tests" / "test_greet.py").write_text(
        "import unittest\n"
        "from src.greet import greet\n"
        "class T(unittest.TestCase):\n"
        "    def test_greet(self):\n"
        "        self.assertEqual(greet('World'), 'Hello, World!')\n"
        "if __name__ == '__main__':\n"
        "    unittest.main()\n",
        encoding="utf-8",
    )
    (ws / "tests" / "test_helper.py").write_text(
        "import unittest\n"
        "from src.helper import version\n"
        "class T(unittest.TestCase):\n"
        "    def test_ver(self):\n"
        "        self.assertEqual(version(), 1)\n"
        "if __name__ == '__main__':\n"
        "    unittest.main()\n",
        encoding="utf-8",
    )
    contract_doc = {
        "project_name": "sample_phase4d",
        "allowed_write_paths": ["src/greet.py", "src/helper.py"],
        "forbidden_paths": ["tests/", "PROJECT_BRIEF.md", "verification_contract.json"],
        "acceptance_criteria": ["greet('World') returns 'Hello, World!'", "version() returns 1"],
        "test_commands": [["python3", "-m", "unittest", "discover", "-s", "tests"]],
        "scoped_test_commands": {
            "src/greet.py": [["python3", "-m", "unittest", "tests/test_greet.py"]],
            "src/helper.py": [["python3", "-m", "unittest", "tests/test_helper.py"]],
        },
        "human_authorization_triggers": {},
    }
    cpath = ws / "verification_contract.json"
    if with_contract:
        cpath.write_text(json.dumps(contract_doc, indent=2), encoding="utf-8")
        contract = ProjectVerificationContract.from_json_file(cpath)
    else:
        contract = ProjectVerificationContract.read_only_inspection_default("sample_phase4d")
    return ws, contract


def _make_offline_api(
    tmp: Path,
    ws: Path,
    *,
    project_id: str = "proj_4d",
    transport: Optional[_RecordingSyntheticTransport] = None,
    clock_box: Optional[List[float]] = None,
    read_only_workspace: bool = False,
) -> Tuple[TestClient, OrchestratorRuntime, ProjectStateStore, str, Dict[str, str]]:
    clock = clock_box if clock_box is not None else [1_800_000_000.0]
    state_root = tmp / "state_root"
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
        allow_synthetic_offline_transport=True,
        transport_factory=(lambda _e, _s: transport) if transport is not None else None,
        clock_fn=lambda: clock[0],
        auto_preflight_enabled=False,
    )
    proj_dir = state_root / "projects" / project_id
    proj_dir.mkdir(parents=True, exist_ok=True)
    db_path = proj_dir / "orchestrator.db"
    store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
    store.create_or_load_project(
        project_id=project_id,
        objective="Build greeting utility cleanly",
        constraints=["No external network calls"],
        workspace_path=str(ws.resolve()),
        active_luna_model=rt.frozen_config.luna.primary.model_id,
        active_sol_model=rt.frozen_config.sol.primary.model_id,
    )
    rt.registry.register_project(
        project_id=project_id,
        db_path=db_path,
        workspace_path=ws,
        state_dir=proj_dir,
        label="Phase 4D Sample",
        read_only_workspace=read_only_workspace,
    )
    app = FastAPI()
    app.include_router(create_orchestrator_router(lambda: rt))
    client = TestClient(app, base_url="http://127.0.0.1:8765")

    # Unlock local session once cleanly
    unlock_tok, _ = rt.session_manager.issue_unlock_token()
    r_un = client.post(
        "/api/orchestrator/auth/unlock",
        json={"unlock_token": unlock_tok},
        headers={"Origin": "http://127.0.0.1:8765", "Sec-Fetch-Site": "same-origin"},
    )
    assert r_un.status_code == 200, r_un.text
    csrf = r_un.json()["csrf_token"]
    headers = {
        "Origin": "http://127.0.0.1:8765",
        "Sec-Fetch-Site": "same-origin",
        "X-Orchestrator-CSRF": csrf,
    }
    return client, rt, store, project_id, headers


def _step_up(client: TestClient, headers: Dict[str, str], action: str, target_id: str) -> Dict[str, Any]:
    r = client.post(
        "/api/orchestrator/auth/step-up/challenge",
        json={"action": action, "target_id": target_id},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ch = r.json()
    return {
        "challenge_id": ch["challenge_id"],
        "confirmation_token": ch["confirmation_token"],
    }


def _create_policy_via_api(
    client: TestClient,
    headers: Dict[str, str],
    project_id: str,
    *,
    approved_actions: List[str],
    approved_external_agents: Optional[List[str]] = None,
    max_total_spend_micro_usd: int = 100_000,
    max_request_micro_usd: int = 20_000,
    max_total_dispatches: int = 20,
    max_external_agent_runs: int = 0,
    ttl_seconds: float = 3600.0,
) -> Any:
    su = _step_up(client, headers, "create_project_execution_policy", project_id)
    return client.post(
        f"/api/orchestrator/projects/{project_id}/policy",
        json={
            "approved_actions": approved_actions,
            "approved_external_agents": approved_external_agents or [],
            "max_total_spend_micro_usd": max_total_spend_micro_usd,
            "max_request_micro_usd": max_request_micro_usd,
            "max_total_dispatches": max_total_dispatches,
            "max_external_agent_runs": max_external_agent_runs,
            "ttl_seconds": ttl_seconds,
            "approval_note": "Phase 4D offline test policy",
            "step_up": su,
        },
        headers=headers,
    )


class TestPhase4DSolPrincipalLunaBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.frozen: FrozenSystemConfig = synthetic_system_config()

    # ------------------------------------------------------------------
    # Tests 1 & 2: Owner messages reach Sol for substantive analysis;
    # Luna forwarding triggers ZERO redundant paid inference.
    # ------------------------------------------------------------------
    def test_01_02_owner_message_routes_through_luna_bridge_to_sol_without_paid_luna_calls(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, _contract = _make_sample_workspace(tmp)

            store_ref: List[ProjectStateStore] = []

            def _handler(role, model, turn_type, task_id, attempt_index, payload):
                conv_g = store_ref[0].get_active_live_project_authorization(
                    payload["project_id"], grant_category="conversation"
                )
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=f"syn_{role}_{turn_type}_{attempt_index}",
                    http_status=200,
                    completed=True,
                    response_text="Sol architecture analysis: separate greeting formatting from CLI I/O.",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:phase4d:conv",
                    is_live_paid_call=True,
                    reserved_micro_usd=1200,
                    actual_billed_micro_usd=950,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingSyntheticTransport(_handler)
            client, rt, store, pid, headers = _make_offline_api(tmp, ws, transport=transport)
            store_ref.append(store)

            r_pol = _create_policy_via_api(client, headers, pid, approved_actions=["conversation"])
            self.assertEqual(r_pol.status_code, 201, r_pol.text)

            r_conv = client.post(f"/api/orchestrator/projects/{pid}/conversations", json={"title": "Arch"}, headers=headers)
            self.assertEqual(r_conv.status_code, 201, r_conv.text)
            cid = r_conv.json()["conversation"]["conversation_id"]

            r_msg = client.post(
                f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
                json={"content": "Review src/greet.py and propose clean boundaries."},
                headers=headers,
            )
            self.assertEqual(r_msg.status_code, 200, r_msg.text)
            body = r_msg.json()

            # 1. Exactly ONE model call, and it went to Sol (glm-5.4)
            self.assertEqual(len(transport.calls), 1)
            call = transport.calls[0]
            self.assertEqual(call["role"], "sol")
            self.assertEqual(call["model_id"], "glm-5.4")
            self.assertEqual(call["turn_type"], "conversation")
            bridge_meta = call["prompt_payload"]["handoff_bridge"]
            self.assertEqual(bridge_meta["bridge_role"], "luna")
            self.assertEqual(bridge_meta["bridge_mode"], "DETERMINISTIC_LOCAL_HANDOFF")
            self.assertFalse(bridge_meta["paid_luna_inference_used"])

            # 2. ZERO redundant paid Luna calls
            self.assertEqual(body["reasoning_role"], "sol")
            self.assertEqual(body["reasoning_model_id"], "glm-5.4")
            self.assertEqual(body["bridge_role"], "luna")
            self.assertEqual(body["luna_bridge_paid_calls"], 0)
            self.assertEqual(body["reply_message"]["sender_role"], "sol")
            self.assertEqual(body["reply_message"]["model_id"], "glm-5.4")
            self.assertTrue(body["reply_message"]["metadata"]["delivered_via_luna_bridge"])
            self.assertFalse(body["reply_message"]["metadata"]["paid_luna_inference_used"])

            # Verify deterministic bridge events persisted in SQLite
            events = store.list_orchestrator_events(pid, limit=50)
            ev_types = [e["event_type"] for e in events]
            self.assertIn("LUNA_BRIDGE_FORWARDED_TO_SOL", ev_types)
            self.assertIn("LUNA_BRIDGE_RELAYED_TO_OWNER", ev_types)

            # Verify external outcomes record ONLY Sol (0 Luna outcomes)
            outcomes = store.list_external_outcomes(pid)
            self.assertEqual(len(outcomes), 1)
            self.assertEqual(outcomes[0]["role"], "sol")
            self.assertEqual(outcomes[0]["model_id"], "glm-5.4")

            # Verify prompt builder casts Sol as Principal Intelligence for conversation
            sys_p, _usr_p = build_workflow_prompts(
                role="sol", turn_type="conversation", task_id=None, prompt_payload=call["prompt_payload"]
            )
            self.assertIn("You are Sol, the Principal Intelligence", sys_p)

    # ------------------------------------------------------------------
    # Test 3: Sol owns planning and DAG generation (Luna cannot plan or write files).
    # ------------------------------------------------------------------
    def test_03_sol_owns_planning_and_dag_generation(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)

            # Verify deterministic validator rejects plans giving Luna file-write ownership
            bad_plan = json.dumps({
                "project_analysis": "Invalid Luna write task",
                "tasks": [{
                    "task_id": "T1",
                    "title": "Edit greet",
                    "description": "Luna should not edit files",
                    "assigned_role": "luna",
                    "dependencies": [],
                    "scope_paths": ["src/greet.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }],
            })
            ok_bad, _tasks_bad, errs_bad = validate_sol_plan(bad_plan, contract)
            self.assertFalse(ok_bad)
            self.assertTrue(any("LUNA_CANNOT_OWN_ENGINEERING_FILES" in e for e in errs_bad))

            store = ProjectStateStore(tmp / "proj.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
            boundary = TrustedLocalOperatorBoundary(key_path=tmp / "operator.key")
            boundary.ensure_key_initialized()
            pid = "proj_plan_sol"
            store.create_or_load_project(
                project_id=pid,
                objective="Implement greet and helper",
                constraints=[],
                workspace_path=str(ws),
                active_luna_model=self.frozen.luna.primary.model_id,
                active_sol_model=self.frozen.sol.primary.model_id,
            )
            proof = boundary.issue_proof(actor_id="local_owner", action="create_project_execution_policy", target_id=pid)
            pol = create_signed_project_execution_policy(
                boundary=boundary,
                frozen_config=self.frozen,
                project_id=pid,
                workspace_dir=ws,
                approved_actions=["plan", "plan_correction", "sol_review", "post_execution_eval", "oneshot", "correction"],
                approved_external_agents=[],
                max_total_spend_micro_usd=50_000,
                max_request_micro_usd=10_000,
                max_total_dispatches=10,
                max_external_agent_runs=0,
                ttl_seconds=3600.0,
                owner_proof=proof,
            )
            store.save_project_execution_policy(pol)
            sync_grants_from_active_project_policy(
                store=store, boundary=boundary, frozen_config=self.frozen, project_id=pid, workspace_dir=ws
            )

            valid_plan = json.dumps({
                "project_analysis": "Decompose into two independent Sol tasks.",
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Implement greet",
                        "description": "Implement greet(name)",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["src/greet.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                    {
                        "task_id": "T2",
                        "title": "Implement helper",
                        "description": "Implement version()",
                        "assigned_role": "sol",
                        "dependencies": ["T1"],
                        "scope_paths": ["src/helper.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                ],
            })

            transport = _RecordingSyntheticTransport(
                lambda role, model, turn_type, task_id, attempt_index, payload: WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="plan_1",
                    http_status=200,
                    completed=True,
                    response_text=valid_plan,
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:plan",
                )
            )
            engine = LunaSolWorkflowEngine(
                config=self.frozen,
                store=store,
                transport=transport,
                operator_boundary=boundary,
                replay_only=True,
            )
            ok, saved_tasks, alert_id = engine.ensure_validated_plan(project_id=pid, contract=contract)
            self.assertTrue(ok)
            self.assertIsNone(alert_id)
            self.assertEqual([t["task_id"] for t in saved_tasks], ["T1", "T2"])

            # Sol (glm-5.4) generated the plan; ZERO Luna calls occurred
            self.assertEqual(len(transport.calls), 1)
            self.assertEqual(transport.calls[0]["role"], "sol")
            self.assertEqual(transport.calls[0]["model_id"], "glm-5.4")
            self.assertEqual(transport.calls[0]["turn_type"], "plan")

            snap = store.export_project_snapshot(pid)
            plan_arts = [a for a in snap["model_artifacts"] if a["turn_type"] == "plan"]
            self.assertEqual(len(plan_arts), 1)
            self.assertEqual(plan_arts[0]["role"], "sol")
            self.assertEqual(plan_arts[0]["model_id"], "glm-5.4")

            # Standing policy automatically rotated workflow sub-grant to plan_revision=1 with read-only review/eval
            wf_grant = store.get_active_live_project_authorization(pid, grant_category="workflow")
            self.assertIsNotNone(wf_grant)
            self.assertEqual(wf_grant["plan_revision"], 1)
            self.assertIn("sol_review", wf_grant["approved_actions"])
            self.assertIn("post_execution_eval", wf_grant["approved_actions"])
            self.assertEqual(list(wf_grant["approved_model_routes"].keys()), ["sol"])

    # ------------------------------------------------------------------
    # Tests 4, 5, 6: IDE results return to Sol (both failing & passing);
    # Sol performs dedicated read-only `sol_review`; Sol owns `post_execution_eval`
    # and next-step priority; ZERO redundant paid Luna `state_update` calls.
    # ------------------------------------------------------------------
    def test_04_05_06_ide_results_return_to_sol_readonly_review_and_post_execution_decision(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)
            store = ProjectStateStore(tmp / "proj.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
            pid = "proj_ide_sol"
            store.create_or_load_project(
                project_id=pid,
                objective="Implement greet and helper via execution agent",
                constraints=[],
                workspace_path=str(ws),
                active_luna_model=self.frozen.luna.primary.model_id,
                active_sol_model=self.frozen.sol.primary.model_id,
            )
            store.save_planned_tasks(pid, [
                {
                    "task_id": "T1",
                    "title": "Implement greet",
                    "description": "Make greet('World') return 'Hello, World!'",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/greet.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T2",
                    "title": "Implement helper alt",
                    "description": "Helper task A",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/helper.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T3",
                    "title": "Implement helper priority",
                    "description": "Helper task B (independent of T2 after T1)",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/helper.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ])

            # Attempt 1 from IDE agent fails unit test; Attempt 2 passes unit test.
            stub_ext = _StubExternalAgentController([
                {"src/greet.py": "def greet(name: str) -> str:\n    return f'Hi {name}'\n"},
                {"src/greet.py": "def greet(name: str) -> str:\n    return f'Hello, {name}!'\n"},
            ], agent_kind="codex")

            review_calls = 0

            def _handler(role, model, turn_type, task_id, attempt_index, payload):
                nonlocal review_calls
                if turn_type == "sol_review":
                    review_calls += 1
                    ver_passed = payload["deterministic_verification"]["passed"]
                    if not ver_passed:
                        # Even if Sol mistakenly sets approved=True when verification failed,
                        # runtime MUST mechanically refuse promotion!
                        return WorkflowTransportResponse(
                            model_id=model.model_id,
                            attempt_id=f"rev_{review_calls}",
                            http_status=200,
                            completed=True,
                            response_text=json.dumps({
                                "approved": True,
                                "summary": "Greeting string format mismatch; return 'Hello, <name>!'",
                                "blockers": ["Expected 'Hello, World!'"],
                                "next_action": "correct",
                                "owner_question": None,
                                "reviewed_agent_kind": "codex",
                            }),
                            response_origin="SIMULATED_OFFLINE_FIXTURE",
                            source_reference="offline:sol_review_1",
                        )
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id=f"rev_{review_calls}",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "approved": True,
                            "summary": "Verified greet() satisfies acceptance criteria.",
                            "blockers": [],
                            "next_action": "promote",
                            "owner_question": None,
                            "reviewed_agent_kind": "codex",
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:sol_review_2",
                    )
                if turn_type == "post_execution_eval":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="post_eval_1",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "evaluated_task_id": task_id,
                            "outcome_assessment": "passed",
                            "next_step_decision": "continue_next_task",
                            "recommended_next_task_id": "T3",
                            "summary": "T1 passed cleanly; prioritize T3 next.",
                            "owner_message": "T1 completed; Sol selected T3 next.",
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:post_eval",
                    )
                raise AssertionError(f"Unexpected dispatch: role={role}, turn_type={turn_type}")

            transport = _RecordingSyntheticTransport(_handler)
            verifier = IsolatedProjectVerifier()
            engine = LunaSolWorkflowEngine(
                config=self.frozen,
                store=store,
                transport=transport,
                verifier=verifier,
                replay_only=True,
                external_agent_controller=stub_ext,
                default_external_agent_kind="codex",
                sol_review_external_agent_output=True,
                sol_post_execution_evaluation=True,
            )

            res = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res["action"], "TASK_COMPLETED")
            self.assertEqual(res["task_id"], "T1")
            self.assertEqual(res["luna_bridge_paid_calls"], 0)
            self.assertIn("Hello, {name}!", (ws / "src" / "greet.py").read_text(encoding="utf-8"))

            # Verify BOTH attempts went to Sol via dedicated `sol_review` (NEVER `oneshot`!)
            self.assertEqual(len(stub_ext.calls), 2)
            # Second IDE attempt received Sol's diagnosis in previous_feedback!
            self.assertIn("Sol engineering diagnosis", stub_ext.calls[1]["previous_feedback"])

            # Verify EVERY model dispatch was to Sol (`glm-5.4`), ZERO Luna calls, ZERO `oneshot`, ZERO `state_update`
            self.assertEqual([(c["role"], c["model_id"], c["turn_type"]) for c in transport.calls], [
                ("sol", "glm-5.4", "sol_review"),
                ("sol", "glm-5.4", "sol_review"),
                ("sol", "glm-5.4", "post_execution_eval"),
            ])

            # Verify Sol's post-execution next-step recommendation selects T3 among already-eligible tasks (T2, T3)
            self.assertEqual(res["post_execution_eval"]["evaluated_by_role"], "sol")
            self.assertEqual(res["post_execution_eval"]["recommended_next_task_id"], "T3")
            nxt, _aw, _br, _lb = engine._select_next_schedulable_task(project_id=pid, contract=contract)
            self.assertIsNotNone(nxt)
            self.assertEqual(nxt["task_id"], "T3")

            # Verify Luna deterministic bridge events emitted with paid_luna_inference_used=False
            events = store.list_orchestrator_events(pid, limit=50)
            ev_types = [e["event_type"] for e in events]
            self.assertIn("LUNA_BRIDGE_HANDOFF_TO_EXTERNAL_AGENT", ev_types)
            self.assertIn("LUNA_BRIDGE_FORWARDED_IDE_RESULTS_TO_SOL", ev_types)
            self.assertIn("LUNA_BRIDGE_RELAYED_STATUS_TO_OWNER", ev_types)

    def test_04b_sol_review_can_escalate_to_owner_without_blind_retry(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)
            store = ProjectStateStore(tmp / "proj.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
            pid = "proj_ide_escalate"
            store.create_or_load_project(
                project_id=pid,
                objective="Test Sol owner escalation on ambiguous IDE result",
                constraints=[],
                workspace_path=str(ws),
                active_luna_model=self.frozen.luna.primary.model_id,
                active_sol_model=self.frozen.sol.primary.model_id,
            )
            store.save_planned_tasks(pid, [{
                "task_id": "T1",
                "title": "Implement greet",
                "description": "Implement greet",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["src/greet.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }])
            stub_ext = _StubExternalAgentController([
                {"src/greet.py": "def greet(name: str) -> str:\n    return f'Hello, {name}!'\n"},
            ], agent_kind="codex")
            transport = _RecordingSyntheticTransport(
                lambda role, model, turn_type, task_id, attempt_index, payload: WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="rev_esc",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({
                        "approved": False,
                        "summary": "Locale formatting preference is ambiguous.",
                        "blockers": ["Unclear whether trailing exclamation is required for formal mode"],
                        "next_action": "escalate_owner",
                        "owner_question": "Should formal greetings omit the exclamation mark?",
                        "reviewed_agent_kind": "codex",
                    }),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:rev_esc",
                )
            )
            engine = LunaSolWorkflowEngine(
                config=self.frozen,
                store=store,
                transport=transport,
                verifier=IsolatedProjectVerifier(),
                replay_only=True,
                external_agent_controller=stub_ext,
                default_external_agent_kind="codex",
            )
            res = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res["action"], "WAITING_FOR_HUMAN")
            self.assertEqual(store.get_task(pid, "T1")["status"], "WAITING_FOR_HUMAN")
            self.assertEqual(len(stub_ext.calls), 1)  # Did NOT blindly retry

    # ------------------------------------------------------------------
    # Test 7: Sol can technically replan under Global Hold without releasing it.
    # ------------------------------------------------------------------
    def test_07_sol_technical_replan_under_global_hold_never_releases_hold(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)

            revised_plan = json.dumps({
                "updated_understanding": "Owner requested formal greeting without exclamation mark.",
                "tasks": [{
                    "task_id": "T1_rev",
                    "title": "Formal greeting",
                    "description": "Return formal greeting",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/greet.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }],
            })

            transport = _RecordingSyntheticTransport(
                lambda role, model, turn_type, task_id, attempt_index, payload: WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="replan_sol_1",
                    http_status=200,
                    completed=True,
                    response_text=revised_plan,
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:replan",
                )
            )
            client, rt, store, pid, headers = _make_offline_api(tmp, ws, transport=transport)
            store.save_planned_tasks(pid, [{
                "task_id": "T1",
                "title": "Old greeting",
                "description": "Old task",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["src/greet.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }])

            r_pol = _create_policy_via_api(
                client,
                headers,
                pid,
                approved_actions=[
                    "conversation",
                    "plan",
                    "plan_correction",
                    "replan_after_global_rejection",
                    "sol_review",
                    "post_execution_eval",
                    "oneshot",
                    "correction",
                ],
                approved_external_agents=["codex"],
                max_external_agent_runs=3,
            )
            self.assertEqual(r_pol.status_code, 201, r_pol.text)

            # Trigger GLOBAL_HUMAN_REJECTION_HOLD
            su_trig = _step_up(client, headers, "trigger_global_human_rejection", pid)
            r_trig = client.post(
                f"/api/orchestrator/projects/{pid}/holds/trigger",
                json={"owner_statement": "I don't like that greeting style.", "step_up": su_trig},
                headers=headers,
            )
            self.assertEqual(r_trig.status_code, 201, r_trig.text)
            hold_id = r_trig.json()["hold"]["hold_id"]

            # Add owner clarification turn
            r_cl = client.post(
                f"/api/orchestrator/projects/{pid}/holds/{hold_id}/clarify",
                json={"text": "Use a formal greeting instead.", "new_constraints": ["Formal tone"]},
                headers=headers,
            )
            self.assertEqual(r_cl.status_code, 200, r_cl.text)
            self.assertTrue(r_cl.json()["hold_remains_active"])

            # Ask Sol to technically replan under standing policy (NO manual CLI grant!)
            r_rep = client.post(
                f"/api/orchestrator/projects/{pid}/holds/{hold_id}/replan",
                json={"owner_clarification": "Switch to formal greeting", "changed_requirements": ["Formal tone"]},
                headers=headers,
            )
            self.assertEqual(r_rep.status_code, 200, r_rep.text)
            rep_body = r_rep.json()
            self.assertEqual(rep_body["replan_role"], "sol")
            self.assertTrue(rep_body["hold_remains_active"])
            self.assertEqual(rep_body["hold"]["status"], "UPDATED_PLAN_PROPOSED")

            # Verify Sol (glm-5.4) performed replanning with exact hold_id; ZERO Luna calls
            self.assertEqual(len(transport.calls), 1)
            self.assertEqual(transport.calls[0]["role"], "sol")
            self.assertEqual(transport.calls[0]["model_id"], "glm-5.4")
            self.assertEqual(transport.calls[0]["turn_type"], "replan_after_global_rejection")
            self.assertEqual(transport.calls[0]["prompt_payload"]["hold_id"], hold_id)

            # During hold: ONLY single-purpose replan sub-grant is active; external agents revoked; execution blocked!
            wf_g = store.get_active_live_project_authorization(pid, grant_category="workflow")
            self.assertIsNotNone(wf_g)
            self.assertEqual(wf_g["approved_actions"], ["replan_after_global_rejection"])
            self.assertEqual(list(wf_g["approved_model_routes"].keys()), ["sol"])
            self.assertIsNone(store.get_active_external_agent_authorization(pid))

            # Verify LiveFloodgateWorkflowTransport blocks `oneshot` during active hold!
            live_tr = LiveFloodgateWorkflowTransport(
                project_id=pid,
                workspace_dir=ws,
                frozen_config=self.frozen,
                project_store=store,
                reservation_db_path=tmp / "res.db",
                operator_boundary=rt.operator_boundary,
                api_key="dummy_never_sent",
                verified_tariffs={
                    "glm-5.4": VerifiedModelTariff(
                        model_id="glm-5.4",
                        display_name="GLM-5.4",
                        group="B",
                        input_rate_per_m="1.0",
                        output_rate_per_m="2.0",
                        minimum_usd="0.000001",
                        catalog_version="v1",
                    )
                },
            )
            with self.assertRaises(LiveAuthorizationError) as ctx_hold:
                live_tr.invoke(
                    role="sol",
                    model=self.frozen.sol.primary,
                    turn_type="oneshot",
                    task_id="T1",
                    attempt_index=1,
                    prompt_payload={},
                )
            self.assertIn("GLOBAL_HUMAN_REJECTION_HOLD_ACTIVE", str(ctx_hold.exception))

            # Verify execute_single_step STILL stays held (replanning did NOT release hold!)
            entry_chk, _ = rt.registry.open_project_store(pid)
            eng_check = rt.build_engine(entry_chk, store)
            step_res = eng_check.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_res["status"], "GLOBAL_HUMAN_REJECTION_HOLD")

            # Now explicit owner release lifts hold and rotates policy grants to new plan_revision
            su_rel = _step_up(client, headers, "authorize_global_rejection_resume", hold_id)
            r_rel = client.post(
                f"/api/orchestrator/projects/{pid}/holds/{hold_id}/release",
                json={
                    "expected_plan_revision": rep_body["hold"]["base_plan_revision"],
                    "expected_proposed_plan_hash": rep_body["hold"]["proposed_plan_hash"],
                    "resume_note": "Approved Sol's revised plan",
                    "step_up": su_rel,
                },
                headers=headers,
            )
            self.assertEqual(r_rel.status_code, 200, r_rel.text)
            self.assertIsNone(store.get_active_global_rejection_hold(pid))
            wf_after = store.get_active_live_project_authorization(pid, grant_category="workflow")
            self.assertIsNotNone(wf_after)
            self.assertIn("sol_review", wf_after["approved_actions"])
            self.assertNotIn("replan_after_global_rejection", wf_after["approved_actions"])

    # ------------------------------------------------------------------
    # Tests 8, 9, 10: One shared ProjectExecutionPolicy accounts for both roles;
    # review permissions cannot authorize writes; budget & dispatch ceilings
    # cannot be bypassed.
    # ------------------------------------------------------------------
    def test_08_09_10_shared_policy_least_privilege_review_readonly_and_strict_limits(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws_ro, _contract_ro = _make_sample_workspace(tmp / "ro", with_contract=False)
            ws_sc, _contract_sc = _make_sample_workspace(tmp / "sc", with_contract=True)

            clock = [1_800_000_000.0]
            client_ro, rt_ro, store_ro, pid_ro, hdr_ro = _make_offline_api(
                tmp / "api_ro", ws_ro, project_id="proj_ro", clock_box=clock, read_only_workspace=True
            )

            # 9A. On read-only / contract-less workspace: `oneshot`/`correction` rejected,
            #     while dedicated read-only `sol_review` & `post_execution_eval` are ALLOWED!
            r_write_denied = _create_policy_via_api(
                client_ro, hdr_ro, pid_ro, approved_actions=["sol_review", "oneshot"]
            )
            self.assertEqual(r_write_denied.status_code, 403)
            self.assertIn("READ_ONLY_WORKSPACE_WRITE_FORBIDDEN", r_write_denied.text)

            r_review_ok = _create_policy_via_api(
                client_ro,
                hdr_ro,
                pid_ro,
                approved_actions=["conversation", "sol_review", "post_execution_eval"],
                max_total_spend_micro_usd=25_000,
                max_request_micro_usd=10_000,
                max_total_dispatches=5,
            )
            self.assertEqual(r_review_ok.status_code, 201, r_review_ok.text)
            wf_ro = store_ro.get_active_live_project_authorization(pid_ro, grant_category="workflow")
            self.assertIsNotNone(wf_ro)
            self.assertEqual(sorted(wf_ro["approved_actions"]), ["post_execution_eval", "sol_review"])

            # 9B. Review permissions CANNOT authorize writes (`oneshot` / `correction`)!
            proj_ro = store_ro.get_project(pid_ro)
            ok_rev, _ = verify_live_authorization_for_dispatch(
                grant=wf_ro,
                boundary=rt_ro.operator_boundary,
                frozen_config=self.frozen,
                project_id=pid_ro,
                workspace_dir=ws_ro,
                action="sol_review",
                role="sol",
                model_id="glm-5.4",
                endpoint="/v1/chat/completions",
                current_plan_revision=int(proj_ro["plan_revision"]),
                current_plan_hash=str(proj_ro["plan_hash"]),
                worst_case_micro_usd=5000,
                current_effective_liability_micro_usd=0,
                project_cumulative_dispatches=0,
                now_epoch=clock[0],
            )
            self.assertTrue(ok_rev)

            for write_act in ("oneshot", "correction"):
                with self.assertRaises(LiveAuthorizationError) as ctx_w:
                    verify_live_authorization_for_dispatch(
                        grant=wf_ro,
                        boundary=rt_ro.operator_boundary,
                        frozen_config=self.frozen,
                        project_id=pid_ro,
                        workspace_dir=ws_ro,
                        action=write_act,
                        role="sol",
                        model_id="glm-5.4",
                        endpoint="/v1/chat/completions",
                        current_plan_revision=int(proj_ro["plan_revision"]),
                        current_plan_hash=str(proj_ro["plan_hash"]),
                        worst_case_micro_usd=5000,
                        current_effective_liability_micro_usd=0,
                        project_cumulative_dispatches=0,
                        now_epoch=clock[0],
                    )
                self.assertIn("AUTHORIZATION_ACTION_DENIED", str(ctx_w.exception))

            # 8. Shared policy with BOTH Sol and Luna least-privilege scopes on scoped workspace
            client, rt, store, pid, hdr = _make_offline_api(
                tmp / "api_sc", ws_sc, project_id="proj_shared", clock_box=clock, read_only_workspace=False
            )
            store.save_planned_tasks(pid, [{
                "task_id": "T1",
                "title": "Scoped work",
                "description": "Edit greet",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["src/greet.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }])
            r_pol = _create_policy_via_api(
                client,
                hdr,
                pid,
                approved_actions=[
                    "conversation",
                    "sol_review",
                    "post_execution_eval",
                    "oneshot",
                    "correction",
                    "luna_relay",
                ],
                max_total_spend_micro_usd=10_000,
                max_request_micro_usd=4_000,
                max_total_dispatches=3,
                ttl_seconds=600.0,
            )
            self.assertEqual(r_pol.status_code, 201, r_pol.text)

            # Policy endpoint exposes separate least-privilege role scopes
            r_get_pol = client.get(f"/api/orchestrator/projects/{pid}/policy", headers=hdr)
            self.assertEqual(r_get_pol.status_code, 200)
            scopes = r_get_pol.json()["role_action_scopes"]
            self.assertEqual(scopes["sol"], ["conversation", "correction", "oneshot", "post_execution_eval", "sol_review"])
            # role redesign: Luna is the communication bridge, so it may converse as well as relay; it never gains
            # planning, review or write actions
            self.assertEqual(scopes["luna"], ["conversation", "luna_relay"])
            self.assertFalse(set(scopes["luna"]) & {"oneshot", "correction", "sol_review", "post_execution_eval", "plan"})

            conv_g = store.get_active_live_project_authorization(pid, grant_category="conversation")
            wf_g = store.get_active_live_project_authorization(pid, grant_category="workflow")
            proj = store.get_project(pid)

            # Cross-role action elevation is mechanically blocked
            with self.assertRaises(LiveAuthorizationError) as ctx_l:
                verify_live_authorization_for_dispatch(
                    grant=wf_g,
                    boundary=rt.operator_boundary,
                    frozen_config=self.frozen,
                    project_id=pid,
                    workspace_dir=ws_sc,
                    action="sol_review",
                    role="luna",
                    model_id="deepseek-v4.1-flash",
                    endpoint="/v1/chat/completions",
                    current_plan_revision=int(proj["plan_revision"]),
                    current_plan_hash=str(proj["plan_hash"]),
                    worst_case_micro_usd=1000,
                    current_effective_liability_micro_usd=0,
                    project_cumulative_dispatches=0,
                    now_epoch=clock[0],
                )
            self.assertIn("ROLE_ACTION_SCOPE_DENIED", str(ctx_l.exception))

            with self.assertRaises(LiveAuthorizationError) as ctx_s:
                verify_live_authorization_for_dispatch(
                    grant=wf_g,
                    boundary=rt.operator_boundary,
                    frozen_config=self.frozen,
                    project_id=pid,
                    workspace_dir=ws_sc,
                    action="luna_relay",
                    role="sol",
                    model_id="glm-5.4",
                    endpoint="/v1/chat/completions",
                    current_plan_revision=int(proj["plan_revision"]),
                    current_plan_hash=str(proj["plan_hash"]),
                    worst_case_micro_usd=1000,
                    current_effective_liability_micro_usd=0,
                    project_cumulative_dispatches=0,
                    now_epoch=clock[0],
                )
            self.assertIn("ROLE_ACTION_SCOPE_DENIED", str(ctx_s.exception))

            # Simulate shared accounting across BOTH roles & BOTH grant categories:
            # Dispatch 1: Sol conversation (3500 u$ committed)
            ok1, _ = verify_live_authorization_for_dispatch(
                grant=conv_g, boundary=rt.operator_boundary, frozen_config=self.frozen,
                project_id=pid, workspace_dir=ws_sc, action="conversation", role="sol",
                model_id="glm-5.4", endpoint="/v1/chat/completions",
                current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
                worst_case_micro_usd=3500, current_effective_liability_micro_usd=0,
                project_cumulative_dispatches=0, now_epoch=clock[0],
            )
            self.assertTrue(ok1)
            store.consume_live_grant_dispatch_slot(conv_g["grant_id"])
            store.record_external_outcome(
                project_id=pid, task_id=None, role="sol", model_id="glm-5.4",
                attempt_id="a1", outcome_status="COMMITTED",
                reserved_micro_usd=3500, actual_billed_micro_usd=3500,
            )

            # Dispatch 2: Luna bridge relay (3500 u$ UNRESOLVED_LIABILITY!)
            wf_g = store.get_active_live_project_authorization(pid, grant_category="workflow")
            ok2, _ = verify_live_authorization_for_dispatch(
                grant=wf_g, boundary=rt.operator_boundary, frozen_config=self.frozen,
                project_id=pid, workspace_dir=ws_sc, action="luna_relay", role="luna",
                model_id="deepseek-v4.1-flash", endpoint="/v1/chat/completions",
                current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
                worst_case_micro_usd=3500,
                current_effective_liability_micro_usd=store.get_effective_liability_micro_usd(pid),
                project_cumulative_dispatches=store.get_project_cumulative_dispatches(pid),
                now_epoch=clock[0],
            )
            self.assertTrue(ok2)
            store.consume_live_grant_dispatch_slot(wf_g["grant_id"])
            store.record_external_outcome(
                project_id=pid, task_id="T1", role="luna", model_id="deepseek-v4.1-flash",
                attempt_id="a2", outcome_status="UNRESOLVED_LIABILITY",
                reserved_micro_usd=3500, actual_billed_micro_usd=None,
            )

            # Shared counters reflect BOTH roles combined: 7000 u$ liability, 2 dispatches
            self.assertEqual(store.get_effective_liability_micro_usd(pid), 7000)
            self.assertEqual(store.get_project_cumulative_dispatches(pid), 2)

            # 10A-10D. (updated) The policy's spend, per-request, dispatch and expiry figures are no longer enforced: the
            # owner removed local budget caps, dispatch ceilings and budget expiry on 7 Dec 2026 (confirmed by D10). Each
            # dispatch the old test refused is authorized, and the shared accounting above stays visible and unreset.
            wf_g = store.get_active_live_project_authorization(pid, grant_category="workflow")
            conv_g = store.get_active_live_project_authorization(pid, grant_category="conversation")

            def _auth(grant: Dict[str, Any], action: str, worst_case: int) -> Any:
                return verify_live_authorization_for_dispatch(
                    grant=grant, boundary=rt.operator_boundary, frozen_config=self.frozen,
                    project_id=pid, workspace_dir=ws_sc, action=action, role="sol",
                    model_id="glm-5.4", endpoint="/v1/chat/completions",
                    current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
                    worst_case_micro_usd=worst_case,
                    current_effective_liability_micro_usd=store.get_effective_liability_micro_usd(pid),
                    project_cumulative_dispatches=store.get_project_cumulative_dispatches(pid),
                    now_epoch=clock[0],
                )

            self.assertTrue(_auth(wf_g, "sol_review", 4500)[0])   # above the old 4000 per-request figure
            self.assertTrue(_auth(wf_g, "sol_review", 3500)[0])   # 7000 + 3500 above the old 10000 total figure
            store.consume_live_grant_dispatch_slot(wf_g["grant_id"])
            self.assertEqual(store.get_project_cumulative_dispatches(pid), 3)
            self.assertTrue(_auth(conv_g, "conversation", 500)[0])  # a 4th dispatch, above the old figure of 3
            clock[0] += 700.0
            self.assertTrue(_auth(conv_g, "conversation", 500)[0])  # past the old 600 s expiry
            self.assertEqual(store.get_effective_liability_micro_usd(pid), 7000)  # liability still tracked

            # 10E. Model self-escalation rejected deterministically
            ok_val, reason_val = validate_live_model_output(
                role="sol",
                turn_type="sol_review",
                response_text=json.dumps({
                    "approved": True,
                    "summary": "ok",
                    "blockers": [],
                    "auto_approve_human_gates": True,
                    "reviewed_agent_kind": "codex",
                }),
                review_mode=True,
            )
            self.assertFalse(ok_val)
            self.assertIn("MODEL_SELF_AUTHORIZATION_BLOCKED", reason_val)

    # ------------------------------------------------------------------
    # Test 11: PAUSED, STOPPED and REVOKE retain distinct semantics.
    # ------------------------------------------------------------------
    def test_11_paused_stopped_revoke_distinct_semantics(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)

            store_ref: List[ProjectStateStore] = []

            def _chat_handler(role, model, turn_type, task_id, attempt_index, payload):
                conv_g = store_ref[0].get_active_live_project_authorization(
                    payload["project_id"], grant_category="conversation"
                )
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=f"chat_{attempt_index}",
                    http_status=200,
                    completed=True,
                    response_text="Sol manual chat reply via Luna bridge.",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:chat",
                    is_live_paid_call=True,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingSyntheticTransport(_chat_handler)
            client, rt, store, pid, headers = _make_offline_api(tmp, ws, transport=transport)
            store_ref.append(store)
            r_pol = _create_policy_via_api(
                client,
                headers,
                pid,
                approved_actions=["conversation", "plan", "plan_correction", "sol_review", "post_execution_eval"],
            )
            self.assertEqual(r_pol.status_code, 201, r_pol.text)
            policy_id = r_pol.json()["policy"]["policy_id"]

            r_conv = client.post(f"/api/orchestrator/projects/{pid}/conversations", json={"title": "Semantics"}, headers=headers)
            cid = r_conv.json()["conversation"]["conversation_id"]

            # PAUSED: worker pauses, autonomous step blocked, manual Sol chat STILL works!
            r_pause = client.post(f"/api/orchestrator/projects/{pid}/worker/pause", json={}, headers=headers)
            self.assertEqual(r_pause.status_code, 200, r_pause.text)
            entry_sem, _ = rt.registry.open_project_store(pid)
            eng = rt.build_engine(entry_sem, store)
            self.assertEqual(
                eng.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)["status"],
                "OPERATOR_PAUSED",
            )
            r_m1 = client.post(
                f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
                json={"content": "Status while paused?"},
                headers=headers,
            )
            self.assertEqual(r_m1.status_code, 200, r_m1.text)
            self.assertTrue(r_m1.json()["dispatched_to_model"])
            # role routing: a status question is answered by Luna, the communication bridge (Sol handles engineering)
            self.assertEqual(r_m1.json()["reasoning_role"], "luna")
            self.assertEqual(r_m1.json()["routing_path"], "direct_luna")

            # STOPPED: autonomous worker stops, manual Sol chat STILL works while policy is active!
            r_stop = client.post(f"/api/orchestrator/projects/{pid}/worker/stop", json={}, headers=headers)
            self.assertEqual(r_stop.status_code, 200, r_stop.text)
            self.assertEqual(
                eng.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)["status"],
                "OPERATOR_STOPPED",
            )
            r_m2 = client.post(
                f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
                json={"content": "Status while worker stopped?"},
                headers=headers,
            )
            self.assertEqual(r_m2.status_code, 200, r_m2.text)
            self.assertTrue(r_m2.json()["dispatched_to_model"])
            self.assertEqual(r_m2.json()["reasoning_role"], "luna")  # status question, as above
            self.assertEqual(len(transport.calls), 2)

            # REVOKE: stops ALL paid dispatches, including manual conversation!
            r_rev = client.post(
                f"/api/orchestrator/projects/{pid}/policy/{policy_id}/revoke",
                json={},
                headers=headers,
            )
            self.assertEqual(r_rev.status_code, 200, r_rev.text)
            self.assertIsNone(store.get_active_live_project_authorization(pid, grant_category="conversation"))
            self.assertIsNone(store.get_active_live_project_authorization(pid, grant_category="workflow"))

            # Turn off synthetic offline fallback to prove live policy revocation stops dispatch cleanly
            rt.allow_synthetic_offline_transport = False
            r_m3 = client.post(
                f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
                json={"content": "Should not dispatch after revoke"},
                headers=headers,
            )
            self.assertEqual(r_m3.status_code, 200, r_m3.text)
            self.assertFalse(r_m3.json()["dispatched_to_model"])
            self.assertEqual(r_m3.json()["reason"], "LIVE_CONVERSATION_DISABLED")
            self.assertEqual(len(transport.calls), 2)  # Zero new model calls!

    # ------------------------------------------------------------------
    # Test 12: Sol outage NEVER triggers an unauthorized Luna reasoning fallback
    # and independent non-Sol authorized work continues safely.
    # ------------------------------------------------------------------
    def test_12_sol_outage_never_substitutes_luna_and_independent_work_continues(self) -> None:
        # Verify frozen routing untouched: glm-5.4 provisional primary, no Sol fallback, gemini-4-argon disabled
        self.assertEqual(self.frozen.sol.primary.model_id, "glm-5.4")
        self.assertIsNone(self.frozen.sol.fallback)
        self.assertIsNotNone(self.frozen.sol.conditional_fallback_candidate)
        self.assertEqual(self.frozen.sol.conditional_fallback_candidate.model_id, "gemini-4-argon")
        self.assertFalse(self.frozen.sol.conditional_fallback_candidate.enabled)

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)
            store = ProjectStateStore(tmp / "proj.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
            boundary = TrustedLocalOperatorBoundary(key_path=tmp / "operator.key")
            boundary.ensure_key_initialized()
            pid = "proj_sol_outage"
            store.create_or_load_project(
                project_id=pid,
                objective="Verify Sol outage isolation",
                constraints=[],
                workspace_path=str(ws),
                active_luna_model=self.frozen.luna.primary.model_id,
                active_sol_model=self.frozen.sol.primary.model_id,
            )
            store.save_planned_tasks(pid, [
                {
                    "task_id": "T_SOL",
                    "title": "Sol engineering task",
                    "description": "Modify greet.py",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/greet.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T_BRIDGE",
                    "title": "Independent status relay",
                    "description": "Non-file communication summary",
                    "assigned_role": "luna",
                    "dependencies": [],
                    "scope_paths": [],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ])

            # (updated) Conversation grants may name Luna routes now (role redesign: Luna converses as the bridge). What
            # stays forbidden is any route outside the enabled configuration: the disabled Sol candidate can never be
            # authorized, so a Sol outage cannot be "solved" by granting it.
            proof_bad = boundary.issue_proof(actor_id="local_owner", action="grant_live_project_authorization", target_id=pid)
            with self.assertRaises(LiveAuthorizationError) as ctx_conv_l:
                create_signed_live_project_grant(
                    boundary=boundary,
                    frozen_config=self.frozen,
                    project_id=pid,
                    workspace_dir=ws,
                    approved_actions=["conversation"],
                    approved_model_routes={"sol": [{"model_id": "gemini-4-argon", "endpoint": "/v1/chat/completions"}]},
                    plan_revision=1,
                    plan_hash=store.get_project(pid)["plan_hash"],
                    owner_proof=proof_bad,
                )
            self.assertIn("DISABLED_FALLBACK_FORBIDDEN", str(ctx_conv_l.exception))

            def _handler(role, model, turn_type, task_id, attempt_index, payload):
                if role == "sol":
                    # 3 consecutive recoverable 503 outages on glm-5.4
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id=f"sol_fail_{attempt_index}",
                        http_status=503,
                        completed=False,
                        response_text="",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:sol_503",
                        error_message="HTTP 503 upstream_temporarily_unavailable",
                    )
                if role == "luna" and turn_type == "luna_relay":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="luna_relay_ok",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({"relayed": True, "summary": "Independent status update delivered."}),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:luna_relay",
                    )
                raise AssertionError(f"Unexpected call: role={role}, model={model.model_id}, turn_type={turn_type}")

            transport = _RecordingSyntheticTransport(_handler)
            engine = LunaSolWorkflowEngine(
                config=self.frozen,
                store=store,
                transport=transport,
                verifier=IsolatedProjectVerifier(),
                replay_only=True,
            )

            # Step 1: T_SOL fails 3 R3 attempts on glm-5.4 -> blocked cleanly; NO gemini-4-argon, NO Luna fallback!
            step1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step1["action"], "TASK_BLOCKED_ROLE_UNAVAILABLE")
            self.assertEqual(step1["status"], "RUNNING_DEGRADED_ROLE_BLOCKED")
            self.assertEqual(step1["blocked_role"], "sol")
            self.assertTrue(step1["continuing_unrelated_tasks"])
            self.assertEqual(store.get_task(pid, "T_SOL")["status"], "ROLE_UNAVAILABLE_BLOCKED")

            # Verify exactly 3 glm-5.4 attempts; zero gemini-4-argon; zero Luna calls for T_SOL
            self.assertEqual(len(transport.calls), 3)
            self.assertTrue(all(c["role"] == "sol" and c["model_id"] == "glm-5.4" for c in transport.calls))
            self.assertFalse(any(c["model_id"] == "gemini-4-argon" for c in transport.calls))

            # Step 2: Independent authorized non-Sol task T_BRIDGE continues safely under `luna_relay`
            step2 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step2["action"], "TASK_COMPLETED")
            self.assertEqual(step2["task_id"], "T_BRIDGE")
            self.assertEqual(transport.calls[-1]["role"], "luna")
            self.assertEqual(transport.calls[-1]["turn_type"], "luna_relay")

            # Step 3: Substantive owner conversation while Sol is blocked MUST NOT fall back to Luna!
            conv = store.create_conversation(project_id=pid, title="During Sol outage")
            before_calls = len(transport.calls)
            conv_res = engine.run_conversation_turn(
                project_id=pid,
                conversation_id=conv["conversation_id"],
                owner_actor="local_owner",
                owner_message="Analyze the database architecture.",
                allow_live_conversation=False,
                allow_synthetic_offline_transport=True,
                workspace_dir=ws,
            )
            self.assertFalse(conv_res["dispatched_to_model"])
            self.assertEqual(conv_res["reason"], "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK")
            self.assertEqual(conv_res["blocked_role"], "sol")
            self.assertFalse(conv_res["luna_substituted"])
            self.assertEqual(len(transport.calls), before_calls)  # ZERO Luna reasoning substitution!

    # ------------------------------------------------------------------
    # Direct Sol execution also routes post-execution decisions to Sol
    # (`post_execution_eval`) with ZERO paid Luna `state_update` calls.
    # ------------------------------------------------------------------
    def test_06b_direct_sol_execution_uses_post_execution_eval_without_luna_state_update(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws, contract = _make_sample_workspace(tmp)
            store = ProjectStateStore(tmp / "proj.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
            pid = "proj_direct_sol"
            store.create_or_load_project(
                project_id=pid,
                objective="Direct Sol implementation and post-execution eval",
                constraints=[],
                workspace_path=str(ws),
                active_luna_model=self.frozen.luna.primary.model_id,
                active_sol_model=self.frozen.sol.primary.model_id,
            )
            store.save_planned_tasks(pid, [{
                "task_id": "T1",
                "title": "Implement greet directly",
                "description": "Implement greet",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["src/greet.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }])

            def _handler(role, model, turn_type, task_id, attempt_index, payload):
                if turn_type == "oneshot":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="sol_dir_1",
                        http_status=200,
                        completed=True,
                        response_text=(
                            "### FILE: src/greet.py\n"
                            "```python\n"
                            "def greet(name: str) -> str:\n"
                            "    return f'Hello, {name}!'\n"
                            "```\n"
                        ),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:direct_oneshot",
                    )
                if turn_type == "post_execution_eval":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="sol_post_1",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "evaluated_task_id": task_id,
                            "outcome_assessment": "passed",
                            "next_step_decision": "complete_project",
                            "recommended_next_task_id": None,
                            "summary": "All tasks verified and complete.",
                            "owner_message": "Project complete.",
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:direct_post_eval",
                    )
                raise AssertionError(f"Unexpected dispatch: role={role}, turn_type={turn_type}")

            transport = _RecordingSyntheticTransport(_handler)
            engine = LunaSolWorkflowEngine(
                config=self.frozen,
                store=store,
                transport=transport,
                verifier=IsolatedProjectVerifier(),
                replay_only=True,
            )
            res = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res["action"], "TASK_COMPLETED")
            self.assertEqual(res["luna_bridge_paid_calls"], 0)
            self.assertEqual([(c["role"], c["model_id"], c["turn_type"]) for c in transport.calls], [
                ("sol", "glm-5.4", "oneshot"),
                ("sol", "glm-5.4", "post_execution_eval"),
            ])

    # ------------------------------------------------------------------
    # UI plain-language Sol/Luna responsibility labels verified in source
    # ------------------------------------------------------------------
    def test_14_ui_plain_language_responsibility_labels_present(self) -> None:
        repo_root = Path(__file__).resolve().parent.parent
        ws_tsx = (repo_root / "frontend/src/components/WorkspaceView.tsx").read_text(encoding="utf-8")
        tasks_tsx = (repo_root / "frontend/src/components/TasksGraphView.tsx").read_text(encoding="utf-8")
        gov_tsx = (repo_root / "frontend/src/components/SystemGovernanceView.tsx").read_text(encoding="utf-8")
        # Public role names and titles: Guide (luna) and Architect (sol), owner decision of 18 December 2026.
        combined = public_role_text(ws_tsx + "\n" + tasks_tsx + "\n" + gov_tsx)
        for phrase in (
            "Architect is analyzing",
            "Architect is planning",
            "Guide is passing information",
            "An execution agent is working",
            "Architect is reviewing results",
            "Waiting for your answer",
            "Needs your approval",
            "Blocked because Architect is unavailable",
            "Architect · Engineering Intelligence",
            "Guide · Conversation &amp; Coordination",
        ):
            self.assertIn(phrase, combined, f"Missing required plain-language UI label: {phrase!r}")

    # ------------------------------------------------------------------
    # Freeze integrity check: canonical protected artifacts & historical DBs untouched
    # ------------------------------------------------------------------
    @unittest.skipUnless(ARCHIVE_PRESENT, ARCHIVE_ABSENT_REASON)
    def test_13_canonical_freeze_manifest_preserved(self) -> None:
        res = verify_freeze_manifest()
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["repo_artifacts_checked"], 17)
        self.assertEqual(res["historical_dbs_checked"], 14)
        self.assertEqual(res["challenge_files_checked"], 175)
        self.assertEqual(len(res.get("differences") or []), 0)


if __name__ == "__main__":
    unittest.main()
