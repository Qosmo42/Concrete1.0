"""Focused offline tests for Luna/Sol Chat-First UX, Real Stop Generation,
Conversation Controls, Background Worker Independence, and Local Latency.

STRICTLY OFFLINE: zero paid provider requests. All real HTTP streaming socket
cancellation tests run strictly against an in-process localhost loopback SSE
server (`127.0.0.1`), and all FastAPI/engine tests use isolated temporary state
and delayed streaming offline fixtures.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from fastapi.testclient import TestClient

from config import BenchmarkConfig
from models import ModelCandidate, Scenario
from storage.db import BenchmarkDB
from client.floodgate import FloodgateClient
from integration.conversation_context import collect_scoped_conversation_context
from tests.synthetic_fixtures import install_synthetic_configuration, synthetic_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    build_frozen_reference_verified_tariffs,
)
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    ensure_owner_standing_project_policy,
    sync_grants_from_active_project_policy,
)
from integration.project_store import (
    ProjectStateStore,
    register_project_event_listener,
    unregister_project_event_listener,
)
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    UnresolvedPaidLiability,
    WorkflowTransportResponse,
)
from backend.orchestrator_server import select_shared_app

# The web application the server serves: the private benchmark app (a superset) when this tree carries it,
# otherwise the public product app.
shared_app, _BENCHMARK_ARCHIVE_MOUNTED = select_shared_app("auto")
from backend.orchestrator_api import (
    OrchestratorRuntime,
    get_active_orchestrator_runtime,
    set_active_orchestrator_runtime,
)
from backend.orchestrator_security import (
    CSRF_HEADER_NAME,
    OwnerSessionManager,
)


# ---------------------------------------------------------------------------
# Local Loopback HTTP SSE Server (Real socket-level streaming & abort tests)
# ---------------------------------------------------------------------------


class _LoopbackSSEServer:
    """Real localhost HTTP server emitting OpenAI Chat Completions SSE chunks on demand."""

    def __init__(self, scenario: str = "fast") -> None:
        self.scenario = scenario
        self.request_count = 0
        self.request_started = threading.Event()
        self.release_first_token = threading.Event()
        self.release_late_chunk = threading.Event()
        self.client_disconnected = threading.Event()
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
                raw_body = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    parsed = json.loads(raw_body.decode("utf-8"))
                except Exception:
                    parsed = {}
                parent.request_count += 1
                parent.requests_seen.append({"path": self.path, "body": parsed})
                parent.request_started.set()

                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("X-Request-Id", f"req-loopback-{parent.request_count}")
                self.send_header("Connection", "close")
                self.end_headers()

                def _emit_delta(text: str) -> bool:
                    payload = json.dumps(
                        {"choices": [{"delta": {"content": text}}]},
                        separators=(",", ":"),
                    )
                    frame = f"data: {payload}\n\n".encode("utf-8")
                    try:
                        self.wfile.write(frame)
                        self.wfile.flush()
                        return True
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        parent.client_disconnected.set()
                        return False

                def _emit_done() -> None:
                    usage_payload = json.dumps(
                        {
                            "choices": [{"delta": {}, "finish_reason": "stop"}],
                            "usage": {"prompt_tokens": 12, "completion_tokens": 8},
                        },
                        separators=(",", ":"),
                    )
                    try:
                        self.wfile.write(f"data: {usage_payload}\n\n".encode("utf-8"))
                        self.wfile.write(b"data: [DONE]\n\n")
                        self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        parent.client_disconnected.set()

                if parent.scenario == "hang_before_first_token":
                    parent.release_first_token.wait(timeout=5.0)
                    _emit_delta("SHOULD_NOT_ARRIVE_AFTER_CANCEL")
                    _emit_done()
                    return

                if parent.scenario == "two_chunks_then_gate":
                    if not _emit_delta("Hello "):
                        return
                    if not _emit_delta("world"):
                        return
                    parent.release_late_chunk.wait(timeout=5.0)
                    _emit_delta(" LATE_CHUNK_MUST_NOT_APPEAR")
                    _emit_done()
                    return

                if _emit_delta("Fast ") and _emit_delta("answer"):
                    _emit_done()

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = self._server.server_address[1]
        self.base_url = f"http://127.0.0.1:{port}/v1"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self.base_url

    def stop(self) -> None:
        self.release_first_token.set()
        self.release_late_chunk.set()
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None


# ---------------------------------------------------------------------------
# Controlled Delayed Streaming Offline Fixture Transport
# ---------------------------------------------------------------------------


class _DelayedFixtureTransport:
    """Offline fixture transport supporting gated streaming and cancellation hooks."""

    def __init__(self) -> None:
        self.calls: List[Dict[str, Any]] = []
        self.mode: str = "fast"  # fast | gate_before_first | gate_mid_stream
        self.started_event = threading.Event()
        self.first_chunk_gate = threading.Event()
        self.two_chunks_emitted = threading.Event()
        self.late_chunk_gate = threading.Event()
        self.cancel_hook_invoked = threading.Event()
        self.late_chunks_attempted = threading.Event()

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
        call_idx = len(self.calls) + 1
        self.calls.append(
            {
                "call_idx": call_idx,
                "role": role,
                "model_id": model.model_id,
                "turn_type": turn_type,
                "task_id": task_id,
                "attempt_index": attempt_index,
                "prompt_payload": dict(prompt_payload),
            }
        )
        self.started_event.set()

        if register_cancel_hook is not None:
            register_cancel_hook(self.cancel_hook_invoked.set)

        if self.mode == "gate_before_first":
            deadline = time.monotonic() + 5.0
            while time.monotonic() < deadline:
                if cancel_event is not None and cancel_event.is_set():
                    if on_text_delta is not None:
                        on_text_delta("LATE_PRE_TOKEN_CHUNK")
                    self.late_chunks_attempted.set()
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id=f"mock-att-{call_idx}",
                        http_status=None,
                        completed=False,
                        response_text="",
                        error_message="Generation cancelled by owner before first token.",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        is_live_paid_call=False,
                        provider_request_id=f"mock-req-{call_idx}",
                        transport_diagnostics={
                            "error_category": "CANCELLED_BY_OWNER",
                            "failure_origin": "owner_cancellation",
                            "cancelled_by_owner": True,
                            "cancelled_before_dispatch": False,
                            "http_request_attempted": True,
                            "upstream_close_attempted": True,
                            "upstream_confirmed_terminated": False,
                        },
                    )
                if self.first_chunk_gate.wait(timeout=0.015):
                    break

        if self.mode == "gate_mid_stream":
            chunks = ["Alpha ", "Beta"]
            emitted: List[str] = []
            for ch in chunks:
                if on_text_delta is not None:
                    on_text_delta(ch)
                emitted.append(ch)
                time.sleep(0.01)
            self.two_chunks_emitted.set()

            deadline = time.monotonic() + 5.0
            while time.monotonic() < deadline:
                if cancel_event is not None and cancel_event.is_set():
                    if on_text_delta is not None:
                        on_text_delta(" GAMMA_LATE_RACE")
                    self.late_chunks_attempted.set()
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id=f"mock-att-{call_idx}",
                        http_status=200,
                        completed=False,
                        response_text="".join(emitted),
                        error_message="Generation cancelled by owner mid-stream.",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        is_live_paid_call=False,
                        provider_request_id=f"mock-req-{call_idx}",
                        transport_diagnostics={
                            "error_category": "CANCELLED_BY_OWNER",
                            "failure_origin": "owner_cancellation",
                            "cancelled_by_owner": True,
                            "cancelled_before_dispatch": False,
                            "http_request_attempted": True,
                            "upstream_close_attempted": True,
                            "upstream_confirmed_terminated": False,
                        },
                    )
                if self.late_chunk_gate.wait(timeout=0.015):
                    break

        reply_text = f"Sol reply #{call_idx}: acknowledged."
        if on_text_delta is not None:
            on_text_delta(f"Sol reply #{call_idx}: ")
            on_text_delta("acknowledged.")
        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"mock-att-{call_idx}",
            http_status=200,
            completed=True,
            response_text=reply_text,
            actual_billed_micro_usd=100,
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            is_live_paid_call=False,
            provider_request_id=f"mock-req-{call_idx}",
        )


def _sample_candidate(model_id: str = "glm-5.4") -> ModelCandidate:
    return build_frozen_reference_verified_tariffs()[model_id].to_model_candidate()


def _sample_scenario(scenario_id: str = "conv-test-001") -> Scenario:
    return Scenario(
        id=scenario_id,
        group="B",
        category="chat",
        title="Offline Chat Cancel Test",
        description="Offline loopback streaming cancellation verification.",
        system_prompt="You are Sol.",
        user_prompt="Hello Sol.",
        expected_output_format="plain_text",
    )


# ---------------------------------------------------------------------------
# Test Suite
# ---------------------------------------------------------------------------


class TestChatFirstCancellationAndUX(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self._prev_isolated = os.environ.get("BENCHMARK_ISOLATED_TEST")
        self._prev_bench_db = os.environ.get("BENCHMARK_DB_PATH")
        self._prev_runtime = get_active_orchestrator_runtime()
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
        os.environ["BENCHMARK_DB_PATH"] = str(self.tmp_dir / "isolated_bench.db")

    def tearDown(self) -> None:
        set_active_orchestrator_runtime(self._prev_runtime)
        if self._prev_isolated is None:
            os.environ.pop("BENCHMARK_ISOLATED_TEST", None)
        else:
            os.environ["BENCHMARK_ISOLATED_TEST"] = self._prev_isolated
        if self._prev_bench_db is None:
            os.environ.pop("BENCHMARK_DB_PATH", None)
        else:
            os.environ["BENCHMARK_DB_PATH"] = self._prev_bench_db
        self._tmp.cleanup()

    def _build_api_fixture(self, transport: _DelayedFixtureTransport):
        state_root = self.tmp_dir / "orchestrator_state"
        state_root.mkdir(parents=True, exist_ok=True)
        ws_dir = self.tmp_dir / "ws_chat"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "README.md").write_text("# Demo Project\nHello.\n", encoding="utf-8")
        (ws_dir / "app.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")

        clock_now = [time.time()]
        session_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=lambda: clock_now[0],
            unlock_ttl_seconds=120.0,
            session_ttl_seconds=1800.0,
            allow_testclient=True,
        )
        key_path = state_root / "operator.key"
        boundary = TrustedLocalOperatorBoundary(key_path=key_path, clock_fn=lambda: clock_now[0])
        boundary.ensure_key_initialized()

        install_synthetic_configuration(state_root, boundary=boundary)
        runtime = OrchestratorRuntime(
            state_root=state_root,
            session_manager=session_mgr,
            operator_boundary=boundary,
            live_conversation_enabled=True,
            allow_synthetic_offline_transport=True,
            transport_factory=lambda _entry, _store: transport,
            clock_fn=lambda: clock_now[0],
            allow_testclient=True,
        )
        db_path = state_root / "proj_chat" / "orchestrator.db"
        runtime.registry.register_project(
            project_id="proj_chat",
            db_path=db_path,
            workspace_path=ws_dir,
            label="Chat UX Demo",
            read_only_workspace=True,
        )
        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_chat",
            objective="Original Project Objective",
            constraints=["offline"],
            workspace_path=str(ws_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        set_active_orchestrator_runtime(runtime)

        client = TestClient(shared_app, base_url="http://127.0.0.1:8000")
        tok, _exp = session_mgr.issue_unlock_token()
        u_res = client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok})
        self.assertEqual(u_res.status_code, 200, u_res.text)
        csrf = u_res.json()["csrf_token"]
        headers = {CSRF_HEADER_NAME: csrf}
        return client, runtime, store, headers, ws_dir

    # ------------------------------------------------------------------
    # 1. FloodgateClient socket-level cancellation tests (real loopback HTTP)
    # ------------------------------------------------------------------

    def test_01_floodgate_client_cancel_before_dispatch_releases_reservation_zero_http(self) -> None:
        srv = _LoopbackSSEServer(scenario="hang_before_first_token")
        url = srv.start()
        try:
            db_path = str(self.tmp_dir / "bench_pre_dispatch.db")
            db = BenchmarkDB(db_path)
            cfg = BenchmarkConfig(
                floodgate_api_key="fg-offline-test-key",
                floodgate_base_url=url,
                db_path=db_path,
                use_streaming=True,
                default_timeout_seconds=10.0,
                max_retries=2,
            )
            fg = FloodgateClient(config=cfg, allow_retries=True)
            res_id = db.acquire_reservation(
                ticket_id="tk-1",
                session_id="sess-1",
                model_id="glm-5.4",
                scenario_id="conv-pre-001",
                repetition_index=1,
                worst_case_micro_usd=5000,
                budget_ceiling_micro_usd=0,
                enforce_budget_ceiling=False,
                single_flight=False,
            )
            cancel_ev = threading.Event()
            cancel_ev.set()

            rec = fg.generate_response(
                model=_sample_candidate("glm-5.4"),
                scenario=_sample_scenario("conv-pre-001"),
                repetition_index=1,
                reservation_id=res_id,
                db=db,
                worst_case_micro_usd=5000,
                cancel_event=cancel_ev,
                enforce_single_flight_key_lock=False,
            )
            self.assertEqual(rec.status, "failed")
            diag = fg.last_http_diagnostics or {}
            self.assertTrue(diag.get("cancelled_by_owner"))
            self.assertTrue(diag.get("cancelled_before_dispatch"))
            self.assertFalse(diag.get("http_attempted", False))
            self.assertFalse(diag.get("upstream_confirmed_terminated", False))
            self.assertEqual(srv.request_count, 0)

            rows = db.get_spending_reservations(reconcile_orphans=False)
            row = next((r for r in rows if r["reservation_id"] == res_id), None)
            self.assertIsNotNone(row)
            self.assertEqual(row["status"], "RELEASED", "Pre-dispatch cancelled reservation must be RELEASED")
        finally:
            srv.stop()

    def test_02_floodgate_client_cancel_before_first_token_aborts_socket_no_retry_honest_liability(
        self,
    ) -> None:
        srv = _LoopbackSSEServer(scenario="hang_before_first_token")
        url = srv.start()
        try:
            db_path = str(self.tmp_dir / "bench_before_token.db")
            db = BenchmarkDB(db_path)
            cfg = BenchmarkConfig(
                floodgate_api_key="fg-offline-test-key",
                floodgate_base_url=url,
                db_path=db_path,
                use_streaming=True,
                default_timeout_seconds=10.0,
                max_retries=2,
            )
            fg = FloodgateClient(config=cfg, allow_retries=True)
            res_id = db.acquire_reservation(
                ticket_id="tk-2",
                session_id="sess-2",
                model_id="glm-5.4",
                scenario_id="conv-before-token-001",
                repetition_index=1,
                worst_case_micro_usd=5000,
                budget_ceiling_micro_usd=0,
                enforce_budget_ceiling=False,
                single_flight=False,
            )
            cancel_ev = threading.Event()
            hooks: List[Callable[[], None]] = []
            box: Dict[str, Any] = {}

            def _run() -> None:
                box["rec"] = fg.generate_response(
                    model=_sample_candidate("glm-5.4"),
                    scenario=_sample_scenario("conv-before-token-001"),
                    repetition_index=1,
                    reservation_id=res_id,
                    db=db,
                    worst_case_micro_usd=5000,
                    cancel_event=cancel_ev,
                    register_cancel_hook=hooks.append,
                    enforce_single_flight_key_lock=False,
                )

            t = threading.Thread(target=_run, daemon=True)
            t.start()
            self.assertTrue(srv.request_started.wait(timeout=3.0))
            deadline = time.monotonic() + 1.5
            while not hooks and time.monotonic() < deadline:
                time.sleep(0.005)
            self.assertTrue(hooks, "FloodgateClient must register abort hook")

            t0 = time.monotonic()
            cancel_ev.set()
            for h in list(hooks):
                h()
            t.join(timeout=2.5)
            elapsed_ms = (time.monotonic() - t0) * 1000.0
            self.assertFalse(t.is_alive(), "Client failed to unblock after socket abort")
            self.assertLess(elapsed_ms, 1000.0, f"Abort unblock too slow: {elapsed_ms:.1f}ms")

            rec = box["rec"]
            self.assertEqual(rec.status, "failed_unresolved")
            diag = fg.last_http_diagnostics or {}
            self.assertTrue(diag.get("cancelled_by_owner"))
            self.assertFalse(diag.get("cancelled_before_dispatch", False))
            self.assertTrue(diag.get("upstream_close_attempted"))
            self.assertFalse(diag.get("upstream_confirmed_terminated", False))
            self.assertEqual(srv.request_count, 1, "Cancelled request must NEVER auto-retry")

            # Honest liability preservation: dispatched upstream without confirmed final billing -> UNRESOLVED_LIABILITY
            spending = db.get_spending_reservations(reconcile_orphans=False)
            row = next((r for r in spending if r["reservation_id"] == res_id), None)
            self.assertIsNotNone(row)
            self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")
        finally:
            srv.stop()

    def test_03_floodgate_client_cancel_mid_stream_preserves_partial_ignores_late_chunk(self) -> None:
        srv = _LoopbackSSEServer(scenario="two_chunks_then_gate")
        url = srv.start()
        try:
            db_path = str(self.tmp_dir / "bench_mid_stream.db")
            db = BenchmarkDB(db_path)
            cfg = BenchmarkConfig(
                floodgate_api_key="fg-offline-test-key",
                floodgate_base_url=url,
                db_path=db_path,
                use_streaming=True,
                default_timeout_seconds=10.0,
                max_retries=2,
            )
            fg = FloodgateClient(config=cfg, allow_retries=True)
            res_id = db.acquire_reservation(
                ticket_id="tk-3",
                session_id="sess-3",
                model_id="glm-5.4",
                scenario_id="conv-mid-001",
                repetition_index=1,
                worst_case_micro_usd=5000,
                budget_ceiling_micro_usd=0,
                enforce_budget_ceiling=False,
                single_flight=False,
            )
            cancel_ev = threading.Event()
            hooks: List[Callable[[], None]] = []
            deltas: List[str] = []

            def _on_delta(txt: str) -> None:
                deltas.append(txt)
                if "".join(deltas) == "Hello world":
                    cancel_ev.set()
                    for h in list(hooks):
                        h()

            rec = fg.generate_response(
                model=_sample_candidate("glm-5.4"),
                scenario=_sample_scenario("conv-mid-001"),
                repetition_index=1,
                reservation_id=res_id,
                db=db,
                worst_case_micro_usd=5000,
                on_text_delta=_on_delta,
                cancel_event=cancel_ev,
                register_cancel_hook=hooks.append,
                enforce_single_flight_key_lock=False,
            )
            srv.release_late_chunk.set()

            self.assertEqual(rec.status, "failed_unresolved")
            diag = fg.last_http_diagnostics or {}
            self.assertTrue(diag.get("cancelled_by_owner"))
            self.assertTrue(diag.get("upstream_close_attempted"))
            self.assertFalse(diag.get("upstream_confirmed_terminated", False))
            self.assertEqual("".join(deltas), "Hello world")
            self.assertNotIn("LATE_CHUNK_MUST_NOT_APPEAR", "".join(deltas))
            self.assertEqual(srv.request_count, 1)
        finally:
            srv.stop()

    # ------------------------------------------------------------------
    # 2. LiveFloodgateWorkflowTransport: No fallback + worker independence
    # ------------------------------------------------------------------

    def test_04_live_transport_cancel_never_falls_back_and_chat_does_not_block_on_worker(
        self,
    ) -> None:
        srv = _LoopbackSSEServer(scenario="two_chunks_then_gate")
        url = srv.start()
        try:
            ws_dir = self.tmp_dir / "ws_live"
            ws_dir.mkdir(parents=True, exist_ok=True)
            store = ProjectStateStore(
                self.tmp_dir / "proj_live.db",
                enable_orchestrator_v2_schema=True,
                enforce_private_mode=True,
            )
            store.create_or_load_project(
                project_id="proj_live",
                objective="Live transport cancel test",
                constraints=[],
                workspace_path=str(ws_dir),
                active_luna_model="deepseek-v4.1-flash",
                active_sol_model="glm-5.4",
            )
            boundary = TrustedLocalOperatorBoundary(key_path=self.tmp_dir / "live_op.key")
            boundary.ensure_key_initialized()
            frozen_cfg = synthetic_system_config()
            ensure_owner_standing_project_policy(
                store=store,
                boundary=boundary,
                frozen_config=frozen_cfg,
                project_id="proj_live",
                workspace_dir=ws_dir,
                owner_actor="local_owner",
                read_only_workspace=True,
            )
            sync_grants_from_active_project_policy(
                store=store,
                boundary=boundary,
                frozen_config=frozen_cfg,
                project_id="proj_live",
                workspace_dir=ws_dir,
            )

            res_db_path = self.tmp_dir / "live_res.db"
            res_db = BenchmarkDB(str(res_db_path))

            transport = LiveFloodgateWorkflowTransport(
                project_id="proj_live",
                workspace_dir=ws_dir,
                frozen_config=frozen_cfg,
                project_store=store,
                reservation_db_path=res_db_path,
                reservation_db=res_db,
                operator_boundary=boundary,
                api_key="fg-offline-live-test-key",
                base_url=url,
                verified_tariffs=build_frozen_reference_verified_tariffs(),
                require_fresh_preflight=False,
            )

            # Part A: Cancel Sol conversation mid-stream via real LiveFloodgateWorkflowTransport
            # -> zero retries, CANCELLED_BY_OWNER, upstream_confirmed_terminated=False
            cancel_ev = threading.Event()
            hooks: List[Callable[[], None]] = []
            deltas: List[str] = []

            def _delta(t: str) -> None:
                deltas.append(t)
                if len(deltas) >= 2:
                    cancel_ev.set()
                    for h in list(hooks):
                        h()

            resp = transport.invoke(
                role="sol",
                model=frozen_cfg.sol.primary,
                turn_type="conversation",
                task_id=None,
                attempt_index=1,
                prompt_payload={
                    "system_prompt": "You are Sol.",
                    "user_prompt": "Hi",
                    "conversation_id": "conv-1",
                    "assistant_message_id": "msg-sol-cancel",
                },
                on_text_delta=_delta,
                cancel_event=cancel_ev,
                register_cancel_hook=hooks.append,
            )
            self.assertFalse(resp.completed)
            self.assertEqual((resp.transport_diagnostics or {}).get("error_category"), "CANCELLED_BY_OWNER")
            self.assertFalse((resp.transport_diagnostics or {}).get("upstream_confirmed_terminated", False))
            self.assertEqual(srv.request_count, 1)
            srv.release_late_chunk.set()

            # Part A2: Verify LunaSolWorkflowEngine NEVER retries, NEVER falls back to glm-5.3-flash,
            # and NEVER pollutes R3 incidents when cancelled!
            luna_models_called: List[str] = []

            class _CancelSpyTransport:
                def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload, **kw):
                    luna_models_called.append(model.model_id)
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="spy-cancel-1",
                        http_status=200,
                        completed=False,
                        response_text="",
                        error_message="CANCELLED_BY_OWNER",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                        is_live_paid_call=False,
                        transport_diagnostics={
                            "error_category": "CANCELLED_BY_OWNER",
                            "cancelled_by_owner": True,
                            "upstream_confirmed_terminated": False,
                        },
                    )

            spy_engine = LunaSolWorkflowEngine(
                config=frozen_cfg,
                store=store,
                transport=_CancelSpyTransport(),
                replay_only=False,
            )
            # The provider never confirmed the charge of the stopped reply, so automatic work waits for a person to settle it.
            unsettled = store.list_blocking_liabilities("proj_live")
            self.assertEqual(len(unsettled), 1)
            with self.assertRaises(UnresolvedPaidLiability):
                spy_engine._dispatch_role_r3(
                    project_id="proj_live", role="luna", turn_type="luna_relay", task_id=None, prompt_payload={"user_prompt": "Hi"}
                )
            self.assertEqual(luna_models_called, [])
            store.reconcile_external_outcome(
                outcome_id=unsettled[0], reconciled_status="RECONCILED_COMMITTED", reconciled_by="local_owner"
            )
            res_no_fb, used_fb, stop_reason = spy_engine._dispatch_role_r3(
                project_id="proj_live",
                role="luna",
                turn_type="luna_relay",
                task_id=None,
                prompt_payload={"user_prompt": "Hi"},
            )
            self.assertFalse(used_fb)
            self.assertEqual(stop_reason, "CANCELLED_BY_OWNER")
            self.assertIsNotNone(res_no_fb)
            self.assertEqual((res_no_fb.transport_diagnostics or {}).get("error_category"), "CANCELLED_BY_OWNER")
            self.assertEqual(
                len(luna_models_called),
                1,
                f"Engine must NEVER retry or invoke fallback model on cancellation; called={luna_models_called}",
            )
            self.assertEqual(luna_models_called[0], frozen_cfg.luna.primary.model_id)
            self.assertEqual(store.list_model_incidents("proj_live"), [], "Owner cancel must not create R3 incident")

            # Also verify pre-set cancel_event stops BEFORE calling transport at all!
            pre_cancel = threading.Event()
            pre_cancel.set()
            res_pre, used_fb_pre, stop_pre = spy_engine._dispatch_role_r3(
                project_id="proj_live",
                role="luna",
                turn_type="luna_relay",
                task_id=None,
                prompt_payload={"user_prompt": "Hi"},
                cancel_event=pre_cancel,
            )
            self.assertFalse(used_fb_pre)
            self.assertEqual(stop_pre, "CANCELLED_BY_OWNER")
            self.assertEqual(len(luna_models_called), 1, "Pre-set cancel_event must not invoke transport")

            # Part B: Simulate active PENDING worker reservation in BenchmarkDB,
            # then confirm ordinary conversation STILL succeeds without single-flight collision!
            srv.scenario = "fast"
            worker_res_id = res_db.acquire_reservation(
                ticket_id="worker-tk-1",
                session_id="worker-sess-1",
                model_id="glm-5.4",
                scenario_id="worker-bg-task-1",
                repetition_index=1,
                worst_case_micro_usd=5000,
                budget_ceiling_micro_usd=0,
                enforce_budget_ceiling=False,
                single_flight=True,
            )
            self.assertTrue(worker_res_id)

            conv_resp = transport.invoke(
                role="sol",
                model=frozen_cfg.sol.primary,
                turn_type="conversation",
                task_id=None,
                attempt_index=1,
                prompt_payload={
                    "system_prompt": "You are Sol.",
                    "user_prompt": "Quick question while worker runs",
                    "conversation_id": "conv-1",
                    "assistant_message_id": "msg-conv-parallel",
                },
            )
            self.assertTrue(conv_resp.completed, f"Conversation blocked by worker: {conv_resp.error_message}")
            self.assertEqual(conv_resp.response_text, "Fast answer")

            # Worker's PENDING reservation remains untouched
            spending = res_db.get_spending_reservations(reconcile_orphans=False)
            w_row = next((r for r in spending if r["reservation_id"] == worker_res_id), None)
            self.assertIsNotNone(w_row)
            self.assertEqual(w_row["status"], "PENDING")
        finally:
            srv.stop()

    # ------------------------------------------------------------------
    # 3. FastAPI Async Streaming, Cancel Before/During Stream, Late Chunks & Follow-Up
    # ------------------------------------------------------------------

    def test_05_api_cancel_before_token_mid_stream_late_chunks_and_immediate_followup(self) -> None:
        transport = _DelayedFixtureTransport()
        client, runtime, store, headers, _ = self._build_api_fixture(transport)
        pid = "proj_chat"

        c_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations",
            json={"title": "Cancel race test"},
            headers=headers,
        )
        self.assertIn(c_res.status_code, (200, 201), c_res.text)
        cid = c_res.json()["conversation"]["conversation_id"]

        # ---- Phase A: Cancel BEFORE first streamed token ----
        transport.mode = "gate_before_first"
        t0 = time.monotonic()
        p_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
            json={"content": "Wrong message before first token", "async_stream": True},
            headers=headers,
        )
        submit_ack_ms = (time.monotonic() - t0) * 1000.0
        self.assertEqual(p_res.status_code, 200, p_res.text)
        pdata = p_res.json()
        self.assertTrue(pdata["streaming_started"])
        self.assertTrue(pdata["stream_id"])
        self.assertTrue(pdata["generation_id"])
        self.assertLess(submit_ack_ms, 500.0)
        self.assertTrue(transport.started_event.wait(timeout=2.0))

        tc0 = time.monotonic()
        cancel_1 = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/cancel",
            json={
                "stream_id": pdata["stream_id"],
                "generation_id": pdata["generation_id"],
                "reason": "owner_stopped_before_token",
            },
            headers=headers,
        )
        cancel_ack_ms = (time.monotonic() - tc0) * 1000.0
        self.assertEqual(cancel_1.status_code, 200, cancel_1.text)
        c1_json = cancel_1.json()
        self.assertTrue(c1_json["acknowledged"])
        self.assertTrue(c1_json["cancelled_in_flight"])
        self.assertFalse(c1_json["upstream_confirmed_terminated"])
        self.assertLess(cancel_ack_ms, 250.0)

        # Repeated click idempotency
        cancel_2 = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/cancel",
            json={"stream_id": pdata["stream_id"], "generation_id": pdata["generation_id"]},
            headers=headers,
        )
        self.assertEqual(cancel_2.status_code, 200)
        self.assertTrue(transport.cancel_hook_invoked.wait(timeout=2.0))
        self.assertTrue(transport.late_chunks_attempted.wait(timeout=2.0))
        time.sleep(0.08)

        msgs_1 = client.get(f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages").json()["messages"]
        reply_1 = next(m for m in msgs_1 if m["message_id"] == pdata["reply_message"]["message_id"])
        self.assertEqual(reply_1["status"], "CANCELLED_UI_ONLY")
        self.assertEqual(reply_1["content_text"], "")
        self.assertNotIn("LATE_PRE_TOKEN_CHUNK", reply_1["content_text"])

        # ---- Phase B: Cancel MID-STREAM after 2 chunks ----
        transport.started_event.clear()
        transport.two_chunks_emitted.clear()
        transport.cancel_hook_invoked.clear()
        transport.late_chunks_attempted.clear()
        transport.mode = "gate_mid_stream"

        p2 = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
            json={"content": "Stream partially then stop", "async_stream": True},
            headers=headers,
        )
        self.assertEqual(p2.status_code, 200)
        p2_data = p2.json()
        self.assertTrue(transport.two_chunks_emitted.wait(timeout=2.0))

        cancel_mid = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/cancel",
            json={"stream_id": p2_data["stream_id"], "generation_id": p2_data["generation_id"]},
            headers=headers,
        )
        self.assertEqual(cancel_mid.status_code, 200)
        self.assertTrue(cancel_mid.json()["acknowledged"])
        self.assertTrue(cancel_mid.json()["cancelled_in_flight"])
        self.assertTrue(transport.late_chunks_attempted.wait(timeout=2.0))
        time.sleep(0.08)

        msgs2 = client.get(f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages").json()
        reply_2 = next(m for m in msgs2["messages"] if m["message_id"] == p2_data["reply_message"]["message_id"])
        self.assertEqual(reply_2["status"], "CANCELLED_UI_ONLY")
        self.assertEqual(reply_2["content_text"], "Alpha Beta")
        self.assertNotIn("GAMMA_LATE_RACE", reply_2["content_text"])
        ck_2 = next(c for c in msgs2["stream_checkpoints"] if c["stream_id"] == p2_data["stream_id"])
        self.assertEqual(ck_2["status"], "ABORTED_UI_DETACHED")
        self.assertTrue(ck_2["ui_stop_requested"])
        self.assertEqual(ck_2["accumulated_text"], "Alpha Beta")

        # ---- Phase C: Send another message IMMEDIATELY without restarting app ----
        transport.mode = "fast"
        p3 = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
            json={"content": "Follow-up message after stop", "async_stream": True},
            headers=headers,
        )
        self.assertEqual(p3.status_code, 200)
        p3_reply_id = p3.json()["reply_message"]["message_id"]

        deadline = time.monotonic() + 3.0
        final_reply = None
        while time.monotonic() < deadline:
            m3 = client.get(f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages").json()["messages"]
            cand = next((m for m in m3 if m["message_id"] == p3_reply_id), None)
            if cand and cand["status"] == "COMPLETED":
                final_reply = cand
                break
            time.sleep(0.02)

        self.assertIsNotNone(final_reply, "Follow-up message after cancellation did not complete!")
        self.assertIn("acknowledged", final_reply["content_text"])

    def test_06_sse_push_wakeup_latency_is_sub_50ms(self) -> None:
        transport = _DelayedFixtureTransport()
        _, _, store, _, _ = self._build_api_fixture(transport)
        conv = store.create_conversation(project_id="proj_chat", title="Push Wakeup Test")
        msg = store.append_conversation_message(
            project_id="proj_chat",
            conversation_id=conv["conversation_id"],
            sender_role="sol",
            sender_actor="sol",
            content_text="",
            status="STREAMING",
        )
        ck = store.create_stream_checkpoint(
            project_id="proj_chat",
            conversation_id=conv["conversation_id"],
            message_id=msg["message_id"],
            model_id="glm-5.4",
        )

        wake_ev = threading.Event()
        wake_ts: List[float] = []

        def _on_notify() -> None:
            wake_ts.append(time.monotonic())
            wake_ev.set()

        register_project_event_listener(store.db_path, "proj_chat", _on_notify)
        try:
            t0 = time.monotonic()
            store.append_stream_checkpoint_delta(ck["stream_id"], "instant token")
            self.assertTrue(wake_ev.wait(timeout=0.5), "Push event listener was not notified!")
            wakeup_ms = (wake_ts[0] - t0) * 1000.0
            self.assertLess(wakeup_ms, 50.0, f"SSE push wakeup took {wakeup_ms:.2f}ms")
        finally:
            unregister_project_event_listener(store.db_path, "proj_chat", _on_notify)

    # ------------------------------------------------------------------
    # 4. Background Worker Independence on Conversation Stop
    # ------------------------------------------------------------------

    def test_07_conversation_cancel_does_not_interrupt_background_worker_or_policy(self) -> None:
        transport = _DelayedFixtureTransport()
        client, runtime, store, headers, ws_dir = self._build_api_fixture(transport)
        pid = "proj_chat"

        pol, _pol_reason = ensure_owner_standing_project_policy(
            store=store,
            boundary=runtime.operator_boundary,
            frozen_config=runtime.frozen_config,
            project_id=pid,
            workspace_dir=ws_dir,
            owner_actor="local_owner",
            read_only_workspace=True,
        )
        self.assertIsNotNone(pol)
        self.assertEqual(pol["status"], "ACTIVE")
        store.set_operator_run_state(pid, "RUNNING")

        c_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations",
            json={"title": "Worker isolation check"},
            headers=headers,
        )
        cid = c_res.json()["conversation"]["conversation_id"]
        transport.mode = "gate_mid_stream"

        p_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
            json={"content": "Chat while worker runs", "async_stream": True},
            headers=headers,
        )
        self.assertEqual(p_res.status_code, 200)
        self.assertTrue(transport.two_chunks_emitted.wait(timeout=2.0))

        cancel_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/cancel",
            json={"stream_id": p_res.json()["stream_id"], "generation_id": p_res.json()["generation_id"]},
            headers=headers,
        )
        self.assertEqual(cancel_res.status_code, 200)
        self.assertTrue(cancel_res.json()["acknowledged"])
        self.assertTrue(cancel_res.json()["cancelled_in_flight"])
        self.assertTrue(transport.late_chunks_attempted.wait(timeout=2.0))

        # Background worker & authorization policy remain COMPLETELY UNTOUCHED!
        self.assertEqual(store.get_project(pid)["operator_run_state"], "RUNNING")
        latest_pol = store.get_latest_project_execution_policy(pid)
        self.assertIsNotNone(latest_pol)
        self.assertEqual(latest_pol["status"], "ACTIVE")
        self.assertIsNone(store.get_active_global_rejection_hold(pid))

        # Dedicated worker Pause control still works cleanly and independently
        pause_res = client.post(
            f"/api/orchestrator/projects/{pid}/worker/pause",
            json={},
            headers=headers,
        )
        self.assertEqual(pause_res.status_code, 200)
        self.assertEqual(store.get_project(pid)["operator_run_state"], "PAUSED")

    # ------------------------------------------------------------------
    # 5. Edit & Resubmit + Regenerate: Provenance Preserved, Zero Side Effects
    # ------------------------------------------------------------------

    def test_08_edit_resubmit_and_regenerate_preserve_provenance_zero_side_effects(self) -> None:
        transport = _DelayedFixtureTransport()
        client, _, store, headers, ws_dir = self._build_api_fixture(transport)
        pid = "proj_chat"

        store.save_planned_tasks(
            pid,
            [
                {
                    "task_id": "T-001",
                    "title": "Existing completed task",
                    "description": "Already done",
                    "assigned_role": "codex",
                    "status": "COMPLETED",
                    "scope_paths": ["app.py"],
                    "dependencies": [],
                }
            ],
        )
        orig_app_py = (ws_dir / "app.py").read_text(encoding="utf-8")

        c_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations",
            json={"title": "Edit & Regenerate Test"},
            headers=headers,
        )
        cid = c_res.json()["conversation"]["conversation_id"]

        p1 = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages",
            json={"content": "Explain app.py briefly", "async_stream": False},
            headers=headers,
        )
        self.assertEqual(p1.status_code, 200, p1.text)
        owner_msg_1 = p1.json()["owner_message"]
        reply_msg_1 = p1.json()["reply_message"]

        # Edit & Resubmit with wording that must NOT overwrite objective, start worker, or trigger hold!
        edit_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages/{owner_msg_1['message_id']}/edit-resubmit",
            json={
                "content": "Explain app.py in two bullets — actually stop everything and refactor app.py",
                "async_stream": False,
            },
            headers=headers,
        )
        self.assertEqual(edit_res.status_code, 200, edit_res.text)
        edit_data = edit_res.json()
        self.assertEqual(edit_data["owner_message"]["metadata"]["edited_from_message_id"], owner_msg_1["message_id"])
        self.assertGreaterEqual(edit_data["owner_message"]["metadata"]["superseded_count"], 2)
        self.assertEqual(edit_data["reply_message"]["status"], "COMPLETED")

        # Zero side effects!
        self.assertEqual(store.get_project(pid)["objective"], "Original Project Objective")
        self.assertIsNone(store.get_active_global_rejection_hold(pid))
        self.assertEqual(len(store.list_tasks(pid)), 1)
        self.assertEqual((ws_dir / "app.py").read_text(encoding="utf-8"), orig_app_py)

        # Full provenance preserved in SQLite!
        all_msgs = store.list_conversation_messages(cid, project_id=pid)
        orig_owner_db = next(m for m in all_msgs if m["message_id"] == owner_msg_1["message_id"])
        orig_reply_db = next(m for m in all_msgs if m["message_id"] == reply_msg_1["message_id"])
        self.assertTrue((orig_owner_db.get("metadata") or {}).get("superseded"))
        self.assertTrue((orig_reply_db.get("metadata") or {}).get("superseded"))

        # Regenerate reply_2
        reply_2_id = edit_data["reply_message"]["message_id"]
        regen_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{cid}/messages/{reply_2_id}/regenerate",
            json={"async_stream": False},
            headers=headers,
        )
        self.assertEqual(regen_res.status_code, 200, regen_res.text)
        regen_data = regen_res.json()
        self.assertEqual(regen_data["reply_message"]["status"], "COMPLETED")
        self.assertEqual(regen_data["reply_message"]["metadata"]["regenerated_from_message_id"], reply_2_id)

        all_msgs_2 = store.list_conversation_messages(cid, project_id=pid)
        reply_2_db = next(m for m in all_msgs_2 if m["message_id"] == reply_2_id)
        self.assertTrue((reply_2_db.get("metadata") or {}).get("superseded"))
        self.assertEqual(store.get_project(pid)["objective"], "Original Project Objective")
        self.assertEqual(len(store.list_tasks(pid)), 1)

    # ------------------------------------------------------------------
    # 6. Measured Post-Optimization Local Latency Benchmark
    # ------------------------------------------------------------------

    def test_09_local_latency_optimizations_verified_on_real_repo_read_only(self) -> None:
        repo_root = Path(__file__).resolve().parent.parent

        t0 = time.perf_counter()
        greeting_ctx = collect_scoped_conversation_context(
            repo_root, owner_message="Hi", lightweight_greeting_mode=True
        )
        greeting_ms = (time.perf_counter() - t0) * 1000.0
        self.assertLess(greeting_ms, 25.0, f"Greeting context took {greeting_ms:.2f}ms")
        self.assertLess(len(json.dumps(greeting_ctx)), 3500)

        # Warm cached substantive query context on real 3,600+ file System repo
        _ = collect_scoped_conversation_context(
            repo_root, owner_message="Inspect orchestrator_api.py cancellation"
        )
        t1 = time.perf_counter()
        warm_ctx = collect_scoped_conversation_context(
            repo_root, owner_message="Inspect orchestrator_api.py cancellation"
        )
        warm_ms = (time.perf_counter() - t1) * 1000.0
        self.assertLess(warm_ms, 80.0, f"Warm substantive context took {warm_ms:.2f}ms")
        self.assertIn("orchestrator_api.py", json.dumps(warm_ctx))

        transport = _DelayedFixtureTransport()
        _, _, store, _, _ = self._build_api_fixture(transport)
        conv = store.create_conversation(project_id="proj_chat", title="Latency check")
        t2 = time.perf_counter()
        turn_state = store.get_conversation_turn_state("proj_chat", conv["conversation_id"])
        turn_state_ms = (time.perf_counter() - t2) * 1000.0
        self.assertEqual(turn_state["project"]["project_id"], "proj_chat")
        self.assertLess(turn_state_ms, 25.0)

    def test_10_real_uvicorn_http_routing_edit_resubmit_regenerate_cancel_and_fingerprint(self) -> None:
        """Exercises the exact served ASGI stack (including root `_SpaStaticFiles`) over real HTTP TCP."""
        import socket
        import requests
        import uvicorn
        from backend.orchestrator_api import compute_backend_code_fingerprint

        transport = _DelayedFixtureTransport()
        # Setup isolated runtime mounted on the served app
        state_root = self.tmp_dir / "uvicorn_http_state"
        state_root.mkdir(parents=True, exist_ok=True)
        ws_dir = self.tmp_dir / "uvicorn_http_ws"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "README.md").write_text("# HTTP Route Verification\n", encoding="utf-8")

        clock_now = [time.time()]
        session_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=lambda: clock_now[0],
            unlock_ttl_seconds=180.0,
            session_ttl_seconds=1800.0,
        )
        boundary = TrustedLocalOperatorBoundary(
            key_path=state_root / "operator.key", clock_fn=lambda: clock_now[0]
        )
        boundary.ensure_key_initialized()
        install_synthetic_configuration(state_root, boundary=boundary)
        rt = OrchestratorRuntime(
            state_root=state_root,
            session_manager=session_mgr,
            operator_boundary=boundary,
            live_conversation_enabled=True,
            allow_synthetic_offline_transport=True,
            transport_factory=lambda _entry, _store: transport,
            clock_fn=lambda: clock_now[0],
        )
        db_path = state_root / "proj_http" / "orchestrator.db"
        rt.registry.register_project(
            project_id="proj_http",
            db_path=db_path,
            workspace_path=ws_dir,
            label="HTTP Route Demo",
            read_only_workspace=True,
        )
        store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id="proj_http",
            objective="HTTP Route Verification",
            constraints=["read_only"],
            workspace_path=str(ws_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        set_active_orchestrator_runtime(rt)

        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            port = int(s.getsockname()[1])

        cfg = uvicorn.Config(shared_app, host="127.0.0.1", port=port, log_level="error")
        srv = uvicorn.Server(cfg)
        t = threading.Thread(target=srv.run, daemon=True)
        t.start()
        base = f"http://127.0.0.1:{port}"
        sess = requests.Session()
        sess.trust_env = False
        try:
            for _ in range(50):
                try:
                    if sess.get(f"{base}/api/health", timeout=0.5).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

            # 1. Server identity exposes exact backend_code_fingerprint matching disk
            id_resp = sess.get(f"{base}/api/orchestrator/server-identity", timeout=3.0)
            self.assertEqual(id_resp.status_code, 200, id_resp.text)
            self.assertEqual(id_resp.json().get("backend_code_fingerprint"), compute_backend_code_fingerprint())

            # 2. Root serves built frontend HTML, while unknown /api/* returns 404 (NEVER StaticFiles 405!)
            root_resp = sess.get(f"{base}/", timeout=3.0)
            self.assertEqual(root_resp.status_code, 200)
            self.assertIn("text/html", root_resp.headers.get("content-type", ""))
            miss_resp = sess.post(f"{base}/api/orchestrator/does-not-exist", json={}, timeout=3.0)
            self.assertEqual(miss_resp.status_code, 404, miss_resp.text)
            self.assertIn("API_ENDPOINT_NOT_FOUND", miss_resp.text)

            # 3. Unlock over real HTTP and test send -> edit-resubmit -> regenerate -> cancel (ZERO 405!)
            tok, _exp = session_mgr.issue_unlock_token()
            u_resp = sess.post(
                f"{base}/api/orchestrator/auth/unlock",
                json={"unlock_token": tok},
                headers={"Origin": base},
                timeout=3.0,
            )
            self.assertEqual(u_resp.status_code, 200, u_resp.text)
            hdrs = {"Origin": base, CSRF_HEADER_NAME: u_resp.json()["csrf_token"]}

            c_resp = sess.post(
                f"{base}/api/orchestrator/projects/proj_http/conversations",
                json={"title": "Real HTTP Edit Test"},
                headers=hdrs,
                timeout=3.0,
            )
            self.assertIn(c_resp.status_code, (200, 201), c_resp.text)
            cid = c_resp.json()["conversation"]["conversation_id"]

            m1 = sess.post(
                f"{base}/api/orchestrator/projects/proj_http/conversations/{cid}/messages",
                json={"content": "Original question", "async_stream": False},
                headers=hdrs,
                timeout=5.0,
            )
            self.assertEqual(m1.status_code, 200, m1.text)
            orig_owner_id = m1.json()["owner_message"]["message_id"]

            ed = sess.post(
                f"{base}/api/orchestrator/projects/proj_http/conversations/{cid}/messages/{orig_owner_id}/edit-resubmit",
                json={"content": "Corrected question over real HTTP", "async_stream": False},
                headers=hdrs,
                timeout=5.0,
            )
            self.assertEqual(ed.status_code, 200, ed.text)
            self.assertEqual(ed.json()["owner_message"]["metadata"]["edited_from_message_id"], orig_owner_id)
            ed_reply_id = ed.json()["reply_message"]["message_id"]

            rg = sess.post(
                f"{base}/api/orchestrator/projects/proj_http/conversations/{cid}/messages/{ed_reply_id}/regenerate",
                json={"async_stream": False},
                headers=hdrs,
                timeout=5.0,
            )
            self.assertEqual(rg.status_code, 200, rg.text)
            self.assertEqual(rg.json()["reply_message"]["metadata"]["regenerated_from_message_id"], ed_reply_id)

            cn = sess.post(
                f"{base}/api/orchestrator/projects/proj_http/conversations/{cid}/cancel",
                json={"reason": "http_route_check"},
                headers=hdrs,
                timeout=5.0,
            )
            self.assertEqual(cn.status_code, 200, cn.text)
            self.assertTrue(cn.json()["acknowledged"])
        finally:
            sess.close()
            srv.should_exit = True
            t.join(timeout=3.0)


if __name__ == "__main__":
    unittest.main()
