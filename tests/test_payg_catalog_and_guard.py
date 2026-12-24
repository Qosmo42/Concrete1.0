"""Offline unit tests for Gate A Floodgate payg/catalog parsing and Fail-Closed Budget Guard.

Covers:
1. Exact Standard pricing parsing for all 10 approved candidates from data.catalog.offerings + data.availability
2. Canonical Claude provider ID mapping (claude-haiku-5-5 / claude-opus-5-5) preserving internal slugs
3. Public catalog key-availability isolation (UNVERIFIED until authenticated Gate A /v1/models)
4. Per-request minimum_usd floors, cache creation/1h/read billing, and context-tier multipliers
5. Unit normalization (per token, per 1K, per 1M, scientific notation) with Decimal & ROUND_CEILING
6. Rejection of missing, rounded, ambiguous, stale, FX-drifting, and user_observed_reference prices
7. Rejection of retired qwen3.8-flash and historical 11-model evidence
8. Strict budget ceilings and unresolved liability accounting under minimum_usd & context-tier bounds
"""

import json
import os
import shutil
import tempfile
import time
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock

import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config import BenchmarkConfig
from models import ModelCandidate, Scenario
from registry import (
    APPROVED_CANDIDATES,
    DEFAULT_FX_CATALOG_TTL_SECONDS,
    MAX_FX_EVIDENCE_TTL_SECONDS,
    OFFICIAL_FLOODGATE_PAYG_CATALOG_URL,
    ModelRegistry,
    compute_evidence_hmac,
    detect_catalog_tariff_drift,
    parse_official_floodgate_pricing_response,
    validate_catalog_evidence_payload,
)
from runner.guard import (
    IndeterminateCostCeilingError,
    calculate_request_cost_upper_bound_micro_usd,
    get_or_create_operator_secret,
)
from storage.db import (
    BenchmarkDB,
    BudgetExceededException,
    usd_to_micro_usd,
    usd_to_micro_usd_ceiling,
)


# Observed Standard rates from Gate A preflight (https://floodgate.dev/api/payg/catalog)
OBSERVED_STANDARD_CATALOG = {
    "gpt-6-luna": {
        "provider_id": "gpt-6-luna",
        "rate": "0.00613279546445704317488",
        "minimum_usd": "0.000204426515481901439163",
    },
    "deepseek-v4.1-flash": {
        "provider_id": "deepseek-v4.1-flash",
        "rate": "0.008177060619276057566506",
        "minimum_usd": "0.000204426515481901439163",
    },
    "claude-haiku-5.5": {
        "provider_id": "claude-haiku-5-5",
        "aliases": ["claude-haiku-5.5"],
        "rate": "0.0306639773222852158744",
        "minimum_usd": "0.000204426515481901439163",
    },
    "glm-5.3-flash": {
        "provider_id": "glm-5.3-flash",
        "rate": "0.010221325774095071958134",
        "minimum_usd": "0.000204426515481901439163",
    },
    "gpt-6.1-sol": {
        "provider_id": "gpt-6.1-sol",
        "rate": "0.071549280418665503706934",
        "minimum_usd": "0.000204426515481901439163",
    },
    "kimi-k3.1-pro": {
        "provider_id": "kimi-k3.1-pro",
        "rate": "0.051106628870475359790668",
        "minimum_usd": "0.000204426515481901439163",
    },
    "claude-opus-5.5": {
        "provider_id": "claude-opus-5-5",
        "aliases": ["claude-opus-5.5"],
        "rate": "0.102213257740950719581335",
        "minimum_usd": "0.002044265154819014391627",
    },
    "gpt-6-astra": {
        "provider_id": "gpt-6-astra",
        "rate": "0.163541212385521151330135",
        "minimum_usd": "0.000204426515481901439163",
    },
    "gpt-6.1-terra": {
        "provider_id": "gpt-6.1-terra",
        "rate": "0.0306639773222852158744",
        "minimum_usd": "0.000204426515481901439163",
    },
    "gemini-4-argon": {
        "provider_id": "gemini-4-argon",
        "rate": "0.081770606192760575665068",
        "minimum_usd": "0.000204426515481901439163",
    },
}


def _build_payg_catalog_payload(now_ts: int, overrides=None) -> dict:
    """Builds a synthetic offline fixture matching Gate A's observed payg/catalog schema."""
    offerings = []
    availability = {}
    for cid, spec in OBSERVED_STANDARD_CATALOG.items():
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

    # Include retired qwen3.8-flash in non-Standard Alibaba-2 / Alibaba-3 and non-Standard alt tiers
    offerings.extend([
        {
            "model": "qwen3.8-flash",
            "routing_group": "Alibaba-2",
            "unit": "per 1M tokens",
            "currency": "USD",
            "inputPrice": "0.126",
            "completionPrice": "0.39479999999958",
            "cacheReadPrice": "0.0134442",
            "minimum_usd": "0",
        },
        {
            "model": "qwen3.8-flash",
            "routing_group": "Alibaba-3",
            "unit": "per 1M tokens",
            "currency": "USD",
            "inputPrice": "0.1848",
            "completionPrice": "0.579039999999384",
            "cacheReadPrice": "0.01971816",
            "minimum_usd": "0",
        },
        {
            "model": "gpt-6-luna",
            "routing_group": "Alt-Priority",
            "unit": "per 1M tokens",
            "currency": "USD",
            "inputPrice": "99.0",
            "completionPrice": "199.0",
            "minimum_usd": "0.01",
            "context_tiers": [
                {"min_tokens": 272001, "max_tokens": 1000000, "input_multiplier": "2", "output_multiplier": "1.5"}
            ],
        },
        {
            "model": "claude-haiku-5-5",
            "routing_group": "Alt-Claude",
            "unit": "per 1M tokens",
            "currency": "USD",
            "inputPrice": "55.0",
            "completionPrice": "95.0",
            "minimum_usd": "0.01",
            "context_tiers": [
                {"min_tokens": 100001, "max_tokens": 200000, "multiplier": "5"}
            ],
        },
    ])
    availability["qwen3.8-flash"] = {
        "Alibaba-2": {"verified": True, "available": True, "endpoints": ["/v1/chat/completions"]},
        "Alibaba-3": {"verified": True, "available": True, "endpoints": ["/v1/chat/completions"]},
    }

    payload = {
        "status": "ok",
        "data": {
            "catalog_version": "catalog-1e337525161ca114c7acda50",
            "currency": "USD",
            "quota_per_usd": 500000,
            "published_at_timestamp": now_ts - 15,
            "ttl_seconds": DEFAULT_FX_CATALOG_TTL_SECONDS,
            "catalog": {
                "offerings": offerings,
            },
            "availability": availability,
        },
    }
    if overrides:
        overrides(payload)
    return payload


def _make_resp(status_code: int, url: str, body: dict):
    resp = MagicMock()
    resp.status_code = status_code
    resp.url = url
    resp.history = []
    resp.headers = {"Content-Type": "application/json; charset=utf-8"}
    raw = json.dumps(body)
    resp.text = raw
    resp.json.return_value = body
    return resp


def _make_session(route_map: dict):
    session = MagicMock()

    def _fake_get(url, headers=None, timeout=15, allow_redirects=False):
        if url not in route_map:
            raise AssertionError(f"Unexpected URL in offline test: {url}")
        target = route_map[url]
        if isinstance(target, list):
            if not target:
                raise AssertionError(f"No remaining mock responses for {url}")
            return target.pop(0)
        return target

    session.get.side_effect = _fake_get
    return session


class TestPaygCatalogAndBudgetGuard(unittest.TestCase):
    """Comprehensive offline verification of Floodgate payg/catalog and guard bounds."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="payg_guard_test_")
        self.db_path = str(Path(self.temp_dir) / "test.db")
        self.key_path = Path(self.temp_dir) / "operator.key"
        self.evidence_path = Path(self.temp_dir) / "catalog_evidence.json"

        self.orig_env = os.environ.copy()
        os.environ["BENCHMARK_DB_PATH"] = self.db_path
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
        os.environ["SE_OFFLINE"] = "true"
        os.environ.pop("FLOODGATE_API_KEY", None)

        self.secret = get_or_create_operator_secret(self.key_path)
        self.db = BenchmarkDB(self.db_path)
        self.scenario = Scenario(
            id="scenario_a1_normal",
            group="A",
            category="normal",
            title="Short Prompt",
            description="Short test scenario",
            system_prompt="System prompt",
            user_prompt="User prompt",
            expected_output_format="json",
        )

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.orig_env)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_exact_standard_pricing_and_claude_id_mapping_for_all_10_models(self):
        """Parses all 10 approved candidates in Standard routing, maps Claude IDs, and ignores non-Standard/retired."""
        now_ts = int(time.time())
        payg_body = _build_payg_catalog_payload(now_ts)
        models_body = {
            "object": "list",
            "data": [
                {"id": spec["provider_id"]}
                for spec in OBSERVED_STANDARD_CATALOG.values()
            ],
        }

        # 1. Public inspection preserves UNVERIFIED key availability
        pub_sess = _make_session({
            OFFICIAL_FLOODGATE_PAYG_CATALOG_URL: _make_resp(200, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL, payg_body),
        })
        reg_pub = ModelRegistry(load_evidence=False)
        pub_out = reg_pub.inspect_public_payg_catalog(session=pub_sess, current_time=now_ts)
        self.assertTrue(pub_out["ok"])
        self.assertFalse(pub_out["tariffs_verified"])
        self.assertEqual(pub_out["key_availability_status"], "UNVERIFIED")
        self.assertIn("qwen3.8-flash", pub_out["ignored_retired_models"])
        self.assertEqual(len(pub_out["preview_candidates"]), 10)
        for cid, pcand in pub_out["preview_candidates"].items():
            self.assertFalse(pcand.is_verified)
            self.assertIsNone(pcand.verified_model_id)
            self.assertEqual(pcand.key_availability_status, "UNVERIFIED")
            self.assertEqual(pcand.pricing_source, "payg_catalog_public_unverified")
            self.assertEqual(pcand.routing_group, "Standard")
            self.assertEqual(
                pcand.exact_rate_decimals["input_rate_per_m"],
                OBSERVED_STANDARD_CATALOG[cid]["rate"],
            )
            self.assertEqual(
                pcand.exact_rate_decimals["minimum_usd"],
                OBSERVED_STANDARD_CATALOG[cid]["minimum_usd"],
            )
            with self.assertRaises(IndeterminateCostCeilingError):
                calculate_request_cost_upper_bound_micro_usd(pcand, self.scenario)

        # Confirm Alt-Priority pricing (99.0) was NOT picked over Standard (0.00613...)
        self.assertEqual(
            pub_out["preview_candidates"]["gpt-6-luna"].exact_rate_decimals["input_rate_per_m"],
            OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
        )

        # 2. Authenticated Gate A (/v1/models + payg/catalog) verifies 10/10 models with canonical IDs
        cfg = BenchmarkConfig(
            floodgate_api_key="ephemeral-synthetic-gate-a-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
        )
        auth_sess = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", models_body),
            OFFICIAL_FLOODGATE_PAYG_CATALOG_URL: _make_resp(200, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL, payg_body),
        })
        reg = ModelRegistry(load_evidence=False)
        res_map = reg.verify_against_floodgate_catalog(
            config=cfg,
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
            session=auth_sess,
            current_time=now_ts,
        )
        self.assertEqual(len(res_map), 10)
        for cid in APPROVED_CANDIDATES:
            ok, vid, _ = res_map[cid]
            self.assertTrue(ok)
            m = reg.get(cid)
            self.assertIsNotNone(m)
            self.assertTrue(m.is_verified)
            self.assertEqual(m.key_availability_status, "VERIFIED")
            self.assertEqual(m.pricing_source, "floodgate_catalog_verified")
            self.assertEqual(m.routing_group, "Standard")
            self.assertEqual(m.catalog_version, "catalog-1e337525161ca114c7acda50")
            self.assertEqual(m.exact_rate_decimals["input_rate_per_m"], OBSERVED_STANDARD_CATALOG[cid]["rate"])
            self.assertEqual(m.exact_rate_decimals["minimum_usd"], OBSERVED_STANDARD_CATALOG[cid]["minimum_usd"])

        # Canonical Claude provider IDs mapped without changing internal slugs
        haiku = reg.get("claude-haiku-5.5")
        opus = reg.get("claude-opus-5.5")
        self.assertEqual(haiku.candidate_id, "claude-haiku-5.5")
        self.assertEqual(haiku.verified_model_id, "claude-haiku-5-5")
        self.assertEqual(opus.candidate_id, "claude-opus-5.5")
        self.assertEqual(opus.verified_model_id, "claude-opus-5-5")

        # Reload snapshot cleanly inside FX TTL
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            ev_json = json.load(f)
        reloaded, err = validate_catalog_evidence_payload(
            ev_json, config=cfg, operator_secret=self.secret, current_time=now_ts + 60
        )
        self.assertIsNone(err)
        self.assertEqual(reloaded["claude-opus-5.5"].verified_model_id, "claude-opus-5-5")
        self.assertEqual(
            reloaded["claude-opus-5.5"].exact_rate_decimals["minimum_usd"],
            "0.002044265154819014391627",
        )

    def test_non_standard_routing_and_key_unverified_isolation(self):
        """Restricts verification to Standard routing and blocks models absent from /v1/models or Standard availability."""
        now_ts = int(time.time())
        payg_body = _build_payg_catalog_payload(now_ts)

        # Reject non-Standard routing group request
        parsed_alt = parse_official_floodgate_pricing_response(
            json.dumps(payg_body),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
            routing_group="Alibaba-2",
        )
        self.assertFalse(parsed_alt["ok"])
        self.assertEqual(parsed_alt["rate_precision"], "invalid_routing_group")

        # Model in /v1/models whose data.availability marks Standard verified=False stays blocked
        def _disable_opus(p):
            p["data"]["availability"]["claude-opus-5-5"]["Standard"]["verified"] = False

        payg_no_opus = _build_payg_catalog_payload(now_ts, overrides=_disable_opus)
        parsed_partial = parse_official_floodgate_pricing_response(
            json.dumps(payg_no_opus),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(parsed_partial["matched_models"]["claude-opus-5.5"]["has_pricing"])

    def test_minimum_usd_floors_and_unit_normalization_conservative_rounding(self):
        """Verifies Decimal unit normalization (per token/1K/1M), non-scaling minimum_usd, and ROUND_CEILING."""
        now_ts = int(time.time())

        # Verify unit equivalence: per token scientific notation == per 1M decimal string, while minimum_usd stays USD/request
        def _per_token_units(p):
            for off in p["data"]["catalog"]["offerings"]:
                if off["model"] == "gpt-6-luna" and off["routing_group"] == "Standard":
                    off["unit"] = "per token"
                    off["inputPrice"] = "6.13279546445704317488e-9"
                    off["completionPrice"] = "6.13279546445704317488e-9"
                    off["cacheReadPrice"] = "6.13279546445704317488e-9"
                    off["cacheCreationPrice"] = "6.13279546445704317488e-9"
                    off["cacheCreation1hPrice"] = "6.13279546445704317488e-9"
                elif off["model"] == "glm-5.3-flash" and off["routing_group"] == "Standard":
                    off["unit"] = "per 1K tokens"
                    off["inputPrice"] = "0.000010221325774095071958134"
                    off["completionPrice"] = "0.000010221325774095071958134"
                elif off["model"] == "gpt-6.1-sol" and off["routing_group"] == "Standard":
                    off["unit"] = "per 1,000,000 tokens"

        payg_body = _build_payg_catalog_payload(now_ts, overrides=_per_token_units)
        parsed = parse_official_floodgate_pricing_response(
            json.dumps(payg_body), source_type="floodgate_payg_catalog", current_time=now_ts
        )
        self.assertTrue(parsed["tariffs_verified"])
        luna_dec = parsed["matched_models"]["gpt-6-luna"]["exact_rate_decimals"]
        self.assertEqual(luna_dec["input_rate_per_m"], "0.00613279546445704317488")
        # minimum_usd must NOT be multiplied by 1,000,000
        self.assertEqual(luna_dec["minimum_usd"], "0.000204426515481901439163")
        glm_dec = parsed["matched_models"]["glm-5.3-flash"]["exact_rate_decimals"]
        self.assertEqual(glm_dec["input_rate_per_m"], "0.010221325774095071958134")

        # Check ROUND_CEILING enforcement with minimum_usd dominating low token cost
        luna_cand = ModelCandidate(
            name="GPT-6 Luna",
            group="A",
            candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna",
            is_verified=True,
            input_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            output_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            cache_read_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            cache_write_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            cache_write_1h_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            minimum_usd=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["minimum_usd"]),
            routing_group="Standard",
            key_availability_status="VERIFIED",
            exact_rate_decimals={
                "input_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "output_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "cache_read_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "cache_write_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "cache_write_1h_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "minimum_usd": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["minimum_usd"],
            },
            pricing_source="floodgate_catalog_verified",
        )
        # 2000 input + 4096 output = 6096 tokens * 0.0061327954.../1M ~= 0.000037385 USD < minimum_usd 0.0002044265...
        # ceiling(0.000204426515481901439163 * 1e6) == 205 micro-USD
        luna_bound = calculate_request_cost_upper_bound_micro_usd(luna_cand, self.scenario, max_output_tokens=4096)
        self.assertEqual(luna_bound, 205)

        opus_cand = ModelCandidate(
            name="Claude Opus 5.5",
            group="B",
            candidate_id="claude-opus-5.5",
            verified_model_id="claude-opus-5-5",
            is_verified=True,
            input_rate_per_m=float(OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["rate"]),
            output_rate_per_m=float(OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["rate"]),
            minimum_usd=float(OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["minimum_usd"]),
            routing_group="Standard",
            key_availability_status="VERIFIED",
            exact_rate_decimals={
                "input_rate_per_m": OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["rate"],
                "output_rate_per_m": OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["rate"],
                "minimum_usd": OBSERVED_STANDARD_CATALOG["claude-opus-5.5"]["minimum_usd"],
            },
            pricing_source="floodgate_catalog_verified",
        )
        # 6096 * 0.1022132577... / 1e6 ~= 0.000623 USD < minimum_usd 0.00204426515... -> 2045 micro-USD
        self.assertEqual(
            calculate_request_cost_upper_bound_micro_usd(opus_cand, self.scenario, max_output_tokens=4096),
            2045,
        )

    def test_cache_and_context_tier_upper_bound_and_fail_closed(self):
        """Tests cold/warm/1h cache billing, context_tiers step multipliers, and missing field blocks."""
        base_cand = ModelCandidate(
            name="Claude Haiku 5.5",
            group="A",
            candidate_id="claude-haiku-5.5",
            verified_model_id="claude-haiku-5-5",
            is_verified=True,
            input_rate_per_m=1.0,
            output_rate_per_m=5.0,
            cache_read_rate_per_m=0.1,
            cache_write_rate_per_m=1.25,
            cache_write_1h_rate_per_m=2.0,
            minimum_usd=0.0,
            routing_group="Standard",
            context_tiers=(
                {
                    "min_tokens": 100001,
                    "max_tokens": 200000,
                    "input_multiplier": "2",
                    "output_multiplier": "1.5",
                    "cache_read_multiplier": "2",
                    "cache_write_multiplier": "2",
                    "cache_write_1h_multiplier": "2",
                },
            ),
            key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified",
        )
        # Normal request (2000 in + 4096 out = 6096 <= 100k): below surcharge tier
        none_bound = calculate_request_cost_upper_bound_micro_usd(base_cand, self.scenario, max_output_tokens=4096)
        cold_5m_bound = calculate_request_cost_upper_bound_micro_usd(
            base_cand, self.scenario, max_output_tokens=4096, cache_mode="cold", cache_ttl="default"
        )
        cold_1h_bound = calculate_request_cost_upper_bound_micro_usd(
            base_cand, self.scenario, max_output_tokens=4096, cache_mode="cold", cache_ttl="1h"
        )
        warm_bound = calculate_request_cost_upper_bound_micro_usd(
            base_cand, self.scenario, max_output_tokens=4096, cache_mode="warm"
        )
        # 2000*1/1e6 + 4096*5/1e6 = 0.002 + 0.02048 = 0.02248 -> 22480 micro-USD
        self.assertEqual(none_bound, 22480)
        # cold 5m: 2000*1.25/1e6 + 4096*5/1e6 = 0.0025 + 0.02048 = 0.02298 -> 22980
        self.assertEqual(cold_5m_bound, 22980)
        # cold 1h: 2000*2.0/1e6 + 4096*5/1e6 = 0.004 + 0.02048 = 0.02448 -> 24480
        self.assertEqual(cold_1h_bound, 24480)
        # warm guards miss write (1.25): 22980
        self.assertEqual(warm_bound, 22980)

        # Long context scenario crossing 100,001 tokens -> applies 2x input & 1.5x output multipliers
        long_prompt_scen = Scenario(
            id="scenario_long_tier",
            group="A",
            category="long",
            title="Long Tier",
            description="Crosses 100k tier",
            system_prompt="a" * 100000,
            user_prompt="b",
            expected_output_format="json",
        )
        # estimated_in = 100001 + 1000 = 101001; out = 4096; total = 105097 inside [100001, 200000]
        # Tiered cold 1h: in_rate = 2.0*2 = 4.0, out_rate = 5.0*1.5 = 7.5
        # cost = 101001*4.0/1e6 + 4096*7.5/1e6 = 0.404004 + 0.03072 = 0.434724 USD -> 434724 micro-USD
        tiered_bound = calculate_request_cost_upper_bound_micro_usd(
            base_cand, long_prompt_scen, max_output_tokens=4096, cache_mode="cold", cache_ttl="1h"
        )
        self.assertEqual(tiered_bound, 434724)

        # Exceeding bounded max_tokens (200000) without open-ended tier -> fail closed
        too_long_scen = Scenario(
            id="scenario_too_long",
            group="A",
            category="long",
            title="Too Long",
            description="Exceeds 200k max_tokens",
            system_prompt="a" * 200000,
            user_prompt="b",
            expected_output_format="json",
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(base_cand, too_long_scen)

        # Never silently assume missing minimum_usd or missing cache rates equal zero
        missing_min = ModelCandidate(
            name="GPT-6 Luna", group="A", candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna", is_verified=True,
            input_rate_per_m=1.0, output_rate_per_m=2.0,
            minimum_usd=None, key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified",
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(missing_min, self.scenario)

        missing_cw1h = ModelCandidate(
            name="Claude Haiku 5.5", group="A", candidate_id="claude-haiku-5.5",
            verified_model_id="claude-haiku-5-5", is_verified=True,
            input_rate_per_m=1.0, output_rate_per_m=2.0,
            cache_read_rate_per_m=0.1, cache_write_rate_per_m=1.25,
            cache_write_1h_rate_per_m=None, minimum_usd=0.0,
            key_availability_status="VERIFIED", pricing_source="floodgate_catalog_verified",
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(missing_cw1h, self.scenario, cache_mode="cold", cache_ttl="1h")

        missing_cr = ModelCandidate(
            name="Claude Haiku 5.5", group="A", candidate_id="claude-haiku-5.5",
            verified_model_id="claude-haiku-5-5", is_verified=True,
            input_rate_per_m=1.0, output_rate_per_m=2.0,
            cache_read_rate_per_m=None, cache_write_rate_per_m=1.25,
            minimum_usd=0.0, key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified",
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(missing_cr, self.scenario, cache_mode="warm")

    def test_reject_missing_stale_rounded_ambiguous_fx_drifting_and_legacy_reference_prices(self):
        """Rejects missing/null, ambiguous duplicate Standard, rounded, stale/FX-TTL, drifting FX, and legacy prices."""
        now_ts = int(time.time())

        # 1. Missing minimum_usd in payg/catalog
        def _drop_min(p):
            p["data"]["catalog"]["offerings"][0].pop("minimum_usd", None)

        res_no_min = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_drop_min)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_no_min["ok"])
        self.assertFalse(res_no_min["tariffs_verified"])

        # 2. Explicit JSON null for cacheCreationPrice
        def _null_cache(p):
            p["data"]["catalog"]["offerings"][0]["cacheCreationPrice"] = None

        res_null_cache = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_null_cache)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_null_cache["ok"])

        # 3. Duplicate ambiguous Standard offerings for same model
        def _dup_std(p):
            dup = dict(p["data"]["catalog"]["offerings"][0])
            dup["inputPrice"] = "0.00999"
            p["data"]["catalog"]["offerings"].append(dup)

        res_dup = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_dup_std)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_dup["ok"])

        # 4. Rounded price in payg/catalog
        def _rounded_price(p):
            p["data"]["catalog"]["offerings"][0]["inputPrice"] = "~0.0061"

        res_rounded = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_rounded_price)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_rounded["ok"])
        self.assertEqual(res_rounded["rate_precision"], "rounded")

        # 5. Stale FX catalog (older than MAX_FX_EVIDENCE_TTL_SECONDS or ttl_seconds > MAX_FX_EVIDENCE_TTL_SECONDS)
        def _stale_age(p):
            p["data"]["published_at_timestamp"] = now_ts - (MAX_FX_EVIDENCE_TTL_SECONDS + 120)
            p["data"].pop("ttl_seconds", None)

        res_stale = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_stale_age)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_stale["ok"])
        self.assertEqual(res_stale["rate_precision"], "expired")

        # 6. Changing FX-derived prices across consecutive fetches (0.000203915... -> 0.000204426...)
        fx1_body = _build_payg_catalog_payload(
            now_ts,
            overrides=lambda p: (
                p["data"].__setitem__("catalog_version", "catalog-fx-1"),
                p["data"]["catalog"]["offerings"][0].__setitem__("minimum_usd", "0.000203915171288743882545"),
            ),
        )
        fx2_body = _build_payg_catalog_payload(
            now_ts,
            overrides=lambda p: (
                p["data"].__setitem__("catalog_version", "catalog-fx-2"),
                p["data"]["catalog"]["offerings"][0].__setitem__("minimum_usd", "0.000204426515481901439163"),
            ),
        )
        p1 = parse_official_floodgate_pricing_response(json.dumps(fx1_body), "floodgate_payg_catalog", current_time=now_ts)
        p2 = parse_official_floodgate_pricing_response(json.dumps(fx2_body), "floodgate_payg_catalog", current_time=now_ts)
        drift = detect_catalog_tariff_drift(p1, p2)
        self.assertTrue(drift["drift_detected"])
        self.assertIn("gpt-6-luna", drift["changed_models"])

        # Stability-enforced verification rejects consecutive FX shift
        models_body = {"object": "list", "data": [{"id": s["provider_id"]} for s in OBSERVED_STANDARD_CATALOG.values()]}
        sess_drift = _make_session({
            "https://api.floodgate.dev/v1/models": _make_resp(200, "https://api.floodgate.dev/v1/models", models_body),
            OFFICIAL_FLOODGATE_PAYG_CATALOG_URL: [
                _make_resp(200, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL, fx1_body),
                _make_resp(200, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL, fx2_body),
            ],
        })
        cfg = BenchmarkConfig(floodgate_api_key="ephemeral-synthetic-key", floodgate_base_url="https://api.floodgate.dev/v1")
        reg_drift = ModelRegistry(load_evidence=False)
        out_drift = reg_drift.verify_from_official_sources(
            config=cfg,
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
            session=sess_drift,
            current_time=now_ts,
            include_payg_catalog=True,
            include_pricing_page=False,
            verify_fx_stability=True,
        )
        self.assertEqual(out_drift["status"], "blocked")
        self.assertEqual(out_drift["rate_precision"], "fx_unstable")
        self.assertEqual(out_drift["tariffs_verified_count"], 0)
        self.assertNotEqual(reg_drift.get("gpt-6-luna").pricing_source, "floodgate_catalog_verified")

        # 7. Legacy user_observed_reference rejected in guard & catalog parser
        def _ref_origin(p):
            p["data"]["evidence_origin"] = "user_observed_reference"

        res_ref = parse_official_floodgate_pricing_response(
            json.dumps(_build_payg_catalog_payload(now_ts, overrides=_ref_origin)),
            source_type="floodgate_payg_catalog",
            current_time=now_ts,
        )
        self.assertFalse(res_ref["ok"])
        self.assertEqual(res_ref["rate_precision"], "untrusted")

        ref_cand = APPROVED_CANDIDATES["deepseek-v4.1-flash"]
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(ref_cand, self.scenario)

    def test_rejection_of_retired_qwen_and_historical_11_model_evidence(self):
        """Rejects retired qwen3.8-flash and any historical 11-model snapshot."""
        now_ts = int(time.time())
        cfg = BenchmarkConfig(floodgate_api_key="ephemeral-synthetic-key", floodgate_base_url="https://api.floodgate.dev/v1")

        # 1. Registry initialization with retired Qwen raises ValueError
        qwen_cand = ModelCandidate(
            name="Qwen3.8 Flash",
            group="A",
            candidate_id="qwen3.8-flash",
            verified_model_id=None,
            is_verified=False,
        )
        eleven_map = dict(APPROVED_CANDIDATES)
        eleven_map["qwen3.8-flash"] = qwen_cand
        with self.assertRaises(ValueError):
            ModelRegistry(candidates=eleven_map)

        # 2. Cost guard blocks retired Qwen even if flags were set
        fake_verified_qwen = ModelCandidate(
            name="Qwen3.8 Flash",
            group="A",
            candidate_id="qwen3.8-flash",
            verified_model_id="qwen3.8-flash",
            is_verified=True,
            input_rate_per_m=0.126,
            output_rate_per_m=0.3948,
            minimum_usd=0.0,
            key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified",
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(fake_verified_qwen, self.scenario)

        # 3. Historical 11-model evidence snapshot rejected even with valid local HMAC signature
        models_11 = {
            cid: {
                "candidate_id": cand.candidate_id,
                "name": cand.name,
                "group": cand.group,
                "verified_model_id": None,
                "is_verified": False,
                "input_rate_per_m": cand.input_rate_per_m,
                "output_rate_per_m": cand.output_rate_per_m,
                "cache_read_rate_per_m": cand.cache_read_rate_per_m,
                "cache_write_rate_per_m": cand.cache_write_rate_per_m,
                "rate_unit": "USD_PER_1M_TOKENS",
                "pricing_source": cand.pricing_source,
            }
            for cid, cand in eleven_map.items()
        }
        hist_payload = {
            "version": "1.0.0",
            "provider": "floodgate",
            "route": "standard",
            "gateway_url": "https://api.floodgate.dev/v1",
            "evidence_origin": "floodgate_catalog_id_only",
            "tariff_provenance": "unverified",
            "rate_unit": "USD_PER_1M_TOKENS",
            "verified_at_timestamp": now_ts,
            "expires_at_timestamp": now_ts + 3600,
            "ttl_seconds": 3600,
            "tariffs_verified": False,
            "models": models_11,
            "signature_algorithm": "HMAC-SHA256",
        }
        hist_payload["signature"] = compute_evidence_hmac(hist_payload, self.secret)
        recon, err = validate_catalog_evidence_payload(hist_payload, config=cfg, operator_secret=self.secret, current_time=now_ts)
        self.assertIsNone(recon)
        self.assertIn("11-model", err)

    def test_strict_budget_and_unresolved_liability_under_minimum_usd(self):
        """Enforces hard budget ceiling + unresolved liability using conservative minimum_usd reservation bounds."""
        luna = ModelCandidate(
            name="GPT-6 Luna",
            group="A",
            candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna",
            is_verified=True,
            input_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            output_rate_per_m=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"]),
            minimum_usd=float(OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["minimum_usd"]),
            routing_group="Standard",
            key_availability_status="VERIFIED",
            exact_rate_decimals={
                "input_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "output_rate_per_m": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["rate"],
                "minimum_usd": OBSERVED_STANDARD_CATALOG["gpt-6-luna"]["minimum_usd"],
            },
            pricing_source="floodgate_catalog_verified",
        )
        worst_case_micro = calculate_request_cost_upper_bound_micro_usd(luna, self.scenario, max_output_tokens=4096)
        self.assertEqual(worst_case_micro, 205)

        # Ceiling of $0.000500 (500 micro-USD) permits 2 runs (410 micro-USD) and blocks 3rd (615 micro-USD)
        ceiling_micro = usd_to_micro_usd(0.000500)
        res1 = self.db.acquire_reservation(
            ticket_id="t-budget",
            session_id="s-budget",
            model_id="gpt-6-luna",
            scenario_id=self.scenario.id,
            repetition_index=1,
            worst_case_micro_usd=worst_case_micro,
            budget_ceiling_micro_usd=ceiling_micro,
        )
        # First request becomes UNRESOLVED_LIABILITY: worst_case_micro (205) stays counted toward liability
        self.db.mark_reservation_dispatched(res1)
        self.db.settle_reservation(res1, "UNRESOLVED_LIABILITY")
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 205)

        res2 = self.db.acquire_reservation(
            ticket_id="t-budget",
            session_id="s-budget",
            model_id="gpt-6-luna",
            scenario_id=self.scenario.id,
            repetition_index=2,
            worst_case_micro_usd=worst_case_micro,
            budget_ceiling_micro_usd=ceiling_micro,
        )
        self.db.mark_reservation_dispatched(res2)
        self.db.settle_reservation(res2, "COMMITTED", actual_billed_micro_usd=205)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 410)

        with self.assertRaises(BudgetExceededException):
            self.db.acquire_reservation(
                ticket_id="t-budget",
                session_id="s-budget",
                model_id="gpt-6-luna",
                scenario_id=self.scenario.id,
                repetition_index=3,
                worst_case_micro_usd=worst_case_micro,
                budget_ceiling_micro_usd=ceiling_micro,
            )

    def test_live_schema_hash_availability_nested_prices_and_step_size_tiers(self):
        """Validates exact live Floodgate payg/catalog layout: prices{}, cacheHitPrice, SHA-256 availability, step_size tiers, and skipped non-approved spaced IDs."""
        now_ts = int(time.time())
        payload = {
            "success": True,
            "message": "",
            "data": {
                "enabled": True,
                "quota_per_usd": 500000,
                "catalog": {
                    "version": "catalog-d01dc3410ee44bd1ad5e06f8",
                    "currency": "USD",
                    "model_aliases": {
                        "claude-haiku-5.5": "claude-haiku-5-5",
                        "claude-opus-5.5": "claude-opus-5-5",
                        "GPT 6.2 Astra": "gpt-6.2-astra",
                    },
                    "offerings": [
                        {
                            "group": "Standard",
                            "model": "GPT 6.2 Astra",
                            "unit": "per 1M tokens",
                            "minimum_usd": "0.000203",
                            "prices": {
                                "inputPrice": "0.5",
                                "completionPrice": "0.5",
                            },
                            "rates": None,
                        },
                        {
                            "group": "Standard",
                            "model": "claude-haiku-5-5",
                            "unit": "per 1M tokens",
                            "minimum_usd": "0.000203693644758283541554",
                            "prices": {
                                "inputPrice": "0.030554046713742531233025",
                                "completionPrice": "0.030554046713742531233025",
                                "cacheHitPrice": "0.030554046713742531233025",
                                "cacheCreation5mPrice": "0.030554046713742531233025",
                                "cacheCreation1hPrice": "0.030554046713742531233025",
                            },
                            "context_tiers": [
                                {"step_size": 100000, "prompt_step_ratio": 1, "completion_step_ratio": 1, "cache_step_ratio": 1},
                                {"step_size": 1000000, "prompt_step_ratio": 5, "completion_step_ratio": 5, "cache_step_ratio": 5},
                            ],
                            "rates": None,
                        },
                    ],
                },
                "availability": {
                    "abc123sha256hashkey": {
                        "group": "Standard",
                        "model": "claude-haiku-5-5",
                        "verified": True,
                        "operations": [
                            {"path": "/v1/chat/completions", "action": "completions", "available": True},
                            {"path": "/v1/responses", "action": "responses", "available": True},
                        ],
                    },
                },
            },
        }
        parsed = parse_official_floodgate_pricing_response(
            json.dumps(payload), source_type="floodgate_payg_catalog", current_time=now_ts
        )
        self.assertTrue(parsed["ok"])
        self.assertTrue(parsed["tariffs_verified"])
        self.assertEqual(parsed["catalog_version"], "catalog-d01dc3410ee44bd1ad5e06f8")
        haiku_m = parsed["matched_models"]["claude-haiku-5.5"]
        self.assertTrue(haiku_m["has_pricing"])
        self.assertEqual(haiku_m["verified_model_id"], "claude-haiku-5-5")
        self.assertEqual(
            haiku_m["exact_rate_decimals"]["minimum_usd"],
            "0.000203693644758283541554",
        )
        self.assertEqual(
            haiku_m["exact_rate_decimals"]["cache_read_rate_per_m"],
            "0.030554046713742531233025",
        )
        self.assertEqual(
            haiku_m["exact_rate_decimals"]["cache_write_rate_per_m"],
            "0.030554046713742531233025",
        )
        self.assertEqual(len(haiku_m["context_tiers"]), 2)
        self.assertEqual(haiku_m["context_tiers"][0]["min_tokens"], 0)
        self.assertEqual(haiku_m["context_tiers"][0]["max_tokens"], 100000)
        self.assertEqual(haiku_m["context_tiers"][1]["min_tokens"], 100001)
        self.assertEqual(haiku_m["context_tiers"][1]["max_tokens"], 1000000)
        self.assertEqual(haiku_m["context_tiers"][1]["input_multiplier"], "5")


if __name__ == "__main__":
    unittest.main()

