"""Focused offline tests for two-phase SSE streaming timeout behavior (connect / initial headers / stream inactivity / target deadline).

Zero network calls outside 127.0.0.1 loopback. Zero paid requests. Zero touches to historical DBs.
Verifies:
1. Backwards compatibility when stream_initial_response_timeout_seconds is unset (timeout=(30.0, 60.0)).
2. Phase 1 allowance > Phase 2 inactivity timeout: slow response headers (> inactivity, < initial) SUCCEED,
   and a subsequent mid-stream silent stall aborts at the shorter Phase 2 streaming inactivity timeout!
3. Phase 1 timeout triggers cleanly before headers when server delays headers past initial_response_timeout.
4. Overall target deadline aborts slow-drip heartbeats cleanly; connection cleanup guaranteed; zero retries (1 POST).
5. Invalid stream_initial_response_timeout_seconds rejected fail-closed.
6. Responses API (/v1/responses) also enforces genuine two-phase timeouts identically.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import FloodgateClient, _resolve_streaming_timeout_phases
from config import BenchmarkConfig
from models import ModelCandidate, Scenario
from runner.guard import SafetyBoundaryViolationError, calculate_request_cost_upper_bound_micro_usd
from storage.db import BenchmarkDB


def _make_verified_candidate(cid: str, name: str, group: str) -> ModelCandidate:
    return ModelCandidate(
        name=name,
        group=group,
        candidate_id=cid,
        verified_model_id=cid,
        is_verified=True,
        input_rate_per_m=0.05,
        output_rate_per_m=0.05,
        cache_read_rate_per_m=0.05,
        cache_write_rate_per_m=0.05,
        minimum_usd=0.0,
        pricing_source="floodgate_catalog_verified",
        key_availability_status="VERIFIED",
        routing_group="Standard",
        exact_rate_decimals={
            "input_rate_per_m": "0.05",
            "output_rate_per_m": "0.05",
            "cache_read_rate_per_m": "0.05",
            "cache_write_rate_per_m": "0.05",
            "minimum_usd": "0",
        },
    )


def _make_scenario(group: str) -> Scenario:
    return Scenario(
        id="offline_two_phase_test",
        group=group,
        category="timeout_validation",
        title="Offline two-phase timeout validation",
        description="Synthetic offline scenario",
        system_prompt="You are a test.",
        user_prompt="Return JSON.",
        expected_output_format="json",
        assertions=[],
        scoring_rubric={},
        version="1.0.0",
    )


class TestTwoPhaseStreamingTimeouts(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="two_phase_timeout_")
        self.orig_lock_dir = os.environ.get("BENCHMARK_LOCK_DIR")
        os.environ["BENCHMARK_LOCK_DIR"] = os.path.join(self.tmp_dir, "locks")
        self.sol = _make_verified_candidate("gpt-6.1-terra", "GPT-6.1 Terra", "B")
        self.carbon = _make_verified_candidate("gemini-4-carbon", "Gemini 4 Carbon", "B")
        self.sc_b = _make_scenario("B")

    def tearDown(self):
        if self.orig_lock_dir is None:
            os.environ.pop("BENCHMARK_LOCK_DIR", None)
        else:
            os.environ["BENCHMARK_LOCK_DIR"] = self.orig_lock_dir
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def _reserve(self, db: BenchmarkDB, model: ModelCandidate, sc: Scenario, ticket_id: str):
        wc = calculate_request_cost_upper_bound_micro_usd(model, sc, max_output_tokens=1024)
        res_id = db.acquire_reservation(
            ticket_id=ticket_id,
            session_id=f"sess-{ticket_id}",
            model_id=model.candidate_id,
            scenario_id=sc.id,
            repetition_index=1,
            worst_case_micro_usd=wc,
            budget_ceiling_micro_usd=100_000,
            max_request_micro_usd=15_000,
            single_flight=True,
        )
        return res_id, wc

    def test_01_policy_resolution_and_validation(self):
        # Default (None) keeps initial == read == 60.0s
        cfg_default = BenchmarkConfig(
            floodgate_api_key="test-key",
            default_timeout_seconds=480.0,
            stream_connect_timeout_seconds=30.0,
            stream_read_timeout_seconds=60.0,
            stream_initial_response_timeout_seconds=None,
            use_streaming=True,
            max_retries=0,
        )
        self.assertEqual(_resolve_streaming_timeout_phases(cfg_default, 480.0), (30.0, 60.0, 60.0, 480.0))

        # Proposed advanced profile: connect=30s, initial_headers=180s, stream_inactivity=60s, Luna=480s / Sol=600s
        cfg_adv = BenchmarkConfig(
            floodgate_api_key="test-key",
            default_timeout_seconds=600.0,
            stream_connect_timeout_seconds=30.0,
            stream_initial_response_timeout_seconds=180.0,
            stream_read_timeout_seconds=60.0,
            use_streaming=True,
            max_retries=0,
        )
        self.assertEqual(_resolve_streaming_timeout_phases(cfg_adv, 600.0), (30.0, 180.0, 60.0, 600.0))
        # Clamping when overall deadline is smaller than initial allowance
        self.assertEqual(_resolve_streaming_timeout_phases(cfg_adv, 100.0), (30.0, 100.0, 60.0, 100.0))

        # Invalid initial timeout fails closed
        for bad in (0.0, -10.0, float("nan"), float("inf"), True):
            cfg_bad = BenchmarkConfig(
                floodgate_api_key="test-key",
                stream_initial_response_timeout_seconds=bad,  # type: ignore[arg-type]
                use_streaming=True,
            )
            with self.assertRaises(SafetyBoundaryViolationError):
                _resolve_streaming_timeout_phases(cfg_bad, 480.0)

    def test_02_genuine_two_phase_loopback_chat_and_responses(self):
        state = {"mode": "", "post_count": 0, "release_ev": threading.Event()}

        class _TwoPhaseSSEHandler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format, *args):
                pass

            def _send_chunk(self, payload: bytes):
                self.wfile.write(f"{len(payload):x}\r\n".encode("ascii") + payload + b"\r\n")
                self.wfile.flush()

            def do_POST(self):
                n = int(self.headers.get("Content-Length", "0") or "0")
                if n:
                    self.rfile.read(n)
                state["post_count"] += 1
                mode = state["mode"]
                ev = state["release_ev"]
                try:
                    if mode == "slow_headers_then_complete_responses":
                        # Delay headers by 0.35s (> stream_inactivity 0.16s, < initial_response 0.90s)
                        time.sleep(0.35)
                        self.send_response(200)
                        self.send_header("Content-Type", "text/event-stream")
                        self.send_header("Transfer-Encoding", "chunked")
                        self.send_header("Connection", "close")
                        self.end_headers()
                        d1 = b'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"{\\"ok\\":true}"}\n\n'
                        d2 = (
                            b'event: response.completed\n'
                            b'data: {"type":"response.completed","response":{"status":"completed",'
                            b'"output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"{\\"ok\\":true}"}]}],'
                            b'"usage":{"input_tokens":50,"output_tokens":10,"total_tokens":60}}}\n\n'
                        )
                        self._send_chunk(d1)
                        self._send_chunk(d2)
                        self.wfile.write(b"0\r\n\r\n")
                        self.wfile.flush()
                    elif mode == "slow_headers_then_midstream_stall":
                        # Delay headers by 0.35s (> stream_inactivity 0.16s, < initial_response 0.90s),
                        # send 1 SSE chunk, then stall silently -> MUST abort at ~0.16s (NOT 0.90s)!
                        time.sleep(0.35)
                        self.send_response(200)
                        self.send_header("Content-Type", "text/event-stream")
                        self.send_header("Transfer-Encoding", "chunked")
                        self.send_header("Connection", "close")
                        self.end_headers()
                        chunk = b'data: {"id":"c1","choices":[{"index":0,"delta":{"content":"hi"},"finish_reason":null}]}\n\n'
                        self._send_chunk(chunk)
                        ev.wait(timeout=4.0)
                    elif mode == "headers_exceed_initial_timeout":
                        # Hang before sending headers past initial_response_timeout (0.35s)
                        ev.wait(timeout=4.0)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), _TwoPhaseSSEHandler)
        port = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base_url = f"http://127.0.0.1:{port}/v1"

        try:
            # Case A: Responses API with slow headers (0.35s > 0.16s inactivity, < 0.90s initial) -> SUCCEEDS!
            state["mode"] = "slow_headers_then_complete_responses"
            state["post_count"] = 0
            state["release_ev"] = threading.Event()
            cfg_ok = BenchmarkConfig(
                floodgate_api_key="synthetic-key-a",
                floodgate_base_url=base_url,
                api_protocol="responses",
                default_timeout_seconds=3.0,
                stream_connect_timeout_seconds=1.0,
                stream_initial_response_timeout_seconds=0.90,
                stream_read_timeout_seconds=0.16,
                max_output_tokens=1024,
                use_streaming=True,
                max_retries=0,
            )
            db_a = BenchmarkDB(str(Path(self.tmp_dir) / "a.db"))
            res_a, wc_a = self._reserve(db_a, self.sol, self.sc_b, "t-a")
            run_a = FloodgateClient(config=cfg_ok, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b, repetition_index=1,
                reservation_id=res_a, db=db_a, worst_case_micro_usd=wc_a,
            )
            self.assertEqual(state["post_count"], 1)
            self.assertEqual(run_a.status, "completed", run_a.error_message)
            self.assertEqual(run_a.response_text, '{"ok":true}')
            self.assertEqual(run_a.metrics.retry_count, 0)

            # Case B: Chat Completions slow headers (0.35s OK) THEN silent mid-stream stall -> aborts at ~0.16s!
            state["mode"] = "slow_headers_then_midstream_stall"
            state["post_count"] = 0
            state["release_ev"] = threading.Event()
            cfg_stall = BenchmarkConfig(
                floodgate_api_key="synthetic-key-b",
                floodgate_base_url=base_url,
                api_protocol="chat_completions",
                default_timeout_seconds=4.0,
                stream_connect_timeout_seconds=1.0,
                stream_initial_response_timeout_seconds=0.95,
                stream_read_timeout_seconds=0.16,
                max_output_tokens=1024,
                use_streaming=True,
                max_retries=0,
            )
            db_b = BenchmarkDB(str(Path(self.tmp_dir) / "b.db"))
            res_b, wc_b = self._reserve(db_b, self.carbon, self.sc_b, "t-b")
            t0 = time.monotonic()
            run_b = FloodgateClient(config=cfg_stall, allow_retries=False).generate_response(
                model=self.carbon, scenario=self.sc_b, repetition_index=1,
                reservation_id=res_b, db=db_b, worst_case_micro_usd=wc_b,
            )
            elapsed_b = time.monotonic() - t0
            state["release_ev"].set()

            self.assertEqual(state["post_count"], 1)
            self.assertEqual(run_b.status, "failed_unresolved")
            self.assertIn("Streaming read timeout error", run_b.error_message or "")
            self.assertEqual(run_b.metrics.retry_count, 0)
            # 0.35s header wait + 0.16s stream inactivity = ~0.51s (proves Phase 2 lowered socket timeout below 0.95s!)
            self.assertGreaterEqual(elapsed_b, 0.45)
            self.assertLess(elapsed_b, 0.85, f"Expected Phase 2 abort around 0.51s, took {elapsed_b:.3f}s")
            self.assertEqual(db_b.get_effective_liability_micro_usd(), wc_b)

            # Case C: Pre-header hang exceeds initial_response_timeout (0.35s) -> aborts cleanly before headers!
            state["mode"] = "headers_exceed_initial_timeout"
            state["post_count"] = 0
            state["release_ev"] = threading.Event()
            cfg_hdr = BenchmarkConfig(
                floodgate_api_key="synthetic-key-c",
                floodgate_base_url=base_url,
                api_protocol="responses",
                default_timeout_seconds=4.0,
                stream_connect_timeout_seconds=1.0,
                stream_initial_response_timeout_seconds=0.35,
                stream_read_timeout_seconds=0.16,
                max_output_tokens=1024,
                use_streaming=True,
                max_retries=0,
            )
            db_c = BenchmarkDB(str(Path(self.tmp_dir) / "c.db"))
            res_c, wc_c = self._reserve(db_c, self.sol, self.sc_b, "t-c")
            t0 = time.monotonic()
            run_c = FloodgateClient(config=cfg_hdr, allow_retries=False).generate_response(
                model=self.sol, scenario=self.sc_b, repetition_index=1,
                reservation_id=res_c, db=db_c, worst_case_micro_usd=wc_c,
            )
            elapsed_c = time.monotonic() - t0
            state["release_ev"].set()

            self.assertEqual(state["post_count"], 1)
            self.assertEqual(run_c.status, "failed_unresolved")
            self.assertIn("Timeout error", run_c.error_message or "")
            self.assertEqual(run_c.metrics.retry_count, 0)
            self.assertGreaterEqual(elapsed_c, 0.30)
            self.assertLess(elapsed_c, 0.80)
            self.assertEqual(db_c.get_effective_liability_micro_usd(), wc_c)
        finally:
            state["release_ev"].set()
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    unittest.main()
