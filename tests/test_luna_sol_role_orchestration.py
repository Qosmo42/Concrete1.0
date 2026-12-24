"""Focused offline acceptance tests for Luna/Sol Intelligent Role Orchestration.

STRICTLY OFFLINE: zero paid FloodGate requests. All HTTP/SSE transport tests run
against in-process localhost loopback stubs or offline synthetic transports with
isolated temporary SQLite state.

Verifies:
1. Greetings & ordinary questions -> Luna only (deepseek-v4.1-flash, 1 call, 0 Sol calls)
2. Project status, waiting tasks, basic purpose, existing info summary, what Sol completed -> Luna only
3. Deep architecture analysis, complex backend bug, reliable implementation plan, complex feature -> Sol directly
4. Intelligent Luna -> Sol escalation ([[ESCALATE_TO_SOL: ...]]) with zero markup leak,
   full handoff evidence, verbatim Sol conclusions, and zero redundant post-summarization call
5. Stop Generation during Luna evaluation prevents Sol handoff and retries cleanly
6. R3 policy: Luna primary failure -> glm-5.3-flash fallback (never gemini-4-argon);
   Sol unavailable -> honest SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK (never substitutes Luna)
7. Live authorization grant scope: conversation grant covers frozen Luna + Sol and auto-upgrades
   legacy Sol-only grants; engineering actions (plan/oneshot/sol_review) stay strictly Sol-only
8. Real uvicorn HTTP routing: Edit & Resubmit and Regenerate work seamlessly across Luna & Sol turns
"""
from __future__ import annotations

import json
import os
import socket
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import requests
import uvicorn
from fastapi.testclient import TestClient

from backend.orchestrator_server import select_shared_app

# The web application the server serves: the private benchmark app (a superset) when this tree carries it,
# otherwise the public product app.
shared_app, _BENCHMARK_ARCHIVE_MOUNTED = select_shared_app("auto")
from backend.orchestrator_api import (
    OrchestratorRuntime,
    get_active_orchestrator_runtime,
    set_active_orchestrator_runtime,
)
from backend.orchestrator_security import CSRF_HEADER_NAME, OwnerSessionManager
from tests.synthetic_fixtures import synthetic_system_config
from integration.live_floodgate_transport import (
    FloodgateTransportError,
    LiveFloodgateWorkflowTransport,
    build_frozen_reference_verified_tariffs,
    build_transport_diagnostics,
    build_workflow_prompts,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_live_project_grant,
    default_frozen_live_routes,
    ensure_owner_standing_project_policy,
    sync_grants_from_active_project_policy,
    verify_role_action_scope,
)
from integration.project_store import ProjectStateStore
from integration.workflow_engine import WorkflowTransportResponse
from storage.db import BenchmarkDB


class _RecordingRoleTransport:
    """Offline synthetic transport recording every (role, model_id, turn_type, payload) invocation."""

    def __init__(self, handler: Callable[..., WorkflowTransportResponse]) -> None:
        self._handler = handler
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
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
    ) -> WorkflowTransportResponse:
        rec = {
            "role": role,
            "model_id": model.model_id,
            "endpoint": model.endpoint,
            "turn_type": turn_type,
            "task_id": task_id,
            "attempt_index": attempt_index,
            "prompt_payload": prompt_payload,
        }
        self.calls.append(rec)
        return self._handler(
            role=role,
            model=model,
            turn_type=turn_type,
            task_id=task_id,
            attempt_index=attempt_index,
            prompt_payload=prompt_payload,
            on_text_delta=on_text_delta,
            cancel_event=cancel_event,
            register_cancel_hook=register_cancel_hook,
        )


class _LoopbackOpenAIServer:
    """Localhost-only OpenAI Chat Completions SSE server for real LiveFloodgateWorkflowTransport tests."""

    def __init__(self) -> None:
        self.requests_seen: List[Dict[str, Any]] = []
        self._server: Optional[ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self.base_url: str = ""

    def start(self) -> str:
        parent = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format: str, *args: Any) -> None:
                return

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                parsed = json.loads(raw.decode("utf-8"))
                parent.requests_seen.append({"path": self.path, "body": parsed})
                model_id = str(parsed.get("model") or "unknown")
                reply = (
                    f"Luna ({model_id}) greeting confirmed over local loopback."
                    if "deepseek" in model_id or "5.3" in model_id
                    else f"Sol ({model_id}) architectural analysis confirmed over local loopback."
                )

                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("X-Request-Id", f"req-loop-{len(parent.requests_seen)}-{model_id}")
                self.send_header("Connection", "close")
                self.end_headers()

                chunk = json.dumps({"choices": [{"delta": {"content": reply}}]}, separators=(",", ":"))
                done = json.dumps(
                    {
                        "choices": [{"delta": {}, "finish_reason": "stop"}],
                        "usage": {"prompt_tokens": 18, "completion_tokens": 12},
                    },
                    separators=(",", ":"),
                )
                self.wfile.write(f"data: {chunk}\n\n".encode("utf-8"))
                self.wfile.write(f"data: {done}\n\n".encode("utf-8"))
                self.wfile.write(b"data: [DONE]\n\n")
                self.wfile.flush()

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = self._server.server_address[1]
        self.base_url = f"http://127.0.0.1:{port}"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self.base_url

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None


def _make_sample_workspace(root: Path) -> Path:
    ws = root / "sample_repo"
    (ws / "src").mkdir(parents=True, exist_ok=True)
    (ws / "README.md").write_text(
        "# Sample Orchestrator App\n\nA personal desktop workspace manager with modular API and SQLite state.\n",
        encoding="utf-8",
    )
    (ws / "src" / "service.py").write_text(
        "def compute_total(items: list[int]) -> int:\n    return sum(items)\n",
        encoding="utf-8",
    )
    return ws


def _make_test_env(
    tmp: Path,
    ws: Path,
    transport: Any,
    *,
    project_id: str = "proj_orch",
    with_tasks: bool = True,
) -> Dict[str, Any]:
    state_root = tmp / "state"
    state_root.mkdir(parents=True, exist_ok=True)
    frozen = synthetic_system_config()
    key_path = state_root / "operator_key.bin"
    boundary = TrustedLocalOperatorBoundary(key_path=key_path)
    boundary.ensure_key_initialized()
    sessions = OwnerSessionManager(allow_testclient=True)

    rt = OrchestratorRuntime(
        state_root=state_root,
        frozen_config=frozen,
        session_manager=sessions,
        operator_boundary=boundary,
        transport_factory=lambda _entry, _store: transport,
        allow_synthetic_offline_transport=True,
    )
    db_path = state_root / f"{project_id}.db"
    entry = rt.registry.register_project(
        project_id=project_id,
        db_path=db_path,
        workspace_path=ws,
        label="Sample Project",
        read_only_workspace=True,
    )
    store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
    store.create_or_load_project(
        project_id=project_id,
        objective="Build a clean modular desktop notes app.",
        constraints=[],
        workspace_path=str(ws),
        active_luna_model="deepseek-v4.1-flash",
        active_sol_model="glm-5.4",
    )
    if with_tasks:
        store.save_planned_tasks(
            project_id,
            [
                {
                    "task_id": "T1",
                    "title": "Design storage schema",
                    "description": "Create normalized SQLite schema for notes.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/service.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T2",
                    "title": "Implement API endpoints",
                    "description": "Add CRUD endpoints for notes.",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["src/service.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ],
        )
        store.update_task_state(project_id, "T1", status="COMPLETED", verified_pass=True, human_gate_satisfied=True)

    ensure_owner_standing_project_policy(
        store=store,
        boundary=boundary,
        frozen_config=frozen,
        project_id=project_id,
        workspace_dir=ws,
        owner_actor="local_owner",
        read_only_workspace=True,
    )
    sync_grants_from_active_project_policy(
        store=store,
        boundary=boundary,
        frozen_config=frozen,
        project_id=project_id,
        workspace_dir=ws,
    )
    return {
        "rt": rt,
        "entry": entry,
        "store": store,
        "boundary": boundary,
        "frozen": frozen,
        "project_id": project_id,
    }


def _open_authenticated_client(rt: OrchestratorRuntime) -> tuple[TestClient, Dict[str, str]]:
    set_active_orchestrator_runtime(rt)
    client = TestClient(shared_app, base_url="http://127.0.0.1:8000")
    tok, _exp = rt.session_manager.issue_unlock_token()
    r_boot = client.post(
        "/api/orchestrator/auth/unlock",
        json={"unlock_token": tok},
    )
    assert r_boot.status_code == 200, r_boot.text
    csrf = r_boot.json()["csrf_token"]
    return client, {CSRF_HEADER_NAME: csrf}


class TestLunaSolIntelligentRoleOrchestration(unittest.TestCase):
    def setUp(self) -> None:
        self._prev_rt = get_active_orchestrator_runtime()
        self._prev_iso = os.environ.get("BENCHMARK_ISOLATED_TEST")
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"

    def tearDown(self) -> None:
        set_active_orchestrator_runtime(self._prev_rt)
        if self._prev_iso is None:
            os.environ.pop("BENCHMARK_ISOLATED_TEST", None)
        else:
            os.environ["BENCHMARK_ISOLATED_TEST"] = self._prev_iso

    def test_01_greetings_and_ordinary_questions_invoke_luna_only(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                reply = f"Hello! I am Luna ({kw['model'].model_id}), ready to help."
                if kw["on_text_delta"]:
                    kw["on_text_delta"](reply)
                return WorkflowTransportResponse(
                    model_id=kw["model"].model_id,
                    attempt_id=f"luna_greet_{len(transport.calls)}",
                    http_status=200,
                    completed=True,
                    response_text=reply,
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:luna_greet",
                    provider_request_id=f"req-luna-{len(transport.calls)}",
                    is_live_paid_call=True,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "Chat"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            for prompt in ("Hi", "How are you?"):
                before = len(transport.calls)
                res = client.post(
                    f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                    json={"content": prompt},
                    headers=headers,
                )
                self.assertEqual(res.status_code, 200, res.text)
                body = res.json()
                self.assertEqual(len(transport.calls), before + 1)
                call = transport.calls[-1]
                self.assertEqual(call["role"], "luna")
                self.assertEqual(call["model_id"], "deepseek-v4.1-flash")
                self.assertEqual(body["responsible_role"], "luna")
                self.assertEqual(body["routing_path"], "direct_luna")
                self.assertEqual(body["luna_model_calls"], 1)
                self.assertEqual(body["sol_model_calls"], 0)
                self.assertTrue(body["luna_model_inference_used"])
                self.assertTrue(body["paid_luna_inference_used"])
                self.assertEqual(body["reply_message"]["sender_role"], "luna")
                self.assertEqual(body["reply_message"]["model_id"], "deepseek-v4.1-flash")
                # Verify Luna conversational prompt uses natural language, NOT strict JSON!
                sys_p, _ = build_workflow_prompts(
                    role="luna",
                    turn_type="conversation",
                    task_id=None,
                    prompt_payload=call["prompt_payload"],
                )
                self.assertIn("You are Luna, the Communication & Handoff Bridge", sys_p)
                self.assertNotIn("Respond strictly with valid JSON", sys_p)

    def test_02_status_waiting_tasks_purpose_summary_and_sol_completed_invoke_luna_only(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                return WorkflowTransportResponse(
                    model_id=kw["model"].model_id,
                    attempt_id=f"luna_info_{len(transport.calls)}",
                    http_status=200,
                    completed=True,
                    response_text=f"Luna summary for: {kw['prompt_payload']['owner_message']}",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:luna_info",
                    provider_request_id=f"req-luna-info-{len(transport.calls)}",
                    is_live_paid_call=True,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "Project Info"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            luna_prompts = [
                ("What is the current project status?", True),
                ("What tasks are waiting?", True),
                ("Explain the basic purpose of this project", False),
                ("Summarize existing project information", False),
                ("Tell me what Sol has completed", True),
            ]
            for prompt, expect_lightweight in luna_prompts:
                before = len(transport.calls)
                res = client.post(
                    f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                    json={"content": prompt},
                    headers=headers,
                )
                self.assertEqual(res.status_code, 200, f"prompt={prompt!r}: {res.text}")
                body = res.json()
                self.assertEqual(len(transport.calls), before + 1, f"Expected 1 Luna call for {prompt!r}")
                call = transport.calls[-1]
                self.assertEqual(call["role"], "luna", f"Expected Luna for {prompt!r}, got {call['role']!r}")
                self.assertEqual(call["model_id"], "deepseek-v4.1-flash")
                self.assertEqual(body["responsible_role"], "luna")
                self.assertEqual(body["routing_path"], "direct_luna")
                self.assertEqual(body["sol_model_calls"], 0)
                self.assertEqual(body["luna_model_calls"], 1)
                ws_data = call["prompt_payload"].get("untrusted_workspace_data") or {}
                files = ws_data.get("files") or []
                if not expect_lightweight:
                    self.assertTrue(
                        any(f.get("path") == "README.md" for f in files),
                        f"Expected README.md context for overview/summary prompt {prompt!r}",
                    )

    def test_03_complex_engineering_requests_invoke_sol_directly_without_redundant_luna_call(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                return WorkflowTransportResponse(
                    model_id=kw["model"].model_id,
                    attempt_id=f"sol_eng_{len(transport.calls)}",
                    http_status=200,
                    completed=True,
                    response_text=f"Sol principal engineering analysis for: {kw['prompt_payload']['owner_message']}",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:sol_eng",
                    provider_request_id=f"req-sol-{len(transport.calls)}",
                    is_live_paid_call=True,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "Engineering"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            sol_prompts = [
                "Analyze the architecture deeply",
                "Investigate a complex backend bug",
                "Design a reliable implementation plan",
                "Implement and verify a complex feature",
            ]
            for prompt in sol_prompts:
                before = len(transport.calls)
                res = client.post(
                    f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                    json={"content": prompt},
                    headers=headers,
                )
                self.assertEqual(res.status_code, 200, f"prompt={prompt!r}: {res.text}")
                body = res.json()
                self.assertEqual(len(transport.calls), before + 1, f"Expected 1 Sol call for {prompt!r}")
                call = transport.calls[-1]
                self.assertEqual(call["role"], "sol", f"Expected Sol for {prompt!r}, got {call['role']!r}")
                self.assertEqual(call["model_id"], "glm-5.4")
                self.assertEqual(body["responsible_role"], "sol")
                self.assertEqual(body["routing_path"], "direct_sol_local_handoff")
                self.assertEqual(body["bridge_mode"], "DETERMINISTIC_LOCAL_HANDOFF")
                self.assertFalse(body["luna_model_inference_used"])
                self.assertFalse(body["paid_luna_inference_used"])
                self.assertEqual(body["luna_model_calls"], 0)
                self.assertEqual(body["sol_model_calls"], 1)
                self.assertEqual(body["reply_message"]["sender_role"], "sol")
                self.assertEqual(body["reply_message"]["model_id"], "glm-5.4")

    def test_04_luna_intelligent_escalation_to_sol_preserves_conclusions_and_evidence(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []
            exact_sol_conclusion = (
                "Root cause analysis:\n1. SQLite write lock contention occurs in save_task_plan.\n"
                "2. Keep BEGIN IMMEDIATE transactions under 5ms and avoid holding locks across I/O."
            )

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                if kw["role"] == "luna":
                    # Stream escalation directive across multiple chunks -> MUST NOT leak to chat!
                    chunks = [
                        "[[ESCALATE_TO_SOL:",
                        " Investigate slow save behavior and SQLite locking.]]",
                    ]
                    for ch in chunks:
                        if kw["on_text_delta"]:
                            kw["on_text_delta"](ch)
                    return WorkflowTransportResponse(
                        model_id=kw["model"].model_id,
                        attempt_id="luna_esc_1",
                        http_status=200,
                        completed=True,
                        response_text="".join(chunks),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:luna_esc",
                        provider_request_id="req-luna-esc-001",
                        is_live_paid_call=True,
                        live_grant_id=conv_g["grant_id"] if conv_g else None,
                    )
                if kw["role"] == "sol":
                    self.assertIn("SQLite locking", kw["prompt_payload"].get("luna_handoff_brief", ""))
                    if kw["on_text_delta"]:
                        kw["on_text_delta"](exact_sol_conclusion)
                    return WorkflowTransportResponse(
                        model_id=kw["model"].model_id,
                        attempt_id="sol_after_esc_1",
                        http_status=200,
                        completed=True,
                        response_text=exact_sol_conclusion,
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:sol_after_esc",
                        provider_request_id="req-sol-esc-002",
                        is_live_paid_call=True,
                        live_grant_id=conv_g["grant_id"] if conv_g else None,
                    )
                raise AssertionError(f"Unexpected role {kw['role']!r}")

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "Escalation"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            res = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "Saving feels sluggish lately — is that normal or should we dig deeper?"},
                headers=headers,
            )
            self.assertEqual(res.status_code, 200, res.text)
            body = res.json()

            # Exactly 2 calls: Luna evaluated & escalated, Sol answered directly (NO 3rd Luna rewrite call!)
            self.assertEqual(len(transport.calls), 2)
            self.assertEqual(transport.calls[0]["role"], "luna")
            self.assertEqual(transport.calls[0]["model_id"], "deepseek-v4.1-flash")
            self.assertEqual(transport.calls[1]["role"], "sol")
            self.assertEqual(transport.calls[1]["model_id"], "glm-5.4")

            self.assertEqual(body["responsible_role"], "sol")
            self.assertEqual(body["routing_path"], "luna_escalated_to_sol")
            self.assertEqual(body["bridge_mode"], "LUNA_MODEL_ESCALATION")
            self.assertTrue(body["luna_model_inference_used"])
            self.assertTrue(body["paid_luna_inference_used"])
            self.assertEqual(body["luna_model_calls"], 1)
            self.assertEqual(body["sol_model_calls"], 1)

            reply_msg = body["reply_message"]
            self.assertEqual(reply_msg["sender_role"], "sol")
            self.assertEqual(reply_msg["model_id"], "glm-5.4")
            self.assertEqual(reply_msg["content_text"], exact_sol_conclusion)
            self.assertNotIn("[[ESCALATE_TO_SOL", reply_msg["content_text"])

            he = reply_msg["metadata"]["handoff_evidence"]
            self.assertTrue(he["escalated"])
            self.assertEqual(he["luna_model_id"], "deepseek-v4.1-flash")
            self.assertEqual(he["luna_provider_request_id"], "req-luna-esc-001")
            self.assertIn("SQLite locking", he["handoff_brief"])

            # Verify zero escalation markup leaked into STREAM_DELTA events AND LUNA_ESCALATED_TO_SOL was recorded
            events = env["store"].list_orchestrator_events("proj_orch", limit=100)
            ev_types = [e["event_type"] for e in events]
            self.assertIn("LUNA_ESCALATED_TO_SOL", ev_types)
            for e in events:
                if e["event_type"] == "STREAM_DELTA":
                    self.assertNotIn("[[ESCALATE_TO_SOL", str(e["payload"].get("delta_text") or ""))

            # Verify BOTH Luna and Sol external outcomes were persisted honestly
            outcomes = env["store"].list_external_outcomes("proj_orch")
            self.assertEqual(len(outcomes), 2)
            self.assertEqual([o["role"] for o in outcomes], ["luna", "sol"])
            self.assertEqual([o["model_id"] for o in outcomes], ["deepseek-v4.1-flash", "glm-5.4"])

    def test_05_stop_generation_during_luna_evaluation_prevents_sol_handoff_and_retries(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []
            luna_started = threading.Event()
            release_luna = threading.Event()

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                if kw["role"] == "luna":
                    if "follow-up" in kw["prompt_payload"]["owner_message"].lower():
                        return WorkflowTransportResponse(
                            model_id=kw["model"].model_id,
                            attempt_id="luna_followup",
                            http_status=200,
                            completed=True,
                            response_text="Follow-up works cleanly after cancellation.",
                            response_origin="SIMULATED_OFFLINE_FIXTURE",
                            source_reference="offline:followup",
                            is_live_paid_call=True,
                            live_grant_id=conv_g["grant_id"] if conv_g else None,
                        )
                    luna_started.set()
                    cancel_ev = kw["cancel_event"]
                    # Wait until cancelled (or timeout)
                    deadline = time.monotonic() + 4.0
                    while time.monotonic() < deadline:
                        if cancel_ev is not None and cancel_ev.is_set():
                            break
                        if release_luna.is_set():
                            break
                        time.sleep(0.01)
                    # Even if Luna returns an escalation marker as it finishes, cancellation MUST block Sol handoff!
                    return WorkflowTransportResponse(
                        model_id=kw["model"].model_id,
                        attempt_id="luna_esc_cancelled",
                        http_status=200,
                        completed=True,
                        response_text="[[ESCALATE_TO_SOL: Should never reach Sol after owner Stop.]]",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:luna_cancelled",
                        is_live_paid_call=True,
                        live_grant_id=conv_g["grant_id"] if conv_g else None,
                    )
                raise AssertionError(f"Sol MUST NOT be invoked after Stop Generation! Got {kw['role']!r}")

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "Cancel Escalation"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            r_start = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "Could something be slowing down saves?", "async_stream": True},
                headers=headers,
            )
            self.assertEqual(r_start.status_code, 200, r_start.text)
            start_body = r_start.json()
            self.assertTrue(start_body["streaming_started"])
            self.assertEqual(start_body["responsible_role"], "luna")
            self.assertTrue(luna_started.wait(timeout=3.0))

            # Owner clicks Stop while Luna is still evaluating
            r_cancel = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/cancel",
                json={"stream_id": start_body["stream_id"], "generation_id": start_body["generation_id"]},
                headers=headers,
            )
            self.assertEqual(r_cancel.status_code, 200, r_cancel.text)

            # Wait briefly for background thread to settle checkpoint & message
            deadline = time.monotonic() + 3.0
            while time.monotonic() < deadline:
                ck = env["store"].get_stream_checkpoint(start_body["stream_id"])
                if ck is not None and ck["status"] != "ACTIVE":
                    time.sleep(0.05)
                    break
                time.sleep(0.02)

            # ZERO Sol calls and ZERO Luna fallback retries!
            self.assertEqual(len(transport.calls), 1)
            self.assertEqual(transport.calls[0]["role"], "luna")
            self.assertEqual(transport.calls[0]["model_id"], "deepseek-v4.1-flash")

            msg_row = env["store"].get_conversation_message(start_body["reply_message"]["message_id"])
            self.assertIsNotNone(msg_row)
            self.assertEqual(msg_row["status"], "CANCELLED_UI_ONLY")
            self.assertNotIn("[[ESCALATE_TO_SOL", msg_row["content_text"])

            # Owner can immediately send a new message without restarting!
            r_next = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "Hi, quick follow-up!"},
                headers=headers,
            )
            self.assertEqual(r_next.status_code, 200, r_next.text)
            self.assertEqual(r_next.json()["reply_message"]["status"], "COMPLETED")
            self.assertIn("Follow-up works cleanly", r_next.json()["reply_message"]["content_text"])

    def test_06_r3_luna_fallback_and_sol_unavailable_never_substitutes_luna_or_enables_gemini(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_orch", grant_category="conversation")
                mid = kw["model"].model_id
                self.assertNotEqual(mid, "gemini-4-argon", "Disabled gemini-4-argon MUST NEVER be dispatched!")
                if kw["role"] == "luna" and mid == "deepseek-v4.1-flash":
                    diag = build_transport_diagnostics(
                        error_category="PROVIDER_MODEL_UNAVAILABLE",
                        failure_origin="provider_validation",
                        summary="deepseek-v4.1-flash temporarily unavailable in catalog",
                        model_id=mid,
                        endpoint=kw["model"].endpoint,
                        http_request_attempted=True,
                        validation_request_attempted=True,
                        inference_request_dispatched=False,
                        provider_response_received=True,
                        http_status=200,
                    )
                    raise FloodgateTransportError(
                        "PREFLIGHT_MODEL_UNAVAILABLE: deepseek-v4.1-flash unavailable",
                        transport_diagnostics=diag,
                    )
                if kw["role"] == "luna" and mid == "glm-5.3-flash":
                    return WorkflowTransportResponse(
                        model_id=mid,
                        attempt_id="luna_fb_ok",
                        http_status=200,
                        completed=True,
                        response_text="Hi! Luna responded via approved fallback glm-5.3-flash.",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        source_reference="offline:luna_fb",
                        provider_request_id="req-luna-fb-53",
                        is_live_paid_call=True,
                        live_grant_id=conv_g["grant_id"] if conv_g else None,
                    )
                raise AssertionError(f"Unexpected dispatch: role={kw['role']} model={mid}")

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport)
            store_ref.append(env["store"])
            client, headers = _open_authenticated_client(env["rt"])
            cid = client.post(
                "/api/orchestrator/projects/proj_orch/conversations",
                json={"title": "R3 Tests"},
                headers=headers,
            ).json()["conversation"]["conversation_id"]

            # Part A: Luna primary catalog-blocked -> switches cleanly to glm-5.3-flash (NEVER gemini-4-argon!)
            r_hi = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "Hi"},
                headers=headers,
            )
            self.assertEqual(r_hi.status_code, 200, r_hi.text)
            body_hi = r_hi.json()
            self.assertEqual([c["model_id"] for c in transport.calls], ["deepseek-v4.1-flash", "glm-5.3-flash"])
            self.assertEqual(body_hi["reply_message"]["sender_role"], "luna")
            self.assertEqual(body_hi["reply_message"]["model_id"], "glm-5.3-flash")
            self.assertTrue(body_hi["luna_fallback_used"])

            # Verify R3 opened incident on deepseek-v4.1-flash while preserving quality_rank=1
            rs_primary = env["store"].get_model_route_state("proj_orch", "luna", "deepseek-v4.1-flash")
            self.assertIsNotNone(rs_primary)
            self.assertEqual(rs_primary["quality_rank"], 1)
            self.assertIsNotNone(rs_primary["active_incident_id"])

            # Part B: Open R3 incident on Sol primary (glm-5.4) -> Sol request MUST block honestly, NEVER substitute Luna!
            env["store"].record_model_attempt_state(
                project_id="proj_orch",
                role="sol",
                model_id="glm-5.4",
                quality_rank=1,
                availability_status="BLOCKED_CATALOG_UNAVAILABLE",
                attempt_entry={"attempt_id": "sol_blk_1", "outcome": "BLOCKED_CATALOG_UNAVAILABLE"},
                is_recoverable_failure=False,
                reset_consecutive_on_success=False,
            )
            env["store"].open_model_incident(
                project_id="proj_orch",
                role="sol",
                model_id="glm-5.4",
                availability_status="BLOCKED_CATALOG_UNAVAILABLE",
                failover_model_id=None,
                blocked_without_fallback=True,
                attempt_history=[],
                support_report={"model_id": "glm-5.4", "status": "BLOCKED_CATALOG_UNAVAILABLE"},
                preserved_task_id=None,
                preserved_checkpoint_id=None,
            )
            calls_before_sol = len(transport.calls)
            r_sol = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "Analyze the architecture deeply"},
                headers=headers,
            )
            self.assertEqual(r_sol.status_code, 200, r_sol.text)
            body_sol = r_sol.json()
            self.assertEqual(len(transport.calls), calls_before_sol)  # ZERO calls (neither Luna nor gemini!)
            self.assertEqual(body_sol["reason"], "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK")
            self.assertFalse(body_sol["luna_substituted"])
            self.assertEqual(body_sol["reply_message"]["status"], "FAILED")

            # Part C: Open R3 incident on Luna fallback (glm-5.3-flash) too -> Luna blocks honestly!
            env["store"].record_model_attempt_state(
                project_id="proj_orch",
                role="luna",
                model_id="glm-5.3-flash",
                quality_rank=2,
                availability_status="BLOCKED_CATALOG_UNAVAILABLE",
                attempt_entry={"attempt_id": "luna_fb_blk_1", "outcome": "BLOCKED_CATALOG_UNAVAILABLE"},
                is_recoverable_failure=False,
                reset_consecutive_on_success=False,
            )
            env["store"].open_model_incident(
                project_id="proj_orch",
                role="luna",
                model_id="glm-5.3-flash",
                availability_status="BLOCKED_CATALOG_UNAVAILABLE",
                failover_model_id=None,
                blocked_without_fallback=True,
                attempt_history=[],
                support_report={"model_id": "glm-5.3-flash", "status": "BLOCKED_CATALOG_UNAVAILABLE"},
                preserved_task_id=None,
                preserved_checkpoint_id=None,
            )
            calls_before_luna_block = len(transport.calls)
            r_luna_blk = client.post(
                f"/api/orchestrator/projects/proj_orch/conversations/{cid}/messages",
                json={"content": "What tasks are waiting?"},
                headers=headers,
            )
            self.assertEqual(r_luna_blk.status_code, 200, r_luna_blk.text)
            self.assertEqual(len(transport.calls), calls_before_luna_block)
            self.assertEqual(r_luna_blk.json()["reason"], "LUNA_UNAVAILABLE_NO_QUALIFIED_FALLBACK")

    def test_07_live_grant_scopes_and_real_live_transport_over_localhost_loopback(self) -> None:
        server = _LoopbackOpenAIServer()
        base_url = server.start()
        try:
            with tempfile.TemporaryDirectory() as td:
                tmp = Path(td)
                ws = _make_sample_workspace(tmp)
                frozen = synthetic_system_config()
                boundary = TrustedLocalOperatorBoundary(key_path=tmp / "op.key")
                boundary.ensure_key_initialized()
                store = ProjectStateStore(
                    tmp / "proj.sqlite",
                    enable_orchestrator_v2_schema=True,
                    enforce_private_mode=True,
                )
                store.create_or_load_project(
                    project_id="proj_live_loop",
                    objective="Local loopback transport verification",
                    constraints=[],
                    workspace_path=str(ws),
                    active_luna_model="deepseek-v4.1-flash",
                    active_sol_model="glm-5.4",
                )
                # 1. Verify least-privilege role scopes: Luna allowed for conversation, DENIED for engineering!
                verify_role_action_scope("luna", "conversation")
                verify_role_action_scope("sol", "conversation")
                for forbidden_luna_action in ("plan", "oneshot", "sol_review", "correction", "replan_after_global_rejection"):
                    with self.assertRaises(LiveAuthorizationError):
                        verify_role_action_scope("luna", forbidden_luna_action)

                # 2. Simulate legacy Sol-only conversation sub-grant, then verify sync_grants auto-upgrades to {luna, sol}!
                ensure_owner_standing_project_policy(
                    store=store,
                    boundary=boundary,
                    frozen_config=frozen,
                    project_id="proj_live_loop",
                    workspace_dir=ws,
                    owner_actor="local_owner",
                    read_only_workspace=True,
                )
                legacy_proof = boundary.issue_proof(
                    actor_id="local_owner",
                    action="grant_live_project_authorization",
                    target_id="proj_live_loop",
                )
                legacy_grant = create_signed_live_project_grant(
                    boundary=boundary,
                    frozen_config=frozen,
                    project_id="proj_live_loop",
                    workspace_dir=ws,
                    approved_actions=["conversation"],
                    approved_model_routes={"sol": default_frozen_live_routes(frozen)["sol"]},
                    plan_revision=0,
                    plan_hash=store.get_project("proj_live_loop")["plan_hash"],
                    owner_proof=legacy_proof,
                )
                store.save_live_project_authorization(legacy_grant)

                sync_res = sync_grants_from_active_project_policy(
                    store=store,
                    boundary=boundary,
                    frozen_config=frozen,
                    project_id="proj_live_loop",
                    workspace_dir=ws,
                )
                self.assertTrue(sync_res["synced"])
                upgraded = store.get_active_live_project_authorization("proj_live_loop", grant_category="conversation")
                self.assertIsNotNone(upgraded)
                self.assertEqual(set(upgraded["approved_model_routes"].keys()), {"luna", "sol"})
                luna_models = [r["model_id"] for r in upgraded["approved_model_routes"]["luna"]]
                sol_models = [r["model_id"] for r in upgraded["approved_model_routes"]["sol"]]
                self.assertEqual(luna_models, ["deepseek-v4.1-flash", "glm-5.3-flash"])
                self.assertEqual(sol_models, ["glm-5.4"])
                self.assertNotIn("gemini-4-argon", luna_models + sol_models)

                # 3. Real LiveFloodgateWorkflowTransport against 127.0.0.1 loopback (ZERO external network!)
                res_db_path = tmp / "res.sqlite"
                res_db = BenchmarkDB(str(res_db_path))
                transport = LiveFloodgateWorkflowTransport(
                    project_id="proj_live_loop",
                    workspace_dir=ws,
                    frozen_config=frozen,
                    project_store=store,
                    reservation_db_path=res_db_path,
                    reservation_db=res_db,
                    operator_boundary=boundary,
                    api_key="fg_test_loopback_only_key",
                    base_url=base_url,
                    verified_tariffs=build_frozen_reference_verified_tariffs(),
                    require_fresh_preflight=False,
                )
                resp_luna = transport.invoke(
                    role="luna",
                    model=frozen.luna.primary,
                    turn_type="conversation",
                    task_id=None,
                    attempt_index=1,
                    prompt_payload={"owner_message": "Hi", "owner_message_id": "om_1", "assistant_message_id": "am_1"},
                )
                self.assertTrue(resp_luna.completed, resp_luna.error_message)
                self.assertEqual(resp_luna.model_id, "deepseek-v4.1-flash")
                self.assertIn("Luna (deepseek-v4.1-flash)", resp_luna.response_text)

                resp_sol = transport.invoke(
                    role="sol",
                    model=frozen.sol.primary,
                    turn_type="conversation",
                    task_id=None,
                    attempt_index=1,
                    prompt_payload={
                        "owner_message": "Analyze architecture",
                        "owner_message_id": "om_1",
                        "assistant_message_id": "am_1",
                    },
                )
                self.assertTrue(resp_sol.completed, resp_sol.error_message)
                self.assertEqual(resp_sol.model_id, "glm-5.4")
                self.assertIn("Sol (glm-5.4)", resp_sol.response_text)

                self.assertEqual([r["body"]["model"] for r in server.requests_seen], ["deepseek-v4.1-flash", "glm-5.4"])
        finally:
            server.stop()

    def test_08_real_uvicorn_http_edit_resubmit_and_regenerate_across_luna_and_sol(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ws = _make_sample_workspace(tmp)
            store_ref: List[ProjectStateStore] = []

            def _handler(**kw: Any) -> WorkflowTransportResponse:
                conv_g = store_ref[0].get_active_live_project_authorization("proj_http_roles", grant_category="conversation")
                return WorkflowTransportResponse(
                    model_id=kw["model"].model_id,
                    attempt_id=f"http_{kw['role']}_{len(transport.calls)}",
                    http_status=200,
                    completed=True,
                    response_text=f"{kw['role'].upper()}({kw['model'].model_id}) answered: {kw['prompt_payload']['owner_message']}",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="offline:http_roles",
                    provider_request_id=f"req-http-{len(transport.calls)}",
                    is_live_paid_call=True,
                    live_grant_id=conv_g["grant_id"] if conv_g else None,
                )

            transport = _RecordingRoleTransport(_handler)
            env = _make_test_env(tmp, ws, transport, project_id="proj_http_roles")
            store_ref.append(env["store"])
            set_active_orchestrator_runtime(env["rt"])

            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
            sock.close()

            cfg = uvicorn.Config(shared_app, host="127.0.0.1", port=port, log_level="error")
            srv = uvicorn.Server(cfg)
            th = threading.Thread(target=srv.run, daemon=True)
            th.start()
            base = f"http://127.0.0.1:{port}"
            try:
                deadline = time.monotonic() + 5.0
                while time.monotonic() < deadline:
                    try:
                        r_id = requests.get(f"{base}/api/orchestrator/server-identity", timeout=0.5)
                        if r_id.status_code == 200:
                            break
                    except Exception:
                        time.sleep(0.05)

                sess = requests.Session()
                hdrs = {"Origin": base}
                tok, _exp = env["rt"].session_manager.issue_unlock_token()
                r_boot = sess.post(
                    f"{base}/api/orchestrator/auth/unlock",
                    json={"unlock_token": tok},
                    headers=hdrs,
                    timeout=5.0,
                )
                self.assertEqual(r_boot.status_code, 200, r_boot.text)
                hdrs[CSRF_HEADER_NAME] = r_boot.json()["csrf_token"]

                cid = sess.post(
                    f"{base}/api/orchestrator/projects/proj_http_roles/conversations",
                    json={"title": "HTTP Role Switch"},
                    headers=hdrs,
                    timeout=5.0,
                ).json()["conversation"]["conversation_id"]

                # 1. Send greeting -> Luna only
                r1 = sess.post(
                    f"{base}/api/orchestrator/projects/proj_http_roles/conversations/{cid}/messages",
                    json={"content": "Hi"},
                    headers=hdrs,
                    timeout=5.0,
                )
                self.assertEqual(r1.status_code, 200, r1.text)
                b1 = r1.json()
                self.assertEqual(b1["reply_message"]["sender_role"], "luna")
                self.assertEqual(b1["reply_message"]["model_id"], "deepseek-v4.1-flash")

                # 2. Edit & Resubmit that message into an engineering request -> routes cleanly to Sol (no 405!)
                orig_owner_id = b1["owner_message"]["message_id"]
                r2 = sess.post(
                    f"{base}/api/orchestrator/projects/proj_http_roles/conversations/{cid}/messages/{orig_owner_id}/edit-resubmit",
                    json={"content": "Analyze the architecture deeply"},
                    headers=hdrs,
                    timeout=5.0,
                )
                self.assertEqual(r2.status_code, 200, r2.text)
                b2 = r2.json()
                self.assertEqual(b2["reply_message"]["sender_role"], "sol")
                self.assertEqual(b2["reply_message"]["model_id"], "glm-5.4")

                # 3. Regenerate Sol's response -> stays Sol, supersedes previous reply cleanly!
                sol_reply_id = b2["reply_message"]["message_id"]
                r3 = sess.post(
                    f"{base}/api/orchestrator/projects/proj_http_roles/conversations/{cid}/messages/{sol_reply_id}/regenerate",
                    json={},
                    headers=hdrs,
                    timeout=5.0,
                )
                self.assertEqual(r3.status_code, 200, r3.text)
                b3 = r3.json()
                self.assertEqual(b3["reply_message"]["sender_role"], "sol")
                self.assertEqual(b3["reply_message"]["model_id"], "glm-5.4")
                self.assertEqual(
                    [c["role"] for c in transport.calls],
                    ["luna", "sol", "sol"],
                )
            finally:
                srv.should_exit = True
                th.join(timeout=3.0)
                # Replies stream in background threads that record their last event after the HTTP answer; let them
                # finish before the folder goes (Windows cannot delete a database a thread still has open).
                for worker in [t for t in threading.enumerate() if t.name.startswith("conv-stream-")]:
                    worker.join(timeout=10.0)


if __name__ == "__main__":
    unittest.main()
