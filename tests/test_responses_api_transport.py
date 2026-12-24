"""Offline regression & safety test suite for optional Floodgate `/v1/responses` transport.

Strictly offline: zero external network calls (local loopback 127.0.0.1:0 fixtures only).
Zero writes to historical `benchmark.db`, `results/*`, Stage 1 `gate_b_smoke_real.db`,
Stage 2 `stage2_real.db`, or previous SSE canary `canary_real.db`.

Proves all 10 required Responses API migration invariants:
 1. Successful streamed JSON & structured-markdown reconstruction without duplicating
    deltas, `output_text.done`, `output_item.done`, and `response.completed` text (plus
    reasoning item isolation and immediate exit on `response.completed` without waiting for EOF).
 2. Terminal `response.completed` with valid Responses `usage` (`input_tokens`,
    `output_tokens`, `total_tokens`, `output_tokens_details.reasoning_tokens`,
    `input_tokens_details.cached_tokens`) and exact Decimal `minimum_usd` accounting.
 3. Valid completion without usage requiring safe single-flight quota reconciliation
    (no invented tokens, conservative `UNRESOLVED_LIABILITY` hold -> atomic `COMMITTED`
    only after settled positive quota delta; refuses promotion of failed runs).
 4. `response.failed` and `response.incomplete` (both streaming and non-streaming) fail closed
    as `failed_unresolved` + `UNRESOLVED_LIABILITY` with `response_text=None`.
 5. Abrupt EOF, socket read timeout (`urllib3.ReadTimeoutError`), and monotonic overall
    deadline over real local loopback HTTP streaming fixtures (with `resp.close()` and no `resp.text`).
 6. Missing `response.completed` (even after `response.output_text.done`, `response.output_item.done`,
    or `data: [DONE]`) fails closed as `failed_unresolved` + `UNRESOLVED_LIABILITY`.
 7. Invalid/malformed SSE frames, `error` events, conflicting event types, non-SSE HTML body,
    and malformed usage fail closed.
 8. Correct accounting, no invented tokens, optional `store`/`temperature` mapping, and
    cryptographic + dispatch-time endpoint & request-parameter authorization scope binding.
 9. Strictly one POST with zero retries, `allow_redirects=False`, HTTP 400/429/524/307 handling,
    and CLI/config validation for `--api-protocol responses`.
10. Original default `/v1/chat/completions` behavior remains 100% unchanged.
"""

import argparse
from contextlib import redirect_stdout
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
from typing import Any, Callable, Dict, Iterable, List, Optional
import unittest
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import (
    FloodgateClient,
    _build_responses_payload,
    _extract_responses_output_text,
    _parse_responses_usage_fields,
)
from config import BenchmarkConfig
from models import ModelCandidate
from runner.guard import (
    SafetyBoundaryViolationError,
    build_authorization_request_scope,
    calculate_request_cost_upper_bound_micro_usd,
    compute_scope_hash,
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
from tests.test_stage2_streaming_transport import (
    FakeStreamingResponse,
    _write_verified_stage2_evidence,
)
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


def _sse_frame(event_name: Optional[str], data_obj: Any) -> bytes:
    """Encodes one Responses API SSE frame."""
    lines: List[str] = []
    if event_name is not None:
        lines.append(f"event: {event_name}")
    if isinstance(data_obj, str):
        lines.append(f"data: {data_obj}")
    else:
        lines.append(f"data: {json.dumps(data_obj, ensure_ascii=False)}")
    return ("\n".join(lines) + "\n\n").encode("utf-8")


def _make_verified_model(
    candidate_id: str = "gpt-6.1-sol",
    name: str = "GPT-6.1 Sol",
    group: str = "B",
    rate: str = "0.095588540528730609569588",
    minimum_usd: str = "0.000273110115796373170199",
) -> ModelCandidate:
    return ModelCandidate(
        name=name,
        group=group,
        candidate_id=candidate_id,
        verified_model_id=candidate_id,
        is_verified=True,
        input_rate_per_m=float(rate),
        output_rate_per_m=float(rate),
        cache_read_rate_per_m=float(rate),
        cache_write_rate_per_m=float(rate),
        cache_write_1h_rate_per_m=float(rate),
        minimum_usd=float(minimum_usd),
        exact_rate_decimals={
            "input_rate_per_m": rate,
            "output_rate_per_m": rate,
            "cache_read_rate_per_m": rate,
            "cache_write_rate_per_m": rate,
            "cache_write_1h_rate_per_m": rate,
            "minimum_usd": minimum_usd,
        },
        pricing_source="floodgate_catalog_verified",
        key_availability_status="VERIFIED",
        routing_group="Standard",
        catalog_version="catalog-4e89a68847821052f8e85f3e",
    )


def _start_loopback_server(
    handler_fn: Callable[[BaseHTTPRequestHandler, str, Dict[str, Any]], None],
):
    """Starts an isolated 127.0.0.1:0 HTTP/1.1 test server capturing POST path & JSON body."""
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
    return server, port, captured


class TestResponsesApiTransport(unittest.TestCase):
    """Focused offline tests for Floodgate `/v1/responses` adapter and safety controls."""

    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp(prefix="responses_api_test_"))
        self.db_path = self.tmpdir / "responses_test.db"
        self.key_path = self.tmpdir / "operator.key"
        self.lock_dir = self.tmpdir / "locks"
        self.evidence_path = self.tmpdir / "catalog_evidence.json"
        self.old_env = {
            k: os.environ.get(k)
            for k in (
                "BENCHMARK_LOCK_DIR",
                "BENCHMARK_OPERATOR_KEY_PATH",
                "BENCHMARK_CATALOG_EVIDENCE_PATH",
                "BENCHMARK_API_PROTOCOL",
                "BENCHMARK_RESPONSES_STORE",
                "BENCHMARK_RESPONSES_TEMPERATURE",
                "BENCHMARK_USE_STREAMING",
                "BENCHMARK_MAX_RETRIES",
                "BENCHMARK_TIMEOUT",
                "FLOODGATE_API_KEY",
            )
        }
        os.environ["BENCHMARK_LOCK_DIR"] = str(self.lock_dir)
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        for k in (
            "BENCHMARK_API_PROTOCOL",
            "BENCHMARK_RESPONSES_STORE",
            "BENCHMARK_RESPONSES_TEMPERATURE",
            "BENCHMARK_USE_STREAMING",
            "BENCHMARK_MAX_RETRIES",
            "BENCHMARK_TIMEOUT",
        ):
            os.environ.pop(k, None)

        self.db = BenchmarkDB(str(self.db_path))
        self.loader = SampleScenarios()
        self.scenario_a1 = self.loader.get("scenario_a1_normal")
        self.scenario_b1 = self.loader.get("scenario_b1_normal")
        self.sol_model = _make_verified_model(
            candidate_id="gpt-6.1-sol",
            name="GPT-6.1 Sol",
            group="B",
            rate="0.095588540528730609569588",
            minimum_usd="0.000273110115796373170199",
        )
        self.luna_model = _make_verified_model(
            candidate_id="gpt-6-luna",
            name="GPT-6 Luna",
            group="A",
            rate="0.008193303473891195105964",
            minimum_usd="0.000273110115796373170199",
        )
        self.opus_model = _make_verified_model(
            candidate_id="claude-opus-5.5",
            name="Claude Opus 5.5",
            group="B",
            rate="0.136555057898186585099411",
            minimum_usd="0.002731101157963731701989",
        )
        self.secret = get_or_create_operator_secret(self.key_path)

    def tearDown(self):
        for k, v in self.old_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _make_config(
        self,
        base_url: str = "https://api.floodgate.dev/v1",
        api_protocol: str = "responses",
        use_streaming: bool = True,
        responses_store: Optional[bool] = False,
        responses_temperature: Optional[float] = None,
        timeout: float = 15.0,
        stream_connect_timeout: float = 5.0,
        stream_read_timeout: float = 5.0,
    ) -> BenchmarkConfig:
        return BenchmarkConfig(
            floodgate_base_url=base_url,
            floodgate_api_key="sk-test-responses-offline-key-1234",
            default_timeout_seconds=timeout,
            max_retries=0,
            use_streaming=use_streaming,
            stream_include_usage=True,
            stream_connect_timeout_seconds=stream_connect_timeout,
            stream_read_timeout_seconds=stream_read_timeout,
            api_protocol=api_protocol,
            responses_store=responses_store,
            responses_temperature=responses_temperature,
            max_budget_usd=0.05,
            max_request_budget_usd=0.015,
            db_path=str(self.db_path),
        )

    def _acquire_scoped_reservation(
        self,
        cfg: BenchmarkConfig,
        model: ModelCandidate,
        scenario,
        rep: int = 1,
        budget_micro: int = 50_000,
        max_req_micro: int = 15_000,
    ):
        ep, params = build_authorization_request_scope(cfg, max_output_tokens=4096)
        ticket = issue_execution_ticket(
            operator_secret=self.secret,
            mode="real",
            group=model.group,
            budget_micro_usd=budget_micro,
            models=[model.name],
            scenarios=[scenario.id],
            repetitions=1,
            custom_key_path=self.key_path,
            max_request_micro_usd=max_req_micro,
            endpoint_path=ep,
            request_params_scope=params,
        )
        session_id = f"sess-resp-{model.candidate_id}-{scenario.id}-{rep}-{int(time.time() * 1000)}"
        self.db.claim_execution_ticket(
            ticket,
            session_id=session_id,
            max_request_micro_usd=max_req_micro,
            endpoint_path=ep,
            request_params_scope=params,
        )
        wc = calculate_request_cost_upper_bound_micro_usd(model, scenario, max_output_tokens=4096)
        res_id = self.db.acquire_reservation(
            ticket_id=ticket,
            session_id=session_id,
            model_id=model.candidate_id,
            scenario_id=scenario.id,
            repetition_index=rep,
            worst_case_micro_usd=wc,
            budget_ceiling_micro_usd=budget_micro,
            is_cache_experiment=False,
            max_request_micro_usd=max_req_micro,
            single_flight=True,
        )
        return ticket, session_id, res_id, wc

    # -------------------------------------------------------------------------
    # TEST 1: Streamed JSON reconstruction without delta/done/completed duplication
    # -------------------------------------------------------------------------
    def test_01_streamed_json_no_duplication_and_reasoning_isolation_loopback(self):
        json_obj = {
            "status": "ok",
            "ticket_id": "TKT-4091",
            "owner": "Mónica Alvarez",
            "priority": "high",
            "next_actions": ["verify_logs", "notify_ops"],
        }
        expected_json = json.dumps(json_obj, ensure_ascii=False)
        # Split mid-UTF-8 character ("ó" = b"\xc3\xb3") and across CRLF boundaries
        part1 = expected_json[:28]
        part2 = expected_json[28:]

        stream_payload = b"".join(
            [
                b": keep-alive heartbeat\r\n\r\n",
                _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_1", "status": "in_progress"}}),
                _sse_frame("response.in_progress", {"type": "response.in_progress", "response": {"id": "resp_1", "status": "in_progress"}}),
                # Reasoning summary item must never leak into assistant output_text
                _sse_frame(
                    "response.output_item.added",
                    {"type": "response.output_item.added", "output_index": 0, "item": {"id": "rs_1", "type": "reasoning", "summary": []}},
                ),
                _sse_frame(
                    "response.reasoning_summary_text.delta",
                    {"type": "response.reasoning_summary_text.delta", "output_index": 0, "delta": "INTERNAL REASONING DO NOT LEAK"},
                ),
                _sse_frame(
                    "response.output_item.done",
                    {"type": "response.output_item.done", "output_index": 0, "item": {"id": "rs_1", "type": "reasoning", "summary": [{"type": "summary_text", "text": "INTERNAL"}]}},
                ),
                _sse_frame(
                    "response.output_text.delta",
                    {"type": "response.output_text.delta", "output_index": 1, "content_index": 0, "delta": part1},
                ),
                _sse_frame(
                    "response.output_text.delta",
                    {"type": "response.output_text.delta", "output_index": 1, "content_index": 0, "delta": part2},
                ),
                # Same text repeated in output_text.done, output_item.done, AND response.completed -> MUST NOT duplicate!
                _sse_frame(
                    "response.output_text.done",
                    {"type": "response.output_text.done", "output_index": 1, "content_index": 0, "text": expected_json},
                ),
                _sse_frame(
                    "response.output_item.done",
                    {
                        "type": "response.output_item.done",
                        "output_index": 1,
                        "item": {
                            "id": "msg_1",
                            "type": "message",
                            "role": "assistant",
                            "status": "completed",
                            "content": [{"type": "output_text", "text": expected_json}],
                        },
                    },
                ),
                _sse_frame(
                    "response.completed",
                    {
                        "type": "response.completed",
                        "response": {
                            "id": "resp_1",
                            "object": "response",
                            "status": "completed",
                            "output": [
                                {"id": "rs_1", "type": "reasoning", "summary": [{"type": "summary_text", "text": "INTERNAL"}]},
                                {
                                    "id": "msg_1",
                                    "type": "message",
                                    "role": "assistant",
                                    "content": [{"type": "output_text", "text": expected_json}],
                                },
                            ],
                            "usage": {
                                "input_tokens": 620,
                                "output_tokens": 180,
                                "total_tokens": 800,
                                "input_tokens_details": {"cached_tokens": 120},
                                "output_tokens_details": {"reasoning_tokens": 64},
                            },
                        },
                    },
                ),
            ]
        )

        # Keep socket open briefly after response.completed to verify parser stops immediately without waiting for EOF!
        release_socket = threading.Event()

        def handler(req: BaseHTTPRequestHandler, path: str, body: Dict[str, Any]):
            req.send_response(200)
            req.send_header("Content-Type", "text/event-stream; charset=utf-8")
            req.send_header("Transfer-Encoding", "chunked")
            req.end_headers()
            # Fragment into tiny 17-byte chunks so UTF-8 and framing boundaries split mid-character
            for i in range(0, len(stream_payload), 17):
                piece = stream_payload[i : i + 17]
                req.wfile.write(f"{len(piece):x}\r\n".encode("ascii") + piece + b"\r\n")
                req.wfile.flush()
            # Do NOT send terminating 0\r\n until test unblocks — client must already have returned!
            release_socket.wait(timeout=3.0)

        server, port, captured = _start_loopback_server(handler)
        try:
            cfg = self._make_config(
                base_url=f"http://127.0.0.1:{port}/v1",
                api_protocol="responses",
                use_streaming=True,
                responses_store=False,
                responses_temperature=None,
                timeout=10.0,
                stream_read_timeout=2.5,
            )
            _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.luna_model, self.scenario_a1, rep=1)
            client = FloodgateClient(config=cfg, allow_retries=False)

            t0 = time.monotonic()
            record = client.generate_response(
                model=self.luna_model,
                scenario=self.scenario_a1,
                repetition_index=1,
                reservation_id=res_id,
                db=self.db,
                worst_case_micro_usd=wc,
            )
            elapsed = time.monotonic() - t0
            release_socket.set()

            # Must stop immediately at response.completed (< 1.0s), NOT stall for socket release (3.0s)
            self.assertLess(elapsed, 1.5)
            self.assertEqual(record.status, "completed")
            self.assertEqual(record.response_text, expected_json)
            self.assertEqual(json.loads(record.response_text), json_obj)
            self.assertNotIn("INTERNAL REASONING", record.response_text)

            # Verify exact request contract sent on wire
            self.assertEqual(len(captured), 1)
            self.assertEqual(captured[0]["path"], "/v1/responses")
            sent = captured[0]["body"]
            self.assertEqual(sent["model"], "gpt-6-luna")
            self.assertEqual(sent["max_output_tokens"], 4096)
            self.assertIs(sent["stream"], True)
            self.assertIs(sent["store"], False)
            self.assertNotIn("temperature", sent)
            self.assertNotIn("stream_options", sent)
            self.assertNotIn("max_tokens", sent)
            self.assertNotIn("messages", sent)
            self.assertEqual(
                sent["input"],
                [
                    {"role": "system", "content": self.scenario_a1.system_prompt},
                    {"role": "user", "content": self.scenario_a1.user_prompt},
                ],
            )
        finally:
            release_socket.set()
            server.shutdown()
            server.server_close()

    def test_01b_lean_response_completed_without_output_deduplicates_delta_and_done(self):
        """When response.completed omits `output`, done_texts replaces deltas with zero duplication."""
        expected_json = '{"ok": true, "count": 2}'
        frames = [
            _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_lean", "status": "in_progress"}}),
            _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "output_index": 0, "content_index": 0, "delta": '{"ok": '}),
            _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "output_index": 0, "content_index": 0, "delta": 'true, "count": 2}'}),
            # Also verify protocol_conversion gateways that omit `text` (or set `text: null`) on output_text.done
            _sse_frame("response.output_text.done", {"type": "response.output_text.done", "output_index": 0, "content_index": 0, "text": None}),
            _sse_frame(
                "response.completed",
                {
                    "type": "response.completed",
                    "response": {
                        "id": "resp_lean",
                        "status": "completed",
                        "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": None}]}],
                        "usage": {"input_tokens": 100, "output_tokens": 20, "total_tokens": 120},
                    },
                },
            ),
        ]
        fake_resp = FakeStreamingResponse(status_code=200, chunks=frames)
        mock_sess = MagicMock()
        mock_sess.post.return_value = fake_resp

        cfg = self._make_config(api_protocol="responses", use_streaming=True)
        _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.luna_model, self.scenario_a1, rep=2)
        client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
        record = client.generate_response(
            model=self.luna_model,
            scenario=self.scenario_a1,
            repetition_index=2,
            reservation_id=res_id,
            db=self.db,
            worst_case_micro_usd=wc,
        )
        self.assertEqual(record.status, "completed")
        self.assertEqual(record.response_text, expected_json)
        self.assertTrue(fake_resp.closed)

    # -------------------------------------------------------------------------
    # TEST 2: Terminal response.completed with valid usage & exact minimum_usd
    # -------------------------------------------------------------------------
    def test_02_terminal_completed_valid_usage_and_decimal_minimum_usd(self):
        # Case A: small token usage -> below minimum_usd -> minimum_usd floor MUST win
        frames_floor = [
            _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": "# Report\n\nConcise valid analysis."}),
            _sse_frame(
                "response.completed",
                {
                    "type": "response.completed",
                    "response": {
                        "id": "resp_u1",
                        "status": "completed",
                        "output": [
                            {
                                "type": "message",
                                "role": "assistant",
                                "content": [{"type": "output_text", "text": "# Report\n\nConcise valid analysis."}],
                            }
                        ],
                        "usage": {
                            "input_tokens": 400,
                            "output_tokens": 120,
                            "total_tokens": 520,
                            "input_tokens_details": {"cached_tokens": 50},
                            "output_tokens_details": {"reasoning_tokens": 40},
                        },
                    },
                },
            ),
        ]
        fake_resp = FakeStreamingResponse(status_code=200, chunks=frames_floor)
        mock_sess = MagicMock()
        mock_sess.post.return_value = fake_resp

        cfg = self._make_config(api_protocol="responses", use_streaming=True)
        _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=1)
        client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
        rec = client.generate_response(
            model=self.sol_model,
            scenario=self.scenario_b1,
            repetition_index=1,
            reservation_id=res_id,
            db=self.db,
            worst_case_micro_usd=wc,
        )
        self.assertEqual(rec.status, "completed")
        self.assertEqual(rec.metrics.input_tokens, 400)
        self.assertEqual(rec.metrics.output_tokens, 120)
        self.assertEqual(rec.metrics.total_tokens, 520)
        self.assertEqual(rec.metrics.reasoning_tokens, 40)
        self.assertEqual(rec.metrics.cache_read_tokens, 50)
        expected_floor = Decimal("0.000273110115796373170199")
        self.assertAlmostEqual(rec.cost.estimated_cost_usd, float(expected_floor), places=12)
        res_row = self.db.get_spending_reservations()[0]
        self.assertEqual(res_row["status"], "COMMITTED")
        self.assertEqual(res_row["actual_billed_micro_usd"], usd_to_micro_usd_ceiling(expected_floor))  # 274

        # Case B: larger token usage -> above minimum_usd -> exact token cost wins
        frames_above = [
            _sse_frame(
                "response.completed",
                {
                    "type": "response.completed",
                    "response": {
                        "id": "resp_u2",
                        "status": "completed",
                        "output": [
                            {
                                "type": "message",
                                "role": "assistant",
                                "content": [{"type": "output_text", "text": "Full architectural decision memo."}],
                            }
                        ],
                        "usage": {
                            "input_tokens": 2000,
                            "output_tokens": 3500,
                            "total_tokens": 5500,
                            "output_tokens_details": {"reasoning_tokens": 1200},
                        },
                    },
                },
            ),
        ]
        mock_sess.post.return_value = FakeStreamingResponse(status_code=200, chunks=frames_above)
        _, _, res_id2, wc2 = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=2)
        rec2 = client.generate_response(
            model=self.sol_model,
            scenario=self.scenario_b1,
            repetition_index=2,
            reservation_id=res_id2,
            db=self.db,
            worst_case_micro_usd=wc2,
        )
        self.assertEqual(rec2.status, "completed")
        rate_dec = Decimal("0.095588540528730609569588")
        expected_above = (Decimal(5500) / Decimal("1000000")) * rate_dec
        self.assertGreater(expected_above, expected_floor)
        self.assertAlmostEqual(rec2.cost.estimated_cost_usd, float(expected_above), places=12)

        # Case C: Claude Opus higher minimum_usd ($0.002731...) wins over small token cost
        mock_sess.post.return_value = FakeStreamingResponse(status_code=200, chunks=frames_floor)
        _, _, res_id3, wc3 = self._acquire_scoped_reservation(cfg, self.opus_model, self.scenario_b1, rep=1)
        rec3 = client.generate_response(
            model=self.opus_model,
            scenario=self.scenario_b1,
            repetition_index=1,
            reservation_id=res_id3,
            db=self.db,
            worst_case_micro_usd=wc3,
        )
        opus_min = Decimal("0.002731101157963731701989")
        self.assertAlmostEqual(rec3.cost.estimated_cost_usd, float(opus_min), places=12)

    # -------------------------------------------------------------------------
    # TEST 3: Valid completion without usage -> UNRESOLVED_LIABILITY -> safe reconciliation
    # -------------------------------------------------------------------------
    def test_03_completed_without_usage_safe_single_flight_quota_reconciliation(self):
        frames_no_usage = [
            _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_nu", "status": "in_progress"}}),
            _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": "Valid output without inline usage."}),
            _sse_frame(
                "response.completed",
                {
                    "type": "response.completed",
                    "response": {
                        "id": "resp_nu",
                        "status": "completed",
                        "output": [
                            {
                                "type": "message",
                                "role": "assistant",
                                "content": [{"type": "output_text", "text": "Valid output without inline usage."}],
                            }
                        ],
                        "usage": None,
                    },
                },
            ),
        ]
        mock_sess = MagicMock()
        mock_sess.post.return_value = FakeStreamingResponse(status_code=200, chunks=frames_no_usage)

        cfg = self._make_config(api_protocol="responses", use_streaming=True)
        _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=1)
        client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
        rec = client.generate_response(
            model=self.sol_model,
            scenario=self.scenario_b1,
            repetition_index=1,
            reservation_id=res_id,
            db=self.db,
            worst_case_micro_usd=wc,
        )
        self.db.save_run(rec, reservation_id=res_id)

        # Must preserve completed text, invent ZERO tokens, and hold worst-case bound as UNRESOLVED_LIABILITY
        self.assertEqual(rec.status, "completed")
        self.assertEqual(rec.response_text, "Valid output without inline usage.")
        self.assertIsNone(rec.metrics.input_tokens)
        self.assertIsNone(rec.metrics.output_tokens)
        self.assertIsNone(rec.metrics.total_tokens)
        self.assertIsNone(rec.cost.estimated_cost_usd)
        self.assertFalse(rec.cost.is_actual_billed)
        res_before = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
        self.assertEqual(res_before["status"], "UNRESOLVED_LIABILITY")
        self.assertEqual(self.db.get_effective_liability_micro_usd(), wc)

        # Reconcile via settled single-flight provider quota delta (231 units = $0.000462)
        pre = QuotaSnapshot(1000, 1_000_000, 646, 999_354, False, "sha_pre")
        post = QuotaSnapshot(1005, 1_000_000, 877, 999_123, False, "sha_post")
        settlement = QuotaSettlementResult(
            status="SETTLED",
            pre_snapshot=pre,
            polls=(post, post),
            settled_snapshot=post,
            observed_inflight_hold_release=False,
            peak_used_delta=231,
            settled_used_delta=231,
            settled_avail_delta=231,
            notes="Settled 231 units.",
        )
        reconciled = reconcile_run_with_quota_ledger(
            db=self.db,
            run_record=rec,
            reservation_id=res_id,
            settlement=settlement,
            quota_units_per_usd=500_000.0,
            single_flight_verified=True,
        )
        self.assertTrue(reconciled["reconciled"])
        self.assertEqual(reconciled["action"], "RECONCILED_UNRESOLVED_COMPLETED_STREAM")
        self.assertEqual(reconciled["confirmed_micro_usd"], 462)
        res_after = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
        self.assertEqual(res_after["status"], "COMMITTED")
        self.assertEqual(res_after["actual_billed_micro_usd"], 462)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 462)

    # -------------------------------------------------------------------------
    # TEST 4: response.failed & response.incomplete (streaming + non-streaming)
    # -------------------------------------------------------------------------
    def test_04_response_failed_and_incomplete_fail_closed(self):
        cases = [
            (
                "stream_failed",
                True,
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_f1", "status": "in_progress"}}),
                        _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": "Partial before fail"}),
                        _sse_frame(
                            "response.failed",
                            {
                                "type": "response.failed",
                                "response": {
                                    "id": "resp_f1",
                                    "status": "failed",
                                    "error": {"code": "server_error", "message": "upstream failure"},
                                    "usage": {"input_tokens": 300, "output_tokens": 45, "total_tokens": 345},
                                },
                            },
                        ),
                    ],
                ),
                "response.failed",
            ),
            (
                "stream_incomplete",
                True,
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": '{"truncated": '}),
                        _sse_frame(
                            "response.incomplete",
                            {
                                "type": "response.incomplete",
                                "response": {
                                    "id": "resp_inc1",
                                    "status": "incomplete",
                                    "incomplete_details": {"reason": "max_output_tokens"},
                                    "usage": {
                                        "input_tokens": 310,
                                        "output_tokens": 4096,
                                        "total_tokens": 4406,
                                        "output_tokens_details": {"reasoning_tokens": 3900},
                                    },
                                },
                            },
                        ),
                    ],
                ),
                "response.incomplete",
            ),
            (
                "completed_with_non_completed_status",
                True,
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        _sse_frame(
                            "response.completed",
                            {
                                "type": "response.completed",
                                "response": {
                                    "id": "resp_bad_status",
                                    "status": "incomplete",
                                    "incomplete_details": {"reason": "content_filter"},
                                    "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "partial"}]}],
                                },
                            },
                        ),
                    ],
                ),
                "non-completed status",
            ),
            (
                "non_streaming_incomplete",
                False,
                FakeStreamingResponse(
                    status_code=200,
                    headers={"Content-Type": "application/json"},
                    json_data={
                        "id": "resp_ns_inc",
                        "status": "incomplete",
                        "incomplete_details": {"reason": "max_output_tokens"},
                        "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "truncated"}]}],
                        "usage": {"input_tokens": 200, "output_tokens": 4096, "total_tokens": 4296},
                    },
                ),
                "Non-completed status",
            ),
        ]

        for idx, (label, streaming_flag, fake_resp, expected_err_substr) in enumerate(cases, start=1):
            with self.subTest(case=label):
                cfg = self._make_config(api_protocol="responses", use_streaming=streaming_flag)
                _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=idx)
                mock_sess = MagicMock()
                mock_sess.post.return_value = fake_resp
                client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)

                rec = client.generate_response(
                    model=self.sol_model,
                    scenario=self.scenario_b1,
                    repetition_index=idx,
                    reservation_id=res_id,
                    db=self.db,
                    worst_case_micro_usd=wc,
                )
                self.assertEqual(rec.status, "failed_unresolved")
                self.assertIsNone(rec.response_text)
                self.assertIn(expected_err_substr, rec.error_message or "")
                res_row = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
                self.assertEqual(res_row["status"], "UNRESOLVED_LIABILITY")
                if streaming_flag:
                    self.assertTrue(fake_resp.closed)
                if label == "stream_incomplete":
                    self.assertEqual(rec.metrics.output_tokens, 4096)
                    self.assertEqual(rec.metrics.reasoning_tokens, 3900)

                # Safe quota reconciliation must NEVER auto-promote failed_unresolved runs
                self.db.save_run(rec, reservation_id=res_id)
                pre = QuotaSnapshot(1000, 1_000_000, 100, 999_900, False, "pre")
                post = QuotaSnapshot(1005, 1_000_000, 250, 999_750, False, "post")
                settlement = QuotaSettlementResult(
                    status="SETTLED", pre_snapshot=pre, polls=(post, post), settled_snapshot=post,
                    observed_inflight_hold_release=False, peak_used_delta=150,
                    settled_used_delta=150, settled_avail_delta=150, notes="settled",
                )
                reconciled = reconcile_run_with_quota_ledger(self.db, rec, res_id, settlement)
                self.assertFalse(reconciled["reconciled"])
                self.assertEqual(reconciled["action"], "PRESERVED_UNRESOLVED")

    # -------------------------------------------------------------------------
    # TEST 5: Abrupt EOF, socket read timeout, and monotonic deadline (loopback)
    # -------------------------------------------------------------------------
    def test_05_abrupt_eof_read_timeout_and_monotonic_deadline_loopback(self):
        # 5a: Abrupt EOF mid-stream after partial output
        def handler_abrupt_eof(req: BaseHTTPRequestHandler, path: str, body: Dict[str, Any]):
            req.send_response(200)
            req.send_header("Content-Type", "text/event-stream; charset=utf-8")
            req.send_header("Connection", "close")
            req.end_headers()
            req.wfile.write(
                _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_eof", "status": "in_progress"}})
                + _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": "partial text"})
            )
            req.wfile.flush()

        srv1, port1, cap1 = _start_loopback_server(handler_abrupt_eof)
        try:
            cfg1 = self._make_config(base_url=f"http://127.0.0.1:{port1}/v1", timeout=5.0, stream_read_timeout=2.0)
            _, _, res_id1, wc1 = self._acquire_scoped_reservation(cfg1, self.sol_model, self.scenario_b1, rep=1)
            rec1 = FloodgateClient(config=cfg1, allow_retries=False).generate_response(
                model=self.sol_model, scenario=self.scenario_b1, repetition_index=1,
                reservation_id=res_id1, db=self.db, worst_case_micro_usd=wc1,
            )
            self.assertEqual(len(cap1), 1)
            self.assertEqual(rec1.status, "failed_unresolved")
            self.assertIsNone(rec1.response_text)
            self.assertIn("missing terminal response.completed", rec1.error_message or "")
        finally:
            srv1.shutdown()
            srv1.server_close()

        # 5b: Hanging socket read timeout (urllib3.ReadTimeoutError wrapped in ConnectionError)
        unblock_hang = threading.Event()

        def handler_hang(req: BaseHTTPRequestHandler, path: str, body: Dict[str, Any]):
            req.send_response(200)
            req.send_header("Content-Type", "text/event-stream; charset=utf-8")
            req.send_header("Transfer-Encoding", "chunked")
            req.end_headers()
            first = _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": "hanging..."})
            req.wfile.write(f"{len(first):x}\r\n".encode("ascii") + first + b"\r\n")
            req.wfile.flush()
            unblock_hang.wait(timeout=3.0)

        srv2, port2, cap2 = _start_loopback_server(handler_hang)
        try:
            cfg2 = self._make_config(
                base_url=f"http://127.0.0.1:{port2}/v1",
                timeout=3.0,
                stream_connect_timeout=1.0,
                stream_read_timeout=0.35,
            )
            _, _, res_id2, wc2 = self._acquire_scoped_reservation(cfg2, self.sol_model, self.scenario_b1, rep=2)
            t0 = time.monotonic()
            rec2 = FloodgateClient(config=cfg2, allow_retries=False).generate_response(
                model=self.sol_model, scenario=self.scenario_b1, repetition_index=2,
                reservation_id=res_id2, db=self.db, worst_case_micro_usd=wc2,
            )
            elapsed = time.monotonic() - t0
            self.assertEqual(len(cap2), 1)
            self.assertLess(elapsed, 1.8)
            self.assertEqual(rec2.status, "failed_unresolved")
            self.assertIsNone(rec2.response_text)
            self.assertIn("timeout", (rec2.error_message or "").lower())
            res_row2 = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id2][0]
            self.assertEqual(res_row2["status"], "UNRESOLVED_LIABILITY")
        finally:
            unblock_hang.set()
            srv2.shutdown()
            srv2.server_close()

        # 5c: Slow-drip heartbeats exceeding monotonic overall deadline
        stop_drip = threading.Event()

        def handler_slow_drip(req: BaseHTTPRequestHandler, path: str, body: Dict[str, Any]):
            req.send_response(200)
            req.send_header("Content-Type", "text/event-stream; charset=utf-8")
            req.send_header("Transfer-Encoding", "chunked")
            req.end_headers()
            hb = b": heartbeat\n\n"
            for _ in range(30):
                if stop_drip.is_set():
                    break
                try:
                    req.wfile.write(f"{len(hb):x}\r\n".encode("ascii") + hb + b"\r\n")
                    req.wfile.flush()
                except Exception:
                    break
                time.sleep(0.08)

        srv3, port3, cap3 = _start_loopback_server(handler_slow_drip)
        try:
            cfg3 = self._make_config(
                base_url=f"http://127.0.0.1:{port3}/v1",
                timeout=0.45,
                stream_connect_timeout=1.0,
                stream_read_timeout=1.0,
            )
            _, _, res_id3, wc3 = self._acquire_scoped_reservation(cfg3, self.sol_model, self.scenario_b1, rep=3)
            t0 = time.monotonic()
            rec3 = FloodgateClient(config=cfg3, allow_retries=False).generate_response(
                model=self.sol_model, scenario=self.scenario_b1, repetition_index=3,
                reservation_id=res_id3, db=self.db, worst_case_micro_usd=wc3,
            )
            elapsed = time.monotonic() - t0
            self.assertEqual(len(cap3), 1)
            self.assertLess(elapsed, 1.5)
            self.assertEqual(rec3.status, "failed_unresolved")
            self.assertIsNone(rec3.response_text)
            self.assertIn("deadline", (rec3.error_message or "").lower())
        finally:
            stop_drip.set()
            srv3.shutdown()
            srv3.server_close()

    # -------------------------------------------------------------------------
    # TEST 6: Missing response.completed (even after output_text.done / [DONE])
    # -------------------------------------------------------------------------
    def test_06_missing_response_completed_never_marked_completed(self):
        text = '{"status": "looks_done_but_missing_completed"}'
        base_frames = [
            _sse_frame("response.created", {"type": "response.created", "response": {"id": "resp_m", "status": "in_progress"}}),
            _sse_frame("response.output_text.delta", {"type": "response.output_text.delta", "delta": text}),
            _sse_frame("response.output_text.done", {"type": "response.output_text.done", "text": text}),
            _sse_frame(
                "response.output_item.done",
                {
                    "type": "response.output_item.done",
                    "output_index": 0,
                    "item": {
                        "type": "message",
                        "role": "assistant",
                        "content": [{"type": "output_text", "text": text}],
                    },
                },
            ),
        ]
        variants = [
            ("eof_after_item_done", base_frames),
            ("done_sentinel_without_completed", base_frames + [b"data: [DONE]\n\n"]),
        ]
        for idx, (label, frames) in enumerate(variants, start=1):
            with self.subTest(variant=label):
                cfg = self._make_config(api_protocol="responses", use_streaming=True)
                _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.luna_model, self.scenario_a1, rep=idx)
                fake_resp = FakeStreamingResponse(status_code=200, chunks=frames)
                mock_sess = MagicMock()
                mock_sess.post.return_value = fake_resp

                rec = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False).generate_response(
                    model=self.luna_model, scenario=self.scenario_a1, repetition_index=idx,
                    reservation_id=res_id, db=self.db, worst_case_micro_usd=wc,
                )
                self.assertEqual(rec.status, "failed_unresolved")
                self.assertIsNone(rec.response_text)
                self.assertIn("missing terminal response.completed", rec.error_message or "")
                res_row = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
                self.assertEqual(res_row["status"], "UNRESOLVED_LIABILITY")

    # -------------------------------------------------------------------------
    # TEST 7: Invalid / malformed SSE frames and provider error events
    # -------------------------------------------------------------------------
    def test_07_malformed_sse_frames_and_error_events_fail_closed(self):
        bad_streams = [
            ("sse_event_error", FakeStreamingResponse(200, chunks=[_sse_frame("error", {"type": "error", "error": {"message": "overloaded"}})])),
            ("json_error_payload", FakeStreamingResponse(200, chunks=[_sse_frame("response.in_progress", {"error": {"code": "rate_limit"}})])),
            ("malformed_json", FakeStreamingResponse(200, chunks=[b"event: response.output_text.delta\ndata: {broken_json\n\n"])),
            ("conflicting_event_vs_json_type", FakeStreamingResponse(200, chunks=[_sse_frame("response.completed", {"type": "response.failed", "response": {"status": "failed"}})])),
            ("non_sse_html_content_type", FakeStreamingResponse(200, headers={"Content-Type": "text/html"}, text="<html>524 Gateway Timeout</html>")),
            ("non_sse_framing_garbage", FakeStreamingResponse(200, chunks=[b"NOT_A_VALID_SSE_LINE_WITHOUT_COLON\n\n"])),
            (
                "malformed_negative_usage",
                FakeStreamingResponse(
                    200,
                    chunks=[
                        _sse_frame(
                            "response.completed",
                            {
                                "type": "response.completed",
                                "response": {
                                    "id": "resp_neg",
                                    "status": "completed",
                                    "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "hi"}]}],
                                    "usage": {"input_tokens": -5, "output_tokens": 10},
                                },
                            },
                        )
                    ],
                ),
            ),
        ]

        for idx, (label, fake_resp) in enumerate(bad_streams, start=1):
            with self.subTest(case=label):
                cfg = self._make_config(api_protocol="responses", use_streaming=True)
                _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=idx)
                mock_sess = MagicMock()
                mock_sess.post.return_value = fake_resp
                rec = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False).generate_response(
                    model=self.sol_model, scenario=self.scenario_b1, repetition_index=idx,
                    reservation_id=res_id, db=self.db, worst_case_micro_usd=wc,
                )
                self.assertEqual(rec.status, "failed_unresolved")
                self.assertIsNone(rec.response_text)
                res_row = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
                self.assertEqual(res_row["status"], "UNRESOLVED_LIABILITY")
                self.assertTrue(fake_resp.closed)

    # -------------------------------------------------------------------------
    # TEST 8: Accounting, optional params, and cryptographic + runtime scope binding
    # -------------------------------------------------------------------------
    def test_08_scope_binding_blocks_endpoint_or_param_mismatch_before_post(self):
        # 8a: Backward-compatible scope hash when endpoint/params are omitted
        h_legacy = compute_scope_hash("real", "B", 2000, ["GPT-6.1 Sol"], ["scenario_b1_normal"], 1, max_request_micro_usd=2000)
        ep, params = build_authorization_request_scope(self._make_config(api_protocol="responses", use_streaming=True))
        h_scoped = compute_scope_hash(
            "real", "B", 2000, ["GPT-6.1 Sol"], ["scenario_b1_normal"], 1,
            max_request_micro_usd=2000, endpoint_path=ep, request_params_scope=params,
        )
        self.assertNotEqual(h_legacy, h_scoped)

        # 8b: Ticket validation rejects mismatched endpoint or request parameters
        ticket = issue_execution_ticket(
            operator_secret=self.secret,
            mode="real",
            group="B",
            budget_micro_usd=2000,
            models=["GPT-6.1 Sol"],
            scenarios=["scenario_b1_normal"],
            repetitions=1,
            custom_key_path=self.key_path,
            max_request_micro_usd=2000,
            endpoint_path="/v1/responses",
            request_params_scope=params,
        )
        ok_match, _ = validate_execution_ticket(
            ticket, "real", "B", 2000, ["GPT-6.1 Sol"], ["scenario_b1_normal"], 1,
            custom_key_path=self.key_path, max_request_micro_usd=2000,
            endpoint_path="/v1/responses", request_params_scope=params,
        )
        self.assertTrue(ok_match)

        ok_wrong_ep, _ = validate_execution_ticket(
            ticket, "real", "B", 2000, ["GPT-6.1 Sol"], ["scenario_b1_normal"], 1,
            custom_key_path=self.key_path, max_request_micro_usd=2000,
            endpoint_path="/v1/chat/completions", request_params_scope=params,
        )
        self.assertFalse(ok_wrong_ep)

        tampered_params = dict(params, store=True)
        ok_wrong_param, _ = validate_execution_ticket(
            ticket, "real", "B", 2000, ["GPT-6.1 Sol"], ["scenario_b1_normal"], 1,
            custom_key_path=self.key_path, max_request_micro_usd=2000,
            endpoint_path="/v1/responses", request_params_scope=tampered_params,
        )
        self.assertFalse(ok_wrong_param)

        # 8c: Runtime dispatch guard blocks mismatched client protocol/params BEFORE any HTTP POST
        auth_cfg = self._make_config(api_protocol="responses", use_streaming=True, responses_store=False, responses_temperature=None)
        _, _, res_id, wc = self._acquire_scoped_reservation(auth_cfg, self.sol_model, self.scenario_b1, rep=1)

        mismatch_configs = [
            ("wrong_endpoint_chat", self._make_config(api_protocol="chat_completions", use_streaming=True)),
            ("wrong_stream_false", self._make_config(api_protocol="responses", use_streaming=False, responses_store=False)),
            ("wrong_store_true", self._make_config(api_protocol="responses", use_streaming=True, responses_store=True)),
            ("wrong_temperature_set", self._make_config(api_protocol="responses", use_streaming=True, responses_store=False, responses_temperature=0.2)),
        ]
        for label, bad_cfg in mismatch_configs:
            with self.subTest(mismatch=label):
                mock_sess = MagicMock()
                bad_client = FloodgateClient(config=bad_cfg, session=mock_sess, allow_retries=False)
                with self.assertRaises(SafetyBoundaryViolationError):
                    bad_client.generate_response(
                        model=self.sol_model,
                        scenario=self.scenario_b1,
                        repetition_index=1,
                        reservation_id=res_id,
                        db=self.db,
                        worst_case_micro_usd=wc,
                    )
                mock_sess.post.assert_not_called()

        # Verify blocked mismatch dispatches NEVER set dispatched_to_network=1, then release unsent hold
        with self.db._get_connection() as conn:
            row_unsent = conn.execute(
                "SELECT status, dispatched_to_network FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
        self.assertEqual(row_unsent["status"], "PENDING")
        self.assertEqual(row_unsent["dispatched_to_network"], 0)
        self.db.settle_reservation(res_id, status="RELEASED", actual_billed_micro_usd=0, run_id=None)

        # 8d: Payload builder options (`store=None` omits field, `temperature=0.2` includes field)
        p_omit = _build_responses_payload("gpt-6.1-sol", self.scenario_b1, True, None, 0.2)
        self.assertNotIn("store", p_omit)
        self.assertEqual(p_omit["temperature"], 0.2)
        self.assertNotIn("stream_options", p_omit)

        # 8e: Non-streaming Responses HTTP 200 happy path & missing-usage fail-closed
        ns_cfg = self._make_config(api_protocol="responses", use_streaming=False)
        _, _, res_ns1, wc_ns1 = self._acquire_scoped_reservation(ns_cfg, self.sol_model, self.scenario_b1, rep=2)
        mock_sess = MagicMock()
        mock_sess.post.return_value = FakeStreamingResponse(
            status_code=200,
            headers={"Content-Type": "application/json"},
            json_data={
                "id": "resp_ns_ok",
                "object": "response",
                "status": "completed",
                "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Hello Responses!"}]}],
                "usage": {"input_tokens": 500, "output_tokens": 100, "total_tokens": 600},
            },
        )
        rec_ns = FloodgateClient(config=ns_cfg, session=mock_sess, allow_retries=False).generate_response(
            model=self.sol_model, scenario=self.scenario_b1, repetition_index=2,
            reservation_id=res_ns1, db=self.db, worst_case_micro_usd=wc_ns1,
        )
        self.assertEqual(rec_ns.status, "completed")
        self.assertEqual(rec_ns.response_text, "Hello Responses!")
        self.assertEqual(rec_ns.metrics.input_tokens, 500)
        self.assertEqual(rec_ns.metrics.output_tokens, 100)

        # Non-streaming Responses omitting usage MUST fail closed (no invented tokens)
        _, _, res_ns2, wc_ns2 = self._acquire_scoped_reservation(ns_cfg, self.sol_model, self.scenario_b1, rep=3)
        mock_sess.post.return_value = FakeStreamingResponse(
            status_code=200,
            headers={"Content-Type": "application/json"},
            json_data={
                "id": "resp_ns_no_usage",
                "status": "completed",
                "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "No usage"}]}],
            },
        )
        rec_ns_fail = FloodgateClient(config=ns_cfg, session=mock_sess, allow_retries=False).generate_response(
            model=self.sol_model, scenario=self.scenario_b1, repetition_index=3,
            reservation_id=res_ns2, db=self.db, worst_case_micro_usd=wc_ns2,
        )
        self.assertEqual(rec_ns_fail.status, "failed_unresolved")
        self.assertIsNone(rec_ns_fail.response_text)

    # -------------------------------------------------------------------------
    # TEST 9: Strictly 1 POST, 0 retries, allow_redirects=False, CLI & config wiring
    # -------------------------------------------------------------------------
    def test_09_single_post_no_retries_no_redirects_and_cli_config_wiring(self):
        http_error_cases = [
            (400, "RELEASED", "failed"),
            (429, "UNRESOLVED_LIABILITY", "failed_unresolved"),
            (524, "UNRESOLVED_LIABILITY", "failed_unresolved"),
            (307, "UNRESOLVED_LIABILITY", "failed_unresolved"),
        ]
        for idx, (status_code, expected_res_status, expected_run_status) in enumerate(http_error_cases, start=1):
            with self.subTest(http_status=status_code):
                cfg = self._make_config(api_protocol="responses", use_streaming=True)
                _, _, res_id, wc = self._acquire_scoped_reservation(cfg, self.sol_model, self.scenario_b1, rep=idx)
                mock_sess = MagicMock()
                mock_sess.post.return_value = FakeStreamingResponse(
                    status_code=status_code,
                    headers={"Content-Type": "application/json"},
                    json_data={"error": {"message": f"HTTP {status_code} failure"}},
                )
                client = FloodgateClient(config=cfg, session=mock_sess, allow_retries=False)
                rec = client.generate_response(
                    model=self.sol_model, scenario=self.scenario_b1, repetition_index=idx,
                    reservation_id=res_id, db=self.db, worst_case_micro_usd=wc,
                )
                self.assertEqual(mock_sess.post.call_count, 1)
                args, kwargs = mock_sess.post.call_args
                self.assertTrue(args[0].endswith("/v1/responses"))
                self.assertIs(kwargs["allow_redirects"], False)
                self.assertIs(kwargs["stream"], True)
                self.assertEqual(rec.status, expected_run_status)
                self.assertIsNone(rec.response_text)
                res_row = [r for r in self.db.get_spending_reservations() if r["reservation_id"] == res_id][0]
                self.assertEqual(res_row["status"], expected_res_status)

        # Config validation rejects invalid protocol/store/temperature
        with self.assertRaises(ValueError):
            BenchmarkConfig.load_stage2(api_protocol="invalid_proto")
        with self.assertRaises(ValueError):
            BenchmarkConfig.load_stage2(api_protocol="responses", responses_store="maybe")
        with self.assertRaises(ValueError):
            BenchmarkConfig.load_stage2(api_protocol="responses", responses_temperature=5.0)
        cfg_s2 = BenchmarkConfig.load_stage2(
            use_streaming=True, api_protocol="responses", responses_store=None, responses_temperature=0.2
        )
        self.assertEqual(cfg_s2.api_protocol, "responses")
        self.assertIsNone(cfg_s2.responses_store)
        self.assertEqual(cfg_s2.responses_temperature, 0.2)
        self.assertEqual(cfg_s2.max_retries, 0)
        self.assertEqual(cfg_s2.default_timeout_seconds, 240.0)

        # CLI `cmd_run` wiring with --api-protocol responses binds scope into execution_tickets & dispatches /v1/responses
        cli_db_path = self.tmpdir / "cli_responses.db"
        base_cfg = self._make_config(api_protocol="chat_completions", use_streaming=False)
        _write_verified_stage2_evidence(self.evidence_path, self.key_path, base_cfg)

        captured_client_cfg: Dict[str, Any] = {}
        fake_ok_stream = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_frame(
                    "response.completed",
                    {
                        "type": "response.completed",
                        "response": {
                            "id": "resp_cli",
                            "status": "completed",
                            "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "# Decision\n\nApproved."}]}],
                            "usage": {"input_tokens": 300, "output_tokens": 50, "total_tokens": 350},
                        },
                    },
                )
            ],
        )

        orig_init = FloodgateClient.__init__

        def _capture_init(client_self, config=None, session=None, allow_retries=None):
            mock_s = MagicMock()
            mock_s.post.return_value = fake_ok_stream
            orig_init(client_self, config=config, session=mock_s, allow_retries=allow_retries)
            captured_client_cfg["config"] = client_self.config
            captured_client_cfg["session"] = mock_s

        ns = argparse.Namespace(
            db=str(cli_db_path),
            real=True,
            smoke=False,
            no_retry=True,
            confirmed_budget=0.002,
            max_request_budget=0.002,
            timeout=240.0,
            stream=True,
            no_stream_include_usage=False,
            api_protocol="responses",
            responses_store="false",
            responses_temperature="omit",
            operator_key_file=str(self.key_path),
            group="B",
            model="gpt-6.1-sol",
            scenario="scenario_b1_normal",
            repetition=1,
            randomize=False,
            seed=42,
        )
        buf = io.StringIO()
        cli = private_benchmark("cli")
        with patch.object(FloodgateClient, "__init__", _capture_init), redirect_stdout(buf):
            cli.cmd_run(ns, base_cfg)

        out = buf.getvalue()
        self.assertIn("/v1/responses", out)
        self.assertIn("RESPONSES-SSE-STREAM", out)
        self.assertEqual(captured_client_cfg["config"].api_protocol, "responses")
        self.assertIs(captured_client_cfg["config"].responses_store, False)
        self.assertIsNone(captured_client_cfg["config"].responses_temperature)
        self.assertEqual(captured_client_cfg["session"].post.call_count, 1)
        self.assertTrue(captured_client_cfg["session"].post.call_args[0][0].endswith("/v1/responses"))

        # Verify DB persisted request_scope_json on execution_tickets
        cli_db = BenchmarkDB(str(cli_db_path))
        with cli_db._get_connection() as conn:
            t_row = conn.execute("SELECT request_scope_json, status FROM execution_tickets").fetchone()
        self.assertIsNotNone(t_row)
        self.assertEqual(t_row["status"], "COMPLETED")
        scope_obj = json.loads(t_row["request_scope_json"])
        self.assertEqual(scope_obj["endpoint_path"], "/v1/responses")
        self.assertEqual(scope_obj["request_params_scope"]["api_protocol"], "responses")
        self.assertEqual(scope_obj["request_params_scope"]["max_output_tokens"], 4096)
        self.assertIs(scope_obj["request_params_scope"]["store"], False)
        self.assertIsNone(scope_obj["request_params_scope"]["temperature"])

    # -------------------------------------------------------------------------
    # TEST 10: Default Chat Completions behavior remains 100% unchanged
    # -------------------------------------------------------------------------
    def test_10_original_chat_completions_behavior_unchanged(self):
        default_cfg = BenchmarkConfig.load()
        self.assertEqual(default_cfg.api_protocol, "chat_completions")

        cfg_chat = self._make_config(api_protocol="chat_completions", use_streaming=True)
        _, _, res_id, wc = self._acquire_scoped_reservation(cfg_chat, self.luna_model, self.scenario_a1, rep=1)
        chat_frames = [
            b'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"{\\"ok\\": true}"},"finish_reason":null}]}\n\n',
            b'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
            b'data: {"choices":[],"usage":{"prompt_tokens":150,"completion_tokens":20,"total_tokens":170}}\n\n',
            b"data: [DONE]\n\n",
        ]
        mock_sess = MagicMock()
        mock_sess.post.return_value = FakeStreamingResponse(status_code=200, chunks=chat_frames)
        client = FloodgateClient(config=cfg_chat, session=mock_sess, allow_retries=False)
        rec = client.generate_response(
            model=self.luna_model, scenario=self.scenario_a1, repetition_index=1,
            reservation_id=res_id, db=self.db, worst_case_micro_usd=wc,
        )
        self.assertEqual(rec.status, "completed")
        self.assertEqual(rec.response_text, '{"ok": true}')
        self.assertEqual(rec.metrics.input_tokens, 150)
        self.assertEqual(rec.metrics.output_tokens, 20)

        call_url = mock_sess.post.call_args[0][0]
        call_payload = mock_sess.post.call_args[1]["json"]
        self.assertTrue(call_url.endswith("/v1/chat/completions"))
        self.assertIn("messages", call_payload)
        self.assertEqual(call_payload["max_tokens"], 4096)
        self.assertEqual(call_payload["temperature"], 0.2)
        self.assertEqual(call_payload["stream_options"], {"include_usage": True})
        self.assertNotIn("input", call_payload)
        self.assertNotIn("max_output_tokens", call_payload)
        self.assertNotIn("store", call_payload)

    def test_11_two_wave_schedule_and_failure_isolation_policy(self):
        RunPlanner = private_benchmark("runner.planner").RunPlanner
        build_two_wave_candidate_schedule = private_benchmark("runner.executor").build_two_wave_candidate_schedule
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        planner = RunPlanner()
        all_30 = planner.generate_plan(group_filter="all", randomize=True, seed=42, repetition_filter=1)
        w1, w2 = build_two_wave_candidate_schedule(all_30, suspended_candidates={"gpt-6.1-sol"})
        self.assertEqual(len(w1), 9)
        self.assertEqual(len(w2), 18)
        self.assertTrue(all(r.scenario_id.endswith("_normal") for r in w1))
        self.assertTrue(all(not r.scenario_id.endswith("_normal") for r in w2))
        self.assertTrue(all(r.candidate_id != "gpt-6.1-sol" for r in w1 + w2))

        # Model unavailable with settled quota -> suspend candidate, do not stop campaign
        from models import RunRecord
        rec_unavail = RunRecord(
            run_id="r-unavail",
            group="B",
            model_name="GPT-6.1 Sol",
            model_id="gpt-6.1-sol",
            scenario_id="scenario_b1_normal",
            repetition_index=1,
            status="failed_unresolved",
            error_message='HTTP 500: {"error":{"code":"model_unavailable","message":"temporarily unavailable"}}',
        )
        # R3 Rule 1: 1st & 2nd transient model_unavailable failures CANNOT suspend/declare DOWN;
        # 3rd documented fresh transient failure establishes temporary route unavailability only.
        cls_unavail_1 = classify_campaign_run_failure_isolation(
            rec_unavail, http_status=500, settlement_status="SETTLED", fresh_transient_failures=1
        )
        self.assertEqual(cls_unavail_1["action"], "RETRY_AFTER_DELAY")
        self.assertEqual(cls_unavail_1["availability_status"], "RETRY_REQUIRED")
        self.assertFalse(cls_unavail_1["suspend_candidate"])
        self.assertFalse(cls_unavail_1["stop_campaign"])

        cls_unavail_2 = classify_campaign_run_failure_isolation(
            rec_unavail, http_status=500, settlement_status="SETTLED", fresh_transient_failures=2
        )
        self.assertEqual(cls_unavail_2["action"], "RETRY_AFTER_DELAY")
        self.assertEqual(cls_unavail_2["availability_status"], "RETRY_REQUIRED")
        self.assertFalse(cls_unavail_2["suspend_candidate"])

        cls_unavail = classify_campaign_run_failure_isolation(
            rec_unavail, http_status=500, settlement_status="SETTLED", fresh_transient_failures=3
        )
        self.assertEqual(cls_unavail["action"], "SUSPEND_CANDIDATE")
        self.assertEqual(cls_unavail["category"], "model_unavailable")
        self.assertEqual(cls_unavail["availability_status"], "TEMPORARILY_UNAVAILABLE")
        self.assertTrue(cls_unavail["temporary_route_unavailability"])
        self.assertFalse(cls_unavail["permanent_model_failure"])
        self.assertTrue(cls_unavail["suspend_candidate"])
        self.assertFalse(cls_unavail["stop_campaign"])

        # Completed run (even if model-quality score is low) -> keep operational
        rec_ok = RunRecord(
            run_id="r-ok",
            group="A",
            model_name="GPT-6 Luna",
            model_id="gpt-6-luna",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            response_text='{"ok": false}',
        )
        cls_ok = classify_campaign_run_failure_isolation(rec_ok, http_status=200, settlement_status="SETTLED")
        self.assertEqual(cls_ok["action"], "CONTINUE_OPERATIONAL")
        self.assertFalse(cls_ok["suspend_candidate"])
        self.assertFalse(cls_ok["stop_campaign"])

        # Unsettled quota or HTTP 401 or systemic streak -> stop campaign
        cls_unsettled = classify_campaign_run_failure_isolation(rec_ok, http_status=200, settlement_status="IN_FLIGHT_UNSETTLED")
        self.assertTrue(cls_unsettled["stop_campaign"])
        cls_auth = classify_campaign_run_failure_isolation(rec_unavail, http_status=401, settlement_status="SETTLED")
        self.assertTrue(cls_auth["stop_campaign"])
        cls_sys = classify_campaign_run_failure_isolation(
            rec_unavail, http_status=500, settlement_status="SETTLED",
            consecutive_distinct_model_failures=4, max_consecutive_distinct_model_failures=4,
        )
        self.assertTrue(cls_sys["stop_campaign"])
        self.assertEqual(cls_sys["category"], "systemic_provider_failure")


if __name__ == "__main__":
    unittest.main()
