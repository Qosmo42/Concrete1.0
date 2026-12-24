"""Offline regression & safety test suite for bounded Stage 2 SSE streaming transport.

Zero network calls. Zero writes to historical `benchmark.db`, `results/*`, Stage 1
`gate_b_smoke_real.db`, or Stage 2 `stage2_real.db`.

Proves all 10 required synthetic streaming scenarios plus Stage 2 safeguards:
 1. Successful streamed JSON response with usage (fragmented chunks, split UTF-8/CRLF,
    comment/heartbeat lines, reasoning_content ignored, exact Decimal minimum_usd).
 2. Successful streamed response without usage, requiring safe single-flight quota
    reconciliation (no invented tokens, conservative UNRESOLVED_LIABILITY hold before
    reconciliation, atomic COMMITTED transition only after settled positive quota delta).
 3. Usage-only final event with empty `choices: []` after `finish_reason`.
 4. Early provider HTTP error before streaming starts (400, 429 zero/partial, 500, 524, 307).
 5. Premature disconnect after partial output (ChunkedEncodingError, ConnectionError,
    abrupt TCP EOF mid-frame).
 6. Missing `[DONE]` or missing/abnormal `finish_reason` or empty content.
 7. Malformed SSE or provider error event (`event: error`, JSON `{"error": ...}`,
    malformed JSON, non-SSE HTML body/framing, mid-stream partial-billed error).
 8. Timeout during streaming (socket `ReadTimeout` mid-stream and slow-drip wall-clock timeout).
 9. No retries, no redirects, strictly one POST, `SingleFlightKeyLock` held across stream,
    CLI `--stream` / `--no-stream-include-usage` plumbing, and scoped ticket ceilings.
10. Correct scoring only after complete and valid output (reconstructed byte-for-byte for
    `EvaluationEngine`), plus strict prevention of automatic replay of failed Stage 2
    Kimi Run 01 (`kimi-k3.1-pro` / `scenario_b2_complex` / rep `1`).
"""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional
from unittest.mock import MagicMock, patch

import requests
from urllib3.exceptions import ReadTimeoutError as Urllib3ReadTimeoutError

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import FloodgateClient
from config import BenchmarkConfig
from models import RunRecord
from registry import ModelRegistry, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL
from runner.guard import (
    DuplicateDispatchException,
    calculate_request_cost_upper_bound_micro_usd,
    get_or_create_operator_secret,
    issue_execution_ticket,
    usd_to_micro_usd_ceiling,
)
from runner.quota_reconciliation import (
    ConcurrentBenchmarkKeyError,
    QuotaSnapshot,
    QuotaSettlementResult,
    SingleFlightKeyLock,
    poll_settled_quota_snapshot,
    reconcile_run_with_quota_ledger,
)
from storage.db import BenchmarkDB
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


# Stage 2 observed 2026-11-22 Standard catalog fixture (strictly offline; zero network calls)
STAGE2_OFFLINE_CATALOG = {
    "gpt-6-luna": {
        "provider_id": "gpt-6-luna",
        "rate": "0.008167873672747073237135",
        "minimum_usd": "0.000272262455758235774571",
    },
    "deepseek-v4.1-flash": {
        "provider_id": "deepseek-v4.1-flash",
        "rate": "0.010890498230329431",
        "minimum_usd": "0.000272262455758235774571",
    },
    "claude-haiku-5.5": {
        "provider_id": "claude-haiku-5-5",
        "aliases": ["claude-haiku-5.5"],
        "rate": "0.040839368363735370",
        "minimum_usd": "0.000272262455758235774571",
    },
    "glm-5.3-flash": {
        "provider_id": "glm-5.3-flash",
        "rate": "0.013613122787911788",
        "minimum_usd": "0.000272262455758235774571",
    },
    "gpt-6.1-sol": {
        "provider_id": "gpt-6.1-sol",
        "rate": "0.095291859515382520",
        "minimum_usd": "0.000272262455758235774571",
    },
    "kimi-k3.1-pro": {
        "provider_id": "kimi-k3.1-pro",
        "rate": "0.068065613939558943642799",
        "minimum_usd": "0.000272262455758235774571",
    },
    "claude-opus-5.5": {
        "provider_id": "claude-opus-5-5",
        "aliases": ["claude-opus-5.5"],
        "rate": "0.136131227879117887285598",
        "minimum_usd": "0.002722624557582357745712",
    },
    "gpt-6-astra": {
        "provider_id": "gpt-6-astra",
        "rate": "0.217809964606588600",
        "minimum_usd": "0.000272262455758235774571",
    },
    "gpt-6.1-terra": {
        "provider_id": "gpt-6.1-terra",
        "rate": "0.040839368363735370",
        "minimum_usd": "0.000272262455758235774571",
    },
    "gemini-4-argon": {
        "provider_id": "gemini-4-argon",
        "rate": "0.108904982303294300",
        "minimum_usd": "0.000272262455758235774571",
    },
}


class FakeStreamingResponse:
    """Synthetic HTTP streaming response with deterministic byte chunking and close tracking."""

    def __init__(
        self,
        status_code: int = 200,
        headers: Optional[Dict[str, str]] = None,
        chunks: Optional[Iterable[Any]] = None,
        chunk_factory: Optional[Callable[[], Iterable[Any]]] = None,
        text: str = "",
        json_data: Optional[Any] = None,
    ):
        self.status_code = status_code
        self.headers = headers if headers is not None else {"Content-Type": "text/event-stream; charset=utf-8"}
        self._chunks = list(chunks) if chunks is not None else []
        self._chunk_factory = chunk_factory
        self._json_data = json_data
        if text:
            self._raw_text = text
        elif json_data is not None:
            self._raw_text = json.dumps(json_data)
        else:
            self._raw_text = ""
        self.content = self._raw_text.encode("utf-8")
        self.closed = False

    @property
    def text(self) -> str:
        ct = str(self.headers.get("Content-Type") or self.headers.get("content-type") or "").lower()
        if self.status_code == 200 and ct.startswith("text/event-stream"):
            raise AssertionError(
                "SSE streaming parser accessed resp.text on an HTTP 200 text/event-stream response, "
                "which would eagerly drain the entire streaming body before incremental parsing."
            )
        return self._raw_text

    def iter_content(self, chunk_size: int = 4096):
        if self._chunk_factory is not None:
            yield from self._chunk_factory()
            return
        for ch in self._chunks:
            if isinstance(ch, BaseException):
                raise ch
            yield ch

    def json(self):
        if self._json_data is not None:
            return self._json_data
        return json.loads(self._raw_text)

    def close(self):
        self.closed = True


def _make_json_resp(status_code: int, headers=None, json_data=None, text: str = ""):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = headers if headers is not None else {}
    resp.text = text
    resp.content = text.encode("utf-8") if isinstance(text, str) else b""
    if json_data is not None:
        resp.json.return_value = json_data
        if not text:
            s = json.dumps(json_data)
            resp.text = s
            resp.content = s.encode("utf-8")
    else:
        resp.json.side_effect = ValueError("No JSON body")
    return resp


def _write_verified_stage2_evidence(evidence_path: Path, key_path: Path, cfg: BenchmarkConfig) -> str:
    secret = get_or_create_operator_secret(key_path)
    now_ts = int(time.time())
    offerings = []
    availability = {}
    v1_models = []
    for cid, spec in STAGE2_OFFLINE_CATALOG.items():
        pid = spec["provider_id"]
        rate = spec["rate"]
        off = {
            "model": pid,
            "routing_group": "Standard",
            "unit": "per 1M tokens",
            "currency": "USD",
            "inputPrice": rate,
            "completionPrice": rate,
            "cacheReadPrice": rate,
            "cacheCreationPrice": rate,
            "cacheCreation1hPrice": rate,
            "minimum_usd": spec["minimum_usd"],
        }
        if "aliases" in spec:
            off["aliases"] = list(spec["aliases"])
        offerings.append(off)
        availability[pid] = {
            "Standard": {
                "verified": True,
                "available": True,
                "endpoints": ["/v1/chat/completions"],
            }
        }
        v1_models.append({"id": pid, "object": "model"})

    models_payload = {"object": "list", "data": v1_models}
    models_resp = _make_json_resp(200, headers={"content-type": "application/json"}, json_data=models_payload)
    models_resp.url = "https://api.floodgate.dev/v1/models"
    payg_payload = {
        "success": True,
        "data": {
            "catalog": {
                "version": "catalog-stage2-streaming-offline-fixture",
                "currency": "USD",
                "fx_derived": True,
                "offerings": offerings,
                "updated_at": now_ts,
            },
            "availability": availability,
        },
    }
    payg_resp = _make_json_resp(200, headers={"content-type": "application/json"}, json_data=payg_payload)
    payg_resp.url = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL

    mock_get = MagicMock()
    mock_get.get.side_effect = lambda url, **kwargs: models_resp if "/v1/models" in url else payg_resp
    reg = ModelRegistry(load_evidence=False)
    outcome = reg.verify_from_official_sources(
        config=cfg,
        evidence_path=evidence_path,
        operator_secret=secret,
        key_path=key_path,
        session=mock_get,
        current_time=now_ts,
        include_payg_catalog=True,
        include_pricing_page=False,
        verify_fx_stability=False,
    )
    assert outcome["status"] == "success", f"Fixture verification failed: {outcome}"
    return secret


def _chunk_bytes(raw: bytes, chunk_size: int = 19) -> List[bytes]:
    """Splits a raw SSE payload into arbitrary small byte slices to stress partial frames & UTF-8 splits."""
    return [raw[i:i + chunk_size] for i in range(0, len(raw), chunk_size)]


def _sse_data(obj: Any, sep: str = "\n\n") -> bytes:
    if isinstance(obj, str):
        return f"data: {obj}{sep}".encode("utf-8")
    return f"data: {json.dumps(obj, ensure_ascii=False)}{sep}".encode("utf-8")


class TestStage2StreamingTransport(unittest.TestCase):
    """Offline verification of all 10 streaming scenarios and Stage 2 safety invariants."""

    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="stage2_stream_test_")
        self.db_path = str(Path(self.tmp_dir) / "stream_test.db")
        self.key_path = Path(self.tmp_dir) / "operator.key"
        self.evidence_path = Path(self.tmp_dir) / "catalog_evidence.json"
        self.lock_dir = Path(self.tmp_dir) / "locks"

        self._orig_env = {
            k: os.environ.get(k)
            for k in (
                "BENCHMARK_CATALOG_EVIDENCE_PATH",
                "BENCHMARK_OPERATOR_KEY_PATH",
                "BENCHMARK_TIMEOUT",
                "BENCHMARK_MAX_RETRIES",
                "BENCHMARK_MAX_BUDGET_USD",
                "BENCHMARK_MAX_REQUEST_BUDGET_USD",
                "BENCHMARK_USE_STREAMING",
                "BENCHMARK_STREAM_INCLUDE_USAGE",
                "BENCHMARK_STREAM_CONNECT_TIMEOUT",
                "BENCHMARK_STREAM_READ_TIMEOUT",
                "BENCHMARK_LOCK_DIR",
                "FLOODGATE_API_KEY",
            )
        }
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_LOCK_DIR"] = str(self.lock_dir)
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"
        os.environ["BENCHMARK_TIMEOUT"] = "240.0"

        self.cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-stage2-stream-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
            quota_units_per_usd=500_000.0,
            default_timeout_seconds=240.0,
            max_retries=0,
            retry_backoff_base=0.01,
            use_streaming=True,
            stream_include_usage=True,
            max_budget_usd=0.10,
            max_request_budget_usd=0.015,
        )
        self.secret = _write_verified_stage2_evidence(self.evidence_path, self.key_path, self.cfg)
        self.db = BenchmarkDB(self.db_path)

        self.loader = SampleScenarios()
        self.sc_a1 = self.loader.get("scenario_a1_normal")
        self.sc_b1 = self.loader.get("scenario_b1_normal")
        self.sc_b2 = self.loader.get("scenario_b2_complex")

        reg = ModelRegistry()
        self.luna = reg.get("gpt-6-luna")
        self.sol = reg.get("gpt-6.1-sol")
        self.kimi = reg.get("kimi-k3.1-pro")
        self.opus = reg.get("claude-opus-5.5")

    def tearDown(self):
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def _reserve(self, db: BenchmarkDB, model, scenario, rep: int = 1, ticket_id: str = "t-stream") -> tuple[str, int]:
        bound = calculate_request_cost_upper_bound_micro_usd(model, scenario)
        res_id = db.acquire_reservation(
            ticket_id=ticket_id,
            session_id=f"s-{ticket_id}",
            model_id=model.candidate_id,
            scenario_id=scenario.id,
            repetition_index=rep,
            worst_case_micro_usd=bound,
            budget_ceiling_micro_usd=100_000,
            max_request_micro_usd=15_000,
            single_flight=True,
        )
        return res_id, bound

    # =========================================================================
    # TEST 1: Successful streamed JSON response with usage (fragmented chunks,
    #         split UTF-8/CRLF, comment heartbeats, reasoning_content, minimum_usd)
    # =========================================================================

    def test_01_successful_streamed_json_response_with_usage_and_fragmented_frames(self):
        """Proves full SSE reconstruction across fragmented chunks, UTF-8/CRLF splits, heartbeats, and minimum_usd."""
        expected_json_obj = {
            "summary": "Phase 1 — budget verified (€100 -> $110)",
            "tasks": ["verify", "deploy"],
            "confidence": 0.96,
        }
        expected_text = json.dumps(expected_json_obj, ensure_ascii=False)
        p1, p2, p3 = expected_text[:25], expected_text[25:55], expected_text[55:]

        # Build SSE stream with:
        # - comment heartbeat lines (`: keepalive`, `: ping`)
        # - CRLF (\r\n\r\n) and LF (\n\n) delimiters
        # - reasoning_content delta that MUST NOT leak into final response_text
        # - multi-line `data:` event
        # - content split mid-UTF-8 em-dash/euro across small 11-byte network reads
        # - final usage event with prompt/completion/reasoning/cached tokens + [DONE]
        multi_line_chunk = (
            "data: {\"id\":\"chatcmpl-1\",\"choices\":[{\"index\":0,\r\n"
            f"data: \"delta\":{{\"content\":{json.dumps(p2, ensure_ascii=False)}}},\"finish_reason\":null}}]}}\r\n\r\n"
        ).encode("utf-8")

        raw_stream = b"".join([
            b": keepalive before first token\r\n",
            b": ping\n",
            _sse_data({
                "id": "chatcmpl-1",
                "choices": [{"index": 0, "delta": {"role": "assistant", "reasoning_content": "Internal chain of thought"}, "finish_reason": None}],
                "usage": None,
            }, sep="\r\n\r\n"),
            _sse_data({
                "id": "chatcmpl-1",
                "choices": [{"index": 0, "delta": {"content": p1}, "finish_reason": None}],
            }, sep="\r\n\r\n"),
            b": mid-stream heartbeat\n\n",
            multi_line_chunk,
            _sse_data({
                "id": "chatcmpl-1",
                "choices": [{"index": 0, "delta": {"content": p3}, "finish_reason": "stop"}],
                "usage": {
                    "prompt_tokens": 500,
                    "completion_tokens": 1200,
                    "total_tokens": 1700,
                    "completion_tokens_details": {"reasoning_tokens": 250},
                    "prompt_tokens_details": {"cached_tokens": 100},
                },
            }, sep="\n\n"),
            b"data: [DONE]\r\n\r\n",
        ])

        # Slice at 11-byte boundaries so UTF-8 multibyte chars and \r\n are guaranteed split mid-sequence
        fake_resp = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(raw_stream, chunk_size=11))
        sess = MagicMock()
        sess.post.return_value = fake_resp

        res_id, bound = self._reserve(self.db, self.luna, self.sc_a1, rep=1, ticket_id="t-ok1")
        client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)
        run = client.generate_response(
            model=self.luna, scenario=self.sc_a1, repetition_index=1,
            reservation_id=res_id, db=self.db, worst_case_micro_usd=bound,
        )

        self.assertTrue(fake_resp.closed)
        self.assertEqual(sess.post.call_count, 1)
        call_kw = sess.post.call_args.kwargs
        self.assertIs(call_kw.get("stream"), True)
        self.assertIs(call_kw.get("allow_redirects"), False)
        self.assertEqual(call_kw.get("timeout"), (30.0, 60.0))
        self.assertIs(call_kw["json"].get("stream"), True)
        self.assertEqual(call_kw["json"].get("stream_options"), {"include_usage": True})
        self.assertEqual(call_kw["headers"].get("Accept"), "text/event-stream")

        self.assertEqual(run.status, "completed")
        self.assertEqual(run.response_text, expected_text)
        self.assertEqual(json.loads(run.response_text), expected_json_obj)
        self.assertNotIn("Internal chain of thought", run.response_text)
        self.assertEqual(run.metrics.input_tokens, 500)
        self.assertEqual(run.metrics.output_tokens, 1200)
        self.assertEqual(run.metrics.total_tokens, 1700)
        self.assertEqual(run.metrics.reasoning_tokens, 250)
        self.assertEqual(run.metrics.cache_read_tokens, 100)
        self.assertEqual(run.metrics.retry_count, 0)

        # gpt-6-luna 1,700 tokens ($0.000013885) < minimum_usd ($0.000272262...) -> exact Decimal minimum_usd floor (273 u$)
        expected_min = Decimal(STAGE2_OFFLINE_CATALOG["gpt-6-luna"]["minimum_usd"])
        expected_micro = usd_to_micro_usd_ceiling(expected_min)
        self.assertEqual(expected_micro, 273)
        self.assertAlmostEqual(run.cost.estimated_cost_usd, float(expected_min), places=12)
        self.assertFalse(run.cost.is_actual_billed)
        with self.db._get_connection() as conn:
            row = conn.execute(
                "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
            self.assertEqual(row["status"], "COMMITTED")
            self.assertEqual(row["actual_billed_micro_usd"], 273)

    # =========================================================================
    # TEST 2: Successful streamed response WITHOUT usage -> safe quota reconciliation
    # =========================================================================

    def test_02_successful_stream_without_usage_requires_safe_quota_reconciliation(self):
        """Complete SSE stream omitting usage never invents tokens, holds UNRESOLVED_LIABILITY, and reconciles safely."""
        valid_text = '{"decision":"approve","risk":"low"}'
        raw_stream = b"".join([
            _sse_data({"id": "c-nousage", "choices": [{"index": 0, "delta": {"role": "assistant"}, "finish_reason": None}]}),
            _sse_data({"id": "c-nousage", "choices": [{"index": 0, "delta": {"content": valid_text[:15]}, "finish_reason": None}]}),
            _sse_data({"id": "c-nousage", "choices": [{"index": 0, "delta": {"content": valid_text[15:]}, "finish_reason": "stop"}]}),
            b"data: [DONE]\n\n",
        ])

        fake_resp = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(raw_stream, chunk_size=23))
        sess = MagicMock()
        sess.post.return_value = fake_resp

        res_id, bound = self._reserve(self.db, self.sol, self.sc_b1, rep=1, ticket_id="t-nousage")
        client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)
        run = client.generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=1,
            reservation_id=res_id, db=self.db, worst_case_micro_usd=bound,
        )
        self.db.save_run(run, reservation_id=res_id)

        # 1. Reconstructed response is complete, with ZERO invented token counts or fabricated costs
        self.assertEqual(run.status, "completed")
        self.assertEqual(run.response_text, valid_text)
        self.assertIsNone(run.metrics.input_tokens)
        self.assertIsNone(run.metrics.output_tokens)
        self.assertIsNone(run.metrics.total_tokens)
        self.assertIsNone(run.cost.estimated_cost_usd)
        self.assertIsNone(run.cost.actual_billed_cost_usd)
        self.assertFalse(run.cost.is_actual_billed)

        # 2. Reservation is held conservatively as UNRESOLVED_LIABILITY (full worst-case bound) before reconciliation
        with self.db._get_connection() as conn:
            row = conn.execute(
                "SELECT status, actual_billed_micro_usd, reserved_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
            self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")
            self.assertIsNone(row["actual_billed_micro_usd"])
            self.assertEqual(row["reserved_micro_usd"], bound)

        fin_before = self.db.get_financial_summary(is_mock=False, include_cache_experiments=True)
        self.assertEqual(fin_before["cost_verification_status"], "UNVERIFIED")
        self.assertEqual(fin_before["unresolved_reservation_count"], 1)
        self.assertEqual(fin_before["unconfirmed_completed_runs"], 1)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), bound)

        # 3. Fail-closed checks: unsettled, non-single-flight, or zero quota delta CANNOT release UNRESOLVED_LIABILITY
        pre_snap = QuotaSnapshot(1000, 1_000_000, 415, 999_585, False, "sha-pre")
        unsettled = QuotaSettlementResult("IN_FLIGHT_UNSETTLED", pre_snap, (), None, False, 200, None, None, "fluctuating")
        res_unsettled = reconcile_run_with_quota_ledger(self.db, run, res_id, unsettled, single_flight_verified=True)
        self.assertFalse(res_unsettled["reconciled"])
        self.assertEqual(res_unsettled["action"], "DEFERRED_IN_FLIGHT_UNSETTLED")

        zero_settled = QuotaSettlementResult(
            "SETTLED", pre_snap, (pre_snap, pre_snap), pre_snap, False, 0, 0, 0, "zero delta"
        )
        res_zero = reconcile_run_with_quota_ledger(self.db, run, res_id, zero_settled, single_flight_verified=True)
        self.assertFalse(res_zero["reconciled"])
        self.assertEqual(res_zero["action"], "DEFERRED_INCONSISTENT_OR_ZERO_DELTA")

        post_snap_hold = QuotaSnapshot(1002, 1_000_000, 620, 999_380, False, "sha-h")
        post_snap_final = QuotaSnapshot(1004, 1_000_000, 570, 999_430, False, "sha-f")
        settled_ok = QuotaSettlementResult(
            "SETTLED", pre_snap, (post_snap_hold, post_snap_final, post_snap_final),
            post_snap_final, True, 205, 155, 155, "settled after hold release"
        )
        res_not_sf = reconcile_run_with_quota_ledger(self.db, run, res_id, settled_ok, single_flight_verified=False)
        self.assertFalse(res_not_sf["reconciled"])
        self.assertEqual(res_not_sf["action"], "DEFERRED_NOT_SINGLE_FLIGHT")

        # 4. Verified single-flight settled positive quota delta (155 units = $0.000310 = 310 u$) reconciles cleanly
        res_ok = reconcile_run_with_quota_ledger(self.db, run, res_id, settled_ok, single_flight_verified=True)
        self.assertTrue(res_ok["reconciled"])
        self.assertEqual(res_ok["action"], "RECONCILED_UNRESOLVED_COMPLETED_STREAM")
        self.assertEqual(res_ok["confirmed_micro_usd"], 310)
        self.assertAlmostEqual(res_ok["confirmed_cost_usd"], 0.000310, places=8)
        self.assertTrue(res_ok["observed_inflight_hold_release"])

        with self.db._get_connection() as conn:
            row_after = conn.execute(
                "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
            self.assertEqual(row_after["status"], "COMMITTED")
            self.assertEqual(row_after["actual_billed_micro_usd"], 310)
            cost_row = conn.execute(
                "SELECT actual_billed_cost_usd, billed_quota_units, is_actual_billed FROM costs WHERE run_id = ?",
                (run.run_id,),
            ).fetchone()
            self.assertAlmostEqual(cost_row["actual_billed_cost_usd"], 0.000310, places=8)
            self.assertEqual(cost_row["billed_quota_units"], 155.0)
            self.assertEqual(cost_row["is_actual_billed"], 1)

        fin_after = self.db.get_financial_summary(is_mock=False, include_cache_experiments=True)
        self.assertEqual(fin_after["cost_verification_status"], "VERIFIED")
        self.assertEqual(fin_after["unresolved_reservation_count"], 0)
        self.assertEqual(fin_after["unconfirmed_completed_runs"], 0)
        self.assertAlmostEqual(fin_after["confirmed_billed_cost_usd"], 0.000310, places=6)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 310)

    # =========================================================================
    # TEST 3: Usage-only final event with empty `choices: []`
    # =========================================================================

    def test_03_usage_only_final_event_with_empty_choices(self):
        """Handles OpenAI/Floodgate pattern: finish_reason precedes final usage-only chunk with choices: []."""
        expected_content = '{"status":"ok","items":[1,2,3]}'
        raw_stream = b"".join([
            _sse_data({"id": "c-uonly", "choices": [{"index": 0, "delta": {"content": expected_content[:14]}, "finish_reason": None}], "usage": None}),
            _sse_data({"id": "c-uonly", "choices": [{"index": 0, "delta": {"content": expected_content[14:]}, "finish_reason": None}], "usage": None}),
            # Terminal choice chunk with finish_reason="stop" and empty delta
            _sse_data({"id": "c-uonly", "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}], "usage": None}),
            # Final usage-only chunk with empty choices=[]
            _sse_data({
                "id": "c-uonly",
                "choices": [],
                "usage": {
                    "prompt_tokens": 1200,
                    "completion_tokens": 3000,
                    "total_tokens": 4200,
                    "completion_tokens_details": {"reasoning_tokens": 800},
                },
            }),
            b"data: [DONE]\n\n",
        ])

        fake_resp = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(raw_stream, chunk_size=29))
        sess = MagicMock()
        sess.post.return_value = fake_resp

        res_id, bound = self._reserve(self.db, self.sol, self.sc_b1, rep=2, ticket_id="t-uonly")
        client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)
        run = client.generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=2,
            reservation_id=res_id, db=self.db, worst_case_micro_usd=bound,
        )

        self.assertEqual(run.status, "completed")
        self.assertEqual(run.response_text, expected_content)
        self.assertEqual(run.metrics.input_tokens, 1200)
        self.assertEqual(run.metrics.output_tokens, 3000)
        self.assertEqual(run.metrics.total_tokens, 4200)
        self.assertEqual(run.metrics.reasoning_tokens, 800)

        # gpt-6.1-sol: 4,200 tokens * $0.09529185951538252 / 1M = $0.0004002258 > minimum_usd ($0.000272262) -> 401 u$
        expected_dec = (Decimal("4200") / Decimal("1000000")) * Decimal(STAGE2_OFFLINE_CATALOG["gpt-6.1-sol"]["rate"])
        expected_micro = usd_to_micro_usd_ceiling(expected_dec)
        self.assertEqual(expected_micro, 401)
        with self.db._get_connection() as conn:
            row = conn.execute(
                "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
            self.assertEqual(row["status"], "COMMITTED")
            self.assertEqual(row["actual_billed_micro_usd"], 401)

    # =========================================================================
    # TEST 4: Early provider HTTP error before streaming starts
    # =========================================================================

    def test_04_early_provider_http_errors_before_streaming_starts(self):
        """Early non-200 HTTP errors (400, 429 zero/partial, 500, 524, 307) preserve exact G3 billing and 0 retries."""
        cases = [
            (
                "http_400_unsupported_stream_options",
                FakeStreamingResponse(
                    status_code=400,
                    headers={"Content-Type": "application/json"},
                    json_data={"error": {"message": "Unknown parameter: stream_options", "type": "invalid_request_error"}},
                ),
                "failed",
                "RELEASED",
                0,
                True,
            ),
            (
                "http_429_zero_billed",
                FakeStreamingResponse(
                    status_code=429,
                    headers={"Content-Type": "application/json", "x-billing-status": "not_charged"},
                    json_data={"error": "rate_limit", "charged": False, "usage": {"prompt_tokens": 0, "completion_tokens": 0}},
                ),
                "failed",
                "RELEASED",
                0,
                True,
            ),
            (
                "http_429_partial_billed",
                FakeStreamingResponse(
                    status_code=429,
                    headers={"Content-Type": "application/json"},
                    json_data={"error": "quota_mid", "partial_generation": True, "request_cost_usd": 0.00015},
                ),
                "failed",
                "COMMITTED",
                150,
                True,
            ),
            (
                "http_500_ambiguous",
                FakeStreamingResponse(status_code=500, headers={"Content-Type": "text/plain"}, text="Internal Error"),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_524_cloudflare_html",
                FakeStreamingResponse(status_code=524, headers={"Content-Type": "text/html"}, text="<!DOCTYPE html>524"),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_307_redirect_disabled",
                FakeStreamingResponse(
                    status_code=307,
                    headers={"Location": "https://other.example/v1/chat/completions"},
                    text="Redirect",
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
        ]

        for idx, (label, resp_obj, exp_status, exp_res_status, exp_micro, exp_actual) in enumerate(cases, start=1):
            sub_db = BenchmarkDB(str(Path(self.tmp_dir) / f"early_err_{idx}.db"))
            res_id, bound = self._reserve(sub_db, self.kimi, self.sc_b2, rep=1, ticket_id=f"t-e{idx}")
            sess = MagicMock()
            sess.post.return_value = resp_obj
            client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)

            with patch("client.floodgate.time.sleep") as mock_sleep:
                run = client.generate_response(
                    model=self.kimi, scenario=self.sc_b2, repetition_index=1,
                    reservation_id=res_id, db=sub_db, worst_case_micro_usd=bound,
                )

            with self.subTest(case=label):
                self.assertEqual(sess.post.call_count, 1)
                self.assertEqual(mock_sleep.call_count, 0)
                self.assertTrue(resp_obj.closed)
                self.assertEqual(run.status, exp_status)
                self.assertIsNone(run.response_text)
                self.assertEqual(run.cost.is_actual_billed, exp_actual)
                self.assertEqual(run.metrics.retry_count, 0)
                with sub_db._get_connection() as conn:
                    row = conn.execute(
                        "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                        (res_id,),
                    ).fetchone()
                    self.assertEqual(row["status"], exp_res_status)
                    self.assertEqual(row["actual_billed_micro_usd"], exp_micro)

    # =========================================================================
    # TEST 5: Premature disconnect after partial output
    # =========================================================================

    def test_05_premature_disconnect_after_partial_output_preserves_unresolved(self):
        """Mid-stream network drops or abrupt EOF after partial deltas NEVER complete and preserve UNRESOLVED_LIABILITY."""
        partial_prefix = _sse_data(
            {"id": "c-drop", "choices": [{"index": 0, "delta": {"content": '{"summary":"partial'}, "finish_reason": None}]}
        )
        disconnect_cases = [
            (
                "chunked_encoding_error_mid_stream",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[partial_prefix, requests.exceptions.ChunkedEncodingError("Connection broken mid-stream")],
                ),
            ),
            (
                "connection_reset_mid_stream",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[partial_prefix, requests.exceptions.ConnectionError("Peer reset connection")],
                ),
            ),
            (
                "abrupt_eof_mid_json_frame",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[partial_prefix, b'data: {"id":"c-drop","choices":[{"index":0,"delta":{"content":" trunc'],
                ),
            ),
        ]

        unscored_runs = []
        for idx, (label, fake_resp) in enumerate(disconnect_cases, start=1):
            sub_db = BenchmarkDB(str(Path(self.tmp_dir) / f"drop_{idx}.db"))
            res_id, bound = self._reserve(sub_db, self.kimi, self.sc_b2, rep=1, ticket_id=f"t-d{idx}")
            sess = MagicMock()
            sess.post.return_value = fake_resp
            client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)

            run = client.generate_response(
                model=self.kimi, scenario=self.sc_b2, repetition_index=1,
                reservation_id=res_id, db=sub_db, worst_case_micro_usd=bound,
            )
            sub_db.save_run(run, reservation_id=res_id)
            unscored_runs.append((label, run))

            with self.subTest(case=label):
                self.assertEqual(sess.post.call_count, 1)
                self.assertTrue(fake_resp.closed)
                self.assertEqual(run.status, "failed_unresolved")
                self.assertIsNone(run.response_text)
                self.assertFalse(run.cost.is_actual_billed)
                with sub_db._get_connection() as conn:
                    row = conn.execute(
                        "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                        (res_id,),
                    ).fetchone()
                    self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")
                    self.assertIsNone(row["actual_billed_micro_usd"])

                # Even with settled quota delta, reconcile_run_with_quota_ledger MUST preserve UNRESOLVED_LIABILITY
                pre = QuotaSnapshot(1000, 1_000_000, 415, 999_585, False, "p")
                post = QuotaSnapshot(1005, 1_000_000, 573, 999_427, False, "q")
                sett = QuotaSettlementResult("SETTLED", pre, (post, post), post, False, 158, 158, 158, "settled")
                rec = reconcile_run_with_quota_ledger(sub_db, run, res_id, sett, single_flight_verified=True)
                self.assertFalse(rec["reconciled"])
                self.assertEqual(rec["action"], "PRESERVED_UNRESOLVED")
                self.assertEqual(sub_db.get_effective_liability_micro_usd(), bound)

        # Benchmark scoring of the same runs (private evaluator): a partial stream is never scored.
        EvaluationEngine = private_benchmark("evaluator.engine").EvaluationEngine
        evaluator = EvaluationEngine()
        for label, run in unscored_runs:
            ev = evaluator.evaluate_run(run, self.sc_b2)
            with self.subTest(case=label, part="scoring"):
                self.assertFalse(ev.objective_passed)
                self.assertEqual(ev.composite_score, 0.0)
                self.assertEqual(ev.review_state, "unreviewable")

    # =========================================================================
    # TEST 6: Missing `[DONE]` or missing/abnormal `finish_reason` or empty text
    # =========================================================================

    def test_06_missing_done_or_finish_reason_fails_closed(self):
        """Streams missing [DONE], missing finish_reason, abnormal finish_reason, or empty content fail closed."""
        usage_obj = {"prompt_tokens": 300, "completion_tokens": 400, "total_tokens": 700}
        incomplete_cases = [
            (
                "missing_done_after_finish_reason",
                b"".join([
                    _sse_data({"id": "c1", "choices": [{"index": 0, "delta": {"content": '{"ok":true}'}, "finish_reason": "stop"}], "usage": usage_obj}),
                ]),
                "missing terminal [DONE]",
            ),
            (
                "missing_finish_reason_before_done",
                b"".join([
                    _sse_data({"id": "c2", "choices": [{"index": 0, "delta": {"content": '{"ok":true}'}, "finish_reason": None}], "usage": usage_obj}),
                    b"data: [DONE]\n\n",
                ]),
                "missing terminal finish_reason",
            ),
            (
                "abnormal_finish_reason_content_filter",
                b"".join([
                    _sse_data({"id": "c3", "choices": [{"index": 0, "delta": {"content": '{"ok":true}'}, "finish_reason": "content_filter"}], "usage": usage_obj}),
                    b"data: [DONE]\n\n",
                ]),
                "Abnormal terminal finish_reason 'content_filter'",
            ),
            (
                "empty_reconstructed_content",
                b"".join([
                    _sse_data({"id": "c4", "choices": [{"index": 0, "delta": {"role": "assistant"}, "finish_reason": "stop"}], "usage": usage_obj}),
                    b"data: [DONE]\n\n",
                ]),
                "empty reconstructed assistant content",
            ),
        ]

        for idx, (label, payload_bytes, expected_err_substr) in enumerate(incomplete_cases, start=1):
            sub_db = BenchmarkDB(str(Path(self.tmp_dir) / f"incomp_{idx}.db"))
            res_id, bound = self._reserve(sub_db, self.sol, self.sc_b1, rep=1, ticket_id=f"t-i{idx}")
            fake_resp = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(payload_bytes, chunk_size=17))
            sess = MagicMock()
            sess.post.return_value = fake_resp
            client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)

            run = client.generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_id, db=sub_db, worst_case_micro_usd=bound,
            )

            with self.subTest(case=label):
                self.assertEqual(sess.post.call_count, 1)
                self.assertEqual(run.status, "failed_unresolved")
                self.assertIsNone(run.response_text)
                self.assertIn(expected_err_substr, run.error_message or "")
                self.assertFalse(run.cost.is_actual_billed)
                with sub_db._get_connection() as conn:
                    row = conn.execute(
                        "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                        (res_id,),
                    ).fetchone()
                    self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")
                    self.assertIsNone(row["actual_billed_micro_usd"])

    # =========================================================================
    # TEST 7: Malformed SSE or provider error event
    # =========================================================================

    def test_07_malformed_sse_and_provider_error_events(self):
        """Handles event: error, JSON error payload, malformed JSON, non-SSE framing/HTML, and partial-billed error."""
        partial_chunk = _sse_data(
            {"id": "c-err", "choices": [{"index": 0, "delta": {"content": '{"partial":1'}, "finish_reason": None}]}
        )
        cases = [
            (
                "sse_event_error_after_partial_ignores_false_zero_claim",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        partial_chunk,
                        b'event: error\ndata: {"error":{"message":"upstream dropped"},"charged":false}\n\n',
                    ],
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
            ),
            (
                "json_error_payload_mid_stream",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        partial_chunk,
                        _sse_data({"error": {"message": "backend_overloaded", "type": "server_error"}}),
                    ],
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
            ),
            (
                "malformed_json_in_sse_data",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[partial_chunk, b"data: {not valid json\n\n"],
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
            ),
            (
                "malformed_non_sse_html_framing_inside_stream",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[partial_chunk, b"<html>502 Bad Gateway</html>\n\n"],
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
            ),
            (
                "http_200_wrong_content_type_html",
                FakeStreamingResponse(
                    status_code=200,
                    headers={"Content-Type": "text/html; charset=UTF-8"},
                    text="<html>Cloudflare error page</html>",
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
            ),
            (
                "mid_stream_error_with_authoritative_partial_charge",
                FakeStreamingResponse(
                    status_code=200,
                    chunks=[
                        partial_chunk,
                        _sse_data({
                            "error": {"message": "token_limit_abort"},
                            "partial_generation": True,
                            "request_cost_usd": 0.00021,
                            "usage": {"prompt_tokens": 400, "completion_tokens": 120},
                        }),
                    ],
                ),
                "failed",
                "COMMITTED",
                210,
            ),
        ]

        for idx, (label, fake_resp, exp_status, exp_res_status, exp_micro) in enumerate(cases, start=1):
            sub_db = BenchmarkDB(str(Path(self.tmp_dir) / f"mal_{idx}.db"))
            res_id, bound = self._reserve(sub_db, self.kimi, self.sc_b2, rep=1, ticket_id=f"t-m{idx}")
            sess = MagicMock()
            sess.post.return_value = fake_resp
            client = FloodgateClient(config=self.cfg, session=sess, allow_retries=False)

            run = client.generate_response(
                model=self.kimi, scenario=self.sc_b2, repetition_index=1,
                reservation_id=res_id, db=sub_db, worst_case_micro_usd=bound,
            )

            with self.subTest(case=label):
                self.assertEqual(sess.post.call_count, 1)
                self.assertTrue(fake_resp.closed)
                self.assertEqual(run.status, exp_status)
                self.assertIsNone(run.response_text)
                with sub_db._get_connection() as conn:
                    row = conn.execute(
                        "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                        (res_id,),
                    ).fetchone()
                    self.assertEqual(row["status"], exp_res_status)
                    self.assertEqual(row["actual_billed_micro_usd"], exp_micro)

    # =========================================================================
    # TEST 8: Timeout during streaming (ReadTimeout + wall-clock slow-drip)
    # =========================================================================

    def test_08_timeout_during_streaming_mid_output(self):
        """Both socket ReadTimeout and slow-drip wall-clock expiry mid-stream fail closed with 0 retries."""
        partial_chunk = _sse_data(
            {"id": "c-to", "choices": [{"index": 0, "delta": {"content": '{"in_progress":true'}, "finish_reason": None}]}
        )

        # 8a. Socket ReadTimeout raised while reading chunks after partial output
        db_a = BenchmarkDB(str(Path(self.tmp_dir) / "to_sock.db"))
        res_a, bound_a = self._reserve(db_a, self.sol, self.sc_b1, rep=1, ticket_id="t-toa")
        resp_a = FakeStreamingResponse(
            status_code=200,
            chunks=[partial_chunk, requests.exceptions.ReadTimeout("Simulated mid-stream ReadTimeout")],
        )
        sess_a = MagicMock()
        sess_a.post.return_value = resp_a
        client_a = FloodgateClient(config=self.cfg, session=sess_a, allow_retries=False)

        with patch("client.floodgate.time.sleep") as mock_sleep:
            run_a = client_a.generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_a, db=db_a, worst_case_micro_usd=bound_a,
            )
        self.assertEqual(sess_a.post.call_count, 1)
        self.assertEqual(mock_sleep.call_count, 0)
        self.assertTrue(resp_a.closed)
        self.assertEqual(run_a.status, "failed_unresolved")
        self.assertIsNone(run_a.response_text)
        self.assertIn("Timeout", run_a.error_message or "")
        self.assertEqual(db_a.get_effective_liability_micro_usd(), bound_a)

        # 8b. Bounded wall-clock timeout triggered on slow-drip heartbeat stream
        db_b = BenchmarkDB(str(Path(self.tmp_dir) / "to_wall.db"))
        res_b, bound_b = self._reserve(db_b, self.sol, self.sc_b1, rep=1, ticket_id="t-tob")

        def _slow_drip():
            yield b": heartbeat 1\n\n"
            yield partial_chunk
            time.sleep(0.08)
            yield b": heartbeat 2\n\n"

        resp_b = FakeStreamingResponse(status_code=200, chunk_factory=_slow_drip)
        sess_b = MagicMock()
        sess_b.post.return_value = resp_b
        short_cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-stage2-stream-key",
            default_timeout_seconds=0.04,
            max_retries=0,
            use_streaming=True,
            stream_include_usage=True,
        )
        client_b = FloodgateClient(config=short_cfg, session=sess_b, allow_retries=False)
        run_b = client_b.generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=1,
            reservation_id=res_b, db=db_b, worst_case_micro_usd=bound_b,
        )
        self.assertEqual(sess_b.post.call_count, 1)
        self.assertTrue(resp_b.closed)
        self.assertEqual(run_b.status, "failed_unresolved")
        self.assertIsNone(run_b.response_text)
        self.assertIn("monotonic overall deadline", run_b.error_message or "")
        self.assertEqual(db_b.get_effective_liability_micro_usd(), bound_b)

    # =========================================================================
    # TEST 9: No retries, no redirects, 1 POST, SingleFlightKeyLock, CLI flags
    # =========================================================================

    def test_09_single_post_no_retries_no_redirects_single_flight_and_cli_plumbing(self):
        """Proves single-flight lock held during stream read, config/CLI flags, and strictly 1 POST / 0 retries."""
        # 9a. Config env vars and load_stage2(use_streaming=True)
        os.environ["BENCHMARK_USE_STREAMING"] = "true"
        os.environ["BENCHMARK_STREAM_INCLUDE_USAGE"] = "false"
        os.environ["FLOODGATE_API_KEY"] = "synthetic-env-key"
        loaded = BenchmarkConfig.load()
        self.assertTrue(loaded.use_streaming)
        self.assertFalse(loaded.stream_include_usage)

        s2_stream = BenchmarkConfig.load_stage2(use_streaming=True, stream_include_usage=True)
        self.assertTrue(s2_stream.use_streaming)
        self.assertTrue(s2_stream.stream_include_usage)
        self.assertEqual(s2_stream.default_timeout_seconds, 240.0)
        self.assertEqual(s2_stream.max_retries, 0)
        self.assertAlmostEqual(s2_stream.max_budget_usd, 0.10, places=6)
        self.assertAlmostEqual(s2_stream.max_request_budget_usd, 0.015, places=6)

        os.environ["BENCHMARK_USE_STREAMING"] = "invalid_bool"
        with self.assertRaises(ValueError):
            BenchmarkConfig.load()
        os.environ.pop("BENCHMARK_USE_STREAMING", None)
        os.environ.pop("BENCHMARK_STREAM_INCLUDE_USAGE", None)

        # 9b. SingleFlightKeyLock remains held across active SSE chunk consumption
        in_stream_entered = threading.Event()
        release_stream = threading.Event()
        concurrent_result: List[str] = []

        def _blocking_chunks():
            yield _sse_data({"id": "sf", "choices": [{"index": 0, "delta": {"content": '{"sf":'}, "finish_reason": None}]})
            in_stream_entered.set()
            release_stream.wait(timeout=3.0)
            yield _sse_data({
                "id": "sf",
                "choices": [{"index": 0, "delta": {"content": 'true}'}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
            })
            yield b"data: [DONE]\n\n"

        db_sf = BenchmarkDB(str(Path(self.tmp_dir) / "sf.db"))
        res_sf, bound_sf = self._reserve(db_sf, self.luna, self.sc_a1, rep=1, ticket_id="t-sf")
        sess_sf = MagicMock()
        sess_sf.post.return_value = FakeStreamingResponse(status_code=200, chunk_factory=_blocking_chunks)
        client_sf = FloodgateClient(config=self.cfg, session=sess_sf, allow_retries=False)

        def _attempt_concurrent_lock():
            in_stream_entered.wait(timeout=3.0)
            try:
                with SingleFlightKeyLock(self.cfg.floodgate_api_key, lock_dir=self.lock_dir):
                    concurrent_result.append("ACQUIRED")
            except ConcurrentBenchmarkKeyError:
                concurrent_result.append("BLOCKED_CONCURRENT")
            finally:
                release_stream.set()

        t = threading.Thread(target=_attempt_concurrent_lock)
        t.start()
        run_sf = client_sf.generate_response(
            model=self.luna, scenario=self.sc_a1, repetition_index=1,
            reservation_id=res_sf, db=db_sf, worst_case_micro_usd=bound_sf,
        )
        t.join(timeout=5.0)
        self.assertEqual(concurrent_result, ["BLOCKED_CONCURRENT"])
        self.assertEqual(run_sf.status, "completed")
        self.assertEqual(run_sf.response_text, '{"sf":true}')

        # 9c. CLI --stream --no-stream-include-usage propagates stream=True, allow_redirects=False, 0 stream_options
        cli_db_path = str(Path(self.tmp_dir) / "cli_stream.db")
        observed_posts: List[Dict[str, Any]] = []

        def _fake_cli_post(self_sess, url, **kwargs):
            observed_posts.append({"url": url, "kwargs": kwargs})
            raw = b"".join([
                _sse_data({
                    "id": "cli-1",
                    "choices": [{"index": 0, "delta": {"content": '{"summary":"cli_ok"}'}, "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 200, "completion_tokens": 100, "total_tokens": 300},
                }),
                b"data: [DONE]\n\n",
            ])
            return FakeStreamingResponse(
                status_code=200,
                headers={"Content-Type": "text/event-stream", "x-request-cost-usd": "0.000273"},
                chunks=_chunk_bytes(raw, chunk_size=19),
            )

        args_cli = argparse.Namespace(
            db=cli_db_path, real=True, smoke=True, no_retry=True,
            stream=True, no_stream_include_usage=True,
            confirmed_budget=0.10, max_request_budget=0.015, timeout=240.0,
            operator_key_file=str(self.key_path),
            group="A", model="gpt-6-luna", scenario="scenario_a1_normal", repetition=1,
            randomize=False, seed=42,
        )
        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", _fake_cli_post):
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args_cli, BenchmarkConfig(floodgate_api_key="synthetic-cli-stream-key"))

        self.assertEqual(len(observed_posts), 1)
        kw = observed_posts[0]["kwargs"]
        self.assertIs(kw.get("stream"), True)
        self.assertIs(kw.get("allow_redirects"), False)
        self.assertEqual(kw.get("timeout"), (30.0, 60.0))
        self.assertIs(kw["json"].get("stream"), True)
        self.assertNotIn("stream_options", kw["json"])

    # =========================================================================
    # TEST 10: Correct scoring ONLY after complete valid output + No replay of
    #          Stage 2 failed Kimi Run 01
    # =========================================================================

    def test_10_scoring_only_after_complete_valid_output_and_no_kimi_run01_replay(self):
        """Proves byte-exact scoring on complete stream, zero score on partial, and zero replay of failed Kimi Run 01."""
        # 10a. Use realistic passing payload for scenario_b2_complex & verify streaming == non-streaming evaluation
        BenchmarkExecutor = private_benchmark("runner.executor").BenchmarkExecutor
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        PlannedRun = private_benchmark("runner.planner").PlannedRun
        mock_helper = MockFloodgateClient()
        valid_b2_text, in_tok, out_tok, reas_tok = mock_helper._generate_payload(self.kimi, self.sc_b2, 1)

        # Complete fragmented SSE stream
        deltas = [valid_b2_text[i:i + 73] for i in range(0, len(valid_b2_text), 73)]
        frames = [b": initial keepalive\n\n"]
        for d in deltas:
            frames.append(_sse_data({"id": "b2-ok", "choices": [{"index": 0, "delta": {"content": d}, "finish_reason": None}]}))
        frames.append(_sse_data({"id": "b2-ok", "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}))
        frames.append(_sse_data({
            "id": "b2-ok",
            "choices": [],
            "usage": {
                "prompt_tokens": in_tok,
                "completion_tokens": out_tok,
                "total_tokens": in_tok + out_tok,
                "completion_tokens_details": {"reasoning_tokens": reas_tok},
            },
        }))
        frames.append(b"data: [DONE]\n\n")

        db_score = BenchmarkDB(str(Path(self.tmp_dir) / "score_ok.db"))
        ticket_ok = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="B",
            budget_micro_usd=100_000, models=[self.kimi.name], scenarios=[self.sc_b2.id],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=15_000,
        )
        db_score.claim_execution_ticket(ticket_ok, session_id="s-score", max_request_micro_usd=15_000)

        sess_ok = MagicMock()
        sess_ok.post.return_value = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(b"".join(frames), chunk_size=37))
        client_ok = FloodgateClient(config=self.cfg, session=sess_ok, allow_retries=False)
        executor_ok = BenchmarkExecutor(client=client_ok, db=db_score, config=self.cfg)
        pr_b2 = PlannedRun(index=1, group="B", model_name=self.kimi.name, candidate_id=self.kimi.candidate_id, scenario_id=self.sc_b2.id, repetition_index=1)
        summary_ok = executor_ok.run_plan([pr_b2], ticket_id=ticket_ok, session_id="s-score")

        self.assertEqual(summary_ok["executed"], 1)
        self.assertEqual(summary_ok["failed"], 0)
        rows_ok = db_score.get_all_run_data(is_mock=False)
        self.assertEqual(len(rows_ok), 1)
        self.assertEqual(rows_ok[0]["status"], "completed")
        self.assertEqual(rows_ok[0]["response_text"], valid_b2_text)
        self.assertEqual(rows_ok[0]["objective_passed"], 1)
        self.assertEqual(rows_ok[0]["objective_score"], 100.0)
        self.assertGreaterEqual(rows_ok[0]["composite_score"], 80.0)

        # 10b. Partial stream (80% of valid payload then abrupt disconnect) MUST score 0.0 / failed_unresolved
        partial_frames = frames[: max(2, int(len(frames) * 0.8))]
        db_part = BenchmarkDB(str(Path(self.tmp_dir) / "score_partial.db"))
        ticket_p = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="B",
            budget_micro_usd=100_000, models=[self.kimi.name], scenarios=[self.sc_b2.id],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=15_000,
        )
        db_part.claim_execution_ticket(ticket_p, session_id="s-part", max_request_micro_usd=15_000)
        sess_p = MagicMock()
        sess_p.post.return_value = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(b"".join(partial_frames), chunk_size=37))
        client_p = FloodgateClient(config=self.cfg, session=sess_p, allow_retries=False)
        executor_p = BenchmarkExecutor(client=client_p, db=db_part, config=self.cfg)
        summary_p = executor_p.run_plan([pr_b2], ticket_id=ticket_p, session_id="s-part")

        self.assertEqual(summary_p["executed"], 0)
        self.assertEqual(summary_p["failed"], 1)
        rows_p = db_part.get_all_run_data(is_mock=False)
        self.assertEqual(rows_p[0]["status"], "failed_unresolved")
        self.assertIsNone(rows_p[0]["response_text"])
        self.assertEqual(rows_p[0]["objective_passed"], 0)
        self.assertEqual(rows_p[0]["objective_score"], 0.0)
        self.assertEqual(rows_p[0]["composite_score"], 0.0)

        # 10c. Mirror Stage 2 `stage2_real.db` failed Kimi Run 01 in isolated temp DB and prove ZERO automatic replay
        #      both BEFORE and AFTER explicit operator reconciliation!
        db_mirror = BenchmarkDB(str(Path(self.tmp_dir) / "stage2_mirror.db"))
        t1 = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="B",
            budget_micro_usd=100_000, models=[self.kimi.name], scenarios=[self.sc_b2.id],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=15_000,
        )
        db_mirror.claim_execution_ticket(t1, session_id="stage2-r01", max_request_micro_usd=15_000)
        sess_524 = MagicMock()
        sess_524.post.return_value = FakeStreamingResponse(
            status_code=524, headers={"Content-Type": "text/html"}, text="<!DOCTYPE html>524 Origin Timeout"
        )
        exec_r1 = BenchmarkExecutor(
            client=FloodgateClient(config=self.cfg, session=sess_524, allow_retries=False),
            db=db_mirror, config=self.cfg,
        )
        exec_r1.run_plan([pr_b2], ticket_id=t1, session_id="stage2-r01")
        db_mirror.complete_execution_ticket(t1.split(":")[0])

        # Verify Run 01 is preserved as UNRESOLVED_LIABILITY (506 u$) and cannot be replayed
        self.assertEqual(db_mirror.get_effective_liability_micro_usd(), 506)
        exists_before, reason_before = db_mirror.has_completed_or_pending_run(
            model_name=self.kimi.name, scenario_id=self.sc_b2.id, repetition_index=1,
            candidate_id=self.kimi.candidate_id, is_mock=False, is_cache_experiment=False,
        )
        self.assertTrue(exists_before)
        self.assertEqual(reason_before, "reservation_unresolved_liability")

        with self.assertRaises(DuplicateDispatchException):
            db_mirror.acquire_reservation(
                ticket_id="t-dup-1", session_id="s-dup-1", model_id=self.kimi.candidate_id,
                scenario_id=self.sc_b2.id, repetition_index=1, worst_case_micro_usd=506,
                budget_ceiling_micro_usd=100_000, max_request_micro_usd=15_000, single_flight=True,
            )

        # Attempting to execute [Run 01] again skips Run 01 with 0 provider POSTs
        sess_replay = MagicMock()
        exec_replay = BenchmarkExecutor(
            client=FloodgateClient(config=self.cfg, session=sess_replay, allow_retries=False),
            db=db_mirror, config=self.cfg,
        )
        res_skip = exec_replay.run_plan([pr_b2], ticket_id="t-replay", session_id="s-replay")
        self.assertEqual(res_skip["skipped"], 1)
        self.assertEqual(res_skip["executed"], 0)
        self.assertEqual(sess_replay.post.call_count, 0)

        # Even AFTER explicit operator reconciliation (158 quota units = $0.000316 -> COMMITTED, failed),
        # failed Run 01 STILL cannot be automatically replayed, while Run 02 (opus/b1) CAN execute safely!
        with db_mirror._get_connection() as conn:
            r1_res_id = conn.execute("SELECT reservation_id FROM spending_reservations").fetchone()["reservation_id"]
        reconciled_op = db_mirror.reconcile_unresolved_reservation(
            reservation_id=r1_res_id, confirmed_cost_usd=0.000316, billed_quota_units=158.0, run_status="failed"
        )
        self.assertTrue(reconciled_op)
        self.assertEqual(db_mirror.get_effective_liability_micro_usd(), 316)

        exists_after, reason_after = db_mirror.has_completed_or_pending_run(
            model_name=self.kimi.name, scenario_id=self.sc_b2.id, repetition_index=1,
            candidate_id=self.kimi.candidate_id, is_mock=False, is_cache_experiment=False,
        )
        self.assertTrue(exists_after)
        self.assertEqual(reason_after, "reservation_committed")

        with self.assertRaises(DuplicateDispatchException):
            db_mirror.acquire_reservation(
                ticket_id="t-dup-2", session_id="s-dup-2", model_id=self.kimi.candidate_id,
                scenario_id=self.sc_b2.id, repetition_index=1, worst_case_micro_usd=506,
                budget_ceiling_micro_usd=100_000, max_request_micro_usd=15_000, single_flight=True,
            )

        # Resuming [Run 01, Run 02] skips Run 01 (0 POST) and dispatches ONLY Run 02 (1 POST)
        t2 = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="B",
            budget_micro_usd=100_000, models=[self.kimi.name, self.opus.name],
            scenarios=[self.sc_b2.id, self.sc_b1.id], repetitions=1,
            custom_key_path=self.key_path, max_request_micro_usd=15_000,
        )
        db_mirror.claim_execution_ticket(t2, session_id="stage2-r02", max_request_micro_usd=15_000)
        opus_b1_text, o_in, o_out, _ = mock_helper._generate_payload(self.opus, self.sc_b1, 1)
        opus_stream = b"".join([
            _sse_data({"id": "r2", "choices": [{"index": 0, "delta": {"content": opus_b1_text}, "finish_reason": "stop"}]}),
            _sse_data({"id": "r2", "choices": [], "usage": {"prompt_tokens": o_in, "completion_tokens": o_out, "total_tokens": o_in + o_out}}),
            b"data: [DONE]\n\n",
        ])
        sess_r2 = MagicMock()
        sess_r2.post.return_value = FakeStreamingResponse(status_code=200, chunks=_chunk_bytes(opus_stream, chunk_size=41))
        exec_r2 = BenchmarkExecutor(
            client=FloodgateClient(config=self.cfg, session=sess_r2, allow_retries=False),
            db=db_mirror, config=self.cfg,
        )
        pr_r2 = PlannedRun(index=2, group="B", model_name=self.opus.name, candidate_id=self.opus.candidate_id, scenario_id=self.sc_b1.id, repetition_index=1)
        res_r2 = exec_r2.run_plan([pr_b2, pr_r2], ticket_id=t2, session_id="stage2-r02")
        db_mirror.complete_execution_ticket(t2.split(":")[0])

        self.assertEqual(res_r2["skipped"], 1)
        self.assertEqual(res_r2["executed"], 1)
        self.assertEqual(res_r2["failed"], 0)
        self.assertEqual(sess_r2.post.call_count, 1)
        self.assertEqual(sess_r2.post.call_args.kwargs["json"]["model"], "claude-opus-5-5")
        # Cumulative liability includes Run 01 reconciled 316 u$ + Run 02 opus minimum_usd 2,723 u$ = 3,039 u$
        self.assertEqual(db_mirror.get_effective_liability_micro_usd(), 316 + 2723)

    # =========================================================================
    # TEST 11: Bounded streaming timeout policy (connect/read/monotonic deadline),
    #          real local-loopback hanging chunked SSE streams, and non-streaming unchanged
    # =========================================================================

    def test_11_streaming_timeout_policy_hanging_socket_and_non_streaming_unchanged(self):
        """Proves (connect, read) socket timeouts, monotonic deadline, real hanging SSE cleanup, and unchanged non-streaming."""
        # 11a. Default config timeout values & env overrides + validation
        os.environ.pop("BENCHMARK_STREAM_CONNECT_TIMEOUT", None)
        os.environ.pop("BENCHMARK_STREAM_READ_TIMEOUT", None)
        os.environ["BENCHMARK_TIMEOUT"] = "240.0"
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"
        os.environ["FLOODGATE_API_KEY"] = "synthetic-timeout-key"
        s2_default = BenchmarkConfig.load_stage2(use_streaming=True)
        self.assertEqual(s2_default.default_timeout_seconds, 240.0)
        self.assertEqual(s2_default.stream_connect_timeout_seconds, 30.0)
        self.assertEqual(s2_default.stream_read_timeout_seconds, 60.0)

        os.environ["BENCHMARK_STREAM_CONNECT_TIMEOUT"] = "15.5"
        os.environ["BENCHMARK_STREAM_READ_TIMEOUT"] = "45.0"
        loaded_custom = BenchmarkConfig.load()
        self.assertEqual(loaded_custom.stream_connect_timeout_seconds, 15.5)
        self.assertEqual(loaded_custom.stream_read_timeout_seconds, 45.0)

        for bad_val in ("0", "-5", "nan", "inf", "abc"):
            os.environ["BENCHMARK_STREAM_READ_TIMEOUT"] = bad_val
            with self.assertRaises(ValueError):
                BenchmarkConfig.load()
        os.environ.pop("BENCHMARK_STREAM_CONNECT_TIMEOUT", None)
        os.environ.pop("BENCHMARK_STREAM_READ_TIMEOUT", None)

        # 11b. Non-streaming mode remains 100% unchanged (scalar timeout=240.0, no stream=True kwarg)
        non_stream_cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-nonstream-key",
            default_timeout_seconds=240.0,
            max_retries=0,
            use_streaming=False,
        )
        sess_ns = MagicMock()
        sess_ns.post.return_value = _make_json_resp(
            200,
            headers={"content-type": "application/json"},
            json_data={
                "choices": [{"message": {"content": '{"ok":true}'}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
            },
        )
        db_ns = BenchmarkDB(str(Path(self.tmp_dir) / "ns_unchanged.db"))
        res_ns, bound_ns = self._reserve(db_ns, self.luna, self.sc_a1, rep=1, ticket_id="t-ns")
        run_ns = FloodgateClient(config=non_stream_cfg, session=sess_ns, allow_retries=False).generate_response(
            model=self.luna, scenario=self.sc_a1, repetition_index=1,
            reservation_id=res_ns, db=db_ns, worst_case_micro_usd=bound_ns,
        )
        self.assertEqual(run_ns.status, "completed")
        self.assertEqual(sess_ns.post.call_args.kwargs.get("timeout"), 240.0)
        self.assertNotIn("stream", sess_ns.post.call_args.kwargs)

        # 11c. Streaming mode clamps (connect, read) when default_timeout_seconds is smaller
        clamped_cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-clamp-key",
            default_timeout_seconds=12.0,
            stream_connect_timeout_seconds=30.0,
            stream_read_timeout_seconds=60.0,
            max_retries=0,
            use_streaming=True,
        )
        sess_clamp = MagicMock()
        sess_clamp.post.return_value = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_data({"id": "cl", "choices": [{"index": 0, "delta": {"content": '{"c":1}'}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 10, "completion_tokens": 10, "total_tokens": 20}}),
                b"data: [DONE]\n\n",
            ],
        )
        db_cl = BenchmarkDB(str(Path(self.tmp_dir) / "clamp.db"))
        res_cl, bound_cl = self._reserve(db_cl, self.luna, self.sc_a1, rep=1, ticket_id="t-cl")
        run_cl = FloodgateClient(config=clamped_cfg, session=sess_clamp, allow_retries=False).generate_response(
            model=self.luna, scenario=self.sc_a1, repetition_index=1,
            reservation_id=res_cl, db=db_cl, worst_case_micro_usd=bound_cl,
        )
        self.assertEqual(run_cl.status, "completed")
        self.assertEqual(sess_clamp.post.call_args.kwargs.get("timeout"), (12.0, 12.0))

        # 11d. Real local loopback chunked HTTP SSE server testing:
        #   - Mode "silent_stall": sends 2 SSE data frames then hangs indefinitely without [DONE] or EOF
        #     -> real requests/urllib3 raises ConnectionError(ReadTimeoutError) after per-read inactivity timeout
        #        (NOT waiting for overall deadline!), 1 POST, 0 retries, UNRESOLVED_LIABILITY, response closed.
        #   - Mode "slow_drip": sends SSE heartbeat comments continuously faster than read_timeout
        #     -> aborted by monotonic overall deadline, 1 POST, 0 retries, UNRESOLVED_LIABILITY, response closed.
        #   - Mode "late_stall": sends a frame just before overall deadline, then stalls silently
        #     -> demonstrates honest blocking-read bound (elapsed <= overall_deadline + read_timeout + overhead).
        server_state: Dict[str, Any] = {"mode": "silent_stall", "post_count": 0, "release_ev": threading.Event()}

        class _HangingSSEHandler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format, *args):
                pass

            def _send_chunk(self, payload: bytes) -> None:
                self.wfile.write(f"{len(payload):x}\r\n".encode("ascii") + payload + b"\r\n")
                self.wfile.flush()

            def do_POST(self):
                content_len = int(self.headers.get("Content-Length", "0") or "0")
                if content_len > 0:
                    self.rfile.read(content_len)
                server_state["post_count"] += 1
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.send_header("Connection", "close")
                self.end_headers()

                mode = server_state["mode"]
                ev: threading.Event = server_state["release_ev"]
                try:
                    self._send_chunk(
                        _sse_data({"id": "h1", "choices": [{"index": 0, "delta": {"content": '{"partial":'}, "finish_reason": None}]})
                    )
                    if mode == "silent_stall":
                        self._send_chunk(
                            _sse_data({"id": "h1", "choices": [{"index": 0, "delta": {"content": "1"}, "finish_reason": None}]})
                        )
                        # Hang silently without [DONE], finish_reason, or chunked 0\r\n\r\n EOF
                        ev.wait(timeout=5.0)
                    elif mode == "slow_drip":
                        # Send heartbeats every 0.04s (well under read_timeout=0.45s) past overall deadline=0.18s
                        for _ in range(20):
                            if ev.is_set():
                                break
                            time.sleep(0.04)
                            self._send_chunk(b": keepalive\n\n")
                    elif mode == "late_stall":
                        # Send a frame at t=0.12s (just before overall_deadline=0.16s), then stall silently
                        time.sleep(0.12)
                        self._send_chunk(b": late-heartbeat\n\n")
                        ev.wait(timeout=5.0)
                    elif mode == "done_without_eof":
                        # Sends complete valid SSE JSON + finish_reason + usage + [DONE]\n\n,
                        # then keeps the chunked HTTP socket open without 0\r\n\r\n EOF.
                        # Proves incremental parser exits immediately on [DONE] without hanging!
                        self._send_chunk(
                            _sse_data({
                                "id": "h1",
                                "choices": [{"index": 0, "delta": {"content": '1,"ok":true}'}, "finish_reason": "stop"}],
                                "usage": {"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
                            })
                        )
                        self._send_chunk(b"data: [DONE]\n\n")
                        ev.wait(timeout=5.0)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), _HangingSSEHandler)
        port = httpd.server_address[1]
        srv_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        srv_thread.start()
        local_base_url = f"http://127.0.0.1:{port}/v1"

        try:
            # Case A: Silent mid-stream stall (mirrors live request 202611221625124519723248268d9d62KVjuSH6)
            server_state["mode"] = "silent_stall"
            server_state["post_count"] = 0
            server_state["release_ev"] = threading.Event()
            cfg_stall = BenchmarkConfig(
                floodgate_api_key="synthetic-loopback-stall-key",
                floodgate_base_url=local_base_url,
                default_timeout_seconds=3.0,        # Overall target deadline 3.0s
                stream_connect_timeout_seconds=1.0,
                stream_read_timeout_seconds=0.18,   # Short per-read inactivity timeout 0.18s
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
            )
            db_stall = BenchmarkDB(str(Path(self.tmp_dir) / "loop_stall.db"))
            res_stall, bound_stall = self._reserve(db_stall, self.sol, self.sc_b1, rep=1, ticket_id="t-lstall")
            t0 = time.monotonic()
            run_stall = FloodgateClient(config=cfg_stall, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_stall, db=db_stall, worst_case_micro_usd=bound_stall,
            )
            elapsed_stall = time.monotonic() - t0
            server_state["release_ev"].set()

            self.assertEqual(server_state["post_count"], 1)
            self.assertEqual(run_stall.status, "failed_unresolved")
            self.assertIsNone(run_stall.response_text)
            self.assertEqual(run_stall.metrics.retry_count, 0)
            self.assertIn("Streaming read timeout error", run_stall.error_message or "")
            # Must abort around read_timeout (~0.18s), well before the 3.0s overall deadline
            self.assertLess(elapsed_stall, 1.0)
            self.assertEqual(db_stall.get_effective_liability_micro_usd(), bound_stall)
            with db_stall._get_connection() as conn:
                st_row = conn.execute(
                    "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                    (res_stall,),
                ).fetchone()
                self.assertEqual(st_row["status"], "UNRESOLVED_LIABILITY")
                self.assertIsNone(st_row["actual_billed_micro_usd"])

            # Case B: Slow-drip heartbeat stream aborted by monotonic overall deadline (0.18s < read_timeout 0.50s)
            server_state["mode"] = "slow_drip"
            server_state["post_count"] = 0
            server_state["release_ev"] = threading.Event()
            cfg_drip = BenchmarkConfig(
                floodgate_api_key="synthetic-loopback-drip-key",
                floodgate_base_url=local_base_url,
                default_timeout_seconds=0.18,
                stream_connect_timeout_seconds=1.0,
                stream_read_timeout_seconds=0.50,  # Will be clamped to min(0.50, 0.18) = 0.18s
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
            )
            db_drip = BenchmarkDB(str(Path(self.tmp_dir) / "loop_drip.db"))
            res_drip, bound_drip = self._reserve(db_drip, self.sol, self.sc_b1, rep=1, ticket_id="t-ldrip")
            t0 = time.monotonic()
            run_drip = FloodgateClient(config=cfg_drip, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_drip, db=db_drip, worst_case_micro_usd=bound_drip,
            )
            elapsed_drip = time.monotonic() - t0
            server_state["release_ev"].set()

            self.assertEqual(server_state["post_count"], 1)
            self.assertEqual(run_drip.status, "failed_unresolved")
            self.assertIsNone(run_drip.response_text)
            self.assertEqual(run_drip.metrics.retry_count, 0)
            self.assertIn("monotonic overall deadline", run_drip.error_message or "")
            self.assertGreaterEqual(elapsed_drip, 0.15)
            self.assertLess(elapsed_drip, 0.8)
            self.assertEqual(db_drip.get_effective_liability_micro_usd(), bound_drip)

            # Case C: Blocking read started just before overall deadline (0.16s) with read_timeout=0.15s
            # Proves honest worst-case overshoot bound: elapsed <= overall_deadline + read_timeout + overhead
            server_state["mode"] = "late_stall"
            server_state["post_count"] = 0
            server_state["release_ev"] = threading.Event()
            cfg_late = BenchmarkConfig(
                floodgate_api_key="synthetic-loopback-late-key",
                floodgate_base_url=local_base_url,
                default_timeout_seconds=0.16,
                stream_connect_timeout_seconds=1.0,
                stream_read_timeout_seconds=0.15,
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
            )
            db_late = BenchmarkDB(str(Path(self.tmp_dir) / "loop_late.db"))
            res_late, bound_late = self._reserve(db_late, self.sol, self.sc_b1, rep=1, ticket_id="t-llate")
            t0 = time.monotonic()
            run_late = FloodgateClient(config=cfg_late, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_late, db=db_late, worst_case_micro_usd=bound_late,
            )
            elapsed_late = time.monotonic() - t0
            server_state["release_ev"].set()

            self.assertEqual(server_state["post_count"], 1)
            self.assertEqual(run_late.status, "failed_unresolved")
            self.assertIsNone(run_late.response_text)
            self.assertEqual(run_late.metrics.retry_count, 0)
            self.assertIn("timeout", (run_late.error_message or "").lower())
            # Honest effective ceiling: chunk at 0.12s + blocking read_timeout 0.15s = ~0.27s (<= 0.16 + 0.15 + overhead).
            # On a slow machine the chunk can arrive after the overall deadline (which includes the client's own durable
            # bookkeeping); the run then ends at the deadline itself (0.163s seen on a hosted Intel Mac), never earlier.
            self.assertGreaterEqual(elapsed_late, 0.155)
            self.assertLess(elapsed_late, 0.70)
            self.assertEqual(db_late.get_effective_liability_micro_usd(), bound_late)

            # Case D: Complete SSE ending with [DONE]\n\n while server keeps chunked stream open (no EOF)
            # Proves parser does NOT eagerly drain via resp.text and returns immediately on [DONE]
            server_state["mode"] = "done_without_eof"
            server_state["post_count"] = 0
            server_state["release_ev"] = threading.Event()
            cfg_done = BenchmarkConfig(
                floodgate_api_key="synthetic-loopback-done-key",
                floodgate_base_url=local_base_url,
                default_timeout_seconds=3.0,
                stream_connect_timeout_seconds=1.0,
                stream_read_timeout_seconds=1.0,
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
            )
            db_done = BenchmarkDB(str(Path(self.tmp_dir) / "loop_done.db"))
            res_done, bound_done = self._reserve(db_done, self.sol, self.sc_b1, rep=1, ticket_id="t-ldone")
            t0 = time.monotonic()
            run_done = FloodgateClient(config=cfg_done, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_done, db=db_done, worst_case_micro_usd=bound_done,
            )
            elapsed_done = time.monotonic() - t0
            server_state["release_ev"].set()

            self.assertEqual(server_state["post_count"], 1)
            self.assertEqual(run_done.status, "completed")
            self.assertEqual(run_done.response_text, '{"partial":1,"ok":true}')
            self.assertEqual(run_done.metrics.total_tokens, 150)
            # Must exit immediately upon [DONE]\n\n (< 0.25s), NOT wait for 1.0s read_timeout or 5.0s server hold
            self.assertLess(elapsed_done, 0.25)
        finally:
            server_state["release_ev"].set()
            httpd.shutdown()
            httpd.server_close()

        # 11e. Synthetic wrapped urllib3 ReadTimeoutError inside requests ConnectionError
        db_wrap = BenchmarkDB(str(Path(self.tmp_dir) / "wrap_rto.db"))
        res_wrap, bound_wrap = self._reserve(db_wrap, self.sol, self.sc_b1, rep=1, ticket_id="t-wrap")
        wrapped_exc = requests.exceptions.ConnectionError(
            Urllib3ReadTimeoutError(None, "/v1/chat/completions", "Read timed out.")
        )
        resp_wrap = FakeStreamingResponse(
            status_code=200,
            chunks=[
                _sse_data({"id": "w1", "choices": [{"index": 0, "delta": {"content": '{"w":1'}, "finish_reason": None}]}),
                wrapped_exc,
            ],
        )
        sess_wrap = MagicMock()
        sess_wrap.post.return_value = resp_wrap
        run_wrap = FloodgateClient(config=self.cfg, session=sess_wrap, allow_retries=False).generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=1,
            reservation_id=res_wrap, db=db_wrap, worst_case_micro_usd=bound_wrap,
        )
        self.assertTrue(resp_wrap.closed)
        self.assertEqual(sess_wrap.post.call_count, 1)
        self.assertEqual(run_wrap.status, "failed_unresolved")
        self.assertIsNone(run_wrap.response_text)
        self.assertIn("Streaming read timeout error", run_wrap.error_message or "")
        self.assertEqual(db_wrap.get_effective_liability_micro_usd(), bound_wrap)


if __name__ == "__main__":
    unittest.main()

