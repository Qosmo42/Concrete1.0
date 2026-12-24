"""Offline regression tests for FloodGate cacheHitPrice tariff extraction, propagation,
cost separation, and conservative worst-case reservation accounting.

All tests use isolated synthetic fixtures and local loopback mocks only (zero live
network requests, zero paid inference, zero mutation of frozen or pilot state).
"""

from __future__ import annotations

from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import stat
import tempfile
import threading
import time
import unittest
from tests._private_files import assert_private
from typing import Any, Dict, Optional

from client.floodgate import (
    FloodgateClient,
    _compute_token_estimated_cost_decimal,
    _parse_responses_usage_fields,
    _parse_usage_fields,
)
from config import BenchmarkConfig
from tests.synthetic_fixtures import synthetic_system_config
from integration.live_floodgate_transport import (
    VerifiedModelTariff,
    _extract_exact_tariff_from_offering,
    compute_conservative_worst_case_micro_usd,
    fetch_and_verify_live_floodgate_preflight,
    load_and_verify_preflight_evidence,
    parse_verified_tariffs_from_preflight,
)
from integration.live_project_auth import LiveAuthorizationError, TrustedLocalOperatorBoundary
from models import ModelCandidate, Scenario
from runner.guard import build_authorization_request_scope
from storage.db import BenchmarkDB, usd_to_micro_usd_ceiling


SYNTHETIC_API_KEY = "sk-synthetic-cache-hit-test-key-0000"


class _SyntheticCatalogAndChatServer:
    """Localhost-only mock FloodGate server for offline preflight and SSE settlement tests."""

    def __init__(
        self,
        *,
        offerings: list[Dict[str, Any]],
        catalog_version: str = "catalog-synth-cachehit-v1",
        sse_usage: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.offerings = offerings
        self.catalog_version = catalog_version
        self.sse_usage = sse_usage
        self.post_count = 0
        srv = self

        class _Handler(BaseHTTPRequestHandler):
            def log_message(self, fmt: str, *args: Any) -> None:
                return

            def _send_json(self, code: int, obj: Dict[str, Any]) -> None:
                raw = json.dumps(obj).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self) -> None:
                if self.path == "/v1/models":
                    if self.headers.get("Authorization") != f"Bearer {SYNTHETIC_API_KEY}":
                        self._send_json(401, {"error": "unauthorized"})
                        return
                    ids = sorted(o["model"] for o in srv.offerings if o.get("group") == "Standard")
                    self._send_json(200, {"data": [{"id": mid} for mid in ids]})
                    return
                if self.path == "/api/payg/catalog":
                    availability = {}
                    for o in srv.offerings:
                        mid = o["model"]
                        availability[f"std:{mid}"] = {
                            "model": mid,
                            "group": o.get("group", "Standard"),
                            "verified": True,
                            "operations": [{
                                "path": "/v1/chat/completions",
                                "available": True,
                                "reference": {
                                    "details": {
                                        "protocol_conversion": False,
                                        "streaming": {"supported": True},
                                        "token_limit": {"maximum": 1_073_741_823},
                                    }
                                },
                            }],
                        }
                    self._send_json(
                        200,
                        {
                            "data": {
                                "catalog": {
                                    "version": srv.catalog_version,
                                    "offerings": srv.offerings,
                                },
                                "availability": availability,
                            }
                        },
                    )
                    return
                if self.path == "/api/usage/token/":
                    if self.headers.get("Authorization") != f"Bearer {SYNTHETIC_API_KEY}":
                        self._send_json(401, {"error": "unauthorized"})
                        return
                    self._send_json(
                        200,
                        {
                            "data": {
                                "total_granted": 1_000_000,
                                "total_used": 100_000,
                                "total_available": 900_000,
                            }
                        },
                    )
                    return
                self._send_json(404, {"error": "not found"})

            def do_POST(self) -> None:
                srv.post_count += 1
                length = int(self.headers.get("Content-Length") or 0)
                _ = self.rfile.read(length)
                if self.path != "/v1/chat/completions":
                    self._send_json(404, {"error": "not found"})
                    return
                usage = srv.sse_usage or {
                    "prompt_tokens": 4359,
                    "completion_tokens": 148,
                    "total_tokens": 4507,
                    "cached_tokens": 512,
                    "prompt_cache_hit_tokens": 512,
                    "cache_creation_input_tokens": 0,
                    "reasoning_tokens": 0,
                    "prompt_tokens_details": {"cached_tokens": 512},
                    "completion_tokens_details": {"reasoning_tokens": 0},
                }
                chunk1 = {
                    "id": "chatcmpl-synth-1",
                    "model": "glm-5.4",
                    "object": "chat.completion.chunk",
                    "choices": [{"index": 0, "delta": {"role": "assistant", "content": '{"approved": true}'}, "finish_reason": None}],
                    "usage": None,
                }
                chunk2 = {
                    "id": "chatcmpl-synth-1",
                    "model": "glm-5.4",
                    "object": "chat.completion.chunk",
                    "choices": [{"index": 0, "delta": {"content": ""}, "finish_reason": "stop"}],
                    "usage": usage,
                }
                body = (
                    f"data: {json.dumps(chunk1)}\n\n"
                    f"data: {json.dumps(chunk2)}\n\n"
                    "data: [DONE]\n\n"
                ).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("x-floodgate-request-id", "synth-req-cachehit-001")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)

    @property
    def origin(self) -> str:
        host, port = self._httpd.server_address
        return f"http://{host}:{port}"

    @property
    def base_url(self) -> str:
        return f"{self.origin}/v1"

    @property
    def catalog_url(self) -> str:
        return f"{self.origin}/api/payg/catalog"

    @property
    def usage_url(self) -> str:
        return f"{self.origin}/api/usage/token/"

    def __enter__(self) -> "_SyntheticCatalogAndChatServer":
        self._thread.start()
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()
        self._thread.join(timeout=2.0)


def _make_verified_candidate(
    *,
    input_rate: str = "0.10",
    output_rate: str = "0.20",
    cache_read_rate: Optional[str] = "0.025",
    minimum_usd: str = "0",
    model_id: str = "glm-5.4",
) -> ModelCandidate:
    exact: Dict[str, str] = {
        "input_rate_per_m": input_rate,
        "output_rate_per_m": output_rate,
        "minimum_usd": minimum_usd,
    }
    cr_float: Optional[float] = None
    if cache_read_rate is not None:
        exact["cache_read_rate_per_m"] = cache_read_rate
        cr_float = float(Decimal(cache_read_rate))
    return ModelCandidate(
        name="Synthetic GLM-5.4",
        group="B",
        candidate_id=model_id,
        verified_model_id=model_id,
        is_verified=True,
        input_rate_per_m=float(Decimal(input_rate)),
        output_rate_per_m=float(Decimal(output_rate)),
        cache_read_rate_per_m=cr_float,
        cache_write_rate_per_m=None,
        pricing_source="floodgate_catalog_verified",
        minimum_usd=float(Decimal(minimum_usd)),
        routing_group="Standard",
        key_availability_status="VERIFIED",
        catalog_version="catalog-synth-v1",
        exact_rate_decimals=exact,
        missing_billing_dimensions=(),
    )


class TestCacheHitTariffIntegration(unittest.TestCase):
    """Focused offline regressions covering all 13 required cache-hit tariff behaviors."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    # 1. Exact cacheHitPrice extraction & unit validation
    def test_01_exact_cache_hit_price_extraction_and_unit_validation(self) -> None:
        offering = {
            "model": "glm-5.4",
            "group": "Standard",
            "unit": "per 1M tokens",
            "minimum_usd": "0",
            "prices": {
                "inputPrice": "0.108467921253864092412821",
                "completionPrice": "0.108467921253864092412821",
                "cacheHitPrice": "0.054233960626932046206411",
                "cacheCreationPrice": "0.108467921253864092412821",
            },
        }
        in_r, out_r, min_r, cr_r = _extract_exact_tariff_from_offering(offering)
        self.assertEqual(in_r, "0.108467921253864092412821")
        self.assertEqual(out_r, "0.108467921253864092412821")
        self.assertEqual(min_r, "0")
        self.assertEqual(cr_r, "0.054233960626932046206411")

        # Documented per-1M-token unit is strictly required for production prices{} offerings
        missing_unit = {k: v for k, v in offering.items() if k != "unit"}
        with self.assertRaises(LiveAuthorizationError) as ctx_mu:
            _extract_exact_tariff_from_offering(missing_unit)
        self.assertIn("UNSUPPORTED_LIVE_CATALOG_UNIT", str(ctx_mu.exception))

        wrong_unit = {**offering, "unit": "per 1K tokens"}
        with self.assertRaises(LiveAuthorizationError) as ctx_wu:
            _extract_exact_tariff_from_offering(wrong_unit)
        self.assertIn("UNSUPPORTED_LIVE_CATALOG_UNIT", str(ctx_wu.exception))

    # 2. Decimal precision preservation (high precision & small decimals without scientific notation loss)
    def test_02_decimal_precision_preservation(self) -> None:
        exact_in = "0.108467921253864092412821"
        exact_out = "0.216935842507728184825642"
        exact_cr = "0.000000123456789012345678"
        exact_min = "0.000271228641171684296176"

        tariff = VerifiedModelTariff(
            model_id="glm-5.4",
            display_name="GLM-5.4",
            group="B",
            input_rate_per_m=exact_in,
            output_rate_per_m=exact_out,
            cache_read_rate_per_m=exact_cr,
            minimum_usd=exact_min,
            catalog_version="catalog-prec-1",
            observed_at_utc="2026-12-02T19:00:00Z",
            catalog_source_url="https://floodgate.dev/api/payg/catalog",
        )
        self.assertEqual(tariff.input_rate_per_m, exact_in)
        self.assertEqual(tariff.output_rate_per_m, exact_out)
        self.assertEqual(tariff.cache_read_rate_per_m, exact_cr)
        self.assertEqual(tariff.minimum_usd, exact_min)
        self.assertNotIn("E", tariff.cache_read_rate_per_m)

        cand = tariff.to_model_candidate()
        self.assertEqual(cand.exact_rate_decimals["cache_read_rate_per_m"], exact_cr)
        self.assertEqual(Decimal(cand.exact_rate_decimals["cache_read_rate_per_m"]), Decimal(exact_cr))

    # 3. Candidate propagation (present vs missing never fabricates)
    def test_03_candidate_propagation_and_no_fabrication_when_missing(self) -> None:
        # Present cacheHitPrice propagates to both ModelCandidate.cache_read_rate_per_m and exact_rate_decimals
        with_cr = VerifiedModelTariff(
            model_id="glm-5.4",
            display_name="GLM-5.4",
            group="B",
            input_rate_per_m="0.108467921253864092412821",
            output_rate_per_m="0.108467921253864092412821",
            cache_read_rate_per_m="0.027116980313466023103205",
            minimum_usd="0",
            catalog_version="cat-prop-1",
        )
        c_with = with_cr.to_model_candidate()
        self.assertAlmostEqual(c_with.cache_read_rate_per_m, 0.027116980313466023, places=15)
        self.assertEqual(c_with.exact_rate_decimals["cache_read_rate_per_m"], "0.027116980313466023103205")

        # Missing cacheHitPrice MUST stay None and NEVER copy input or output tariff
        offering_no_cache = {
            "model": "glm-5.4",
            "group": "Standard",
            "unit": "per 1M tokens",
            "minimum_usd": "0",
            "prices": {"inputPrice": "0.10", "completionPrice": "0.20"},
        }
        in_r, out_r, min_r, cr_r = _extract_exact_tariff_from_offering(offering_no_cache)
        self.assertIsNone(cr_r)
        without_cr = VerifiedModelTariff(
            model_id="glm-5.4",
            display_name="GLM-5.4",
            group="B",
            input_rate_per_m=in_r,
            output_rate_per_m=out_r,
            cache_read_rate_per_m=cr_r,
            minimum_usd=min_r,
            catalog_version="cat-prop-2",
        )
        c_without = without_cr.to_model_candidate()
        self.assertIsNone(c_without.cache_read_rate_per_m)
        self.assertNotIn("cache_read_rate_per_m", c_without.exact_rate_decimals)

    # 4. Preflight evidence serialization, integrity HMAC protection, and read-back validation
    def test_04_preflight_evidence_serialization_and_integrity_verification(self) -> None:
        offerings = [
            {
                "model": "deepseek-v4.1-flash",
                "group": "Standard",
                "unit": "per 1M tokens",
                "minimum_usd": "0.000271228641171684296176",
                "prices": {
                    "inputPrice": "0.010849145646867371847029",
                    "completionPrice": "0.010849145646867371847029",
                    "cacheHitPrice": "0.005424572823433685923515",
                },
            },
            {
                "model": "glm-5.3-flash",
                "group": "Standard",
                "unit": "per 1M tokens",
                "minimum_usd": "0.000271228641171684296176",
                "prices": {
                    "inputPrice": "0.018986004882017900732302",
                    "completionPrice": "0.018986004882017900732302",
                    # Intentionally absent cacheHitPrice on one model -> must stay None!
                },
            },
            {
                "model": "glm-5.4",
                "group": "Standard",
                "unit": "per 1M tokens",
                "minimum_usd": "0",
                "prices": {
                    "inputPrice": "0.108467921253864092412821",
                    "completionPrice": "0.108467921253864092412821",
                    "cacheHitPrice": "0.108467921253864092412821",
                },
            },
        ]
        with _SyntheticCatalogAndChatServer(offerings=offerings, catalog_version="catalog-hmac-test-42") as srv, \
                tempfile.TemporaryDirectory(prefix="cachehit_pre_") as tmp:
            root = Path(tmp)
            boundary = TrustedLocalOperatorBoundary(root / "operator.key")
            boundary.ensure_key_initialized()
            ev_path = root / "preflight_evidence.json"
            fixed_now = 1_800_000_000.0

            ev = fetch_and_verify_live_floodgate_preflight(
                api_key=SYNTHETIC_API_KEY,
                frozen_config=self.cfg,
                operator_boundary=boundary,
                output_path=ev_path,
                base_url=srv.base_url,
                catalog_url=srv.catalog_url,
                usage_url=srv.usage_url,
                clock_fn=lambda: fixed_now,
            )
            self.assertEqual(srv.post_count, 0)
            assert_private(self, ev_path, 0o600)

            loaded = load_and_verify_preflight_evidence(
                ev_path, operator_boundary=boundary, clock_fn=lambda: fixed_now + 10.0
            )
            tariffs = parse_verified_tariffs_from_preflight(loaded)

            # Verify exact round-trip preservation + provenance
            t_glm = tariffs["glm-5.4"]
            self.assertEqual(t_glm.cache_read_rate_per_m, "0.108467921253864092412821")
            self.assertEqual(t_glm.catalog_version, "catalog-hmac-test-42")
            self.assertEqual(t_glm.observed_at_utc, ev["fetched_at_utc"])
            self.assertEqual(t_glm.catalog_source_url, srv.catalog_url)
            self.assertEqual(t_glm.pricing_source, "floodgate_catalog_verified")

            c_glm = t_glm.to_model_candidate()
            self.assertEqual(c_glm.exact_rate_decimals["cache_read_rate_per_m"], "0.108467921253864092412821")
            self.assertIsNotNone(c_glm.cache_read_rate_per_m)

            # DeepSeek has distinct discounted cacheHitPrice
            self.assertEqual(tariffs["deepseek-v4.1-flash"].cache_read_rate_per_m, "0.005424572823433685923515")
            # GLM-5.3 Flash had no cacheHitPrice -> remains None on read-back!
            self.assertIsNone(tariffs["glm-5.3-flash"].cache_read_rate_per_m)
            self.assertIsNone(tariffs["glm-5.3-flash"].to_model_candidate().cache_read_rate_per_m)

            # Tampering cache_read_rate_per_m breaks HMAC verification fail-closed
            tampered = json.loads(ev_path.read_text(encoding="utf-8"))
            tampered["verified_models"]["glm-5.4"]["tariff"]["cache_read_rate_per_m"] = "0.000001"
            ev_path.write_text(json.dumps(tampered, indent=2), encoding="utf-8")
            with self.assertRaises(LiveAuthorizationError) as ctx_tamper:
                load_and_verify_preflight_evidence(
                    ev_path, operator_boundary=boundary, clock_fn=lambda: fixed_now + 10.0
                )
            self.assertIn("INVALID_PREFLIGHT_EVIDENCE_SIGNATURE", str(ctx_tamper.exception))

    # 5 & 6. Uncached/cached/output cost separation, no double counting, minimum_usd & end-to-end SSE settlement
    def test_05_and_06_cost_separation_no_double_counting_and_sse_settlement(self) -> None:
        # Distinct input (0.10), cache_read (0.025), and output (0.40) rates prove exact separation
        cand = _make_verified_candidate(
            input_rate="0.10",
            output_rate="0.40",
            cache_read_rate="0.025",
            minimum_usd="0",
        )
        # prompt=4359, cached=512 -> uncached=3847, output=148
        est = _compute_token_estimated_cost_decimal(cand, 4359, 148, 512)
        expected = (
            (Decimal(4359 - 512) / Decimal("1000000")) * Decimal("0.10")
            + (Decimal(512) / Decimal("1000000")) * Decimal("0.025")
            + (Decimal(148) / Decimal("1000000")) * Decimal("0.40")
        )
        double_counted = (
            (Decimal(4359) / Decimal("1000000")) * Decimal("0.10")
            + (Decimal(512) / Decimal("1000000")) * Decimal("0.025")
            + (Decimal(148) / Decimal("1000000")) * Decimal("0.40")
        )
        self.assertEqual(est, expected)
        self.assertNotEqual(est, double_counted)
        # 384.7 + 12.8 + 59.2 = 456.7 micro-USD -> ROUND_CEILING = 457
        self.assertEqual(usd_to_micro_usd_ceiling(est), 457)

        # Preserve minimum_usd floor when token cost is below floor
        cand_min = _make_verified_candidate(
            input_rate="0.10", output_rate="0.40", cache_read_rate="0.025", minimum_usd="0.001000"
        )
        est_min = _compute_token_estimated_cost_decimal(cand_min, 4359, 148, 512)
        self.assertEqual(est_min, Decimal("0.001000"))
        self.assertEqual(usd_to_micro_usd_ceiling(est_min), 1000)

        # End-to-end FloodgateClient SSE settlement with realistic T3 glm-5.4 cache-hit payload
        offerings = [{
            "model": "glm-5.4",
            "group": "Standard",
            "unit": "per 1M tokens",
            "minimum_usd": "0",
            "prices": {
                "inputPrice": "0.108467921253864092412821",
                "completionPrice": "0.108467921253864092412821",
                "cacheHitPrice": "0.054233960626932046206411",
            },
        }]
        with _SyntheticCatalogAndChatServer(offerings=offerings) as srv, tempfile.TemporaryDirectory() as tmp:
            in_r, out_r, min_r, cr_r = _extract_exact_tariff_from_offering(offerings[0])
            live_cand = VerifiedModelTariff(
                model_id="glm-5.4",
                display_name="GLM-5.4",
                group="B",
                input_rate_per_m=in_r,
                output_rate_per_m=out_r,
                cache_read_rate_per_m=cr_r,
                minimum_usd=min_r,
                catalog_version="cat-sse-1",
            ).to_model_candidate()

            db = BenchmarkDB(Path(tmp) / "res.db")
            cfg = BenchmarkConfig(
                floodgate_api_key=SYNTHETIC_API_KEY,
                floodgate_base_url=srv.base_url,
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
                api_protocol="native",
                use_role_profiles=False,
                max_output_tokens=256,
            )
            scen = Scenario(
                id="synth_t3_review", group="B", category="test", title="T3", description="T3",
                system_prompt="Review", user_prompt="Diff", expected_output_format="json",
            )
            wc = compute_conservative_worst_case_micro_usd(
                candidate=live_cand, system_prompt="Review", user_prompt="Diff", max_output_tokens=256
            )
            ep_path, req_scope = build_authorization_request_scope(
                cfg, max_output_tokens=256, model_id="glm-5.4", verified_model_id="glm-5.4", group="B"
            )
            db.claim_execution_ticket(
                ticket="tk1:real:B:50000:abc:9999999999:sig",
                session_id="sess1",
                max_request_micro_usd=50000,
                endpoint_path=ep_path,
                request_params_scope=req_scope,
            )
            res_id = db.acquire_reservation(
                ticket_id="tk1", session_id="sess1", model_id="glm-5.4", scenario_id="synth_t3_review",
                repetition_index=1, worst_case_micro_usd=wc, budget_ceiling_micro_usd=50000,
                require_active_ticket=True, max_request_micro_usd=50000, single_flight=True,
            )
            with FloodgateClient(config=cfg, allow_retries=False) as client:
                rec = client.generate_response(
                    model=live_cand, scenario=scen, repetition_index=1,
                    reservation_id=res_id, db=db, worst_case_micro_usd=wc,
                )
            self.assertEqual(rec.status, "completed")
            self.assertEqual(rec.metrics.input_tokens, 4359)
            self.assertEqual(rec.metrics.cache_read_tokens, 512)
            self.assertEqual(rec.metrics.output_tokens, 148)
            expected_dec = (
                (Decimal(4359 - 512) / Decimal("1000000")) * Decimal(in_r)
                + (Decimal(512) / Decimal("1000000")) * Decimal(cr_r)
                + (Decimal(148) / Decimal("1000000")) * Decimal(out_r)
            )
            self.assertAlmostEqual(rec.cost.estimated_cost_usd, float(expected_dec), places=12)
            rows = [r for r in db.get_spending_reservations() if r["reservation_id"] == res_id]
            self.assertEqual(rows[0]["status"], "COMMITTED")
            self.assertEqual(rows[0]["actual_billed_micro_usd"], usd_to_micro_usd_ceiling(expected_dec))

    # 7. Missing cache tariff with positive cached tokens -> unresolved cost & full reservation retained
    def test_07_missing_cache_tariff_with_positive_cached_tokens_retains_reservation(self) -> None:
        cand_no_cr = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate=None)
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand_no_cr, 4359, 148, 512))

        offerings = [{
            "model": "glm-5.4",
            "group": "Standard",
            "unit": "per 1M tokens",
            "minimum_usd": "0",
            "prices": {"inputPrice": "0.10", "completionPrice": "0.20"},
        }]
        with _SyntheticCatalogAndChatServer(offerings=offerings) as srv, tempfile.TemporaryDirectory() as tmp:
            db = BenchmarkDB(Path(tmp) / "res_unres.db")
            cfg = BenchmarkConfig(
                floodgate_api_key=SYNTHETIC_API_KEY,
                floodgate_base_url=srv.base_url,
                max_retries=0,
                use_streaming=True,
                stream_include_usage=True,
                api_protocol="native",
                use_role_profiles=False,
                max_output_tokens=256,
            )
            scen = Scenario(
                id="synth_unres", group="B", category="test", title="Unres", description="Unres",
                system_prompt="Review", user_prompt="Diff", expected_output_format="json",
            )
            wc = compute_conservative_worst_case_micro_usd(
                candidate=cand_no_cr, system_prompt="Review", user_prompt="Diff", max_output_tokens=256
            )
            ep_path, req_scope = build_authorization_request_scope(
                cfg, max_output_tokens=256, model_id="glm-5.4", verified_model_id="glm-5.4", group="B"
            )
            db.claim_execution_ticket(
                ticket="tk2:real:B:50000:abc:9999999999:sig",
                session_id="sess2",
                max_request_micro_usd=50000,
                endpoint_path=ep_path,
                request_params_scope=req_scope,
            )
            res_id = db.acquire_reservation(
                ticket_id="tk2", session_id="sess2", model_id="glm-5.4", scenario_id="synth_unres",
                repetition_index=1, worst_case_micro_usd=wc, budget_ceiling_micro_usd=50000,
                require_active_ticket=True, max_request_micro_usd=50000, single_flight=True,
            )
            with FloodgateClient(config=cfg, allow_retries=False) as client:
                rec = client.generate_response(
                    model=cand_no_cr, scenario=scen, repetition_index=1,
                    reservation_id=res_id, db=db, worst_case_micro_usd=wc,
                )
            self.assertEqual(rec.status, "completed")
            self.assertIsNone(rec.cost.estimated_cost_usd)
            rows = [r for r in db.get_spending_reservations() if r["reservation_id"] == res_id]
            self.assertEqual(rows[0]["status"], "UNRESOLVED_LIABILITY")
            self.assertEqual(rows[0]["reserved_micro_usd"], wc)
            self.assertIsNone(rows[0]["actual_billed_micro_usd"])

    # 8. Zero cached tokens (works with or without cache_read_rate_per_m)
    def test_08_zero_cached_tokens(self) -> None:
        cand_no_cr = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate=None)
        cand_with_cr = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate="0.025")
        expected = (Decimal(1000) * Decimal("0.10") + Decimal(500) * Decimal("0.20")) / Decimal("1000000")

        self.assertEqual(_compute_token_estimated_cost_decimal(cand_no_cr, 1000, 500, 0), expected)
        self.assertEqual(_compute_token_estimated_cost_decimal(cand_no_cr, 1000, 500, None), expected)
        self.assertEqual(_compute_token_estimated_cost_decimal(cand_with_cr, 1000, 500, 0), expected)

    # 9. Invalid, excessive, conflicting cached-token counts & ambiguous cache_creation_input_tokens
    def test_09_invalid_excessive_and_ambiguous_cached_token_counts(self) -> None:
        cand = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate="0.05")
        # Excessive cached tokens (> prompt_tokens)
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 500, 100, 501))
        # Negative, bool, and float token counts
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 500, 100, -1))
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 500, 100, True))
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 500, 100, 12.5))  # type: ignore[arg-type]
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, True, 100, 0))  # type: ignore[arg-type]
        self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 500, 10.5, 0))  # type: ignore[arg-type]

        # _parse_usage_fields checks
        _, ok_excess, err_excess = _parse_usage_fields({
            "prompt_tokens": 500, "completion_tokens": 50,
            "prompt_tokens_details": {"cached_tokens": 501},
        })
        self.assertFalse(ok_excess)
        self.assertIn("cached_tokens=501 > prompt_tokens=500", err_excess or "")

        _, ok_neg, _ = _parse_usage_fields({
            "prompt_tokens": 500, "completion_tokens": 50, "cached_tokens": -5,
        })
        self.assertFalse(ok_neg)

        _, ok_conflict, err_conflict = _parse_usage_fields({
            "prompt_tokens": 500, "completion_tokens": 50,
            "cached_tokens": 100, "prompt_tokens_details": {"cached_tokens": 200},
        })
        self.assertFalse(ok_conflict)
        self.assertIn("conflicting cached token", err_conflict or "")

        # Top-level cached_tokens / prompt_cache_hit_tokens agreeing with prompt_tokens_details passes cleanly
        parsed_ok, ok_agree, _ = _parse_usage_fields({
            "prompt_tokens": 4359, "completion_tokens": 148, "total_tokens": 4507,
            "cached_tokens": 512, "prompt_cache_hit_tokens": 512, "cache_creation_input_tokens": 0,
            "prompt_tokens_details": {"cached_tokens": 512},
        })
        self.assertTrue(ok_agree)
        self.assertEqual(parsed_ok["cache_read_tokens"], 512)

        # Positive cache_creation_input_tokens in chat/completions & responses is ambiguous -> fail closed!
        _, ok_cc_chat, err_cc_chat = _parse_usage_fields({
            "prompt_tokens": 1000, "completion_tokens": 50, "cache_creation_input_tokens": 256,
        })
        self.assertFalse(ok_cc_chat)
        self.assertIn("cache_creation_input_tokens", err_cc_chat or "")

        _, ok_cc_resp, err_cc_resp = _parse_responses_usage_fields({
            "input_tokens": 1000, "output_tokens": 50, "cache_creation_input_tokens": 256,
        })
        self.assertFalse(ok_cc_resp)
        self.assertIn("cache_creation_input_tokens", err_cc_resp or "")

    # 10. Missing, negative, non-finite, and malformed tariffs
    def test_10_missing_negative_non_finite_and_malformed_tariffs(self) -> None:
        base_off = {
            "model": "glm-5.4",
            "group": "Standard",
            "unit": "per 1M tokens",
            "minimum_usd": "0",
            "prices": {"inputPrice": "0.10", "completionPrice": "0.20"},
        }
        # Explicit null cacheHitPrice stays None (not fabricated!)
        _, _, _, cr_null = _extract_exact_tariff_from_offering({
            **base_off, "prices": {**base_off["prices"], "cacheHitPrice": None},
        })
        self.assertIsNone(cr_null)

        # Zero cacheHitPrice is valid non-negative finite Decimal ("0")
        _, _, _, cr_zero = _extract_exact_tariff_from_offering({
            **base_off, "prices": {**base_off["prices"], "cacheHitPrice": "0"},
        })
        self.assertEqual(cr_zero, "0")

        # Negative, NaN, sNaN, Infinity, -Infinity, empty, malformed, bool cacheHitPrice MUST fail closed
        for bad_val in ("-0.01", "NaN", "sNaN", "Infinity", "-Infinity", "", "  ", "not-a-decimal", True, False):
            with self.assertRaises(LiveAuthorizationError, msg=f"Failed to reject cacheHitPrice={bad_val!r}"):
                _extract_exact_tariff_from_offering({
                    **base_off, "prices": {**base_off["prices"], "cacheHitPrice": bad_val},
                })
            with self.assertRaises(LiveAuthorizationError, msg=f"VerifiedModelTariff accepted {bad_val!r}"):
                VerifiedModelTariff(
                    model_id="glm-5.4", display_name="GLM-5.4", group="B",
                    input_rate_per_m="0.10", output_rate_per_m="0.20",
                    cache_read_rate_per_m=bad_val,  # type: ignore[arg-type]
                    minimum_usd="0", catalog_version="v1",
                )

        # Malformed input/output/minimum tariffs fail closed too
        for bad_field, bad_val in (
            ("inputPrice", "0"),
            ("inputPrice", "-0.1"),
            ("inputPrice", "NaN"),
            ("completionPrice", "Infinity"),
        ):
            with self.assertRaises(LiveAuthorizationError):
                _extract_exact_tariff_from_offering({
                    **base_off, "prices": {**base_off["prices"], bad_field: bad_val},
                })
        with self.assertRaises(LiveAuthorizationError):
            _extract_exact_tariff_from_offering({**base_off, "minimum_usd": None})

        # Cost estimation rejects malformed/negative/non-finite rates directly on ModelCandidate
        for bad_rate in ("-0.05", "NaN", "Infinity", "bad"):
            bad_cand = ModelCandidate(
                name="Bad", group="B", candidate_id="glm-5.4", verified_model_id="glm-5.4",
                is_verified=True, input_rate_per_m=0.10, output_rate_per_m=0.20,
                cache_read_rate_per_m=0.05, pricing_source="floodgate_catalog_verified",
                minimum_usd=0.0, routing_group="Standard",
                exact_rate_decimals={
                    "input_rate_per_m": "0.10",
                    "output_rate_per_m": "0.20",
                    "cache_read_rate_per_m": bad_rate,
                    "minimum_usd": "0",
                },
            )
            self.assertIsNone(_compute_token_estimated_cost_decimal(bad_cand, 1000, 100, 200))
            with self.assertRaises(LiveAuthorizationError):
                compute_conservative_worst_case_micro_usd(
                    candidate=bad_cand, system_prompt="s", user_prompt="u", max_output_tokens=100
                )

    # 11 & 12. Cache-hit price greater than input price & conservative worst-case reservation
    def test_11_and_12_cache_hit_above_input_and_conservative_worst_case_reservation(self) -> None:
        cand_base = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate=None)
        cand_disc = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate="0.02")
        cand_zero = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate="0")
        cand_higher = _make_verified_candidate(input_rate="0.10", output_rate="0.20", cache_read_rate="0.35")

        sys_p = "System prompt " * 50
        usr_p = "User prompt payload " * 120
        max_out = 1024

        wc_none = compute_conservative_worst_case_micro_usd(
            candidate=cand_base, system_prompt=sys_p, user_prompt=usr_p, max_output_tokens=max_out
        )
        wc_disc = compute_conservative_worst_case_micro_usd(
            candidate=cand_disc, system_prompt=sys_p, user_prompt=usr_p, max_output_tokens=max_out
        )
        wc_zero = compute_conservative_worst_case_micro_usd(
            candidate=cand_zero, system_prompt=sys_p, user_prompt=usr_p, max_output_tokens=max_out
        )
        wc_higher = compute_conservative_worst_case_micro_usd(
            candidate=cand_higher, system_prompt=sys_p, user_prompt=usr_p, max_output_tokens=max_out
        )

        # Lower or zero or missing cache_read_rate MUST NEVER reduce the worst-case reservation!
        self.assertEqual(wc_disc, wc_none)
        self.assertEqual(wc_zero, wc_none)
        # Higher cache_read_rate (0.35 > 0.10) MUST strictly raise worst-case reservation!
        self.assertGreater(wc_higher, wc_none)

        # Verify actual cost estimation with cache_read_rate > input_rate is strictly higher than 0% cache hit
        # AND remains <= worst-case reservation even at 100% cache hit!
        cost_0pct = _compute_token_estimated_cost_decimal(cand_higher, 2000, max_out, 0)
        cost_50pct = _compute_token_estimated_cost_decimal(cand_higher, 2000, max_out, 1000)
        cost_100pct = _compute_token_estimated_cost_decimal(cand_higher, 2000, max_out, 2000)
        self.assertIsNotNone(cost_0pct)
        self.assertIsNotNone(cost_50pct)
        self.assertIsNotNone(cost_100pct)
        self.assertGreater(cost_50pct, cost_0pct)
        self.assertGreater(cost_100pct, cost_50pct)
        self.assertLessEqual(usd_to_micro_usd_ceiling(cost_100pct), wc_higher)

        # Missing minimum_usd in candidate MUST fail closed in worst-case reservation
        cand_no_min = ModelCandidate(
            name="NoMin", group="B", candidate_id="glm-5.4", verified_model_id="glm-5.4",
            is_verified=True, input_rate_per_m=0.10, output_rate_per_m=0.20,
            cache_read_rate_per_m=0.05, pricing_source="floodgate_catalog_verified",
            minimum_usd=None, routing_group="Standard",
            exact_rate_decimals={"input_rate_per_m": "0.10", "output_rate_per_m": "0.20"},
        )
        with self.assertRaises(LiveAuthorizationError):
            compute_conservative_worst_case_micro_usd(
                candidate=cand_no_min, system_prompt="s", user_prompt="u", max_output_tokens=100
            )

    # 13. Backward compatibility with existing preflight evidence lacking cache_read_rate_per_m
    def test_13_backward_compatibility_with_legacy_preflight_evidence(self) -> None:
        with tempfile.TemporaryDirectory(prefix="cachehit_legacy_") as tmp:
            root = Path(tmp)
            boundary = TrustedLocalOperatorBoundary(root / "operator.key")
            boundary.ensure_key_initialized()
            now_ep = time.time()

            # Legacy schema matching pre-fix preflight_evidence.json (no cache_read_rate_per_m / observed_at_utc keys)
            legacy_doc: Dict[str, Any] = {
                "schema_version": "1.0.0",
                "fetched_at_utc": "2026-12-02T17:32:55.508760Z",
                "fetched_at_epoch": now_ep,
                "base_url": "https://api.floodgate.dev/v1",
                "catalog_url": "https://floodgate.dev/api/payg/catalog",
                "usage_url": "https://floodgate.dev/api/usage/token/",
                "catalog_version": "catalog-legacy-fc6ea97c",
                "models_sha256": "a" * 64,
                "catalog_sha256": "b" * 64,
                "usage_sha256": "c" * 64,
                "key_models_count": 58,
                "standard_offerings_count": 58,
                "exact_standard_set_match": True,
                "verified_models": {
                    "glm-5.4": {
                        "endpoint": "/v1/chat/completions",
                        "native_available": True,
                        "protocol_conversion": False,
                        "streaming_supported": True,
                        "token_cap_ok": True,
                        "unavailable_reason": None,
                        "tariff": {
                            "catalog_version": "catalog-legacy-fc6ea97c",
                            "display_name": "GLM-5.4",
                            "group": "B",
                            "input_rate_per_m": "0.108491456468673718470302",
                            "minimum_usd": "0",
                            "model_id": "glm-5.4",
                            "output_rate_per_m": "0.108491456468673718470302",
                            "pricing_source": "floodgate_catalog_verified",
                            "routing_group": "Standard",
                            "token_limit_maximum": 1073741823,
                        },
                    }
                },
                "quota_snapshot": {
                    "available_micro_usd": 1702946,
                    "available_usd": "1.702946",
                    "total_available_units": 851473,
                    "total_granted_units": 1000000,
                    "total_used_units": 148527,
                },
            }
            legacy_doc["evidence_hmac_sha256"] = boundary.sign_grant_payload(legacy_doc)
            ev_path = root / "legacy_preflight_evidence.json"
            ev_path.write_text(json.dumps(legacy_doc, indent=2, sort_keys=True), encoding="utf-8")

            loaded = load_and_verify_preflight_evidence(
                ev_path, operator_boundary=boundary, clock_fn=lambda: now_ep + 30.0
            )
            tariffs = parse_verified_tariffs_from_preflight(loaded)
            t_glm = tariffs["glm-5.4"]

            # Legacy evidence MUST keep cache_read_rate_per_m as None (NEVER fabricate!)
            self.assertIsNone(t_glm.cache_read_rate_per_m)
            self.assertEqual(t_glm.observed_at_utc, "2026-12-02T17:32:55.508760Z")
            self.assertEqual(t_glm.catalog_source_url, "https://floodgate.dev/api/payg/catalog")

            cand = t_glm.to_model_candidate()
            self.assertIsNone(cand.cache_read_rate_per_m)
            self.assertNotIn("cache_read_rate_per_m", cand.exact_rate_decimals)
            # Zero cached tokens still succeeds; positive cached tokens stays unresolved (None)!
            self.assertIsNotNone(_compute_token_estimated_cost_decimal(cand, 4359, 148, 0))
            self.assertIsNone(_compute_token_estimated_cost_decimal(cand, 4359, 148, 512))


if __name__ == "__main__":
    unittest.main()
