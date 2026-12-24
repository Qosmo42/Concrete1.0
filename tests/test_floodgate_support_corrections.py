"""Focused adversarial and regression tests for Floodgate Support Clarification corrections (F-03 & G3).

Zero live network calls: all HTTP responses use injected synthetic response objects.
"""

import atexit
import json
import os
import shutil
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock

os.environ["SE_AVOID_STATS"] = "true"
os.environ["SE_OFFLINE"] = "true"
os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
if not os.environ.get("BENCHMARK_DB_PATH"):
    _fsc_tmp = tempfile.mkdtemp(prefix="fsc_mod_")
    atexit.register(lambda: shutil.rmtree(_fsc_tmp, ignore_errors=True))
    os.environ["BENCHMARK_DB_PATH"] = str(Path(_fsc_tmp) / "fsc_default.db")
    os.environ.setdefault("BENCHMARK_OPERATOR_KEY_PATH", str(Path(_fsc_tmp) / "operator.key"))
    os.environ.setdefault("BENCHMARK_CATALOG_EVIDENCE_PATH", str(Path(_fsc_tmp) / "catalog_evidence.json"))

from client.floodgate import FloodgateClient
from config import BenchmarkConfig
from models import ModelCandidate, Scenario
from registry import (
    APPROVED_CANDIDATES,
    SUPPORTED_RATE_UNIT,
    ModelRegistry,
    compute_evidence_hmac,
    ingest_offline_tariff_evidence,
    load_catalog_evidence,
    validate_catalog_evidence_payload,
    validate_official_floodgate_url,
)
from runner.guard import (
    BudgetExceededException,
    IndeterminateCostCeilingError,
    calculate_request_cost_upper_bound_micro_usd,
    get_or_create_operator_secret,
    usd_to_micro_usd,
)
from storage.db import BenchmarkDB


def _make_resp(
    status_code: int = 200,
    url: str = "https://api.floodgate.dev/v1/models",
    headers: dict = None,
    json_data: dict = None,
    text: str = None,
    history: list = None,
) -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.url = url
    resp.headers = headers if headers is not None else {}
    resp.history = history if history is not None else []
    if json_data is not None:
        resp.json.return_value = json_data
        resp.text = text if text is not None else json.dumps(json_data)
    else:
        resp.json.side_effect = ValueError("No JSON body")
        resp.text = text if text is not None else ""
    return resp


def _make_session(route_map: dict) -> MagicMock:
    session = MagicMock()

    def _get(url, headers=None, timeout=15, allow_redirects=False):
        if url not in route_map:
            raise AssertionError(f"Unexpected HTTPS request URL in offline test: {url}")
        entry = route_map[url]
        res = entry.pop(0) if isinstance(entry, list) else entry
        if isinstance(res, BaseException):
            raise res
        return res

    session.get.side_effect = _get
    return session


class TestFloodgateSupportCorrections(unittest.TestCase):
    """Validates F-03 official-source HTTPS verification and G3 failed/partial-generation billing."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="fsc_test_")
        self.db_path = str(Path(self.temp_dir) / "fsc.db")
        self.key_path = Path(self.temp_dir) / "operator.key"
        self.evidence_path = Path(self.temp_dir) / "catalog_evidence.json"

        self.orig_env = os.environ.copy()
        os.environ["BENCHMARK_DB_PATH"] = self.db_path
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
        os.environ.pop("FLOODGATE_API_KEY", None)

        self.secret = get_or_create_operator_secret(self.key_path)
        self.db = BenchmarkDB(self.db_path)

        self.verified_model = ModelCandidate(
            name="DeepSeek V4.1 Flash",
            group="A",
            candidate_id="deepseek-v4.1-flash",
            verified_model_id="fg-deepseek-v4.1-flash",
            is_verified=True,
            input_rate_per_m=10.0,
            output_rate_per_m=20.0,
            cache_read_rate_per_m=2.5,
            minimum_usd=0.0,
            key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified",
        )
        self.scenario = Scenario(
            id="scenario_a1_normal",
            group="A",
            category="normal",
            title="Test",
            description="Test scenario",
            system_prompt="System prompt",
            user_prompt="User prompt",
            expected_output_format="json",
        )

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.orig_env)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    # =========================================================================
    # F-03 OFFICIAL-SOURCE RETRIEVAL, PRECISION, SPOOFING & EXPIRY TESTS
    # =========================================================================

    def test_f03_url_origin_and_redirect_spoofing_rejected(self):
        """Rejects non-HTTPS, untrusted origins, userinfo tricks, and redirects to untrusted domains."""
        for bad_url in (
            "http://api.floodgate.dev/v1/models",
            "https://api.floodgate.dev.evil.com/v1/models",
            "https://evil-floodgate.dev/pricing",
            "https://api.floodgate.dev@evil.com/v1/models",
            "https://api.floodgate.dev:8443/v1/models",
            "https://127.0.0.1/v1/models",
            "ftp://api.floodgate.dev/v1/models",
            "",
        ):
            ok, err = validate_official_floodgate_url(bad_url)
            self.assertFalse(ok, f"Must reject spoofed URL: {bad_url}")
            self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", err)

        cfg = BenchmarkConfig(floodgate_api_key="synthetic-key", floodgate_base_url="https://api.floodgate.dev/v1")
        id_only_api = {"object": "list", "data": [{"id": cid} for cid in APPROVED_CANDIDATES]}
        resp_api = _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api)

        # 1. Explicit 302 redirect from official pricing page to attacker origin
        resp_302_evil = _make_resp(
            302,
            "https://floodgate.dev/pricing",
            headers={"Location": "https://evil-pricing.example.com/tariffs.json"},
            text="Redirecting",
        )
        session_302 = _make_session({
            "https://api.floodgate.dev/v1/models": resp_api,
            "https://floodgate.dev/pricing": resp_302_evil,
        })
        reg = ModelRegistry(load_evidence=False)
        out_302 = reg.verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, session=session_302
        )
        self.assertEqual(out_302["status"], "blocked")
        self.assertEqual(out_302["tariffs_verified_count"], 0)
        self.assertIn("BLOCKED_UNTRUSTED_REDIRECT", out_302["message"])

        # 2. Simulated transparent redirect captured via resp.history / final resp.url to non-HTTPS
        hop = MagicMock()
        hop.url = "http://floodgate.dev/pricing"
        hop.headers = {"Location": "https://evil.example/pricing"}
        resp_hist = _make_resp(
            200,
            url="https://evil.example/pricing",
            headers={"Content-Type": "application/json"},
            json_data={"exact": True, "models": {}},
            history=[hop],
        )
        session_hist = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api),
            "https://floodgate.dev/pricing": resp_hist,
        })
        reg2 = ModelRegistry(load_evidence=False)
        out_hist = reg2.verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, session=session_hist
        )
        self.assertEqual(out_hist["status"], "blocked")
        self.assertIn("BLOCKED_UNTRUSTED_REDIRECT", out_hist["message"])

        # 3. Legitimate official redirect https://floodgate.dev/pricing -> https://www.floodgate.dev/pricing accepted
        resp_301_ok = _make_resp(301, "https://floodgate.dev/pricing", headers={"Location": "https://www.floodgate.dev/pricing"})
        exact_page_json = {
            "precision": "exact",
            "rate_unit": "USD_PER_1K_TOKENS",
            "models": {
                cid: {"id": cid, "input": "0.08279", "output": "0.08279"}
                for cid in APPROVED_CANDIDATES
            },
        }
        resp_www_ok = _make_resp(200, "https://www.floodgate.dev/pricing", {"Content-Type": "application/json"}, exact_page_json)
        session_ok = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api),
            "https://floodgate.dev/pricing": resp_301_ok,
            "https://www.floodgate.dev/pricing": resp_www_ok,
        })
        reg3 = ModelRegistry(load_evidence=False)
        out_ok = reg3.verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, session=session_ok
        )
        self.assertEqual(out_ok["status"], "success")
        self.assertEqual(out_ok["tariffs_verified_count"], 10)
        self.assertAlmostEqual(reg3.get("gemini-4-argon").input_rate_per_m, 82.79, places=6)
        self.assertEqual(out_ok["source_metadata"]["redirect_chain"][0]["to_url"], "https://www.floodgate.dev/pricing")

    def test_f03_rounded_webpage_prices_blocked_while_exact_html_embedded_schedule_succeeds(self):
        """Rounded HTML display prices leave hard-budget tariffs blocked; exact full-precision JSON schedule succeeds."""
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-key")
        id_only_api = {"object": "list", "data": [{"id": cid} for cid in APPROVED_CANDIDATES]}

        # 1. Webpage returning rounded HTML table (display prices like $0.08 / 1K, ~$8.28 / 1M)
        rounded_html = """
        <html><body>
        <h1>Floodgate Pricing</h1>
        <table>
          <tr><th>Model</th><th>Input</th><th>Output</th></tr>
          <tr><td>Gemini 4 Argon</td><td>$0.08 / 1K</td><td>~$0.08 / 1K</td></tr>
          <tr><td>DeepSeek V4.1 Flash</td><td>$8.28 / 1M</td><td>$8.28 / 1M</td></tr>
        </table>
        </body></html>
        """
        sess_rounded_html = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api),
            "https://floodgate.dev/pricing": _make_resp(200, "https://floodgate.dev/pricing", {"Content-Type": "text/html"}, text=rounded_html),
        })
        reg_html = ModelRegistry(load_evidence=False)
        out_html = reg_html.verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, session=sess_rounded_html
        )
        self.assertEqual(out_html["status"], "blocked")
        self.assertEqual(out_html["verified_count"], 10)
        self.assertEqual(out_html["tariffs_verified_count"], 0)
        self.assertEqual(out_html["rate_precision"], "rounded")
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", out_html["message"])

        # Raw evidence and rounded metadata are preserved in snapshot while tariffs stay unverified
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            snap = json.load(f)
        self.assertFalse(snap["tariffs_verified"])
        self.assertEqual(snap["source_metadata"]["rate_precision"], "rounded")
        self.assertIn("Gemini 4 Argon", snap["raw_evidence"])
        for m in reg_html.list_all():
            self.assertNotEqual(m.pricing_source, "floodgate_catalog_verified")

        # Guard must still block real execution without authoritative exact rates
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(reg_html.get("gemini-4-argon"), self.scenario)

        # 2. JSON on pricing page explicitly marked rounded / approximate / without exact proof is ALSO blocked
        for bad_page_payload in (
            {"precision": "rounded", "rate_unit": "USD_PER_1M_TOKENS", "models": {cid: {"input": 5.0, "output": 15.0} for cid in APPROVED_CANDIDATES}},
            {"exact": False, "rate_unit": "USD_PER_1M_TOKENS", "models": {cid: {"input": 5.0, "output": 15.0} for cid in APPROVED_CANDIDATES}},
            {"rate_unit": "USD_PER_1M_TOKENS", "models": {cid: {"input": 5.0, "output": 15.0} for cid in APPROVED_CANDIDATES}},  # lacks exact certification on pricing page
            {"precision": "exact", "rate_unit": "USD_PER_1M_TOKENS", "models": {cid: {"input": "~5.00", "output": "15.00"} for cid in APPROVED_CANDIDATES}},
        ):
            sess_bad_json = _make_session({
                "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api),
                "https://floodgate.dev/pricing": _make_resp(200, "https://floodgate.dev/pricing", {"Content-Type": "application/json"}, bad_page_payload),
            })
            reg_b = ModelRegistry(load_evidence=False)
            out_b = reg_b.verify_from_official_sources(
                config=cfg, evidence_path=self.evidence_path, session=sess_bad_json
            )
            self.assertEqual(out_b["status"], "blocked")
            self.assertEqual(out_b["tariffs_verified_count"], 0)
            self.assertEqual(out_b["rate_precision"], "rounded")

        # 3. Official pricing HTML embedding an explicit full-precision exact <script type="application/json"> schedule succeeds
        exact_embed = {
            "precision": "exact",
            "rate_unit": "USD_PER_1K_TOKENS",
            "models": {
                cid: {"id": cid, "input": "0.08279", "output": "0.08279", "cache_read": "0.020697", "minimum_usd": "0"}
                for cid in APPROVED_CANDIDATES
            },
        }
        exact_html = f"""
        <html><body>
        <h1>Official Pricing</h1>
        <script type="application/json" id="floodgate-pricing-schedule">{json.dumps(exact_embed)}</script>
        </body></html>
        """
        sess_exact_html = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, id_only_api),
            "https://floodgate.dev/pricing": _make_resp(200, "https://floodgate.dev/pricing", {"Content-Type": "text/html"}, text=exact_html),
        })
        reg_exact = ModelRegistry(load_evidence=False)
        out_exact = reg_exact.verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, session=sess_exact_html
        )
        self.assertEqual(out_exact["status"], "success")
        self.assertEqual(out_exact["rate_precision"], "exact")
        self.assertAlmostEqual(reg_exact.get("gemini-4-argon").input_rate_per_m, 82.79, places=6)
        self.assertAlmostEqual(reg_exact.get("gemini-4-argon").cache_read_rate_per_m, 20.697, places=6)
        ceiling = calculate_request_cost_upper_bound_micro_usd(reg_exact.get("gemini-4-argon"), self.scenario)
        self.assertGreater(ceiling, 0)

    def test_f03_false_provenance_malformed_and_stale_tariffs_rejected(self):
        """Rejects false provenance labels, malformed rates, invalid units, stale tariffs, and raw digest tampering."""
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-key")
        now_ts = int(time.time())

        def _api_payload(**overrides):
            base = {
                "rate_unit": "USD_PER_1M_TOKENS",
                "published_at_timestamp": now_ts - 60,
                "ttl_seconds": 3600,
                "data": [
                    {
                        "id": cid,
                        "pricing": {
                            "unit": "USD_PER_1M_TOKENS",
                            "input_rate_per_m": 5.0,
                            "output_rate_per_m": 15.0,
                        },
                    }
                    for cid in APPROVED_CANDIDATES
                ],
            }
            base.update(overrides)
            return base

        # 1. Expired / stale API schedules rejected
        for stale_overrides in (
            {"expires_at_timestamp": now_ts - 10},
            {"published_at_timestamp": now_ts - 7200, "ttl_seconds": 3600},
            {"published_at_timestamp": now_ts + 3600},
        ):
            sess_stale = _make_session({
                "https://api.floodgate.dev/v1/models": _make_resp(
                    200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, _api_payload(**stale_overrides)
                )
            })
            out_s = ModelRegistry(load_evidence=False).verify_from_official_sources(
                config=cfg, evidence_path=self.evidence_path, session=sess_stale, current_time=now_ts
            )
            self.assertEqual(out_s["status"], "blocked")
            self.assertEqual(out_s["tariffs_verified_count"], 0)

        # 2. Malformed rates / unsupported unit / unit mismatch rejected
        bad_payloads = [
            _api_payload(data=[{"id": "gpt-6-luna", "pricing": {"unit": "EUR_PER_1M_TOKENS", "input_rate_per_m": 5.0, "output_rate_per_m": 15.0}}]),
            _api_payload(data=[{"id": "gpt-6-luna", "pricing": {"unit": "USD_PER_1K_TOKENS", "input_rate_per_m": 5.0, "output_rate_per_m": 15.0}}]),
            _api_payload(data=[{"id": "gpt-6-luna", "pricing": {"unit": "USD_PER_1M_TOKENS", "input_rate_per_m": "$5.00", "output_rate_per_m": 15.0}}]),
            _api_payload(data=[{"id": "gpt-6-luna", "pricing": {"unit": "USD_PER_1M_TOKENS", "input_rate_per_m": 0.0, "output_rate_per_m": 15.0}}]),
            _api_payload(data=[{"id": "gpt-6-luna", "pricing": {"unit": "USD_PER_1M_TOKENS", "input_rate_per_m": True, "output_rate_per_m": 15.0}}]),
        ]
        for bp in bad_payloads:
            sess_bad = _make_session({
                "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, bp)
            })
            out_b = ModelRegistry(load_evidence=False).verify_from_official_sources(
                config=cfg, evidence_path=self.evidence_path, session=sess_bad, current_time=now_ts
            )
            self.assertEqual(out_b["status"], "blocked")
            self.assertEqual(out_b["tariffs_verified_count"], 0)

        # 3. False provenance labels & altered raw_evidence digest caught even with recomputed local HMAC
        sess_valid = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(
                200, "https://api.floodgate.dev/v1/models", {"Content-Type": "application/json"}, _api_payload()
            )
        })
        out_ok = ModelRegistry(load_evidence=False).verify_from_official_sources(
            config=cfg, evidence_path=self.evidence_path, operator_secret=self.secret, session=sess_valid, current_time=now_ts
        )
        self.assertEqual(out_ok["status"], "success")

        with open(self.evidence_path, "r", encoding="utf-8") as f:
            snap = json.load(f)

        # False provenance label: claim floodgate_pricing_page origin while source_metadata says floodgate_api
        false_prov = json.loads(json.dumps(snap))
        false_prov["evidence_origin"] = "floodgate_pricing_page"
        false_prov["signature"] = compute_evidence_hmac(false_prov, self.secret)
        recon_fp, err_fp = validate_catalog_evidence_payload(false_prov, config=cfg, operator_secret=self.secret, current_time=now_ts)
        self.assertIsNone(recon_fp)
        self.assertIn("conflicting", err_fp.lower())

        # Altered raw_evidence without matching SHA-256
        altered_raw = json.loads(json.dumps(snap))
        altered_raw["raw_evidence"] = altered_raw["raw_evidence"] + " "
        altered_raw["signature"] = compute_evidence_hmac(altered_raw, self.secret)
        recon_ar, err_ar = validate_catalog_evidence_payload(altered_raw, config=cfg, operator_secret=self.secret, current_time=now_ts)
        self.assertIsNone(recon_ar)
        self.assertIn("raw_evidence_sha256", err_ar.lower())

        # Snapshot expired on disk rejected on reload
        loaded_exp, err_exp = load_catalog_evidence(
            evidence_path=self.evidence_path, config=cfg, operator_secret=self.secret, current_time=now_ts + 90000
        )
        self.assertIsNone(loaded_exp)
        self.assertIn("expired", err_exp.lower())

    # =========================================================================
    # G3 FAILED / PARTIAL-GENERATION BILLING & BUDGET RECONCILIATION TESTS
    # =========================================================================

    def test_g3_zero_cost_failure_partial_charge_and_ambiguous_failures(self):
        """G3 Cases A/B/C and x-quota-used / quota semantics across 200, 429, 5xx, and truncated 200."""
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-key", quota_units_per_usd=500_000.0, retry_backoff_base=0.01)

        # --- Case A1: HTTP 429 with authoritative zero usage (explicit 0 tokens) + rolling-window quota header ---
        resp_429_zero = _make_resp(
            429,
            "https://api.floodgate.dev/v1/chat/completions",
            headers={"x-quota-used": "75000", "x-quota-scope": "rolling_window"},
            json_data={"error": "rate_limit", "generation_started": False, "usage": {"prompt_tokens": 0, "completion_tokens": 0}},
        )
        sess_a1 = MagicMock()
        sess_a1.post.side_effect = [resp_429_zero, resp_429_zero]
        client_a1 = FloodgateClient(cfg, session=sess_a1)
        res_a1 = self.db.acquire_reservation(
            "t1", "s1", self.verified_model.candidate_id, self.scenario.id, 1, 50_000, 200_000
        )
        run_a1 = client_a1.generate_response(self.verified_model, self.scenario, 1, reservation_id=res_a1, db=self.db)
        self.assertEqual(run_a1.status, "failed")
        self.assertTrue(run_a1.cost.is_actual_billed)
        self.assertEqual(run_a1.cost.actual_billed_cost_usd, 0.0)
        self.assertEqual(run_a1.cost.estimated_cost_usd, 0.0)
        with self.db._get_connection() as conn:
            r = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_a1,)).fetchone()
            self.assertEqual(r["status"], "RELEASED")
            self.assertEqual(r["actual_billed_micro_usd"], 0)

        # --- Case A2: HTTP 503 failed before billable generation with billing_status="not_charged" ---
        resp_503_zero = _make_resp(
            503,
            "https://api.floodgate.dev/v1/chat/completions",
            headers={"x-billing-status": "not_charged"},
            json_data={"error": "upstream_unavailable", "generation_started": False},
        )
        sess_a2 = MagicMock()
        sess_a2.post.return_value = resp_503_zero
        client_a2 = FloodgateClient(cfg, session=sess_a2)
        res_a2 = self.db.acquire_reservation(
            "t1", "s1", self.verified_model.candidate_id, self.scenario.id, 2, 50_000, 200_000
        )
        run_a2 = client_a2.generate_response(self.verified_model, self.scenario, 2, reservation_id=res_a2, db=self.db)
        self.assertEqual(run_a2.status, "failed")
        self.assertTrue(run_a2.cost.is_actual_billed)
        self.assertEqual(run_a2.cost.actual_billed_cost_usd, 0.0)
        self.assertEqual(sess_a2.post.call_count, 1)

        # --- Case B1: HTTP 500 where generation started, billed only actual partial per-request quota ---
        resp_500_partial = _make_resp(
            500,
            "https://api.floodgate.dev/v1/chat/completions",
            headers={"x-quota-used": "3500", "x-quota-scope": "per_request"},
            json_data={
                "error": "stream_error",
                "generation_started": True,
                "usage": {"prompt_tokens": 500, "completion_tokens": 100, "total_tokens": 600},
            },
        )
        sess_b1 = MagicMock()
        sess_b1.post.return_value = resp_500_partial
        client_b1 = FloodgateClient(cfg, session=sess_b1)
        res_b1 = self.db.acquire_reservation(
            "t1", "s1", self.verified_model.candidate_id, self.scenario.id, 3, 50_000, 200_000
        )
        run_b1 = client_b1.generate_response(self.verified_model, self.scenario, 3, reservation_id=res_b1, db=self.db)
        self.assertEqual(run_b1.status, "failed")
        self.assertTrue(run_b1.cost.is_actual_billed)
        self.assertAlmostEqual(run_b1.cost.actual_billed_cost_usd, 0.007, places=6)
        self.assertEqual(run_b1.cost.billed_quota_units, 3500.0)
        self.assertEqual(run_b1.metrics.input_tokens, 500)
        self.assertEqual(run_b1.metrics.output_tokens, 100)
        with self.db._get_connection() as conn:
            r = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_b1,)).fetchone()
            self.assertEqual(r["status"], "COMMITTED")
            self.assertEqual(r["actual_billed_micro_usd"], 7000)

        # --- Case B2: HTTP 429 partial generation charge must NOT retry and commits partial USD only ---
        resp_429_partial = _make_resp(
            429,
            "https://api.floodgate.dev/v1/chat/completions",
            json_data={
                "error": "quota_exhausted_mid_stream",
                "partial_generation": True,
                "request_cost_usd": 0.0125,
                "usage": {"prompt_tokens": 800, "completion_tokens": 225},
            },
        )
        sess_b2 = MagicMock()
        sess_b2.post.return_value = resp_429_partial
        client_b2 = FloodgateClient(cfg, session=sess_b2)
        res_b2 = self.db.acquire_reservation(
            "t1", "s1", self.verified_model.candidate_id, self.scenario.id, 1, 50_000, 200_000, scenario_id_override=None
        ) if False else self.db.acquire_reservation(
            "t1", "s1", self.verified_model.candidate_id, "scenario_a2_mid", 1, 50_000, 200_000
        )
        sc2 = Scenario("scenario_a2_mid", "A", "mid", "T2", "D", "Sys", "User", "json")
        run_b2 = client_b2.generate_response(self.verified_model, sc2, 1, reservation_id=res_b2, db=self.db)
        self.assertEqual(sess_b2.post.call_count, 1, "Must not retry 429 when partial generation already occurred")
        self.assertEqual(run_b2.status, "failed")
        self.assertTrue(run_b2.cost.is_actual_billed)
        self.assertAlmostEqual(run_b2.cost.actual_billed_cost_usd, 0.0125, places=6)

        # --- Case B3: Truncated HTTP 200 (missing content) with authoritative per-request quota ---
        resp_200_trunc = _make_resp(
            200,
            "https://api.floodgate.dev/v1/chat/completions",
            json_data={
                "choices": [{"message": {"content": None}}],
                "generation_started": True,
                "request_quota_used": 2000,
                "partial_usage": {"prompt_tokens": 300, "completion_tokens": 80},
            },
        )
        sess_b3 = MagicMock()
        sess_b3.post.return_value = resp_200_trunc
        client_b3 = FloodgateClient(cfg, session=sess_b3)
        res_b3 = self.db.acquire_reservation("t1", "s1", self.verified_model.candidate_id, "scenario_a2_mid", 2, 50_000, 200_000)
        run_b3 = client_b3.generate_response(self.verified_model, sc2, 2, reservation_id=res_b3, db=self.db)
        self.assertEqual(run_b3.status, "failed")
        self.assertTrue(run_b3.cost.is_actual_billed)
        self.assertAlmostEqual(run_b3.cost.actual_billed_cost_usd, 0.004, places=6)
        self.assertEqual(run_b3.metrics.output_tokens, 80)

        # --- Case C1: Exhausted bare HTTP 429 WITHOUT zero-usage proof is NEVER assumed free ---
        resp_429_bare = _make_resp(429, json_data={"error": "rate_limited"})
        sess_c1 = MagicMock()
        sess_c1.post.side_effect = [resp_429_bare, resp_429_bare]
        client_c1 = FloodgateClient(cfg, session=sess_c1)
        res_c1 = self.db.acquire_reservation("t1", "s1", self.verified_model.candidate_id, "scenario_a2_mid", 3, 50_000, 200_000)
        run_c1 = client_c1.generate_response(self.verified_model, sc2, 3, reservation_id=res_c1, db=self.db)
        self.assertEqual(run_c1.status, "failed_unresolved")
        self.assertFalse(run_c1.cost.is_actual_billed)
        self.assertIsNone(run_c1.cost.actual_billed_cost_usd)
        with self.db._get_connection() as conn:
            r = conn.execute("SELECT status FROM spending_reservations WHERE reservation_id = ?", (res_c1,)).fetchone()
            self.assertEqual(r["status"], "UNRESOLVED_LIABILITY")

        # --- Case C2: Contradictory failure (generation_started=False yet positive tokens reported) -> UNRESOLVED_LIABILITY ---
        resp_contra = _make_resp(
            500,
            json_data={
                "error": "server_error",
                "generation_started": False,
                "usage": {"prompt_tokens": 200, "completion_tokens": 50},
            },
        )
        sess_c2 = MagicMock()
        sess_c2.post.return_value = resp_contra
        client_c2 = FloodgateClient(cfg, session=sess_c2)
        sc3 = Scenario("scenario_a3_contra", "A", "contra", "T3", "D", "Sys", "User", "json")
        res_c2 = self.db.acquire_reservation("t1", "s1", self.verified_model.candidate_id, sc3.id, 1, 50_000, 250_000)
        run_c2 = client_c2.generate_response(self.verified_model, sc3, 1, reservation_id=res_c2, db=self.db)
        self.assertEqual(run_c2.status, "failed_unresolved")
        self.assertFalse(run_c2.cost.is_actual_billed)

        # --- Semantic Guard on HTTP 200: bare or rolling-window x-quota-used NEVER sets is_actual_billed=True ---
        resp_200_bare_quota = _make_resp(
            200,
            headers={"x-quota-used": "500000"},  # No scope semantics! Could be rolling window counter
            json_data={
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 500, "completion_tokens": 500, "total_tokens": 1000},
            },
        )
        sess_200_bare = MagicMock()
        sess_200_bare.post.return_value = resp_200_bare_quota
        client_200_bare = FloodgateClient(cfg, session=sess_200_bare)
        res_200 = self.db.acquire_reservation("t1", "s1", self.verified_model.candidate_id, sc3.id, 2, 50_000, 300_000)
        run_200 = client_200_bare.generate_response(self.verified_model, sc3, 2, reservation_id=res_200, db=self.db)
        self.assertEqual(run_200.status, "completed")
        self.assertFalse(run_200.cost.is_actual_billed)
        self.assertIsNone(run_200.cost.actual_billed_cost_usd)
        self.assertIsNone(run_200.cost.billed_quota_units)
        self.assertAlmostEqual(run_200.cost.estimated_cost_usd, 0.015, places=6)

        # HTTP 200 with explicit per_request scope DOES promote confirmed charge cleanly
        resp_200_per_req = _make_resp(
            200,
            headers={"x-quota-used": "5000", "x-quota-scope": "per_request"},
            json_data={
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 500, "completion_tokens": 500, "total_tokens": 1000},
            },
        )
        sess_200_pr = MagicMock()
        sess_200_pr.post.return_value = resp_200_per_req
        client_200_pr = FloodgateClient(cfg, session=sess_200_pr)
        res_200_pr = self.db.acquire_reservation("t1", "s1", self.verified_model.candidate_id, sc3.id, 3, 50_000, 350_000)
        run_200_pr = client_200_pr.generate_response(self.verified_model, sc3, 3, reservation_id=res_200_pr, db=self.db)
        self.assertEqual(run_200_pr.status, "completed")
        self.assertTrue(run_200_pr.cost.is_actual_billed)
        self.assertAlmostEqual(run_200_pr.cost.actual_billed_cost_usd, 0.01, places=6)
        self.assertEqual(run_200_pr.cost.billed_quota_units, 5000.0)

    def test_g3_budget_reconciliation_and_hard_ceiling_enforcement(self):
        """Tests strict hard budget holds across A/B/C failures and atomic UNRESOLVED_LIABILITY reconciliation."""
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-key", quota_units_per_usd=500_000.0)
        budget_micro = usd_to_micro_usd(0.10)  # $0.10 hard budget ceiling

        # 1. Case A: $0.05 hold -> failed before generation -> RELEASED ($0.00 liability)
        res_a = self.db.acquire_reservation("t-rec", "s-rec", self.verified_model.candidate_id, "scenario_a1_normal", 1, 50_000, budget_micro)
        client_a = FloodgateClient(cfg, session=MagicMock(**{
            "post.return_value": _make_resp(500, json_data={"error": "init_error", "generation_started": False})
        }))
        run_a = client_a.generate_response(self.verified_model, self.scenario, 1, reservation_id=res_a, db=self.db)
        self.db.save_run(run_a)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (run_a.run_id, res_a))
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 0)

        # 2. Case B: $0.05 hold -> partial generation charge $0.015 -> COMMITTED ($0.015 liability, $0.035 freed)
        res_b = self.db.acquire_reservation("t-rec", "s-rec", self.verified_model.candidate_id, "scenario_a1_normal", 2, 50_000, budget_micro)
        client_b = FloodgateClient(cfg, session=MagicMock(**{
            "post.return_value": _make_resp(
                500,
                headers={"x-quota-used": "7500", "x-quota-scope": "per_request"},
                json_data={"error": "mid_stream_abort", "generation_started": True, "usage": {"prompt_tokens": 500, "completion_tokens": 500}},
            )
        }))
        run_b = client_b.generate_response(self.verified_model, self.scenario, 2, reservation_id=res_b, db=self.db)
        self.db.save_run(run_b)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (run_b.run_id, res_b))
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 15_000)

        # 3. Case C: $0.06 hold -> bare HTTP 504 -> UNRESOLVED_LIABILITY holds full $0.06 (total liability = $0.075)
        res_c = self.db.acquire_reservation("t-rec", "s-rec", self.verified_model.candidate_id, "scenario_a1_normal", 3, 60_000, budget_micro)
        client_c = FloodgateClient(cfg, session=MagicMock(**{
            "post.return_value": _make_resp(504, text="Gateway Timeout")
        }))
        run_c = client_c.generate_response(self.verified_model, self.scenario, 3, reservation_id=res_c, db=self.db)
        self.db.save_run(run_c)
        with self.db._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?", (run_c.run_id, res_c))
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 75_000)

        # Financial separation checks before reconciliation
        fin_before = self.db.get_financial_summary(group="A", is_mock=False)
        self.assertAlmostEqual(fin_before["confirmed_billed_cost_usd"], 0.015, places=6)
        self.assertAlmostEqual(fin_before["unresolved_liability_usd"], 0.06, places=6)
        self.assertEqual(fin_before["cost_verification_status"], "UNVERIFIED")

        # Hard budget enforces ceiling against $0.075 + $0.05 = $0.125 > $0.10
        with self.assertRaises(BudgetExceededException):
            self.db.acquire_reservation("t-rec", "s-rec", self.verified_model.candidate_id, "scenario_a2_next", 1, 50_000, budget_micro)

        # 4. Reconcile Case C to authoritative $0.025 partial charge -> releases $0.035 back to hard budget!
        reconciled = self.db.reconcile_unresolved_reservation(
            reservation_id=res_c, confirmed_cost_usd=0.025, billed_quota_units=12500.0
        )
        self.assertTrue(reconciled)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 40_000)  # $0.015 + $0.025 = $0.040

        fin_after = self.db.get_financial_summary(group="A", is_mock=False)
        self.assertAlmostEqual(fin_after["confirmed_billed_cost_usd"], 0.040, places=6)
        self.assertEqual(fin_after["unresolved_liability_usd"], 0.0)
        self.assertEqual(fin_after["unresolved_reservation_count"], 0)
        self.assertEqual(fin_after["unresolved_failed_runs"], 0)

        # Freed $0.035 now permits acquiring a $0.050 reservation ($0.040 + $0.050 = $0.090 <= $0.10)
        res_next = self.db.acquire_reservation("t-rec", "s-rec", self.verified_model.candidate_id, "scenario_a2_next", 1, 50_000, budget_micro)
        self.assertTrue(bool(res_next))


if __name__ == "__main__":
    unittest.main()

