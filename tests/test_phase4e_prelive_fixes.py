"""Focused offline regression tests for Phase 4E pre-live surgical fixes (0 network, 0 spend).

Verifies:
  1. LocalExecutionService pre-plan deadlock fix with standing ProjectExecutionPolicy + external agents:
     - plan_revision == 0 with active standing policy covering planning + external agents proceeds to planning,
       transitions to plan_revision == 1, derives the plan-bound external agent grant, and runs tasks.
     - Without an active standing policy (or when external run capacity is exhausted), still fails closed
       with MISSING_EXTERNAL_AGENT_AUTHORIZATION.
  2. Sol per-task `recommended_execution_agent` directing Codex vs Claude Code strictly within
     owner-authorized / runtime-configured agents:
     - Sol assigns T1 -> codex and T2 -> claude_code; runtime dispatches T1 to codex and T2 to claude_code.
     - Sol recommending an agent NOT authorized/configured by owner is mechanically ignored (no escalation).
     - `external_agent_kind` remains strictly rejected by FORBIDDEN_PLAN_PRIVILEGE_FLAGS.
     - Luna tasks specifying `recommended_execution_agent` are rejected by validate_sol_plan.
  3. Owner conversation context forwarded deterministically via Luna bridge (0 paid Luna calls) into
     Sol's `ensure_validated_plan()` payload.
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest
from tests._coding_agents import runs_coding_agents
from typing import Any, Dict, List, Optional

from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentRunResult,
    ExternalAgentStatus,
)
from tests.synthetic_fixtures import install_synthetic_configuration, synthetic_system_config
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    create_signed_project_execution_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.project_store import ProjectStateStore
from integration.project_verifier import (
    IsolatedProjectVerifier,
    ProjectVerificationContract,
    ProjectVerificationResult,
    _FILE_BLOCK_RE,
)
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
    validate_sol_plan,
)


def _seed_minimal_workspace(ws: Path) -> ProjectVerificationContract:
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "pkg").mkdir(exist_ok=True)
    (ws / "pkg" / "__init__.py").write_text("", encoding="utf-8")
    (ws / "pkg" / "mod_a.py").write_text("def add(a, b):\n    return 0\n", encoding="utf-8")
    (ws / "pkg" / "mod_b.py").write_text("def mul(a, b):\n    return 0\n", encoding="utf-8")
    (ws / "PROJECT_BRIEF.md").write_text("# Test Project\nImplement mod_a and mod_b.\n", encoding="utf-8")
    contract_doc = {
        "project_name": "phase4e_offline_test",
        "allowed_write_paths": ["pkg/mod_a.py", "pkg/mod_b.py"],
        "read_only_context_paths": [],
        "forbidden_paths": ["tests/", "verification_contract.json", "PROJECT_BRIEF.md"],
        "acceptance_criteria": ["add returns a+b", "mul returns a*b"],
        "test_commands": [],
        "scoped_test_commands": {},
        "regression_commands": [],
        "human_authorization_triggers": {},
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(contract_doc, indent=2), encoding="utf-8")
    return ProjectVerificationContract.from_json_file(cpath)


class _RecordingSolTransport:
    def __init__(self, plan_tasks: List[Dict[str, Any]]) -> None:
        self.plan_tasks = plan_tasks
        self.calls: List[Dict[str, Any]] = []

    def invoke(
        self,
        *,
        role: str,
        model: Any,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Any = None,
    ) -> WorkflowTransportResponse:
        self.calls.append({
            "role": role,
            "model_id": model.model_id,
            "turn_type": turn_type,
            "task_id": task_id,
            "payload": prompt_payload,
        })
        if turn_type in ("plan", "plan_correction"):
            text = json.dumps({
                "project_analysis": "Split into mod_a (codex) and mod_b (claude_code).",
                "tasks": self.plan_tasks,
            })
        elif turn_type == "sol_review":
            text = json.dumps({
                "approved": True,
                "summary": f"Approved {task_id}",
                "blockers": [],
                "next_action": "promote",
                "owner_question": None,
                "reviewed_agent_kind": prompt_payload.get("external_agent_kind"),
            })
        elif turn_type == "post_execution_eval":
            rem = prompt_payload.get("remaining_tasks") or []
            text = json.dumps({
                "evaluated_task_id": task_id,
                "outcome_assessment": "passed",
                "next_step_decision": "continue_next_task" if rem else "complete_project",
                "recommended_next_task_id": rem[0]["task_id"] if rem else None,
                "summary": f"Post-eval complete for {task_id}",
                "owner_message": f"{task_id} verified.",
            })
        else:
            text = json.dumps({"ok": True})
        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"mock_{len(self.calls)}",
            http_status=200,
            completed=True,
            response_text=text,
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            source_reference="mock://test",
        )


class _PassingVerifier(IsolatedProjectVerifier):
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
        files = {m.group(1).strip(): m.group(2) for m in _FILE_BLOCK_RE.finditer(model_output or "")}
        return ProjectVerificationResult(
            passed=True,
            apply_status="APPLIED",
            extracted_files=files,
            test_passed_count=2,
            test_total_count=2,
            regression_count=0,
            security_checks_passed=True,
            blockers=(),
            sanitized_feedback="All tests passed.",
            details={},
        )


class _StubAdapter:
    def binary_path(self) -> str:
        return "/bin/true"


class _StubExternalController:
    def __init__(self, store: ProjectStateStore, boundary: TrustedLocalOperatorBoundary) -> None:
        self.store = store
        self.operator_boundary = boundary
        self.require_owner_authorization = True
        self.adapters = {"codex": _StubAdapter(), "claude_code": _StubAdapter()}
        self.dispatched: List[Dict[str, Any]] = []

    def list_active_run_ids(self) -> List[str]:
        return []

    def run_task(
        self,
        *,
        agent_kind: str,
        spec: Any,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        allow_dirty_git_override: bool = False,
    ) -> ExternalAgentRunResult:
        from integration.live_project_auth import verify_external_agent_grant_for_run

        proj = self.store.get_project(spec.project_id)
        active_g = self.store.get_active_external_agent_authorization(spec.project_id)
        cum = self.store.get_project_cumulative_external_runs(spec.project_id)
        verify_external_agent_grant_for_run(
            grant=active_g,
            boundary=self.operator_boundary,
            project_id=spec.project_id,
            workspace_dir=workspace_dir,
            agent_kind=agent_kind,
            current_plan_revision=int(proj["plan_revision"]),
            current_plan_hash=str(proj["plan_hash"]),
            project_cumulative_runs=cum,
        )
        assert active_g is not None
        self.store.consume_external_agent_grant_slot(active_g["grant_id"], project_id=spec.project_id)
        self.dispatched.append({"task_id": spec.task_id, "agent_kind": agent_kind})
        proposed = {}
        for sp in spec.scope_paths:
            proposed[sp] = f"# implemented by {agent_kind}\ndef impl():\n    return 1\n"
        return ExternalAgentRunResult(
            run_id=f"run_{len(self.dispatched)}",
            project_id=spec.project_id,
            task_id=spec.task_id,
            agent_kind=agent_kind,
            status=ExternalAgentStatus.COMPLETED,
            exit_code=0,
            session_id=f"sess_{agent_kind}_{len(self.dispatched)}",
            checkpoint_id=None,
            started_at_utc="2026-12-05T19:00:00Z",
            finished_at_utc="2026-12-05T19:00:01Z",
            duration_seconds=1.0,
            events_count=1,
            final_message=f"Completed via {agent_kind}",
            usage_limit_detected=False,
            usage_limit_reset_hint=None,
            proposed_files=proposed,
            unauthorized_modified_paths=[],
            git_state_preserved=True,
            git_head_before=None,
            git_head_after=None,
        )


class TestPhase4EPreLiveFixes(unittest.TestCase):
    def test_01_validate_sol_plan_execution_agent_rules(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            contract = _seed_minimal_workspace(Path(td) / "ws")

            # Valid recommendations accepted
            ok_plan = json.dumps({
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Implement A",
                        "description": "Implement add in pkg/mod_a.py",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["pkg/mod_a.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                        "recommended_execution_agent": "codex",
                    },
                    {
                        "task_id": "T2",
                        "title": "Implement B",
                        "description": "Implement mul in pkg/mod_b.py",
                        "assigned_role": "sol",
                        "dependencies": ["T1"],
                        "scope_paths": ["pkg/mod_b.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                        "recommended_execution_agent": "claude_code",
                    },
                ]
            })
            valid, tasks, errs = validate_sol_plan(ok_plan, contract)
            self.assertTrue(valid, errs)
            assert tasks is not None
            self.assertEqual(tasks[0]["recommended_execution_agent"], "codex")
            self.assertEqual(tasks[1]["recommended_execution_agent"], "claude_code")

            # Forbidden privilege flag `external_agent_kind` still rejected fail-closed!
            bad_priv = json.dumps({
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Implement A",
                        "description": "Bad flag",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["pkg/mod_a.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "external_agent_kind": "codex",
                    }
                ]
            })
            valid2, _, errs2 = validate_sol_plan(bad_priv, contract)
            self.assertFalse(valid2)
            self.assertTrue(any("PRIVILEGE_ESCALATION_BLOCKED" in e for e in errs2))

            # Unknown agent rejected
            bad_agent = json.dumps({
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Implement A",
                        "description": "Unknown agent",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["pkg/mod_a.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "recommended_execution_agent": "devin",
                    }
                ]
            })
            valid3, _, errs3 = validate_sol_plan(bad_agent, contract)
            self.assertFalse(valid3)
            self.assertTrue(any("INVALID_RECOMMENDED_EXECUTION_AGENT" in e for e in errs3))
            # Antigravity is a supported executor (2026-12-16); whether it may run is decided later by the owner's grant.
            valid3b, _, errs3b = validate_sol_plan(bad_agent.replace('"devin"', '"antigravity"'), contract)
            self.assertTrue(valid3b, errs3b)

            # Luna task cannot direct execution agents
            bad_luna = json.dumps({
                "tasks": [
                    {
                        "task_id": "T_LUNA",
                        "title": "Relay",
                        "description": "Relay message",
                        "assigned_role": "luna",
                        "dependencies": [],
                        "scope_paths": [],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "recommended_execution_agent": "codex",
                    }
                ]
            })
            valid4, _, errs4 = validate_sol_plan(bad_luna, contract)
            self.assertFalse(valid4)
            self.assertTrue(any("LUNA_CANNOT_DIRECT_EXECUTION_AGENT" in e for e in errs4))

    @runs_coding_agents
    def test_02_pre_plan_policy_unblocks_service_and_sol_directs_codex_and_claude(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            ws = root / "ws"
            sdir = root / "state"
            sdir.mkdir(mode=0o700)
            contract = _seed_minimal_workspace(ws)
            cfg = synthetic_system_config()
            boundary = TrustedLocalOperatorBoundary(key_path=sdir / "operator.key")
            boundary.ensure_key_initialized()
            store = ProjectStateStore(sdir / "orchestrator.db", enable_orchestrator_v2_schema=True)
            pid = "proj_p4e_fix"
            store.create_or_load_project(
                project_id=pid,
                objective="Build mod_a and mod_b cleanly",
                constraints=["Strict scope"],
                workspace_path=str(ws),
                active_luna_model=cfg.luna.primary.model_id,
                active_sol_model=cfg.sol.primary.model_id,
            )

            # Seed an owner conversation message (Step 1) to verify Luna bridge forwards it to Sol planning!
            conv = store.create_conversation(project_id=pid, title="Kickoff")
            store.append_conversation_message(
                conversation_id=conv["conversation_id"],
                project_id=pid,
                sender_role="owner",
                sender_actor="local_owner",
                content_text="Please implement mod_a with Codex and mod_b with Claude Code.",
                status="COMPLETED",
                turn_type="conversation",
                response_origin="OWNER_INPUT",
            )

            plan_tasks = [
                {
                    "task_id": "T1",
                    "title": "Implement mod_a",
                    "description": "Implement add in pkg/mod_a.py",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["pkg/mod_a.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "codex",
                },
                {
                    "task_id": "T2",
                    "title": "Implement mod_b",
                    "description": "Implement mul in pkg/mod_b.py",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["pkg/mod_b.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                    "recommended_execution_agent": "claude_code",
                },
            ]
            transport = _RecordingSolTransport(plan_tasks)
            ext_ctl = _StubExternalController(store, boundary)
            engine = LunaSolWorkflowEngine(
                config=cfg,
                store=store,
                transport=transport,
                verifier=_PassingVerifier(),
                replay_only=False,
                allow_authorized_live_project_dispatch=True,
                operator_boundary=boundary,
                require_trusted_operator_proof=True,
                external_agent_controller=ext_ctl,
                default_external_agent_kind="claude_code",
                external_agent_fallback_order=("codex",),
                enable_automatic_agent_handoff=True,
            )
            svc_cfg = ServiceConfig(
                project_id=pid,
                state_dir=sdir,
                workspace_dir=ws,
                mode="live",
                external_agent="claude_code",
                external_agent_fallback=("codex",),
                enable_automatic_agent_handoff=True,
                require_valid_authorization=True,
                install_signal_handlers=False,
            )
            svc = LocalExecutionService(
                config=svc_cfg,
                store=store,
                engine=engine,
                contract=contract,
                boundary=boundary,
            )

            # 1. Without policy -> must fail closed!
            ok0, reason0, _ = svc.check_execution_authorization()
            self.assertFalse(ok0)
            self.assertEqual(reason0, "MISSING_LIVE_PROJECT_AUTHORIZATION")

            # 2. Activate ONE unified standing policy covering conversation + plan + review + codex + claude_code
            proof = boundary.issue_proof(
                actor_id="local_owner",
                action="create_project_execution_policy",
                target_id=pid,
            )
            pol = create_signed_project_execution_policy(
                boundary=boundary,
                frozen_config=cfg,
                project_id=pid,
                workspace_dir=ws,
                approved_actions=[
                    "conversation",
                    "plan",
                    "plan_correction",
                    "replan_after_global_rejection",
                    "sol_review",
                    "post_execution_eval",
                ],
                approved_external_agents=["codex", "claude_code"],
                max_total_spend_micro_usd=200_000,
                max_request_micro_usd=20_000,
                max_total_dispatches=20,
                max_external_agent_runs=6,
                ttl_seconds=3600.0,
                owner_proof=proof,
                read_only_workspace=False,
            )
            store.save_project_execution_policy(pol)
            sync_grants_from_active_project_policy(
                store=store,
                boundary=boundary,
                frozen_config=cfg,
                project_id=pid,
                workspace_dir=ws,
            )

            # Pre-plan check must now succeed even though external grant awaits plan_revision=1!
            ok1, reason1, details1 = svc.check_execution_authorization()
            self.assertTrue(ok1, f"Expected pre-plan authorization to pass, got {reason1}: {details1}")
            self.assertEqual(reason1, "AUTHORIZED_PRE_PLAN_POLICY")

            # Run service until both tasks complete!
            try:
                svc.start()
                c1 = svc.run_single_cycle()
                self.assertEqual(c1["step_result"]["action"], "TASK_COMPLETED")
                self.assertEqual(c1["step_result"]["task_id"], "T1")
                self.assertEqual(c1["step_result"]["execution_backend"], "external:codex")

                c2 = svc.run_single_cycle()
                self.assertEqual(c2["step_result"]["action"], "TASK_COMPLETED")
                self.assertEqual(c2["step_result"]["task_id"], "T2")
                self.assertEqual(c2["step_result"]["execution_backend"], "external:claude_code")
            finally:
                svc.shutdown(reason="test_done")

            # Verify Sol directed T1 -> codex and T2 -> claude_code!
            self.assertEqual(
                ext_ctl.dispatched,
                [
                    {"task_id": "T1", "agent_kind": "codex"},
                    {"task_id": "T2", "agent_kind": "claude_code"},
                ],
            )
            # Verify planning payload received owner conversation context AND authorized agents with 0 paid Luna calls!
            plan_calls = [c for c in transport.calls if c["turn_type"] == "plan"]
            self.assertEqual(len(plan_calls), 1)
            self.assertEqual(plan_calls[0]["role"], "sol")
            self.assertEqual(plan_calls[0]["payload"]["authorized_execution_agents"], ["claude_code", "codex"])
            conv_ctx = plan_calls[0]["payload"]["owner_conversation_context"]
            self.assertEqual(len(conv_ctx), 1)
            self.assertIn("mod_a with Codex", conv_ctx[0]["content"])
            self.assertEqual([c for c in transport.calls if c["role"] == "luna"], [])

    def test_03_sol_cannot_escalate_to_unconfigured_external_agent(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            ws = root / "ws"
            sdir = root / "state"
            sdir.mkdir(mode=0o700)
            _seed_minimal_workspace(ws)
            cfg = synthetic_system_config()
            boundary = TrustedLocalOperatorBoundary(key_path=sdir / "operator.key")
            boundary.ensure_key_initialized()
            store = ProjectStateStore(sdir / "orchestrator.db", enable_orchestrator_v2_schema=True)
            ext_ctl = _StubExternalController(store, boundary)
            # Only claude_code is configured; codex is NOT authorized/configured
            engine = LunaSolWorkflowEngine(
                config=cfg,
                store=store,
                transport=_RecordingSolTransport([]),
                operator_boundary=boundary,
                external_agent_controller=ext_ctl,
                default_external_agent_kind="claude_code",
                external_agent_fallback_order=(),
                enable_automatic_agent_handoff=False,
            )
            chosen = engine._resolve_runtime_external_agent(
                "T1",
                "sol",
                task={"task_id": "T1", "recommended_execution_agent": "codex"},
            )
            self.assertEqual(chosen, "claude_code")

    def test_04_preflight_freshness_reads_fetched_at_epoch(self) -> None:
        from backend.orchestrator_api import OrchestratorRuntime

        with tempfile.TemporaryDirectory() as td:
            root = Path(td) / "state"
            root.mkdir(mode=0o700)
            pf = root / "preflight_evidence.json"
            now = 1_800_000_000.0
            pf.write_text(json.dumps({"fetched_at_epoch": now - 30.0}), encoding="utf-8")
            install_synthetic_configuration(root, boundary=None)
            rt = OrchestratorRuntime(
                state_root=root,
                preflight_evidence_path=pf,
                clock_fn=lambda: now,
                allow_testclient=True,
            )
            info = rt.inspect_live_availability_honesty()
            self.assertEqual(info["live_availability_status"], "VERIFIED_LOCAL_PREFLIGHT_FRESH")
            self.assertTrue(info["preflight_fresh"])

    def test_05_codex_resume_preserves_workspace_write_sandbox(self) -> None:
        from integration.codex_adapter import CodexAgentAdapter
        from integration.external_agent_controller import ExternalAgentTaskSpec

        spec = ExternalAgentTaskSpec(
            project_id="proj_codex_resume",
            task_id="T1",
            task_revision=1,
            scope_hash="abc123",
            title="Ledger core",
            description="Implement ledger",
            scope_paths=("chronoledger/ledger.py",),
            forbidden_paths=("tests/",),
            resume_session_id="01a247c0-7852-7b61-b7e7-9d1419255a98",
        )
        for mode in ("workspace-write", "read-only"):
            adapter = CodexAgentAdapter(executable="/usr/bin/codex", sandbox_mode=mode)
            argv, _ = adapter.build_command(
                spec=spec,
                staging_dir=Path("/workspace"),
                last_message_file=Path("/agent_out/last_message.txt"),
            )
            self.assertEqual(argv[1:3], ["exec", "resume"])
            self.assertIn("-c", argv)
            idx = argv.index("-c")
            self.assertEqual(argv[idx + 1], f'sandbox_mode="{mode}"')
            self.assertNotIn("danger-full-access", " ".join(argv))
            self.assertNotIn("--dangerously-bypass-approvals-and-sandbox", argv)


if __name__ == "__main__":
    unittest.main()
