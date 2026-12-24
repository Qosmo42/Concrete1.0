"""Focused offline test suite for native Floodgate endpoint routing, role profiles,
and Anthropic-compatible `/v1/messages` streaming/non-streaming transport.

Strictly offline: zero external network calls (local loopback 127.0.0.1:0 fixtures only).
Zero writes to historical benchmark databases or results artifacts.
"""

from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
from typing import Any, Callable, Dict, List, Optional
import unittest
from unittest.mock import MagicMock

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import (
    FloodgateClient,
    _build_messages_payload,
    _compute_token_estimated_cost_decimal,
    _extract_messages_output_text,
    _merge_messages_usage_raw,
    _parse_messages_usage_fields,
)
from config import (
    ANTHROPIC_MESSAGES_VERSION,
    BenchmarkConfig,
    LUNA_MAX_OUTPUT_TOKENS,
    LUNA_TARGET_DEADLINE_SECONDS,
    NATIVE_MODEL_PROTOCOL_MAP,
    SOL_MAX_OUTPUT_TOKENS,
    SOL_TARGET_DEADLINE_SECONDS,
    resolve_execution_profile,
    resolve_model_protocol,
)
from models import ModelCandidate, RunRecord
from runner.guard import (
    SafetyBoundaryViolationError,
    build_authorization_request_scope,
    calculate_request_cost_upper_bound_micro_usd,
    get_or_create_operator_secret,
    issue_execution_ticket,
    usd_to_micro_usd_ceiling,
    validate_execution_ticket,
)
from runner.quota_reconciliation import (
    QuotaSnapshot,
    QuotaSettlementResult,
    reconcile_run_with_quota_ledger,
)
from storage.db import BenchmarkDB
from tests.test_stage2_streaming_transport import FakeStreamingResponse
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


def _sse_frame(event_name: Optional[str], data_obj: Any) -> bytes:
    lines: List[str] = []
    if event_name is not None:
        lines.append(f"event: {event_name}")
    if isinstance(data_obj, str):
        lines.append(f"data: {data_obj}")
    else:
        lines.append(f"data: {json.dumps(data_obj, ensure_ascii=False)}")
    return ("\n".join(lines) + "\n\n").encode("utf-8")


def _make_verified_model(
    candidate_id: str,
    verified_model_id: Optional[str] = None,
    name: str = "Claude Opus 5.5",
    group: str = "B",
    input_rate: str = "0.136555057898186585099500",
    output_rate: str = "0.136555057898186585099500",
    cache_read_rate: str = "0.013655505789818658509950",
    cache_write_rate: str = "0.170693822372733231374375",
    minimum_usd: str = "0.002731101157963731701990",
) -> ModelCandidate:
    vid = verified_model_id or candidate_id
    return ModelCandidate(
        name=name,
        group=group,
        candidate_id=candidate_id,
        verified_model_id=vid,
        is_verified=True,
        input_rate_per_m=float(input_rate),
        output_rate_per_m=float(output_rate),
        cache_read_rate_per_m=float(cache_read_rate),
        cache_write_rate_per_m=float(cache_write_rate),
        cache_write_1h_rate_per_m=float(cache_write_rate),
        minimum_usd=float(minimum_usd),
        exact_rate_decimals={
            "input_rate_per_m": input_rate,
            "output_rate_per_m": output_rate,
            "cache_read_rate_per_m": cache_read_rate,
            "cache_write_rate_per_m": cache_write_rate,
            "cache_write_1h_rate_per_m": cache_write_rate,
            "minimum_usd": minimum_usd,
        },
        pricing_source="floodgate_catalog_verified",
        key_availability_status="VERIFIED",
        routing_group="Standard",
        catalog_version="catalog-b0bba7ee806c1995da8204db",
    )


def _start_loopback_server(
    handler_fn: Callable[[BaseHTTPRequestHandler, str, Dict[str, Any]], None],
):
    captured: List[Dict[str, Any]] = []

    class _Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            return

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0") or "0")
            raw_body = self.rfile.read(length) if length > 0 else b""
            body = json.loads(raw_body.decode("utf-8")) if raw_body else {}
            captured.append(
                {
                    "path": self.path,
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                    "body": body,
                }
            )
            handler_fn(self, self.path, body)

    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}/v1", captured


def _valid_a1_json_str() -> str:
    return json.dumps(
        {
            "request_id": "REQ-2026-001",
            "category": "billing_dispute",
            "priority": "high",
            "requires_human_escalation": True,
            "summary": "Customer billed twice for invoice INV-98412.",
            "extracted_entities": {
                "invoice_id": "INV-98412",
                "amount": "$49.99",
                "customer_tier": "enterprise",
            },
            "next_actions": ["Verify duplicate charge", "Issue refund for duplicate invoice"],
        }
    )


class TestNativeRoutingAndMessagesTransport(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.mkdtemp(prefix="native_messages_test_")
        self._touched_keys = (
            "BENCHMARK_ISOLATED_TEST",
            "BENCHMARK_LOCK_DIR",
            "BENCHMARK_OPERATOR_KEY_PATH",
        )
        self._saved_env = {k: os.environ.get(k) for k in self._touched_keys}
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
        os.environ["BENCHMARK_LOCK_DIR"] = os.path.join(self.tmpdir, "locks")
        self.op_key_path = Path(self.tmpdir) / "operator.key"
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.op_key_path)
        self.op_secret = get_or_create_operator_secret(self.op_key_path)
        self.db = BenchmarkDB(os.path.join(self.tmpdir, "test_native.db"))
        self.loader = SampleScenarios()
        self.scen_a1 = self.loader.get("scenario_a1_normal")
        self.scen_b1 = self.loader.get("scenario_b1_normal")
        self.haiku = _make_verified_model(
            candidate_id="claude-haiku-5.5",
            verified_model_id="claude-haiku-5-5",
            name="Claude Haiku 5.5",
            group="A",
            input_rate="0.027311011579637317019900",
            output_rate="0.027311011579637317019900",
            cache_read_rate="0.002731101157963731701990",
            cache_write_rate="0.034138764474546646274875",
            minimum_usd="0.000546220231592746340398",
        )
        self.opus = _make_verified_model(
            candidate_id="claude-opus-5.5",
            verified_model_id="claude-opus-5-5",
            name="Claude Opus 5.5",
            group="B",
        )
        self.deepseek = _make_verified_model(
            candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash",
            name="DeepSeek V4.1 Flash",
            group="A",
            input_rate="0.027311011579637317019900",
            output_rate="0.027311011579637317019900",
            cache_read_rate="0.027311011579637317019900",
            cache_write_rate="0.027311011579637317019900",
            minimum_usd="0.000273110115796373170199",
        )
        self.luna = _make_verified_model(
            candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna",
            name="GPT-6 Luna",
            group="A",
            input_rate="0.013655505789818658509950",
            output_rate="0.013655505789818658509950",
            cache_read_rate="0.013655505789818658509950",
            cache_write_rate="0.013655505789818658509950",
            minimum_usd="0.000273110115796373170199",
        )

    def tearDown(self):
        for k, v in self._saved_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _issue_and_reserve(
        self,
        cfg: BenchmarkConfig,
        model: ModelCandidate,
        scenario,
        budget_micro: int = 15_000,
        max_req_micro: int = 15_000,
        rep: int = 1,
    ):
        eff_max_tok, _ = resolve_execution_profile(cfg, group=model.group)
        ep, params = build_authorization_request_scope(
            cfg,
            max_output_tokens=eff_max_tok,
            model_id=model.candidate_id,
            verified_model_id=model.verified_model_id,
            group=model.group,
        )
        ticket = issue_execution_ticket(
            operator_secret=self.op_secret,
            mode="real",
            group=model.group,
            budget_micro_usd=budget_micro,
            models=[model.name],
            scenarios=[scenario.id],
            repetitions=1,
            custom_key_path=self.op_key_path,
            max_request_micro_usd=max_req_micro,
            endpoint_path=ep,
            request_params_scope=params,
        )
        session_id = f"sess-{model.candidate_id}-{scenario.id}"
        self.db.claim_execution_ticket(
            ticket,
            session_id=session_id,
            max_request_micro_usd=max_req_micro,
            endpoint_path=ep,
            request_params_scope=params,
        )
        wc = calculate_request_cost_upper_bound_micro_usd(
            model, scenario, max_output_tokens=eff_max_tok
        )
        res_id = self.db.acquire_reservation(
            ticket_id=ticket,
            session_id=session_id,
            model_id=model.candidate_id,
            scenario_id=scenario.id,
            repetition_index=rep,
            worst_case_micro_usd=wc,
            budget_ceiling_micro_usd=budget_micro,
            max_request_micro_usd=max_req_micro,
            single_flight=True,
        )
        return ticket, res_id, wc, ep, params

    # 1. Central native routing matrix & role execution profiles
    def test_01_native_routing_matrix_and_role_profiles(self):
        cfg = BenchmarkConfig(api_protocol="native", use_streaming=True, use_role_profiles=True)
        expected = {
            "gpt-6-luna": "responses",
            "gpt-6.1-sol": "responses",
            "gpt-6-astra": "responses",
            "gpt-6.1-terra": "responses",
            "claude-haiku-5.5": "messages",
            "claude-haiku-5-5": "messages",
            "claude-opus-5.5": "messages",
            "claude-opus-5-5": "messages",
            "deepseek-v4.1-flash": "chat_completions",
            "glm-5.3-flash": "chat_completions",
            "kimi-k3.1-pro": "chat_completions",
            "gemini-4-argon": "chat_completions",
        }
        for model_id, proto in expected.items():
            self.assertEqual(resolve_model_protocol(cfg, candidate_id=model_id), proto)
            self.assertEqual(NATIVE_MODEL_PROTOCOL_MAP[model_id], proto)

        with self.assertRaises(ValueError):
            resolve_model_protocol(cfg, candidate_id="unknown-model-x")

        self.assertEqual(
            resolve_execution_profile(cfg, group="A"),
            (LUNA_MAX_OUTPUT_TOKENS, LUNA_TARGET_DEADLINE_SECONDS),
        )
        self.assertEqual(
            resolve_execution_profile(cfg, group="B"),
            (SOL_MAX_OUTPUT_TOKENS, SOL_TARGET_DEADLINE_SECONDS),
        )
        legacy_cfg = BenchmarkConfig(default_timeout_seconds=120.0, use_role_profiles=False)
        self.assertEqual(resolve_execution_profile(legacy_cfg, group="B"), (4096, 120.0))

        override_cfg = BenchmarkConfig(use_role_profiles=True, max_output_tokens=8192)
        self.assertEqual(resolve_execution_profile(override_cfg, group="B"), (8192, 600.0))

    # 2. Messages request construction & loopback SSE streaming with thinking isolation & immediate stop
    def test_02_messages_payload_headers_and_loopback_sse_streaming(self):
        payload = _build_messages_payload("claude-opus-5-5", self.scen_b1, use_streaming=True, max_output_tokens=16384)
        self.assertEqual(payload["model"], "claude-opus-5-5")
        self.assertEqual(payload["max_tokens"], 16384)
        self.assertEqual(payload["system"], self.scen_b1.system_prompt)
        self.assertEqual(payload["messages"], [{"role": "user", "content": self.scen_b1.user_prompt}])
        self.assertTrue(payload["stream"])
        for forbidden in ("temperature", "thinking", "stream_options", "store", "max_output_tokens"):
            self.assertNotIn(forbidden, payload)

        # Real loopback server sends thinking block + text block + ping + message_delta + message_stop
        # and intentionally keeps the socket open AFTER message_stop to prove immediate stop without waiting for EOF.
        release_socket = threading.Event()
        expected_text = _valid_a1_json_str()
        part1 = expected_text[:45]
        part2 = expected_text[45:]

        def _handler(req_handler: BaseHTTPRequestHandler, path: str, body: Dict[str, Any]):
            req_handler.send_response(200)
            req_handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
            req_handler.send_header("Transfer-Encoding", "chunked")
            req_handler.end_headers()

            frames = [
                _sse_frame(
                    "message_start",
                    {
                        "type": "message_start",
                        "message": {
                            "id": "msg_test_01",
                            "type": "message",
                            "role": "assistant",
                            "model": "claude-haiku-5-5",
                            "content": [],
                            "stop_reason": None,
                            "usage": {
                                "input_tokens": 200,
                                "cache_read_input_tokens": 500,
                                "cache_creation_input_tokens": 100,
                                "output_tokens": 1,
                            },
                        },
                    },
                ),
                b": keepalive-comment\n\n",
                _sse_frame("ping", {"type": "ping"}),
                _sse_frame(
                    "content_block_start",
                    {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": ""}},
                ),
                _sse_frame(
                    "content_block_delta",
                    {"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "SECRET CHAIN OF THOUGHT"}},
                ),
                _sse_frame(
                    "content_block_delta",
                    {"type": "content_block_delta", "index": 0, "delta": {"type": "signature_delta", "signature": "sig_abc"}},
                ),
                _sse_frame("content_block_stop", {"type": "content_block_stop", "index": 0}),
                _sse_frame(
                    "content_block_start",
                    {"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}},
                ),
                _sse_frame(
                    "content_block_delta",
                    {"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": part1}},
                ),
                _sse_frame(
                    "content_block_delta",
                    {"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": part2}},
                ),
                _sse_frame("content_block_stop", {"type": "content_block_stop", "index": 1}),
                _sse_frame(
                    "message_delta",
                    {
                        "type": "message_delta",
                        "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                        "usage": {"output_tokens": 300},
                    },
                ),
                _sse_frame("message_stop", {"type": "message_stop"}),
            ]
            for frame in frames:
                chunk_hdr = f"{len(frame):x}\r\n".encode("ascii")
                req_handler.wfile.write(chunk_hdr + frame + b"\r\n")
                req_handler.wfile.flush()
            # Keep connection open briefly to prove client stops immediately on message_stop
            release_socket.wait(timeout=3.0)
            try:
                req_handler.wfile.write(b"0\r\n\r\n")
                req_handler.wfile.flush()
            except Exception:
                pass

        server, base_url, captured = _start_loopback_server(_handler)
        try:
            cfg = BenchmarkConfig(
                floodgate_base_url=base_url,
                floodgate_api_key="sk-test-native-messages-key",
                api_protocol="native",
                use_streaming=True,
                use_role_profiles=True,
                max_retries=0,
                stream_read_timeout_seconds=5.0,
            )
            _, res_id, wc, ep, _ = self._issue_and_reserve(cfg, self.haiku, self.scen_a1)
            self.assertEqual(ep, "/v1/messages")

            client = FloodgateClient(config=cfg, allow_retries=False)
            t0 = time.monotonic()
            rec = client.generate_response(
                model=self.haiku,
                scenario=self.scen_a1,
                repetition_index=1,
                reservation_id=res_id,
                db=self.db,
                worst_case_micro_usd=wc,
            )
            elapsed = time.monotonic() - t0
        finally:
            release_socket.set()
            server.shutdown()
            server.server_close()

        self.assertLess(elapsed, 2.0, "Client must exit immediately upon message_stop without waiting for EOF")
        self.assertEqual(len(captured), 1)
        self.assertEqual(captured[0]["path"], "/v1/messages")
        self.assertEqual(captured[0]["headers"]["authorization"], "Bearer sk-test-native-messages-key")
        self.assertEqual(captured[0]["headers"]["anthropic-version"], ANTHROPIC_MESSAGES_VERSION)
        self.assertNotIn("x-api-key", captured[0]["headers"])
        self.assertEqual(captured[0]["body"]["model"], "claude-haiku-5-5")
        self.assertEqual(captured[0]["body"]["max_tokens"], 4096)
        self.assertNotIn("temperature", captured[0]["body"])
        self.assertNotIn("thinking", captured[0]["body"])

        self.assertEqual(rec.status, "completed")
        self.assertEqual(rec.response_text, expected_text)
        self.assertNotIn("SECRET CHAIN OF THOUGHT", rec.response_text)
        # Normalized Anthropic token accounting WITHOUT double counting
        self.assertEqual(rec.metrics.input_tokens, 800)       # 200 uncached + 500 cache_read + 100 cache_write
        self.assertEqual(rec.metrics.cache_read_tokens, 500)
        self.assertEqual(rec.metrics.cache_write_tokens, 100)
        self.assertEqual(rec.metrics.output_tokens, 300)
        self.assertEqual(rec.metrics.total_tokens, 1100)
        self.assertIsNone(rec.metrics.reasoning_tokens)

    # 3. Token accounting without double-counting reasoning or cache tokens + exact Decimal minimum_usd
    def test_03_token_and_cost_accounting_no_double_counting(self):
        # Anthropic cumulative usage merge: message_start + message_delta
        norm1, state1, ok1, err1 = _merge_messages_usage_raw(
            {},
            {
                "input_tokens": 1000,
                "cache_read_input_tokens": 4000,
                "cache_creation_input_tokens": 500,
                "output_tokens": 2,
            },
        )
        self.assertTrue(ok1, err1)
        self.assertEqual(norm1["input_tokens"], 5500)

        norm2, _, ok2, err2 = _merge_messages_usage_raw(
            state1,
            {"output_tokens": 2500},
        )
        self.assertTrue(ok2, err2)
        self.assertEqual(norm2["input_tokens"], 5500)
        self.assertEqual(norm2["cache_read_tokens"], 4000)
        self.assertEqual(norm2["cache_write_tokens"], 500)
        self.assertEqual(norm2["output_tokens"], 2500)
        self.assertEqual(norm2["total_tokens"], 8000)
        self.assertIsNone(norm2["reasoning_tokens"])

        # Exact cost using distinct uncached / cache_read / cache_write / output rates
        high_usage_model = _make_verified_model(
            candidate_id="claude-opus-5.5",
            verified_model_id="claude-opus-5-5",
            input_rate="1.0",
            output_rate="5.0",
            cache_read_rate="0.1",
            cache_write_rate="1.25",
            minimum_usd="0.001",
        )
        # uncached=1000*1.0/1e6=0.001, cache_read=4000*0.1/1e6=0.0004, cache_write=500*1.25/1e6=0.000625, out=2500*5.0/1e6=0.0125
        # total = 0.014525 > minimum 0.001
        cost_dec = _compute_token_estimated_cost_decimal(
            high_usage_model,
            input_tokens=5500,
            output_tokens=2500,
            cache_read_tokens=4000,
            cache_write_tokens=500,
        )
        self.assertEqual(cost_dec, Decimal("0.014525"))

        # Small usage applies minimum_usd floor
        floor_cost = _compute_token_estimated_cost_decimal(
            high_usage_model,
            input_tokens=10,
            output_tokens=10,
            cache_read_tokens=0,
            cache_write_tokens=0,
        )
        self.assertEqual(floor_cost, Decimal("0.001"))

        # Reject cache_read + cache_write > input_tokens (fail closed)
        self.assertIsNone(
            _compute_token_estimated_cost_decimal(
                high_usage_model,
                input_tokens=100,
                output_tokens=50,
                cache_read_tokens=80,
                cache_write_tokens=30,
            )
        )

    # 4. Native routing to Chat Completions (omitting temperature when chat_temperature=None) & Responses
    def test_04_native_chat_completions_and_responses_dispatch(self):
        # Chat Completions native (DeepSeek) with chat_temperature=None omits temperature
        cfg_chat = BenchmarkConfig(
            floodgate_api_key="sk-test-native-chat",
            api_protocol="native",
            use_streaming=True,
            use_role_profiles=True,
            chat_temperature=None,
            max_retries=0,
        )
        _, res_id, wc, ep, params = self._issue_and_reserve(cfg_chat, self.deepseek, self.scen_a1)
        self.assertEqual(ep, "/v1/chat/completions")
        self.assertIsNone(params["temperature"])
        self.assertEqual(params["max_tokens"], 4096)

        mock_sess = MagicMock()
        sse_chat = FakeStreamingResponse(
            status_code=200,
            chunks=[
                b'data: {"choices":[{"index":0,"delta":{"content":"{\\"ok\\": true}"},"finish_reason":null}]}\n\n',
                b'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":120,"completion_tokens":45,"total_tokens":165}}\n\n',
                b"data: [DONE]\n\n",
            ],
        )
        mock_sess.post.return_value = sse_chat
        client = FloodgateClient(config=cfg_chat, session=mock_sess, allow_retries=False)
        rec = client.generate_response(
            model=self.deepseek,
            scenario=self.scen_a1,
            repetition_index=1,
            reservation_id=res_id,
            db=self.db,
            worst_case_micro_usd=wc,
        )
        self.assertEqual(rec.status, "completed")
        self.assertEqual(rec.response_text, '{"ok": true}')
        sent_url = mock_sess.post.call_args[0][0]
        sent_json = mock_sess.post.call_args[1]["json"]
        self.assertTrue(sent_url.endswith("/chat/completions"))
        self.assertNotIn("temperature", sent_json)
        self.assertEqual(sent_json["max_tokens"], 4096)
        self.assertEqual(sent_json["stream_options"], {"include_usage": True})
        self.assertTrue(sse_chat.closed)

        # Responses native (GPT-6 Luna)
        cfg_resp = BenchmarkConfig(
            floodgate_api_key="sk-test-native-resp",
            api_protocol="native",
            use_streaming=True,
            use_role_profiles=True,
            responses_store=False,
            responses_temperature=None,
            max_retries=0,
        )
        _, res_id2, wc2, ep2, _ = self._issue_and_reserve(cfg_resp, self.luna, self.scen_a1)
        self.assertEqual(ep2, "/v1/responses")
        mock_sess2 = MagicMock()
        sse_resp = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "output_index": 0, "content_index": 0, "delta": "hello"}),
                _sse_frame(
                    "response.completed",
                    {
                        "type": "response.completed",
                        "response": {
                            "status": "completed",
                            "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "hello"}]}],
                            "usage": {"input_tokens": 100, "output_tokens": 50, "total_tokens": 150, "output_tokens_details": {"reasoning_tokens": 20}},
                        },
                    },
                ),
            ],
        )
        mock_sess2.post.return_value = sse_resp
        client2 = FloodgateClient(config=cfg_resp, session=mock_sess2, allow_retries=False)
        rec2 = client2.generate_response(
            model=self.luna,
            scenario=self.scen_a1,
            repetition_index=1,
            reservation_id=res_id2,
            db=self.db,
            worst_case_micro_usd=wc2,
        )
        self.assertEqual(rec2.status, "completed")
        self.assertEqual(rec2.response_text, "hello")
        self.assertEqual(rec2.metrics.output_tokens, 50)
        self.assertEqual(rec2.metrics.reasoning_tokens, 20)
        self.assertTrue(mock_sess2.post.call_args[0][0].endswith("/responses"))

    # 5. Completed Messages stream omitting usage -> UNRESOLVED_LIABILITY -> safe quota reconciliation
    def test_05_messages_stream_without_usage_and_safe_reconciliation(self):
        cfg = BenchmarkConfig(
            floodgate_api_key="sk-test-msg-no-usage",
            api_protocol="messages",
            use_streaming=True,
            use_role_profiles=True,
            max_retries=0,
        )
        _, res_id, wc, _, _ = self._issue_and_reserve(cfg, self.haiku, self.scen_a1)
        mock_sess = MagicMock()
        mock_sess.post.return_value = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame("message_start", {"type": "message_start", "message": {"id": "m1", "content": []}}),
                _sse_frame("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                _sse_frame("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "valid answer"}}),
                _sse_frame("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn"}}),
                _sse_frame("message_stop", {"type": "message_stop"}),
            ],
        )
        client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
        rec = client.generate_response(
            model=self.haiku,
            scenario=self.scen_a1,
            repetition_index=1,
            reservation_id=res_id,
            db=self.db,
            worst_case_micro_usd=wc,
        )
        self.db.save_run(rec)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (rec.run_id, res_id))

        self.assertEqual(rec.status, "completed")
        self.assertIsNone(rec.metrics.input_tokens)
        self.assertIsNone(rec.metrics.output_tokens)
        res_before = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
        self.assertEqual(res_before["status"], "UNRESOLVED_LIABILITY")

        pre = QuotaSnapshot(1000, 1_000_000, 1000, 999_000, False, "a" * 64)
        post = QuotaSnapshot(1004, 1_000_000, 1274, 998_726, False, "b" * 64)
        settlement = QuotaSettlementResult(
            status="SETTLED",
            pre_snapshot=pre,
            polls=(post, post),
            settled_snapshot=post,
            observed_inflight_hold_release=False,
            peak_used_delta=274,
            settled_used_delta=274,
            settled_avail_delta=274,
            notes="settled",
        )
        reconcile = reconcile_run_with_quota_ledger(self.db, rec, res_id, settlement)
        self.assertTrue(reconcile["reconciled"])
        self.assertEqual(reconcile["confirmed_micro_usd"], 548)
        res_after = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
        self.assertEqual(res_after["status"], "COMMITTED")
        self.assertEqual(res_after["actual_billed_micro_usd"], 548)

    # 6. Incomplete Messages responses (max_tokens, missing message_stop, SSE error, non-SSE, HTTP 400/500)
    def test_06_messages_incomplete_and_error_handling_fail_closed(self):
        cfg = BenchmarkConfig(
            floodgate_api_key="sk-test-msg-fail",
            api_protocol="messages",
            use_streaming=True,
            use_role_profiles=True,
            max_retries=0,
        )

        # Case A: stop_reason == "max_tokens" (truncated) -> fail closed as failed_unresolved + UNRESOLVED_LIABILITY
        _, res_a, wc_a, _, _ = self._issue_and_reserve(cfg, self.opus, self.scen_b1, rep=1)
        mock_sess_a = MagicMock()
        mock_sess_a.post.return_value = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame("message_start", {"type": "message_start", "message": {"id": "m_trunc", "usage": {"input_tokens": 900, "output_tokens": 1}}}),
                _sse_frame("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                _sse_frame("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "truncated text..."}}),
                _sse_frame("message_delta", {"type": "message_delta", "delta": {"stop_reason": "max_tokens"}, "usage": {"output_tokens": 16384}}),
                _sse_frame("message_stop", {"type": "message_stop"}),
            ],
        )
        rec_a = FloodgateClient(config=cfg, session=mock_sess_a, allow_retries=False).generate_response(
            model=self.opus, scenario=self.scen_b1, repetition_index=1, reservation_id=res_a, db=self.db, worst_case_micro_usd=wc_a
        )
        self.assertEqual(rec_a.status, "failed_unresolved")
        self.assertIsNone(rec_a.response_text)
        self.assertIn("max_tokens", rec_a.error_message)
        self.assertEqual(mock_sess_a.post.call_count, 1)
        self.assertEqual(self.db.get_spending_reservations()[0]["status"], "UNRESOLVED_LIABILITY")

        # Case B: Missing message_stop (premature EOF after partial content) -> UNRESOLVED_LIABILITY
        _, res_b, wc_b, _, _ = self._issue_and_reserve(cfg, self.opus, self.scen_b1, rep=2, budget_micro=30_000)
        mock_sess_b = MagicMock()
        mock_sess_b.post.return_value = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame("message_start", {"type": "message_start", "message": {"id": "m_eof"}}),
                _sse_frame("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                _sse_frame("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "partial"}}),
            ],
        )
        rec_b = FloodgateClient(config=cfg, session=mock_sess_b, allow_retries=False).generate_response(
            model=self.opus, scenario=self.scen_b1, repetition_index=2, reservation_id=res_b, db=self.db, worst_case_micro_usd=wc_b
        )
        self.assertEqual(rec_b.status, "failed_unresolved")
        self.assertIsNone(rec_b.response_text)
        self.assertIn("missing terminal message_stop", rec_b.error_message)

        # Case C: Mid-stream Anthropic `error` event -> UNRESOLVED_LIABILITY
        _, res_c, wc_c, _, _ = self._issue_and_reserve(cfg, self.haiku, self.scen_a1, rep=1, budget_micro=30_000)
        mock_sess_c = MagicMock()
        mock_sess_c.post.return_value = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame("message_start", {"type": "message_start", "message": {"id": "m_err"}}),
                _sse_frame("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                _sse_frame("error", {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}),
            ],
        )
        rec_c = FloodgateClient(config=cfg, session=mock_sess_c, allow_retries=False).generate_response(
            model=self.haiku, scenario=self.scen_a1, repetition_index=1, reservation_id=res_c, db=self.db, worst_case_micro_usd=wc_c
        )
        self.assertEqual(rec_c.status, "failed_unresolved")
        self.assertIn("overloaded_error", rec_c.error_message)

        # Case D: HTTP 400 non-billable client error -> RELEASED ($0), 1 POST, 0 retries
        _, res_d, wc_d, _, _ = self._issue_and_reserve(cfg, self.haiku, self.scen_a1, rep=2, budget_micro=30_000)
        mock_sess_d = MagicMock()
        resp_400 = MagicMock()
        resp_400.status_code = 400
        resp_400.headers = {"content-type": "application/json"}
        resp_400.text = '{"type":"error","error":{"type":"invalid_request_error","message":"bad param"}}'
        resp_400.json.return_value = {"type": "error", "error": {"type": "invalid_request_error", "message": "bad param"}}
        mock_sess_d.post.return_value = resp_400
        rec_d = FloodgateClient(config=cfg, session=mock_sess_d, allow_retries=False).generate_response(
            model=self.haiku, scenario=self.scen_a1, repetition_index=2, reservation_id=res_d, db=self.db, worst_case_micro_usd=wc_d
        )
        self.assertEqual(rec_d.status, "failed")
        self.assertEqual(rec_d.cost.actual_billed_cost_usd, 0.0)
        self.assertEqual(mock_sess_d.post.call_count, 1)
        res_d_row = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_d][0]
        self.assertEqual(res_d_row["status"], "RELEASED")

        # Case E: Non-streaming Messages HTTP 200 extracts text & ignores thinking
        cfg_ns = BenchmarkConfig(
            floodgate_api_key="sk-test-msg-ns",
            api_protocol="messages",
            use_streaming=False,
            use_role_profiles=True,
            max_retries=0,
        )
        _, res_e, wc_e, _, _ = self._issue_and_reserve(cfg_ns, self.haiku, self.scen_a1, rep=3, budget_micro=30_000)
        mock_sess_e = MagicMock()
        resp_ns = MagicMock()
        resp_ns.status_code = 200
        resp_ns.headers = {"content-type": "application/json"}
        resp_ns.json.return_value = {
            "id": "msg_ns_1",
            "type": "message",
            "role": "assistant",
            "content": [
                {"type": "thinking", "thinking": "hidden thought"},
                {"type": "text", "text": "clean final text"},
            ],
            "stop_reason": "end_turn",
            "usage": {"input_tokens": 150, "output_tokens": 40},
        }
        mock_sess_e.post.return_value = resp_ns
        rec_e = FloodgateClient(config=cfg_ns, session=mock_sess_e, allow_retries=False).generate_response(
            model=self.haiku, scenario=self.scen_a1, repetition_index=3, reservation_id=res_e, db=self.db, worst_case_micro_usd=wc_e
        )
        self.assertEqual(rec_e.status, "completed")
        self.assertEqual(rec_e.response_text, "clean final text")
        self.assertEqual(rec_e.metrics.input_tokens, 150)
        self.assertEqual(rec_e.metrics.output_tokens, 40)

    # 7. Authorization scope binding, multi-model native tickets, and Sol 16384 worst-case bounds
    def test_07_authorization_scope_binding_and_sol_16384_bounds(self):
        cfg = BenchmarkConfig(
            floodgate_api_key="sk-test-scope",
            api_protocol="native",
            use_streaming=True,
            use_role_profiles=True,
            chat_temperature=None,
            max_retries=0,
        )
        wc_4096 = calculate_request_cost_upper_bound_micro_usd(self.opus, self.scen_b1, max_output_tokens=4096)
        wc_16384 = calculate_request_cost_upper_bound_micro_usd(self.opus, self.scen_b1, max_output_tokens=16384)
        self.assertGreaterEqual(wc_16384, wc_4096)
        self.assertLessEqual(wc_16384, 15_000)

        # Scope tampering: ticket issued for /v1/responses rejects /v1/messages dispatch
        ep_resp, params_resp = build_authorization_request_scope(
            cfg, max_output_tokens=4096, model_id="gpt-6-luna", group="A"
        )
        ticket = issue_execution_ticket(
            operator_secret=self.op_secret,
            mode="real",
            group="A",
            budget_micro_usd=15_000,
            models=[self.haiku.name],
            scenarios=[self.scen_a1.id],
            repetitions=1,
            custom_key_path=self.op_key_path,
            max_request_micro_usd=15_000,
            endpoint_path=ep_resp,
            request_params_scope=params_resp,
        )
        self.db.claim_execution_ticket(
            ticket,
            session_id="sess-mismatch",
            max_request_micro_usd=15_000,
            endpoint_path=ep_resp,
            request_params_scope=params_resp,
        )
        res_id = self.db.acquire_reservation(
            ticket_id=ticket,
            session_id="sess-mismatch",
            model_id=self.haiku.candidate_id,
            scenario_id=self.scen_a1.id,
            repetition_index=1,
            worst_case_micro_usd=1000,
            budget_ceiling_micro_usd=15_000,
            max_request_micro_usd=15_000,
            single_flight=True,
        )
        mock_sess = MagicMock()
        client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
        with self.assertRaises(SafetyBoundaryViolationError):
            client.generate_response(
                model=self.haiku,
                scenario=self.scen_a1,
                repetition_index=1,
                reservation_id=res_id,
                db=self.db,
                worst_case_micro_usd=1000,
            )
        self.assertEqual(mock_sess.post.call_count, 0)

        # Multi-model /v1/native ticket permits mapped native endpoints and rejects unmapped
        ep_h, p_h = build_authorization_request_scope(cfg, model_id="claude-haiku-5.5", group="A")
        ep_d, p_d = build_authorization_request_scope(cfg, model_id="deepseek-v4.1-flash", group="A")
        native_scope = {
            "api_protocol": "native",
            "models": {
                "claude-haiku-5.5": {"endpoint_path": ep_h, "params": p_h},
                "deepseek-v4.1-flash": {"endpoint_path": ep_d, "params": p_d},
            },
        }
        t_nat = issue_execution_ticket(
            operator_secret=self.op_secret,
            mode="real",
            group="A",
            budget_micro_usd=15_000,
            models=[self.haiku.name, self.deepseek.name],
            scenarios=[self.scen_a1.id],
            repetitions=1,
            custom_key_path=self.op_key_path,
            max_request_micro_usd=15_000,
            endpoint_path="/v1/native",
            request_params_scope=native_scope,
        )
        valid, msg = validate_execution_ticket(
            t_nat,
            expected_mode="real",
            expected_group="A",
            budget_micro_usd=15_000,
            models=[self.haiku.name, self.deepseek.name],
            scenarios=[self.scen_a1.id],
            repetitions=1,
            custom_key_path=self.op_key_path,
            max_request_micro_usd=15_000,
            endpoint_path="/v1/native",
            request_params_scope=native_scope,
        )
        self.assertTrue(valid, msg)

    # 8. Failure isolation & wave scheduling
    def test_08_failure_isolation_and_wave_scheduling(self):
        build_two_wave_candidate_schedule = private_benchmark("runner.executor").build_two_wave_candidate_schedule
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        PlannedRun = private_benchmark("runner.planner").PlannedRun
        planned = [
            PlannedRun(1, "A", "GPT-6 Luna", "gpt-6-luna", "scenario_a1_normal", 1),
            PlannedRun(2, "A", "Claude Haiku 5.5", "claude-haiku-5.5", "scenario_a1_normal", 1),
            PlannedRun(3, "A", "Claude Haiku 5.5", "claude-haiku-5.5", "scenario_a2_complex", 1),
            PlannedRun(4, "B", "Claude Opus 5.5", "claude-opus-5.5", "scenario_b1_normal", 1),
            PlannedRun(5, "B", "Claude Opus 5.5", "claude-opus-5.5", "scenario_b2_complex", 1),
        ]
        w1, w2 = build_two_wave_candidate_schedule(planned, suspended_candidates={"gpt-6-luna"})
        self.assertEqual([r.candidate_id for r in w1], ["claude-haiku-5.5", "claude-opus-5.5"])
        self.assertEqual([r.scenario_id for r in w2], ["scenario_a2_complex", "scenario_b2_complex"])

        # Model unavailable suspends ONLY that candidate
        unavail_rec = RunRecord(
            run_id="r1", group="B", model_name="Gemini 4 Argon", model_id="gemini-4-argon",
            scenario_id="scenario_b1_normal", repetition_index=1, status="failed_unresolved",
            is_mock=False, error_message="HTTP 500: model_unavailable",
        )
        # R3 Rule 1: 1-2 transient failures require retry after delay; 3rd establishes temporary route unavailability
        iso_1 = classify_campaign_run_failure_isolation(
            unavail_rec, http_status=500, settlement_status="SETTLED", fresh_transient_failures=1
        )
        self.assertEqual(iso_1["action"], "RETRY_AFTER_DELAY")
        self.assertFalse(iso_1["suspend_candidate"])
        self.assertFalse(iso_1["stop_campaign"])

        iso = classify_campaign_run_failure_isolation(
            unavail_rec, http_status=500, settlement_status="SETTLED", fresh_transient_failures=3
        )
        self.assertEqual(iso["action"], "SUSPEND_CANDIDATE")
        self.assertEqual(iso["availability_status"], "TEMPORARILY_UNAVAILABLE")
        self.assertFalse(iso["permanent_model_failure"])
        self.assertFalse(iso["stop_campaign"])

        # Auth error stops campaign immediately
        auth_iso = classify_campaign_run_failure_isolation(unavail_rec, http_status=401, settlement_status="SETTLED")
        self.assertEqual(auth_iso["action"], "STOP_CAMPAIGN")
        self.assertTrue(auth_iso["stop_campaign"])


if __name__ == "__main__":
    unittest.main()
