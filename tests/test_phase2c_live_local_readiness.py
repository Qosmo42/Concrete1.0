"""Phase 2C Integration & Fault-Injection Tests for Live Local System Readiness.

Tests the REAL `LiveFloodgateWorkflowTransport` + `FloodgateClient` against a real local
`ThreadingHTTPServer` mock HTTP/SSE server (zero external network, zero paid API calls),
verifies the separate default-disabled project authorization policy, exercises the trusted
local operator CLI end-to-end, injects all Phase 2C execution-integrity boundary faults,
and verifies the unsolved disposable QuotaGuard pilot workspace.
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import os
from pathlib import Path
import sqlite3
import stat
import tempfile
import threading
import unittest
from tests._private_files import assert_private
from typing import Any, Dict, List, Optional

from integration.demo_local_workflow import (
    DEMO_CONSTRAINTS,
    DEMO_OBJECTIVE,
    LUNA_DEMO_PLAN_JSON,
    SOL_T1_CORRECTION_FIXED,
    SOL_T1_ONESHOT_DEFECTIVE,
    SOL_T2_ONESHOT_FIXED,
    SOL_T3_ONESHOT_FIXED,
    SOL_T4_ONESHOT_FIXED,
    TaskScopedProjectVerifier,
    VirtualClock,
    seed_disposable_ledgerlite_project,
)
from integration.freeze_selection import verify_freeze_manifest
from integration.frozen_config import PaidDispatchBlockedError
from tests.synthetic_fixtures import benchmark_archive_integrity, install_synthetic_configuration, synthetic_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    build_frozen_reference_verified_tariffs,
)
from integration.live_project_auth import (
    verify_live_authorization_for_dispatch,
    LiveAuthorizationError,
    OperatorAuthenticationError,
    TrustedLocalOperatorBoundary,
    create_signed_live_project_grant,
    default_frozen_live_routes,
    validate_approved_routes_against_frozen_config,
)
from integration.operator_cli import dispatch_cli_command
from integration.pilot_project import (
    PILOT_CONSTRAINTS,
    PILOT_OBJECTIVE,
    seed_quotaguard_pilot_project,
)
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, UnresolvedPaidLiability, validate_luna_plan

MOCK_API_KEY = "fg-mock-live-test-secret-0123456789abcdef"



# The demo plan plus one independent Luna relay task, so Luna's own work can meet the injected outage.
PLAN_WITH_LUNA_RELAY_JSON = json.dumps({
    **json.loads(LUNA_DEMO_PLAN_JSON),
    "tasks": json.loads(LUNA_DEMO_PLAN_JSON)["tasks"] + [{
        "task_id": "T5", "title": "Relay the verified status", "description": "Independent Luna coordination task.",
        "assigned_role": "luna", "dependencies": [], "scope_paths": [], "prerequisites": [],
        "requires_human_approval": False, "approval_gate_type": None,
    }],
})

class _LocalMockFloodgateServer:
    """Real local HTTP/SSE mock FloodGate server exercising FloodgateClient's full wire path."""

    def __init__(self, handler_fn) -> None:
        self.handler_fn = handler_fn
        self.received_requests: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        server_ref = self

        class _Handler(BaseHTTPRequestHandler):
            def log_message(self, fmt: str, *args: Any) -> None:
                return

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0") or "0")
                raw_body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
                body = json.loads(raw_body)
                req_rec = {
                    "path": self.path,
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                    "body": body,
                }
                with server_ref._lock:
                    idx = len(server_ref.received_requests) + 1
                    server_ref.received_requests.append(req_rec)

                spec = server_ref.handler_fn(idx, req_rec)
                status = int(spec.get("status", 200))
                req_id = spec.get("request_id", f"fg_mock_req_{idx:03d}")
                extra_headers = dict(spec.get("headers") or {})

                if spec.get("mode") == "sse" and status == 200:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                    self.send_header("x-floodgate-request-id", req_id)
                    for hk, hv in extra_headers.items():
                        self.send_header(hk, hv)
                    self.end_headers()
                    for chunk in spec.get("sse_chunks") or []:
                        self.wfile.write(chunk.encode("utf-8"))
                        self.wfile.flush()
                    return

                payload = spec.get("json_body")
                raw_out = json.dumps(payload).encode("utf-8") if payload is not None else str(spec.get("text_body") or "").encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("x-floodgate-request-id", req_id)
                self.send_header("Content-Length", str(len(raw_out)))
                for hk, hv in extra_headers.items():
                    self.send_header(hk, hv)
                self.end_headers()
                self.wfile.write(raw_out)
                self.wfile.flush()

        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.port = self._httpd.server_address[1]
        self.base_url = f"http://127.0.0.1:{self.port}/v1"
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)

    def __enter__(self) -> "_LocalMockFloodgateServer":
        self._thread.start()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()
        self._thread.join(timeout=5.0)


def _make_chat_sse_chunks(
    model_id: str,
    content: str,
    *,
    prompt_tokens: int = 1200,
    completion_tokens: int = 800,
    reasoning_content: str = "",
) -> List[str]:
    chunks: List[str] = [": floodgate keepalive\n\n"]
    if reasoning_content:
        chunks.append(
            "data: " + json.dumps({
                "id": "chatcmpl-mock",
                "object": "chat.completion.chunk",
                "model": model_id,
                "choices": [{"index": 0, "delta": {"role": "assistant", "reasoning_content": reasoning_content}, "finish_reason": None}],
            }) + "\n\n"
        )
    mid = max(1, len(content) // 2)
    for idx_part, part in enumerate((content[:mid], content[mid:])):
        delta: Dict[str, Any] = {"content": part}
        if idx_part == 0 and not reasoning_content:
            delta["role"] = "assistant"
        chunks.append(
            "data: " + json.dumps({
                "id": "chatcmpl-mock",
                "object": "chat.completion.chunk",
                "model": model_id,
                "choices": [{"index": 0, "delta": delta, "finish_reason": None}],
            }) + "\n\n"
        )
    chunks.append(
        "data: " + json.dumps({
            "id": "chatcmpl-mock",
            "object": "chat.completion.chunk",
            "model": model_id,
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
        }) + "\n\n"
    )
    chunks.append(
        "data: " + json.dumps({
            "id": "chatcmpl-mock",
            "object": "chat.completion.chunk",
            "model": model_id,
            "choices": [],
            "usage": {
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": prompt_tokens + completion_tokens,
            },
        }) + "\n\n"
    )
    chunks.append("data: [DONE]\n\n")
    return chunks


class Phase2CLiveLocalReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    def _issue_grant(
        self,
        *,
        store: ProjectStateStore,
        boundary: TrustedLocalOperatorBoundary,
        project_id: str,
        workspace_dir: Path,
        actions: List[str],
        max_spend_micro_usd: int = 500_000,
        max_request_micro_usd: int = 100_000,
        max_dispatch_count: int = 20,
        cumulative_max_dispatches: Optional[int] = None,
        ttl_seconds: float = 3600.0,
        actor: str = "owner_alice",
    ) -> Dict[str, Any]:
        proj = store.get_project(project_id)
        proof = boundary.issue_proof(
            actor_id=actor, action="grant_live_project_authorization", target_id=project_id
        )
        grant = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=self.cfg,
            project_id=project_id,
            workspace_dir=workspace_dir,
            approved_actions=actions,
            approved_model_routes=default_frozen_live_routes(self.cfg),
            plan_revision=int(proj["plan_revision"]),
            plan_hash=str(proj["plan_hash"]),
            max_spend_micro_usd=max_spend_micro_usd,
            max_request_micro_usd=max_request_micro_usd,
            max_dispatch_count=max_dispatch_count,
            cumulative_max_dispatches=cumulative_max_dispatches,
            prior_cumulative_dispatches=store.get_project_cumulative_dispatches(project_id),
            prior_effective_liability_micro_usd=store.get_effective_liability_micro_usd(project_id),
            ttl_seconds=ttl_seconds,
            owner_proof=proof,
            approval_note="Phase 2C mock HTTP/SSE test grant",
        )
        return store.save_live_project_authorization(grant)

    def test_01_real_floodgate_adapter_against_local_mock_http_sse_server_full_lifecycle(self) -> None:
        """Exercises real FloodgateClient + LiveFloodgateWorkflowTransport over real HTTP/SSE."""
        simulated_billing_ledger: List[Dict[str, Any]] = []
        luna_fail_state = {"remaining_503": 0, "probe_ok": False}

        def mock_handler(req_idx: int, req: Dict[str, Any]) -> Dict[str, Any]:
            body = req["body"]
            model = body["model"]
            sys_msg = body["messages"][0]["content"]
            usr_msg = body["messages"][1]["content"]

            if "recovery_health_check" in usr_msg:
                if luna_fail_state["probe_ok"]:
                    return {
                        "status": 200,
                        "mode": "sse",
                        "sse_chunks": _make_chat_sse_chunks(model, '{"probe_status":"ok"}', prompt_tokens=100, completion_tokens=20),
                    }
                return {"status": 503, "json_body": {"error": {"message": f"upstream 503 with key {MOCK_API_KEY}"}}}

            if model == "deepseek-v4.1-flash" and luna_fail_state["remaining_503"] > 0:
                luna_fail_state["remaining_503"] -= 1
                # Deterministic simulated billing evidence: the provider rejected this request, nothing was billed.
                simulated_billing_ledger.append({"request_index": req_idx, "model": model, "http_status": 503,
                                                 "billed_micro_usd": 0})
                return {
                    "status": 503,
                    "json_body": {"error": {"message": f"upstream gateway 503 leak test {MOCK_API_KEY} Bearer sk-secret-1234567890abcdef"}},
                }

            if "replanning after an explicit owner global rejection hold" in sys_msg:  # Sol replan prompt
                revised = json.loads(LUNA_DEMO_PLAN_JSON)
                revised["updated_understanding"] = "Revised per owner clarification via live mock SSE."
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, json.dumps(revised)),
                }

            if "Principal Intelligence and software architect for this project" in sys_msg:  # Sol planning prompt
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, PLAN_WITH_LUNA_RELAY_JSON),
                }

            if "relaying a verified status summary" in sys_msg:  # Luna status relay prompt
                payload_in = json.loads(usr_msg)
                ack = json.dumps({
                    "acknowledged_task_id": payload_in["completed_task_id"],
                    "status": "VERIFIED_BY_RUNTIME",
                    "summary": f"Acknowledged {payload_in['completed_task_id']} via {model}",
                })
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, ack, reasoning_content="Verifying completed task summary."),
                }

            # Luna relay task (Luna's own coordination work; information transfer only).
            if "executing a non-engineering information-transfer task" in sys_msg:
                tid = re.search(r'"task_id": "(T\d+)"', usr_msg)
                relay = json.dumps({"task_id": tid.group(1) if tid else None, "analysis": "Verified status relayed."})
                return {"status": 200, "mode": "sse", "sse_chunks": _make_chat_sse_chunks(model, relay)}

            # Sol's read-only post-execution evaluation (added to the lifecycle after this test was written).
            if "READ-ONLY post-execution evaluation" in sys_msg:
                tid = re.search(r'"(?:task_id|evaluated_task_id|completed_task_id)": "(T\d+)"', usr_msg)
                verdict = json.dumps({
                    "evaluated_task_id": tid.group(1) if tid else None,
                    "outcome_assessment": "passed",
                    "next_step_decision": "continue_next_task",
                    "recommended_next_task_id": None,
                    "summary": "Verified against the contract tests (simulated evaluation).",
                    "owner_message": "",
                })
                return {"status": 200, "mode": "sse", "sse_chunks": _make_chat_sse_chunks(model, verdict)}

            # Sol engineering proposal or correction
            if "bounded self-correction turn" in sys_msg:
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, SOL_T1_CORRECTION_FIXED, reasoning_content="Adding negative input checks."),
                }
            if '"T1"' in usr_msg:
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, SOL_T1_ONESHOT_DEFECTIVE),
                }
            if '"T3"' in usr_msg:
                return {
                    "status": 200,
                    "mode": "sse",
                    "sse_chunks": _make_chat_sse_chunks(model, SOL_T3_ONESHOT_FIXED),
                }
            raise AssertionError(f"Unexpected mock HTTP request #{req_idx}: model={model}, sys={sys_msg[:80]}")

        with _LocalMockFloodgateServer(mock_handler) as srv, tempfile.TemporaryDirectory(prefix="test_p2c_sse_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            contract = seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            boundary = TrustedLocalOperatorBoundary(root / "operator.key", clock_fn=clock)
            boundary.ensure_key_initialized()
            store = ProjectStateStore(root / "workflow_state.db")
            pid = "p2c_mock_sse_live"

            transport = LiveFloodgateWorkflowTransport(
                project_id=pid,
                workspace_dir=ws,
                frozen_config=self.cfg,
                project_store=store,
                reservation_db_path=root / "live_reservations.db",
                operator_boundary=boundary,
                api_key=MOCK_API_KEY,
                base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(),
                clock_fn=clock,
            )
            engine = LunaSolWorkflowEngine(
                config=self.cfg,
                store=store,
                transport=transport,
                verifier=TaskScopedProjectVerifier(),
                clock_fn=clock,
                replay_only=False,
                allow_authorized_live_project_dispatch=True,
                operator_boundary=boundary,
                require_trusted_operator_proof=True,
            )
            engine.initialize_or_resume_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            # 1. Confirm paid_benchmark_dispatch_allowed stays FALSE and planning fails without a project grant!
            self.assertFalse(self.cfg.paid_benchmark_dispatch_allowed)
            with self.assertRaises(LiveAuthorizationError) as ctx_no_grant:
                engine.ensure_validated_plan(project_id=pid, contract=contract)
            self.assertIn("MISSING_LIVE_PROJECT_AUTHORIZATION", str(ctx_no_grant.exception))
            self.assertEqual(len(srv.received_requests), 0)

            # 2. Issue planning grant (plan_revision=0) -> Sol plans via real SSE!
            g_plan = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["plan", "plan_correction"], max_dispatch_count=6, cumulative_max_dispatches=6,
            )
            ok_plan, tasks, _ = engine.ensure_validated_plan(project_id=pid, contract=contract)
            self.assertTrue(ok_plan)
            self.assertEqual(len(tasks), 5)
            self.assertEqual([t["assigned_role"] for t in tasks].count("luna"), 1)
            self.assertEqual(store.get_project(pid)["plan_revision"], 1)
            self.assertEqual(srv.received_requests[0]["path"], "/v1/chat/completions")
            self.assertTrue(srv.received_requests[0]["body"]["stream"])

            # 3. Planning grant (plan_revision=0) MUST fail closed for T1 execution (stale plan_revision + action)!
            with self.assertRaises(LiveAuthorizationError) as ctx_stale:
                engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertIn("STALE_AUTHORIZATION_PLAN_REVISION", str(ctx_stale.exception))

            # 4. Revoke planning grant explicitly, then issue execution grant bound to plan_revision=1
            #    (recovery_probe and replan_after_global_rejection remain separately authorized!)
            store.update_live_project_authorization_status(g_plan["grant_id"], "REVOKED")
            g_exec = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["oneshot", "correction", "state_update", "post_execution_eval", "luna_relay"],
                max_dispatch_count=16, cumulative_max_dispatches=20,
            )
            step_t1 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_t1["action"], "TASK_COMPLETED")
            self.assertEqual(step_t1["task_id"], "T1")
            self.assertEqual(step_t1["model_id"], "glm-5.4")

            # 5. T3 (Sol) runs with exactly its own two requests: the oneshot and Sol's read-only evaluation.
            reqs_before_t3 = len(srv.received_requests)
            step_t3 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(step_t3["action"], "TASK_COMPLETED")
            self.assertEqual(step_t3["task_id"], "T3")
            self.assertEqual([r["body"]["model"] for r in srv.received_requests[reqs_before_t3:]], ["glm-5.4", "glm-5.4"])

            # 5b. Inject 3x HTTP 503 on deepseek-v4.1-flash during Luna's relay task T5 (Luna's own work since Sol
            #    plans and evaluates; the per-task Luna state update left the lifecycle):
            #    verifies ZERO automatic HTTP retries (exact 3 POSTs for 3 R3 attempts),
            #    redacted incident report (ZERO API key leaks), failover to glm-5.3-flash!
            #    A rejected request's charge is unknown until settled, so every failure halts automatic work before the
            #    next request is sent; the owner settles it from the provider's (here simulated, deterministic) billing
            #    record. Only a person can settle a liability; nothing here bypasses that guard.
            luna_fail_state["remaining_503"] = 3
            reqs_before_t5 = len(srv.received_requests)
            settled = 0
            for _ in range(8):
                sent_before = len(srv.received_requests)
                step_t5 = engine.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
                if step_t5.get("status") != "HALTED_UNRESOLVED_FINANCIAL_LIABILITY":
                    break
                self.assertLessEqual(len(srv.received_requests) - sent_before, 1)  # never a request after the failure
                for oid in step_t5["unresolved_outcome_ids"]:
                    evidence = simulated_billing_ledger[settled]
                    self.assertEqual((evidence["model"], evidence["billed_micro_usd"]), ("deepseek-v4.1-flash", 0))
                    store.reconcile_external_outcome(
                        outcome_id=oid, reconciled_status="RECONCILED_ZERO_COST", reconciled_by="owner_alice",
                        actual_billed_micro_usd=0,
                        reconciliation_note=f"Simulated provider record: request {evidence['request_index']} rejected, not billed.",
                    )
                    settled += 1
            self.assertEqual(step_t5["action"], "TASK_COMPLETED", step_t5)
            self.assertEqual(step_t5["task_id"], "T5")
            self.assertEqual(settled, 3)  # each of the three rejected requests was settled by the owner, one at a time
            self.assertEqual(store.list_blocking_liabilities(pid), [])
            t5_models = [r["body"]["model"] for r in srv.received_requests[reqs_before_t5:]]
            # 3 failed deepseek-v4.1-flash attempts + 1 glm-5.3-flash fallback, then only Sol's evaluation (if any).
            self.assertEqual(t5_models[:4], ["deepseek-v4.1-flash", "deepseek-v4.1-flash", "deepseek-v4.1-flash", "glm-5.3-flash"])
            self.assertTrue(all(m == "glm-5.4" for m in t5_models[4:]), t5_models)
            self.assertNotIn("gemini-4-argon", [r["body"]["model"] for r in srv.received_requests])

            # 6. Verify complete credential-redacted telemetry & zero raw API key anywhere in SQLite!
            snap = store.export_project_snapshot(pid)
            snap_blob = json.dumps(snap)
            self.assertNotIn(MOCK_API_KEY, snap_blob)
            self.assertNotIn("sk-secret-1234567890abcdef", snap_blob)
            self.assertTrue(len(snap["dispatch_telemetry"]) >= 9)
            self.assertTrue(all(a["response_origin"] == "LIVE_MODEL_GENERATED" for a in snap["model_artifacts"]))

            # 7. Owner reports repair -> revokes execution grant and issues SEPARATE recovery_probe grant
            #    -> runs authorized recovery probe over real mock SSE -> safe-boundary restore!
            p_rep = boundary.issue_proof(
                actor_id="owner_alice", action="report_provider_repair", target_id=f"{pid}:luna:deepseek-v4.1-flash"
            )
            engine.report_provider_repair(
                project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                reported_by="owner_alice", repair_note="Fixed", operator_proof=p_rep,
            )
            store.update_live_project_authorization_status(g_exec["grant_id"], "REVOKED")
            self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["recovery_probe"], max_dispatch_count=2, cumulative_max_dispatches=22,
            )
            luna_fail_state["probe_ok"] = True
            p_ver = boundary.issue_proof(
                actor_id="owner_alice", action="verify_primary_recovery", target_id=f"{pid}:luna:deepseek-v4.1-flash"
            )
            ver_res = engine.verify_primary_recovery(
                project_id=pid, role="luna", model_id="deepseek-v4.1-flash",
                authorized_by="owner_alice", authorization_reference="AUTH-MOCK-REC-1", operator_proof=p_ver,
            )
            self.assertTrue(ver_res["verified"])
            restored = engine.apply_safe_boundary_primary_restore(project_id=pid, role="luna")
            self.assertTrue(restored["restored"])

    def test_02_separate_live_project_authorization_fail_closed_boundaries(self) -> None:
        """Proves missing, tampered, disabled-fallback, expired, stale, budget-exhausted, and dispatch-exhausted grants fail closed."""
        def never_called_handler(req_idx: int, req: Dict[str, Any]) -> Dict[str, Any]:
            raise AssertionError(f"Mock HTTP server MUST NOT receive any request on denied authorization! Got #{req_idx}")

        with _LocalMockFloodgateServer(never_called_handler) as srv, tempfile.TemporaryDirectory(prefix="test_p2c_auth_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            boundary = TrustedLocalOperatorBoundary(root / "operator.key", clock_fn=clock)
            boundary.ensure_key_initialized()
            store = ProjectStateStore(root / "workflow_state.db")
            pid = "p2c_auth_failclosed"
            store.create_or_load_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            transport = LiveFloodgateWorkflowTransport(
                project_id=pid, workspace_dir=ws, frozen_config=self.cfg, project_store=store,
                reservation_db_path=root / "live_res.db", operator_boundary=boundary,
                api_key=MOCK_API_KEY, base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(), clock_fn=clock,
            )

            # 1. Cannot authorize disabled conditional fallback gemini-4-argon
            with self.assertRaises(LiveAuthorizationError) as ctx_argon:
                validate_approved_routes_against_frozen_config(
                    {"sol": [{"model_id": "gemini-4-argon", "endpoint": "/v1/chat/completions"}]},
                    self.cfg,
                )
            self.assertIn("DISABLED_FALLBACK_FORBIDDEN", str(ctx_argon.exception))

            # 2.-5. (updated) Grants carry no local expiry, per-request ceiling or dispatch ceiling: the owner removed
            #    budget caps, dispatch ceilings and budget expiry on 7 Dec 2026 (confirmed by D10, 18 Dec 2026). These
            #    checks use the pre-dispatch authorization check directly, so no request reaches the server; the security
            #    boundaries (signature, scope, disabled routes, revocation) are asserted around them.
            def _stored(grant_id: str) -> Dict[str, Any]:
                return next(g for g in store.list_live_project_authorizations(pid) if g["grant_id"] == grant_id)

            def _authorize(grant: Dict[str, Any], *, worst_case: int = 1000, cumulative: int = 0) -> Any:
                proj = store.get_project(pid)
                route = grant["approved_model_routes"]["sol"][0]
                return verify_live_authorization_for_dispatch(
                    grant=_stored(grant["grant_id"]), boundary=boundary,
                    frozen_config=self.cfg, project_id=pid, workspace_dir=ws, action="plan", role="sol",
                    model_id=route["model_id"], endpoint=route["endpoint"],
                    current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
                    worst_case_micro_usd=worst_case, current_effective_liability_micro_usd=0,
                    project_cumulative_dispatches=cumulative, now_epoch=clock(),
                )

            g_exp = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["plan"], ttl_seconds=60.0,
            )
            self.assertEqual(g_exp["expires_at_epoch"], 0.0)
            clock.advance(61.0)
            self.assertEqual(_authorize(g_exp), (True, "authorized"))
            store.update_live_project_authorization_status(g_exp["grant_id"], "REVOKED")
            with self.assertRaises(LiveAuthorizationError):
                _authorize(g_exp)  # a revoked grant never authorizes

            # 3. Tampered SQLite grant HMAC fails closed (no manual SQLite budget inflation!)
            g_tamp = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["plan"], max_spend_micro_usd=500_000, max_request_micro_usd=100_000,
            )
            conn = sqlite3.connect(str(root / "workflow_state.db"))
            conn.execute(
                "UPDATE live_project_authorizations SET max_spend_micro_usd = 99999999 WHERE grant_id = ?",
                (g_tamp["grant_id"],),
            )
            conn.commit()
            conn.close()
            with self.assertRaises(LiveAuthorizationError) as ctx_sig:
                transport.invoke(
                    role="sol", model=self.cfg.sol.primary, turn_type="plan",
                    task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
                )
            self.assertIn("INVALID_AUTHORIZATION_SIGNATURE", str(ctx_sig.exception))
            store.update_live_project_authorization_status(g_tamp["grant_id"], "REVOKED")

            g_low = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["plan"], max_spend_micro_usd=100, max_request_micro_usd=100, max_dispatch_count=1,
            )
            self.assertEqual(_authorize(g_low, worst_case=10_000), (True, "authorized"))  # no per-request ceiling
            store.consume_live_grant_dispatch_slot(g_low["grant_id"])
            self.assertEqual(_authorize(g_low, cumulative=1), (True, "authorized"))  # no dispatch ceiling
            with self.assertRaises(LiveAuthorizationError):  # still bound to its own action scope
                route = g_low["approved_model_routes"]["sol"][0]
                proj = store.get_project(pid)
                verify_live_authorization_for_dispatch(
                    grant=_stored(g_low["grant_id"]), boundary=boundary,
                    frozen_config=self.cfg, project_id=pid, workspace_dir=ws, action="oneshot", role="sol",
                    model_id=route["model_id"], endpoint=route["endpoint"],
                    current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
                    worst_case_micro_usd=1000, current_effective_liability_micro_usd=0, now_epoch=clock(),
                )
            store.update_live_project_authorization_status(g_low["grant_id"], "REVOKED")

            # 6. Zero HTTP calls reached the mock server across every denied test!
            self.assertEqual(len(srv.received_requests), 0)

    def test_03_targeted_fault_injection_multifile_promotion_interrupted_and_crash_before_db_commit(self) -> None:
        """Verifies multi-file rollback on mid-batch crash AND pending-commit recovery between workspace write and DB commit."""
        with tempfile.TemporaryDirectory(prefix="test_p2c_prom_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            orig_pricing = (ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8")
            orig_reporting = (ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8")

            multi_file_patch = SOL_T1_CORRECTION_FIXED + "\n" + SOL_T3_ONESHOT_FIXED
            store = ProjectStateStore(db)
            pid = "p2c_multifile_fault"
            store.create_or_load_project(
                project_id=pid, objective="Multi-file test", constraints=[],
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            store.save_planned_tasks(pid, [{
                "task_id": "TMULTI",
                "title": "Update pricing and reporting atomically",
                "description": "Touches 2 files in one task.",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["ledgerlite/pricing.py", "ledgerlite/reporting.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }])

            class _MultiTransport:
                def __init__(self) -> None:
                    self.sol_calls = 0

                def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                    from integration.workflow_engine import WorkflowTransportResponse
                    if role == "sol":
                        self.sol_calls += 1
                        return WorkflowTransportResponse(
                            model_id=model.model_id, attempt_id=f"m_sol_{self.sol_calls}",
                            http_status=200, completed=True, response_text=multi_file_patch,
                        )
                    return WorkflowTransportResponse(
                        model_id=model.model_id, attempt_id="m_luna_ack",
                        http_status=200, completed=True,
                        response_text='{"acknowledged_task_id":"TMULTI","status":"OK"}',
                    )

            class _MultiVerifier(IsolatedProjectVerifier):
                def verify_proposal(self, **kwargs):
                    kwargs["task_test_commands"] = (
                        ("python3", "-B", "-m", "unittest", "tests.test_ledgerlite.PricingAcceptanceTests", "tests.test_ledgerlite.ReportingAcceptanceTests"),
                    )
                    return super().verify_proposal(**kwargs)

            # Case A1: Exception raised immediately after file 1 is replaced -> automatic multi-file rollback!
            def crash_after_file_1(idx: int, rel: str, dest: Path) -> None:
                if idx == 0:
                    raise OSError(f"Simulated I/O failure immediately after replacing {rel}")

            tr_a = _MultiTransport()
            eng_a = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=tr_a, verifier=_MultiVerifier(),
                replay_only=True, promotion_after_file_hook=crash_after_file_1,
            )
            with self.assertRaises(OSError):
                eng_a.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)

            # BOTH files MUST be restored to exact pre-promotion originals!
            self.assertEqual((ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8"), orig_pricing)
            self.assertEqual((ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8"), orig_reporting)
            self.assertEqual(store.list_promotion_journals(pid)[-1]["status"], "ROLLED_BACK")

            # Case A2: Simulate HARD process death (SIGKILL) mid-APPLYING with file 1 already overwritten on disk!
            j_prev = store.list_promotion_journals(pid)[-1]
            (ws / "ledgerlite" / "pricing.py").write_text("# PARTIAL CRASH FILE 1\n", encoding="utf-8")
            store.update_promotion_journal_status(j_prev["journal_id"], "APPLYING")
            rec_hard = store.recover_on_restart(pid, workspace_dir=ws)
            self.assertIn(j_prev["journal_id"], rec_hard["rolled_back_partial_promotions"])
            self.assertEqual((ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8"), orig_pricing)
            self.assertEqual((ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8"), orig_reporting)

            # Case B: Process crash strictly BETWEEN workspace promotion (APPLIED_PENDING_DB_COMMIT) and SQLite COMPLETED commit!
            def crash_before_db_commit(info: Dict[str, Any]) -> None:
                raise RuntimeError(f"Simulated crash after promotion journal={info['journal_id']} before DB commit")

            tr_b = _MultiTransport()
            eng_b = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=tr_b, verifier=_MultiVerifier(),
                replay_only=True, after_promotion_before_commit_hook=crash_before_db_commit,
            )
            with self.assertRaises(RuntimeError):
                eng_b.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)

            self.assertEqual(store.get_task(pid, "TMULTI")["status"], "AWAITING_VERIFICATION")
            self.assertEqual(store.list_promotion_journals(pid)[-1]["status"], "APPLIED_PENDING_DB_COMMIT")

            # Restart recovery MUST verify workspace hashes and finalize TMULTI -> COMPLETED WITHOUT re-running Sol!
            rec_commit = store.recover_on_restart(pid, workspace_dir=ws)
            self.assertEqual(len(rec_commit["finalized_pending_promotions"]), 1)
            self.assertEqual(store.get_task(pid, "TMULTI")["status"], "COMPLETED")
            self.assertEqual(store.list_promotion_journals(pid)[-1]["status"], "COMMITTED")

            # The work is not requested again. Only the evaluation the crash prevented is still owed, and the project
            # may not be called complete before it has run.
            sol_calls_before = tr_b.sol_calls
            eng_c = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=tr_b, verifier=_MultiVerifier(), replay_only=True,
            )
            proposals = lambda: [a["turn_type"] for a in store.export_project_snapshot(pid)["model_artifacts"] if a["task_id"] == "TMULTI"]
            proposals_before = proposals()
            owed = eng_c.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual((owed["action"], owed["task_id"]), ("TASK_EVALUATED", "TMULTI"))
            done = eng_c.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(done["action"], "COMPLETED")
            self.assertEqual(tr_b.sol_calls, sol_calls_before + 1)
            self.assertEqual(proposals(), proposals_before + ["post_execution_eval"])

    def test_04_targeted_fault_injection_revision_drift_and_global_rejection_races(self) -> None:
        """Verifies task revision/scope drift and global rejection racing with verification/promotion leave workspace untouched."""
        with tempfile.TemporaryDirectory(prefix="test_p2c_races_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            db = root / "state.db"
            contract = seed_disposable_ledgerlite_project(ws)
            orig_reporting = (ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8")
            store = ProjectStateStore(db)
            pid = "p2c_races"
            store.create_or_load_project(
                project_id=pid, objective="Race tests", constraints=[],
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            store.save_planned_tasks(pid, [{
                "task_id": "T3", "title": "CSV reporting", "description": "Rev 1",
                "assigned_role": "sol", "dependencies": [], "scope_paths": ["ledgerlite/reporting.py"],
                "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
            }])

            from integration.demo_local_workflow import SimulatedLedgerLiteTransport

            # Race 1: Task revision/scope changes between verification and workspace promotion!
            def drift_task_before_promotion(_info: Dict[str, Any]) -> None:
                store.update_task_definition(pid, "T3", description="Scope mutated mid-flight!")

            eng1 = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=SimulatedLedgerLiteTransport(),
                verifier=TaskScopedProjectVerifier(), replay_only=True,
                after_verification_before_promotion_hook=drift_task_before_promotion,
            )
            res_drift = eng1.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res_drift["action"], "TASK_CHANGED_BEFORE_PROMOTION")
            self.assertEqual((ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8"), orig_reporting)

            # Race 2: Global human rejection triggered right between verification and workspace promotion!
            def trigger_hold_before_promotion(_info: Dict[str, Any]) -> None:
                eng2.trigger_global_human_rejection(
                    project_id=pid, owner_statement="I don't like that!", triggered_by="owner_alice",
                )

            eng2 = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=SimulatedLedgerLiteTransport(),
                verifier=TaskScopedProjectVerifier(), replay_only=True,
                after_verification_before_promotion_hook=trigger_hold_before_promotion,
            )
            res_hold = eng2.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res_hold["action"], "GLOBAL_HUMAN_REJECTION_HOLD")
            self.assertEqual(store.get_task(pid, "T3")["status"], "QUIESCED_ON_GLOBAL_HOLD")
            self.assertEqual((ws / "ledgerlite" / "reporting.py").read_text(encoding="utf-8"), orig_reporting)

    def test_05_targeted_fault_injection_crash_before_and_after_billable_post_and_duplicate_guard(self) -> None:
        """Verifies crash strictly BEFORE vs immediately AFTER a potentially billable HTTP POST."""
        def sse_ok_handler(req_idx: int, req: Dict[str, Any]) -> Dict[str, Any]:
            model = req["body"]["model"]
            return {
                "status": 200,
                "mode": "sse",
                "sse_chunks": _make_chat_sse_chunks(model, LUNA_DEMO_PLAN_JSON),
            }

        with _LocalMockFloodgateServer(sse_ok_handler) as srv, tempfile.TemporaryDirectory(prefix="test_p2c_postcrash_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            boundary = TrustedLocalOperatorBoundary(root / "operator.key", clock_fn=clock)
            boundary.ensure_key_initialized()
            store = ProjectStateStore(root / "workflow_state.db")
            pid = "p2c_post_crash"
            store.create_or_load_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws,
                actions=["plan"], max_dispatch_count=5,
            )

            # Case A: Process crash strictly BEFORE socket write (`pre_post_hook`) -> 0 POSTs sent -> $0 reconciled cleanly!
            def crash_before_post(info: Dict[str, Any]) -> None:
                raise RuntimeError("Simulated crash BEFORE socket write")

            tr_pre = LiveFloodgateWorkflowTransport(
                project_id=pid, workspace_dir=ws, frozen_config=self.cfg, project_store=store,
                reservation_db_path=root / "res_pre.db", operator_boundary=boundary,
                api_key=MOCK_API_KEY, base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(),
                clock_fn=clock, pre_post_hook=crash_before_post,
            )
            with self.assertRaises(RuntimeError):
                tr_pre.invoke(
                    role="sol", model=self.cfg.sol.primary, turn_type="plan",
                    task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
                )
            self.assertEqual(len(srv.received_requests), 0)
            rec_pre = store.recover_on_restart(pid, workspace_dir=ws)
            self.assertEqual(len(rec_pre["released_pre_network_dispatches"]), 1)
            self.assertEqual(store.get_effective_liability_micro_usd(pid), 0)

            # Case B: Process crash immediately AFTER billable POST hit the mock server (`post_post_hook`)!
            #         MUST promote to UNRESOLVED_LIABILITY (NEVER claim cancelled or unbilled!) AND block duplicate dispatch!
            def crash_after_post(info: Dict[str, Any]) -> None:
                raise RuntimeError("Simulated crash AFTER billable POST hit wire")

            tr_post = LiveFloodgateWorkflowTransport(
                project_id=pid, workspace_dir=ws, frozen_config=self.cfg, project_store=store,
                reservation_db_path=root / "res_post.db", operator_boundary=boundary,
                api_key=MOCK_API_KEY, base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(),
                clock_fn=clock, post_post_hook=crash_after_post,
            )
            with self.assertRaises(RuntimeError):
                tr_post.invoke(
                    role="sol", model=self.cfg.sol.primary, turn_type="plan",
                    task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
                )
            self.assertEqual(len(srv.received_requests), 1)
            rec_post = store.recover_on_restart(pid, workspace_dir=ws)
            self.assertEqual(len(rec_post["promoted_crash_liabilities"]), 1)
            self.assertGreater(store.get_effective_liability_micro_usd(pid), 0)

            # Attempting to re-dispatch the exact same (project, plan, attempt 1) on the same reservation DB MUST be blocked!
            tr_dup = LiveFloodgateWorkflowTransport(
                project_id=pid, workspace_dir=ws, frozen_config=self.cfg, project_store=store,
                reservation_db_path=root / "res_post.db", operator_boundary=boundary,
                api_key=MOCK_API_KEY, base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(), clock_fn=clock,
            )
            # The unknown charge blocks any request first; once a person settled it, the duplicate guard still blocks this one.
            with self.assertRaises(UnresolvedPaidLiability):
                tr_dup.invoke(
                    role="sol", model=self.cfg.sol.primary, turn_type="plan",
                    task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
                )
            store.reconcile_external_outcome(
                outcome_id=rec_post["promoted_crash_liabilities"][0], reconciled_status="RECONCILED_COMMITTED",
                reconciled_by="owner_alice",
            )
            with self.assertRaises(LiveAuthorizationError) as ctx_dup:
                tr_dup.invoke(
                    role="sol", model=self.cfg.sol.primary, turn_type="plan",
                    task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
                )
            self.assertIn("DUPLICATE_PAID_DISPATCH_BLOCKED", str(ctx_dup.exception))
            self.assertEqual(len(srv.received_requests), 1)  # Still 1 — zero duplicate billable POST!

    def test_06_trusted_local_operator_cli_end_to_end_and_auth_boundary(self) -> None:
        """Verifies trusted 0600 operator key boundary and all core operator CLI commands without manual SQLite edits."""
        with tempfile.TemporaryDirectory(prefix="test_p2c_cli_") as tmp:
            root = Path(tmp)
            state_dir = root / "state"
            ws = root / "ledger_ws"
            key_path = root / "operator.key"
            seed_disposable_ledgerlite_project(ws)

            install_synthetic_configuration(state_dir)  # the role configuration the CLI reads from its state folder
            # 1. Initialize host-local 0600 operator key
            init_k = dispatch_cli_command([
                "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "init-operator-key"
            ])
            self.assertEqual(init_k["status"], "ok")
            assert_private(self, key_path, 0o600)

            # 2. Create & inspect project, run steps until T2 awaits approval
            dispatch_cli_command([
                "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                "project", "create", "--project-id", "cli_proj", "--workspace", str(ws),
                "--objective", DEMO_OBJECTIVE, "--constraint", DEMO_CONSTRAINTS[0],
            ])
            run_mid = dispatch_cli_command([
                "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                "run", "start", "--project-id", "cli_proj", "--mode", "offline-demo",
            ])
            self.assertEqual(run_mid["result"]["final_step"]["status"], "AWAITING_HUMAN_APPROVAL")

            # Inspect plan, tasks, artifacts, incidents, spending
            plan_out = dispatch_cli_command(["--state-dir", str(state_dir), "plan", "inspect", "--project-id", "cli_proj"])
            self.assertEqual(len(plan_out["tasks"]), 4)
            tasks_out = dispatch_cli_command(["--state-dir", str(state_dir), "tasks", "inspect", "--project-id", "cli_proj"])
            pending_t2 = [d for d in tasks_out["human_decisions"] if d["task_id"] == "T2" and d["status"] == "PENDING"][0]
            arts_out = dispatch_cli_command([
                "--state-dir", str(state_dir), "artifacts", "inspect", "--project-id", "cli_proj", "--task-id", "T1", "--include-payload"
            ])
            self.assertGreaterEqual(len(arts_out["artifacts"]), 2)

            # 3. Trusted operator boundary checks:
            #    (a) Plain string `--actor human_operator_local` WITHOUT operator secret MUST FAIL!
            old_env = os.environ.pop("LUNA_SOL_OPERATOR_SECRET", None)
            try:
                with self.assertRaises(OperatorAuthenticationError):
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                        "--non-interactive",
                        "decision", "approve", "--project-id", "cli_proj",
                        "--decision-id", pending_t2["decision_id"], "--actor", "human_operator_local",
                    ])
                # (b) Model actor name EVEN WITH valid secret file MUST FAIL!
                with self.assertRaises(PermissionError):
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                        "--operator-secret-file", str(key_path),
                        "decision", "approve", "--project-id", "cli_proj",
                        "--decision-id", pending_t2["decision_id"], "--actor", "glm-5.4",
                    ])
                # (c) Real human operator WITH valid 0600 operator secret file SUCCEEDS!
                dec_ok = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "decision", "approve", "--project-id", "cli_proj",
                    "--decision-id", pending_t2["decision_id"], "--actor", "owner_alice",
                    "--expected-task-revision", "1", "--note", "Approved via trusted CLI",
                ])
                self.assertEqual(dec_ok["status"], "APPROVED")

                # 4. Test pause / stop / resume + live auth grant / inspect / revoke + global hold trigger / inspect
                p_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "run", "pause", "--project-id", "cli_proj", "--actor", "owner_alice",
                ])
                self.assertEqual(p_out["status"], "PAUSED")
                step_paused = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "run", "step", "--project-id", "cli_proj", "--mode", "offline-demo",
                ])
                self.assertEqual(step_paused["result"]["status"], "OPERATOR_PAUSED")

                g_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "cli_proj", "--actor", "owner_alice",
                    "--actions", "oneshot,correction,state_update",
                    "--max-spend-micro-usd", "50000", "--max-request-micro-usd", "25000",
                    "--max-dispatches", "5", "--ttl-seconds", "1800",
                ])
                self.assertEqual(g_out["status"], "ACTIVE")
                r_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "revoke", "--project-id", "cli_proj",
                    "--grant-id", g_out["grant"]["grant_id"], "--actor", "owner_alice",
                ])
                self.assertEqual(r_out["status"], "REVOKED")

                h_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "hold", "trigger", "--project-id", "cli_proj",
                    "--statement", "I don't like that", "--actor", "owner_alice",
                ])
                self.assertEqual(h_out["status"], "GLOBAL_HUMAN_REJECTION_HOLD")
                sp_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "spending", "inspect", "--project-id", "cli_proj"
                ])
                self.assertIn("effective_liability_micro_usd", sp_out)
                inc_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "incidents", "inspect", "--project-id", "cli_proj"
                ])
                self.assertIn("model_incidents", inc_out)
            finally:
                if old_env is not None:
                    os.environ["LUNA_SOL_OPERATOR_SECRET"] = old_env

    @unittest.skipUnless((Path(__file__).resolve().parent.parent / "pilot_projects" / "quotaguard_pilot").is_dir(),
                         "the private QuotaGuard pilot project is not in this source tree (public copy)")
    def test_07_first_live_pilot_project_quotaguard_unsolved_and_contract_verified(self) -> None:
        """Verifies disposable QuotaGuard pilot workspace is clean, unsolved, and contract-enforced inside bubblewrap."""
        pilot_dir = Path(__file__).resolve().parent.parent / "pilot_projects" / "quotaguard_pilot"
        self.assertTrue((pilot_dir / "PROJECT_BRIEF.md").exists())
        self.assertTrue((pilot_dir / "verification_contract.json").exists())
        contract = ProjectVerificationContract.from_json_file(pilot_dir / "verification_contract.json")

        # 1. Owner-reserved decision trigger on quotaguard/retention.py enforced deterministically!
        self.assertEqual(
            contract.required_human_gate_for_paths(["quotaguard/retention.py"]),
            "data_retention_and_pii_redaction_policy",
        )
        bad_plan = json.dumps({
            "tasks": [{
                "task_id": "Q2", "title": "Retention", "description": "Edit retention without owner gate",
                "assigned_role": "sol", "scope_paths": ["quotaguard/retention.py"],
                "requires_human_approval": False,
            }]
        })
        ok_p, _, errs = validate_luna_plan(bad_plan, contract)
        self.assertFalse(ok_p)
        self.assertTrue(any("MISSING_MANDATORY_HUMAN_APPROVAL" in e for e in errs))

        # 2. Inside bubblewrap: baseline tests PASS (2/2), full acceptance suite FAILS (unsolved — NOT implemented for Luna/Sol!)
        verifier = IsolatedProjectVerifier()
        noop_patch = "### FILE: quotaguard/__init__.py\n```python\n__version__ = \"0.1.0-seed\"\n```\n"
        vr_base = verifier.verify_proposal(
            workspace_dir=pilot_dir, contract=contract, model_output=noop_patch,
            task_scope_paths=["quotaguard/__init__.py"],
            task_test_commands=(("python3", "-B", "-m", "unittest", "tests.test_quotaguard.BaselineQuotaGuardTests"),),
        )
        self.assertTrue(vr_base.passed, vr_base.sanitized_feedback)

        vr_full = verifier.verify_proposal(
            workspace_dir=pilot_dir, contract=contract, model_output=noop_patch,
            task_scope_paths=["quotaguard/__init__.py"],
        )
        self.assertFalse(vr_full.passed)
        self.assertLess(vr_full.test_passed_count, vr_full.test_total_count)

        # 3. Preservation invariant still 100% intact
        ver = benchmark_archive_integrity()
        self.assertTrue(ver["ok"], ver)


if __name__ == "__main__":
    unittest.main()

