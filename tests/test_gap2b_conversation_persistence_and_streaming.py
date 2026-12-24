"""Focused offline tests for Phase 4B Gap 2B Stages A & C:
Conversation persistence, explicit migration boundary, SSE delta plumbing,
crash recovery, honest UI detachment, multi-turn global holds, and grant category separation.

STRICTLY OFFLINE: zero FloodGate calls, zero network calls, zero external agents,
zero modifications to historical or Phase 3D pilot databases.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import stat
import tempfile
import threading
import time
import unittest
from tests._private_files import assert_private
from typing import Any, Callable, Dict, List, Optional

from client.floodgate import _consume_sse_chat_completion_stream
from models import ModelCandidate
from integration.frozen_config import PaidDispatchBlockedError
from tests.synthetic_fixtures import synthetic_system_config
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_live_project_grant,
    validate_grant_action_separation,
    verify_live_authorization_for_dispatch,
)
from integration.project_store import (
    ORCHESTRATOR_V2_TABLES,
    ProjectStateStore,
    compute_task_scope_hash,
)
from integration.project_verifier import ProjectVerificationContract
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
)


def _make_contract(project_name: str = "gap2b_test_proj") -> ProjectVerificationContract:
    return ProjectVerificationContract(
        project_name=project_name,
        allowed_write_paths=("app.py",),
        forbidden_paths=("tests/test_app.py",),
        acceptance_criteria=("app.py passes verification",),
        test_commands=(("python3", "-c", "print('ok')"),),
        human_authorization_triggers={"sensitive_write": "Approve writes to app.py"},
    )


class _StreamingSyntheticTransport:
    """Offline synthetic transport emitting incremental text deltas (zero network calls)."""

    def __init__(
        self,
        *,
        chunks: List[str],
        complete: bool = True,
        raise_after_chunks: Optional[Exception] = None,
        on_chunk_hook: Optional[Callable[[int, str], None]] = None,
        replan_json: Optional[str] = None,
        is_live_paid_call: bool = False,
    ) -> None:
        self.chunks = list(chunks)
        self.complete = complete
        self.raise_after_chunks = raise_after_chunks
        self.on_chunk_hook = on_chunk_hook
        self.replan_json = replan_json
        self.is_live_paid_call = is_live_paid_call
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
        on_text_delta: Optional[Callable[[str], None]] = None,
    ) -> WorkflowTransportResponse:
        self.calls.append({
            "role": role,
            "model_id": model.model_id,
            "turn_type": turn_type,
            "task_id": task_id,
            "attempt_index": attempt_index,
            "prompt_payload": prompt_payload,
        })
        if turn_type == "replan_after_global_rejection" and self.replan_json is not None:
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=f"synth_replan_{len(self.calls)}",
                http_status=200,
                completed=True,
                response_text=self.replan_json,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                is_live_paid_call=False,
            )
        assembled: List[str] = []
        for idx, ch in enumerate(self.chunks):
            assembled.append(ch)
            if on_text_delta is not None:
                on_text_delta(ch)
            if self.on_chunk_hook is not None:
                self.on_chunk_hook(idx, ch)
        if self.raise_after_chunks is not None:
            raise self.raise_after_chunks
        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"synth_conv_{len(self.calls)}",
            http_status=200 if self.complete else 502,
            completed=self.complete,
            response_text="".join(assembled),
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            provider_request_id="req_synth_001",
            is_live_paid_call=self.is_live_paid_call,
            error_message=None if self.complete else "synthetic_midstream_eof",
        )


class _MockSSEResponse:
    """Offline mock requests.Response-like object for testing Floodgate SSE delta plumbing."""

    def __init__(self, chunks: List[bytes], *, fail_after_chunk: Optional[int] = None) -> None:
        self._chunks = list(chunks)
        self._fail_after_chunk = fail_after_chunk
        self.status_code = 200
        self.headers = {"content-type": "text/event-stream; charset=utf-8"}

    def iter_content(self, chunk_size: int = 4096):
        for idx, ch in enumerate(self._chunks):
            if self._fail_after_chunk is not None and idx >= self._fail_after_chunk:
                raise RuntimeError("Simulated TCP reset mid-SSE stream")
            yield ch


class TestGap2BMigrationAndPersistence(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self.frozen_cfg = synthetic_system_config()

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_explicit_migration_boundary_and_legacy_db_protection(self) -> None:
        # 1. Create a simulated pre-existing v1 DB without any v2 tables
        v1_db = self.tmp_dir / "legacy_v1_workflow.db"
        conn = sqlite3.connect(str(v1_db))
        conn.execute(
            """
            CREATE TABLE projects (
                project_id TEXT PRIMARY KEY,
                objective TEXT NOT NULL,
                constraints_json TEXT NOT NULL,
                workspace_path TEXT NOT NULL,
                status TEXT NOT NULL,
                active_luna_model TEXT NOT NULL,
                active_sol_model TEXT NOT NULL,
                plan_revision INTEGER NOT NULL DEFAULT 1,
                plan_hash TEXT NOT NULL DEFAULT '',
                operator_run_state TEXT NOT NULL DEFAULT 'STOPPED',
                created_at_utc TEXT NOT NULL,
                updated_at_utc TEXT NOT NULL
            )
            """
        )
        conn.commit()
        conn.close()

        # Ordinary init on pre-existing DB must NOT silently add v2 tables
        store_plain = ProjectStateStore(v1_db)
        self.assertFalse(store_plain.has_orchestrator_v2_schema())
        with self.assertRaises(RuntimeError) as ctx:
            store_plain.create_conversation(project_id="p1", title="Should fail before migration")
        self.assertIn("ORCHESTRATOR_V2_SCHEMA_REQUIRED", str(ctx.exception))

        # Explicit migration succeeds on non-protected DB and is idempotent
        mig = store_plain.migrate_orchestrator_v2_schema()
        self.assertTrue(mig["migrated"])
        self.assertTrue(store_plain.has_orchestrator_v2_schema())
        mig2 = store_plain.migrate_orchestrator_v2_schema()
        self.assertTrue(mig2["migrated"])
        for tbl in ORCHESTRATOR_V2_TABLES:
            self.assertIn(tbl, mig2["tables"])

        # 2. Protected pilot path & protected historical DB names must ALWAYS fail closed
        fake_pilot = self.tmp_dir / "luna_sol_pilots" / "phase3d_joint_pilot_fake" / "state" / "workflow_state.db"
        fake_pilot.parent.mkdir(parents=True, exist_ok=True)
        with self.assertRaises(PermissionError) as pilot_ctx:
            ProjectStateStore(fake_pilot, enable_orchestrator_v2_schema=True)
        self.assertIn("PROTECTED_LEGACY_DB_MIGRATION_FORBIDDEN", str(pilot_ctx.exception))

        fake_hist = self.tmp_dir / "benchmark.db"
        with self.assertRaises(PermissionError) as hist_ctx:
            ProjectStateStore(fake_hist, enable_orchestrator_v2_schema=True)
        self.assertIn("PROTECTED_LEGACY_DB_MIGRATION_FORBIDDEN", str(hist_ctx.exception))

        # 3. Private 0600 permissions enforced on dedicated orchestrator DB
        orch_db = self.tmp_dir / "dedicated" / "orchestrator.db"
        store_priv = ProjectStateStore(orch_db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.assertTrue(store_priv.has_orchestrator_v2_schema())
        assert_private(self, orch_db, 0o600)
        assert_private(self, orch_db.parent, 0o700)

    def test_conversation_persistence_across_restart_and_actor_spoofing_rejection(self) -> None:
        db_path = self.tmp_dir / "orch_conv.db"
        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_alpha",
            objective="Test conversation persistence",
            constraints=["offline only"],
            workspace_path=str(self.tmp_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        conv = store.create_conversation(project_id="proj_alpha", title="Initial Architecture Chat")
        m1 = store.append_conversation_message(
            conversation_id=conv["conversation_id"],
            project_id="proj_alpha",
            sender_role="owner",
            sender_actor="local_owner",
            content_text="Please outline T1.",
            linked_task_id="T1",
        )
        m2 = store.append_conversation_message(
            conversation_id=conv["conversation_id"],
            project_id="proj_alpha",
            sender_role="luna",
            sender_actor="luna:deepseek-v4.1-flash",
            content_text="T1 is scoped to app.py.",
            model_id="deepseek-v4.1-flash",
            linked_task_id="T1",
        )

        # Model actor spoofing as owner MUST fail closed
        with self.assertRaises(PermissionError):
            store.append_conversation_message(
                conversation_id=conv["conversation_id"],
                project_id="proj_alpha",
                sender_role="owner",
                sender_actor="luna",
                content_text="Spoofed owner",
            )

        # Cross-project message insertion MUST fail closed
        with self.assertRaises(PermissionError):
            store.append_conversation_message(
                conversation_id=conv["conversation_id"],
                project_id="proj_other",
                sender_role="owner",
                sender_actor="local_owner",
                content_text="Wrong project",
            )

        # Re-open DB from disk (restart simulation)
        reopened = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True)
        convs = reopened.list_conversations("proj_alpha")
        self.assertEqual(len(convs), 1)
        self.assertEqual(convs[0]["conversation_id"], conv["conversation_id"])
        msgs = reopened.list_conversation_messages(conv["conversation_id"], project_id="proj_alpha")
        self.assertEqual([m["message_id"] for m in msgs], [m1["message_id"], m2["message_id"]])
        self.assertEqual([m["seq"] for m in msgs], [1, 2])
        links = reopened.list_conversation_task_links(project_id="proj_alpha", task_id="T1")
        self.assertEqual(len(links), 1)

    def test_floodgate_client_sse_on_text_delta_callback_and_billing_preservation(self) -> None:
        model = ModelCandidate(
            name="DeepSeek V4.1 Flash",
            group="A",
            candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash",
            is_verified=True,
            input_rate_per_m=0.25,
            output_rate_per_m=0.80,
            cache_read_rate_per_m=0.05,
        )
        sse_chunks = [
            b'data: {"id":"cmpl_1","choices":[{"index":0,"delta":{"role":"assistant","content":"Hello "}}]}\n\n',
            b'data: {"id":"cmpl_1","choices":[{"index":0,"delta":{"content":"Luna!"}}]}\n\n',
            b'data: {"id":"cmpl_1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":42,"completion_tokens":7,"prompt_tokens_details":{"cached_tokens":16}}}\n\n',
            b"data: [DONE]\n\n",
        ]
        deltas: List[str] = []
        parsed = _consume_sse_chat_completion_stream(
            _MockSSEResponse(sse_chunks),
            model=model,
            quota_units_per_usd=500000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            on_text_delta=deltas.append,
        )
        self.assertTrue(parsed["ok"])
        self.assertEqual(deltas, ["Hello ", "Luna!"])
        self.assertEqual(parsed["content"], "Hello Luna!")
        self.assertTrue(parsed["saw_done"])
        self.assertEqual(parsed["usage"]["input_tokens"], 42)
        self.assertEqual(parsed["usage"]["output_tokens"], 7)
        self.assertEqual(parsed["usage"]["cache_read_tokens"], 16)

        # Callback raising an exception must NEVER break SSE parsing or usage extraction
        def _boom(_delta: str) -> None:
            raise ValueError("UI callback error")

        parsed_resilient = _consume_sse_chat_completion_stream(
            _MockSSEResponse(sse_chunks),
            model=model,
            quota_units_per_usd=500000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            on_text_delta=_boom,
        )
        self.assertTrue(parsed_resilient["ok"])
        self.assertEqual(parsed_resilient["content"], "Hello Luna!")
        self.assertEqual(parsed_resilient["usage"]["input_tokens"], 42)

        # Mid-stream connection drop fires earlier deltas before raising (and truncated stream without [DONE] fails closed as UNRESOLVED_LIABILITY!)
        partial_deltas: List[str] = []
        with self.assertRaises(RuntimeError):
            _consume_sse_chat_completion_stream(
                _MockSSEResponse(sse_chunks, fail_after_chunk=2),
                model=model,
                quota_units_per_usd=500000.0,
                overall_deadline_mono=time.monotonic() + 30.0,
                overall_target_deadline_seconds=30.0,
                on_text_delta=partial_deltas.append,
            )
        self.assertEqual(partial_deltas, ["Hello ", "Luna!"])

        # Truncated EOF without [DONE] preserves G3 UNRESOLVED_LIABILITY while still emitting deltas
        trunc_deltas: List[str] = []
        parsed_trunc = _consume_sse_chat_completion_stream(
            _MockSSEResponse(sse_chunks[:2]),
            model=model,
            quota_units_per_usd=500000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            on_text_delta=trunc_deltas.append,
        )
        self.assertFalse(parsed_trunc["ok"])
        self.assertTrue(parsed_trunc["received_partial_content"])
        self.assertEqual(trunc_deltas, ["Hello ", "Luna!"])
        self.assertEqual(parsed_trunc["failure_classification"]["outcome"], "UNRESOLVED_LIABILITY")

    def test_conversation_streaming_default_disabled_crash_recovery_and_ui_detach(self) -> None:
        db_path = self.tmp_dir / "orch_stream.db"
        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_stream",
            objective="Test streaming durability",
            constraints=[],
            workspace_path=str(self.tmp_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        conv = store.create_conversation(project_id="proj_stream", title="Streaming Test")

        # 1. Default-disabled live conversation: NEVER invokes transport!
        transport_unused = _StreamingSyntheticTransport(chunks=["Should never run"])
        engine_disabled = LunaSolWorkflowEngine(
            config=self.frozen_cfg,
            store=store,
            transport=transport_unused,
            replay_only=True,
        )
        res_disabled = engine_disabled.run_conversation_turn(
            project_id="proj_stream",
            conversation_id=conv["conversation_id"],
            owner_actor="local_owner",
            owner_message="Hello Luna?",
            allow_live_conversation=False,
            allow_synthetic_offline_transport=False,
        )
        self.assertFalse(res_disabled["dispatched_to_model"])
        self.assertEqual(res_disabled["reason"], "LIVE_CONVERSATION_DISABLED")
        self.assertEqual(len(transport_unused.calls), 0)
        self.assertEqual(res_disabled["reply_message"]["sender_role"], "system")

        # 2. Offline synthetic SSE delta streaming -> durable stream_checkpoints + monotonic events
        received_events: List[Dict[str, Any]] = []
        transport_ok = _StreamingSyntheticTransport(chunks=["Chunk 1. ", "Chunk 2. ", "Chunk 3."])
        engine_ok = LunaSolWorkflowEngine(
            config=self.frozen_cfg,
            store=store,
            transport=transport_ok,
            replay_only=True,
        )
        res_ok = engine_ok.run_conversation_turn(
            project_id="proj_stream",
            conversation_id=conv["conversation_id"],
            owner_actor="local_owner",
            owner_message="Summarize current tasks.",
            allow_synthetic_offline_transport=True,
            on_delta=received_events.append,
        )
        self.assertTrue(res_ok["dispatched_to_model"])
        self.assertEqual(res_ok["stream_checkpoint"]["status"], "COMPLETED")
        self.assertEqual(res_ok["reply_message"]["status"], "COMPLETED")
        self.assertEqual(res_ok["reply_message"]["content_text"], "Chunk 1. Chunk 2. Chunk 3.")
        self.assertEqual(len(received_events), 3)
        seqs = [e["event_seq"] for e in received_events]
        self.assertEqual(seqs, sorted(seqs))
        self.assertEqual(len(set(seqs)), 3)

        # 3. Honest UI detachment mid-stream: ui_stop_requested=True, upstream_confirmed_terminated=False
        abort_ev = threading.Event()
        ui_seen_after_detach: List[Dict[str, Any]] = []

        def _trigger_detach(idx: int, _ch: str) -> None:
            if idx == 0:
                abort_ev.set()

        transport_detach = _StreamingSyntheticTransport(
            chunks=["Part A ", "Part B ", "Part C"],
            on_chunk_hook=_trigger_detach,
        )
        engine_detach = LunaSolWorkflowEngine(
            config=self.frozen_cfg,
            store=store,
            transport=transport_detach,
            replay_only=True,
        )
        res_det = engine_detach.run_conversation_turn(
            project_id="proj_stream",
            conversation_id=conv["conversation_id"],
            owner_actor="local_owner",
            owner_message="Long response",
            allow_synthetic_offline_transport=True,
            on_delta=ui_seen_after_detach.append,
            stream_abort_event=abort_ev,
        )
        self.assertTrue(res_det["stream_checkpoint"]["ui_stop_requested"])
        self.assertFalse(res_det["stream_checkpoint"]["upstream_confirmed_terminated"])
        self.assertEqual(res_det["stream_checkpoint"]["status"], "ABORTED_UI_DETACHED")
        self.assertEqual(res_det["reply_message"]["status"], "CANCELLED_UI_ONLY")
        self.assertEqual(len(ui_seen_after_detach), 1)
        self.assertEqual(len(transport_detach.calls), 1)  # Zero silent retries!

        # 4. Mid-stream exception preserves partial text & zero auto-retry
        transport_err = _StreamingSyntheticTransport(
            chunks=["First half "],
            raise_after_chunks=RuntimeError("socket EOF mid-stream"),
        )
        engine_err = LunaSolWorkflowEngine(
            config=self.frozen_cfg,
            store=store,
            transport=transport_err,
            replay_only=True,
        )
        res_err = engine_err.run_conversation_turn(
            project_id="proj_stream",
            conversation_id=conv["conversation_id"],
            owner_actor="local_owner",
            owner_message="Stream that drops",
            allow_synthetic_offline_transport=True,
        )
        self.assertEqual(res_err["stream_checkpoint"]["status"], "INTERRUPTED")
        self.assertFalse(res_err["stream_checkpoint"]["upstream_confirmed_terminated"])
        self.assertEqual(res_err["reply_message"]["status"], "INTERRUPTED_PARTIAL")
        self.assertEqual(res_err["reply_message"]["content_text"], "First half ")
        self.assertEqual(len(transport_err.calls), 1)

        # 5. Simulated process crash with surviving ACTIVE stream + DISPATCH_PENDING outcome -> recover_on_restart
        ext_oid = store.record_external_outcome(
            project_id="proj_stream",
            task_id=None,
            role="luna",
            model_id="deepseek-v4.1-flash",
            attempt_id="crash_attempt_1",
            outcome_status="DISPATCH_PENDING",
            provider_request_id="req_crash_999",
            reserved_micro_usd=4500,
            details={"dispatched_to_network": True},
        )
        crashed_msg = store.append_conversation_message(
            conversation_id=conv["conversation_id"],
            project_id="proj_stream",
            sender_role="luna",
            sender_actor="luna:deepseek-v4.1-flash",
            content_text="",
            status="STREAMING",
            external_outcome_id=ext_oid,
        )
        crashed_ckpt = store.create_stream_checkpoint(
            conversation_id=conv["conversation_id"],
            message_id=crashed_msg["message_id"],
            project_id="proj_stream",
            model_id="deepseek-v4.1-flash",
            external_outcome_id=ext_oid,
            provider_request_id="req_crash_999",
        )
        store.append_stream_checkpoint_delta(crashed_ckpt["stream_id"], "Surviving partial output...")

        recovery = store.recover_on_restart("proj_stream")
        self.assertEqual(len(recovery["interrupted_streams"]), 1)
        self.assertEqual(recovery["interrupted_streams"][0]["stream_id"], crashed_ckpt["stream_id"])
        self.assertIn(ext_oid, recovery["preserved_unresolved_external_outcomes"])

        recovered_ckpt = store.get_stream_checkpoint(crashed_ckpt["stream_id"])
        assert recovered_ckpt is not None
        self.assertEqual(recovered_ckpt["status"], "INTERRUPTED")
        self.assertFalse(recovered_ckpt["upstream_confirmed_terminated"])
        self.assertEqual(recovered_ckpt["accumulated_text"], "Surviving partial output...")

        recovered_msg = store.get_conversation_message(crashed_msg["message_id"])
        assert recovered_msg is not None
        self.assertEqual(recovered_msg["status"], "INTERRUPTED_PARTIAL")
        self.assertEqual(recovered_msg["content_text"], "Surviving partial output...")
        self.assertEqual(store.get_effective_liability_micro_usd("proj_stream"), 4500)

    def test_multi_turn_global_hold_clarification_and_cli_compatibility(self) -> None:
        db_path = self.tmp_dir / "orch_hold.db"
        key_path = self.tmp_dir / "operator.key"
        boundary = TrustedLocalOperatorBoundary(key_path=key_path)
        boundary.ensure_key_initialized()

        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_hold",
            objective="Build app.py",
            constraints=["keep simple"],
            workspace_path=str(self.tmp_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        store.save_planned_tasks(
            "proj_hold",
            [
                {
                    "task_id": "T1",
                    "title": "Implement app.py",
                    "description": "Write app.py",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }
            ],
        )
        conv = store.create_conversation(project_id="proj_hold", title="Hold Clarification")

        revised_plan = json.dumps({
            "updated_understanding": "Updated to preserve strict API compatibility and add validation.",
            "tasks": [
                {
                    "task_id": "T1",
                    "title": "Implement app.py v2",
                    "description": "Write app.py with strict input validation",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }
            ],
        })
        now_box = [1700000000.0]
        transport = _StreamingSyntheticTransport(chunks=[], replan_json=revised_plan)
        engine = LunaSolWorkflowEngine(
            config=self.frozen_cfg,
            store=store,
            transport=transport,
            clock_fn=lambda: now_box[0],
            replay_only=True,
            operator_boundary=boundary,
            require_trusted_operator_proof=True,
        )

        # Trigger global hold with valid proof
        trig_proof = boundary.issue_proof(
            actor_id="local_owner", action="trigger_global_human_rejection", target_id="proj_hold"
        )
        hold = engine.trigger_global_human_rejection(
            project_id="proj_hold",
            owner_statement="Stop everything — requirements changed.",
            triggered_by="local_owner",
            operator_proof=trig_proof,
        )
        self.assertEqual(hold["status"], "HOLD_ACTIVE")

        # Multi-turn clarification turns NEVER release the hold
        h1 = engine.append_global_rejection_clarification_turn(
            project_id="proj_hold",
            hold_id=hold["hold_id"],
            role="owner",
            actor="local_owner",
            text="Keep existing CLI flags untouched.",
            new_constraints=["preserve CLI flags"],
            conversation_id=conv["conversation_id"],
        )
        h2 = engine.append_global_rejection_clarification_turn(
            project_id="proj_hold",
            hold_id=hold["hold_id"],
            role="luna",
            actor="luna:deepseek-v4.1-flash",
            text="Should input validation also enforce strict schema types?",
            unresolved_assumptions=["strict schema check"],
            conversation_id=conv["conversation_id"],
        )
        h3 = engine.append_global_rejection_clarification_turn(
            project_id="proj_hold",
            hold_id=hold["hold_id"],
            role="owner",
            actor="local_owner",
            text="Yes, enforce strict schema types.",
            new_constraints=["strict schema types"],
            conversation_id=conv["conversation_id"],
        )
        self.assertEqual(len(h3["clarification_turns"]), 3)
        self.assertEqual(h3["status"], "CLARIFICATION_RECORDED")

        # 5-minute timeout jump MUST NOT release the hold!
        now_box[0] += 3600.0
        still_active = store.get_active_global_rejection_hold("proj_hold")
        self.assertIsNotNone(still_active)
        self.assertEqual(still_active["hold_id"], hold["hold_id"])

        # Replanning folds accumulated multi-turn clarification_turns into Luna's prompt payload
        contract = _make_contract("proj_hold")
        proposed = engine.record_global_rejection_clarification(
            project_id="proj_hold",
            hold_id=hold["hold_id"],
            owner_clarification="",
            changed_requirements=["no extra deps"],
            contract=contract,
        )
        self.assertEqual(proposed["status"], "UPDATED_PLAN_PROPOSED")
        replan_call = transport.calls[-1]
        self.assertEqual(len(replan_call["prompt_payload"]["clarification_turns"]), 3)
        self.assertIn("preserve CLI flags", replan_call["prompt_payload"]["changed_requirements"])
        self.assertIn("strict schema types", replan_call["prompt_payload"]["changed_requirements"])
        self.assertIn("no extra deps", replan_call["prompt_payload"]["changed_requirements"])

        # Binding enforcement on resume: stale revision/hash rejected!
        proj_before = store.get_project("proj_hold")
        assert proj_before is not None
        proposed_hash = ProjectStateStore.compute_plan_hash(proposed["updated_plan"])
        bad_proof = boundary.issue_proof(
            actor_id="local_owner", action="authorize_global_rejection_resume", target_id=hold["hold_id"]
        )
        with self.assertRaises(RuntimeError) as stale_ctx:
            engine.authorize_global_rejection_resume(
                project_id="proj_hold",
                hold_id=hold["hold_id"],
                authorized_by="local_owner",
                operator_proof=bad_proof,
                expected_plan_revision=proj_before["plan_revision"] + 99,
                expected_proposed_plan_hash=proposed_hash,
            )
        self.assertIn("STALE_HOLD_RESUME_BINDING", str(stale_ctx.exception))

        # Exact binding + valid proof releases hold atomically
        good_proof = boundary.issue_proof(
            actor_id="local_owner", action="authorize_global_rejection_resume", target_id=hold["hold_id"]
        )
        resumed = engine.authorize_global_rejection_resume(
            project_id="proj_hold",
            hold_id=hold["hold_id"],
            authorized_by="local_owner",
            operator_proof=good_proof,
            expected_plan_revision=proj_before["plan_revision"],
            expected_proposed_plan_hash=proposed_hash,
        )
        self.assertEqual(resumed["hold"]["status"], "AUTHORIZED_TO_RESUME")
        self.assertIsNone(store.get_active_global_rejection_hold("proj_hold"))

    def test_separate_conversation_grant_category_and_shared_cumulative_ceilings(self) -> None:
        # 1. Mixing conversation + workflow actions must fail closed
        with self.assertRaises(LiveAuthorizationError) as sep_ctx:
            validate_grant_action_separation(["conversation", "plan"])
        self.assertIn("CONVERSATION_ACTION_MUST_BE_SEPARATE", str(sep_ctx.exception))

        db_path = self.tmp_dir / "orch_grants.db"
        key_path = self.tmp_dir / "operator_grants.key"
        now = 1700000000.0
        boundary = TrustedLocalOperatorBoundary(key_path=key_path, clock_fn=lambda: now)
        boundary.ensure_key_initialized()
        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_grants",
            objective="Grant separation",
            constraints=[],
            workspace_path=str(self.tmp_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        proj = store.get_project("proj_grants")
        assert proj is not None

        def _grant_proof():
            return boundary.issue_proof(
                actor_id="local_owner",
                action="grant_live_project_authorization",
                target_id="proj_grants",
            )

        # 2. Conversation grants cover the enabled Luna and Sol routes (role redesign: Sol is the principal
        #    intelligence and may answer in conversation; Luna is the communication bridge). A disabled route is never
        #    authorized, whatever the owner proof.
        both_roles = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=self.frozen_cfg,
            project_id="proj_grants",
            workspace_dir=self.tmp_dir,
            approved_actions=["conversation"],
            approved_model_routes={
                "luna": [{"model_id": "deepseek-v4.1-flash", "endpoint": "/v1/chat/completions"}],
                "sol": [{"model_id": "glm-5.4", "endpoint": "/v1/chat/completions"}],
            },
            plan_revision=proj["plan_revision"],
            plan_hash=proj["plan_hash"],
            owner_proof=_grant_proof(),
        )
        self.assertEqual(sorted(both_roles["approved_model_routes"]), ["luna", "sol"])
        self.assertEqual(both_roles["approved_actions"], ["conversation"])
        with self.assertRaises(LiveAuthorizationError):
            create_signed_live_project_grant(
                boundary=boundary,
                frozen_config=self.frozen_cfg,
                project_id="proj_grants",
                workspace_dir=self.tmp_dir,
                approved_actions=["conversation"],
                approved_model_routes={
                    "sol": [{"model_id": "gemini-4-argon", "endpoint": "/v1/chat/completions"}],
                },
                plan_revision=proj["plan_revision"],
                plan_hash=proj["plan_hash"],
                owner_proof=_grant_proof(),
            )

        # 3. Create one valid workflow grant and one valid conversation grant (coexist separately!)
        wf_grant = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=self.frozen_cfg,
            project_id="proj_grants",
            workspace_dir=self.tmp_dir,
            approved_actions=["plan"],
            approved_model_routes={
                "luna": [{"model_id": "deepseek-v4.1-flash", "endpoint": "/v1/chat/completions"}],
            },
            plan_revision=proj["plan_revision"],
            plan_hash=proj["plan_hash"],
            max_spend_micro_usd=20000,
            max_request_micro_usd=10000,
            max_dispatch_count=2,
            cumulative_max_dispatches=2,
            ttl_seconds=600.0,
            owner_proof=_grant_proof(),
        )
        conv_grant = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=self.frozen_cfg,
            project_id="proj_grants",
            workspace_dir=self.tmp_dir,
            approved_actions=["conversation"],
            approved_model_routes={
                "luna": [{"model_id": "deepseek-v4.1-flash", "endpoint": "/v1/chat/completions"}],
            },
            plan_revision=proj["plan_revision"],
            plan_hash=proj["plan_hash"],
            max_spend_micro_usd=20000,
            max_request_micro_usd=10000,
            max_dispatch_count=2,
            cumulative_max_dispatches=2,
            ttl_seconds=600.0,
            owner_proof=_grant_proof(),
        )
        store.save_live_project_authorization(wf_grant)
        store.save_live_project_authorization(conv_grant)

        # Duplicate active conversation grant MUST fail closed
        conv_grant_2 = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=self.frozen_cfg,
            project_id="proj_grants",
            workspace_dir=self.tmp_dir,
            approved_actions=["conversation"],
            approved_model_routes={
                "luna": [{"model_id": "deepseek-v4.1-flash", "endpoint": "/v1/chat/completions"}],
            },
            plan_revision=proj["plan_revision"],
            plan_hash=proj["plan_hash"],
            max_spend_micro_usd=20000,
            max_request_micro_usd=10000,
            max_dispatch_count=2,
            cumulative_max_dispatches=2,
            ttl_seconds=600.0,
            owner_proof=_grant_proof(),
        )
        with self.assertRaises(PermissionError) as dup_ctx:
            store.save_live_project_authorization(conv_grant_2)
        self.assertIn("PRIOR_ACTIVE_GRANT_MUST_BE_REVOKED_FIRST", str(dup_ctx.exception))

        # 4. Cross-category misuse fails closed (conversation grant cannot dispatch 'plan'; workflow cannot dispatch 'conversation')
        with self.assertRaises(LiveAuthorizationError) as mis1:
            verify_live_authorization_for_dispatch(
                grant=conv_grant,
                boundary=boundary,
                frozen_config=self.frozen_cfg,
                project_id="proj_grants",
                workspace_dir=self.tmp_dir,
                action="plan",
                role="luna",
                model_id="deepseek-v4.1-flash",
                endpoint="/v1/chat/completions",
                current_plan_revision=proj["plan_revision"],
                current_plan_hash=proj["plan_hash"],
                worst_case_micro_usd=1000,
                current_effective_liability_micro_usd=0,
                project_cumulative_dispatches=0,
                now_epoch=now,
            )
        self.assertIn("GRANT_CATEGORY_MISMATCH", str(mis1.exception))

        with self.assertRaises(LiveAuthorizationError) as mis2:
            verify_live_authorization_for_dispatch(
                grant=wf_grant,
                boundary=boundary,
                frozen_config=self.frozen_cfg,
                project_id="proj_grants",
                workspace_dir=self.tmp_dir,
                action="conversation",
                role="luna",
                model_id="deepseek-v4.1-flash",
                endpoint="/v1/chat/completions",
                current_plan_revision=proj["plan_revision"],
                current_plan_hash=proj["plan_hash"],
                worst_case_micro_usd=1000,
                current_effective_liability_micro_usd=0,
                project_cumulative_dispatches=0,
                now_epoch=now,
            )
        self.assertIn("GRANT_CATEGORY_MISMATCH", str(mis2.exception))

        # 5. Shared, non-resetting project-wide dispatch accounting across workflow + conversation grants. Dispatch
        #    ceilings were removed by the owner on 7 Dec 2026 (confirmed by D10), so the count is informational: it keeps
        #    counting across both grants and never resets, and it does not refuse the next dispatch.
        store.consume_live_grant_dispatch_slot(wf_grant["grant_id"])   # cumulative = 1
        store.consume_live_grant_dispatch_slot(conv_grant["grant_id"]) # cumulative = 2
        self.assertEqual(store.get_project_cumulative_dispatches("proj_grants"), 2)
        store.consume_live_grant_dispatch_slot(conv_grant["grant_id"]) # cumulative = 3, beyond the old ceiling of 2
        self.assertEqual(store.get_project_cumulative_dispatches("proj_grants"), 3)


if __name__ == "__main__":
    unittest.main()
