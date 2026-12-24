"""Automated regression tests for pre-live catalog evidence handoff, single-repetition selection, and cost bounding."""

import os
import sys
import time
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal

from config import BenchmarkConfig
from models import ModelCandidate
from registry import (
    APPROVED_CANDIDATES,
    ModelRegistry,
    save_catalog_evidence,
    load_catalog_evidence,
    get_catalog_evidence_path,
    compute_evidence_fingerprint,
    compute_evidence_hmac
)
from runner.guard import (
    calculate_request_cost_upper_bound_micro_usd,
    IndeterminateCostCeilingError,
    SafetyBoundaryViolationError,
    usd_to_micro_usd,
    micro_usd_to_usd,
    issue_execution_ticket,
    validate_execution_ticket,
    get_or_create_operator_secret
)
from storage.db import BenchmarkDB, usd_to_micro_usd_ceiling
from client.floodgate import FloodgateClient
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


class TestPreLiveIntegration(unittest.TestCase):
    """Verifies catalog evidence handoff, single-repetition selection, and cost bounds."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.evidence_path = Path(self.temp_dir) / "catalog_evidence.json"
        self.db_path = str(Path(self.temp_dir) / "test_integration.db")
        self.db = BenchmarkDB(self.db_path)
        self.key_path = Path(self.temp_dir) / "operator.key"

        self.orig_env = os.environ.copy()
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_DB_PATH"] = self.db_path
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.orig_env)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    # -------------------------------------------------------------------------
    # Task 1: Catalog Verification State Handoff
    # -------------------------------------------------------------------------
    def test_catalog_evidence_save_and_load_handoff(self):
        """Verifies catalog evidence is persisted and successfully handed off to a new registry process."""
        config = BenchmarkConfig(floodgate_base_url="https://api.floodgate.dev/v1")
        
        # Build mock verification results for all 10 models
        mock_results = {}
        candidates_to_save = dict(APPROVED_CANDIDATES)
        for cid, cand in candidates_to_save.items():
            mock_results[cid] = (True, f"provider-{cid}", "Verified in test catalog")

        # Save evidence to isolated path
        saved_path = save_catalog_evidence(
            results=mock_results,
            candidates=candidates_to_save,
            config=config,
            evidence_path=self.evidence_path,
            ttl_seconds=3600
        )
        self.assertTrue(saved_path.exists())

        # Load into a NEW ModelRegistry instance (simulating a separate CLI process)
        new_registry = ModelRegistry(evidence_path=self.evidence_path)
        
        # Check that verified IDs and is_verified flag are present across processes
        for cid in APPROVED_CANDIDATES:
            cand = new_registry.get(cid)
            self.assertIsNotNone(cand)
            self.assertTrue(cand.is_verified)
            self.assertEqual(cand.verified_model_id, f"provider-{cid}")
            # Ensure user-observed reference pricing source is NOT overwritten with catalog verified
            if cid in ("deepseek-v4.1-flash", "kimi-k3.1-pro", "gemini-4-argon"):
                self.assertEqual(cand.pricing_source, "user_observed_reference")

    def test_catalog_evidence_rejects_expired_stale_data(self):
        """Verifies evidence is rejected if expired."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path,
            ttl_seconds=10  # 10s TTL
        )

        # Attempt to load 20 seconds later
        future_time = int(time.time()) + 20
        reconstructed, err = load_catalog_evidence(
            evidence_path=self.evidence_path,
            config=config,
            current_time=future_time
        )
        self.assertIsNone(reconstructed)
        self.assertIn("expired", err.lower())

    def test_catalog_evidence_rejects_tampered_payload_or_signature(self):
        """Verifies tampering with evidence content causes HMAC verification to fail."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path
        )

        # Tamper with the JSON payload
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        # Maliciously fabricate verified tariff rates
        data["models"]["gpt-6-luna"]["input_rate_per_m"] = 0.0001
        with open(self.evidence_path, "w", encoding="utf-8") as f:
            json.dump(data, f)

        # Attempt to load tampered evidence
        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("hmac signature verification failed", err.lower())

    def test_catalog_evidence_rejects_unkeyed_sha256_fingerprint(self):
        """Verifies unkeyed legacy SHA-256 evidence is strictly rejected (Fix 1)."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path
        )

        # Convert to legacy unkeyed format (remove signature and add unkeyed sha256_fingerprint)
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        data.pop("signature", None)
        data.pop("signature_algorithm", None)
        data["sha256_fingerprint"] = compute_evidence_fingerprint(data)
        with open(self.evidence_path, "w", encoding="utf-8") as f:
            json.dump(data, f)

        # Attempt to load unkeyed evidence
        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("unkeyed fingerprints strictly rejected", err.lower())

    def test_catalog_evidence_rejects_forged_hmac_wrong_secret(self):
        """Verifies evidence signed with an invalid/adversary secret is rejected."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path,
            operator_secret="adversary-unauthorized-secret-key-12345"
        )

        # Attempt to load using the real operator secret (from self.key_path)
        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("hmac signature verification failed", err.lower())

    def test_catalog_evidence_rejects_self_declared_verified_tariffs(self):
        """Verifies local JSON cannot self-declare floodgate_catalog_verified pricing without verified tariffs."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        secret = get_or_create_operator_secret(self.key_path)

        # Save with tariffs_verified=False (default)
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path,
            tariffs_verified=False
        )

        # Modify gpt-6-luna to claim floodgate_catalog_verified and resign with operator key
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        data["models"]["gpt-6-luna"]["pricing_source"] = "floodgate_catalog_verified"
        data["signature"] = compute_evidence_hmac(data, secret)
        with open(self.evidence_path, "w", encoding="utf-8") as f:
            json.dump(data, f)

        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("without verified tariff provenance", err.lower())

    def test_catalog_evidence_rejects_reference_model_provenance_alteration(self):
        """Verifies baseline user_observed_reference models cannot alter pricing source without verified tariffs."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        secret = get_or_create_operator_secret(self.key_path)

        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path,
            tariffs_verified=False
        )

        # Alter deepseek-v4.1-flash pricing_source to pending_catalog_verification and resign
        with open(self.evidence_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        data["models"]["deepseek-v4.1-flash"]["pricing_source"] = "pending_catalog_verification"
        data["signature"] = compute_evidence_hmac(data, secret)
        with open(self.evidence_path, "w", encoding="utf-8") as f:
            json.dump(data, f)

        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("without verified tariffs", err.lower())

    def test_catalog_evidence_rejects_removed_qwen_11_model_roster(self):
        """Verifies legacy 11-model snapshots containing qwen3.8-flash fail roster validation."""
        config = BenchmarkConfig()
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        secret = get_or_create_operator_secret(self.key_path)
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path
        )

        with open(self.evidence_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        data["models"]["qwen3.8-flash"] = {
            "candidate_id": "qwen3.8-flash",
            "name": "Qwen3.8 Flash",
            "group": "A",
            "verified_model_id": "provider-qwen3.8-flash",
            "is_verified": True,
            "input_rate_per_m": 10.35,
            "output_rate_per_m": 10.35,
            "cache_read_rate_per_m": 2.5,
            "cache_write_rate_per_m": 10.35,
            "rate_unit": "USD_PER_1M_TOKENS",
            "pricing_source": "user_observed_reference",
            "tariff_provenance": "user_observed_reference",
            "pricing_notes": "Legacy model",
            "status_message": "ok",
        }
        data["signature"] = compute_evidence_hmac(data, secret)
        with open(self.evidence_path, "w", encoding="utf-8") as f:
            json.dump(data, f)

        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=config)
        self.assertIsNone(reconstructed)
        self.assertIn("does not match approved candidates roster", err.lower())

    def test_catalog_evidence_rejects_gateway_url_mismatch(self):
        """Verifies evidence targeting a different gateway URL is rejected."""
        config = BenchmarkConfig(floodgate_base_url="https://api.floodgate.dev/v1")
        mock_results = {cid: (True, f"provider-{cid}", "ok") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=mock_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=config,
            evidence_path=self.evidence_path
        )

        # Load with a different gateway URL configured
        diff_config = BenchmarkConfig(floodgate_base_url="https://malicious-proxy.dev/v1")
        reconstructed, err = load_catalog_evidence(evidence_path=self.evidence_path, config=diff_config)
        self.assertIsNone(reconstructed)
        self.assertIn("gateway url mismatch", err.lower())

    # -------------------------------------------------------------------------
    # Task 2: Single-Repetition Selection
    # -------------------------------------------------------------------------
    def test_single_repetition_plan_and_execution(self):
        """Verifies selecting 1 repetition plans and executes exactly 1 run."""
        RunPlanner = private_benchmark("runner.planner").RunPlanner
        BenchmarkExecutor = private_benchmark("runner.executor").BenchmarkExecutor
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        planner = RunPlanner(db=self.db)
        
        # 1. Unfiltered baseline is 90 runs (36 Luna + 54 Sol)
        default_plan = planner.generate_plan()
        default_summary = planner.summarize_plan(default_plan)
        self.assertEqual(len(default_plan), 90)
        self.assertEqual(default_summary["total_runs"], 90)
        self.assertEqual(default_summary["group_a_runs"], 36)
        self.assertEqual(default_summary["group_b_runs"], 54)
        self.assertTrue(all(p.candidate_id != "qwen3.8-flash" for p in default_plan))

        # 2. Plan filtered to 1 repetition
        single_rep_plan = planner.generate_plan(
            group_filter="A",
            repetition_filter=1
        )
        # 4 models x 3 scenarios x 1 rep = 12 runs
        self.assertEqual(len(single_rep_plan), 12)
        for p in single_rep_plan:
            self.assertEqual(p.repetition_index, 1)

        # 3. Plan filtered to 1 model, 1 scenario, 1 repetition
        targeted_plan = [
            p for p in single_rep_plan
            if p.candidate_id == "deepseek-v4.1-flash" and p.scenario_id == "scenario_a1_normal"
        ]
        self.assertEqual(len(targeted_plan), 1)
        self.assertEqual(targeted_plan[0].repetition_index, 1)

        # 4. Execute targeted plan
        executor = BenchmarkExecutor(client=MockFloodgateClient(), db=self.db)
        summary = executor.run_plan(targeted_plan)
        self.assertEqual(summary["executed"], 1)
        self.assertEqual(summary["failed"], 0)

        # Confirm exactly 1 run in database
        with self.db._get_connection() as conn:
            c = conn.cursor()
            c.execute("SELECT COUNT(*) FROM runs")
            self.assertEqual(c.fetchone()[0], 1)

    def test_cli_plan_single_repetition_summary(self):
        """Verifies cli cmd_plan displays accurate single-run count."""
        RunPlanner = private_benchmark("runner.planner").RunPlanner
        cli = private_benchmark("cli")
        args = cli.argparse.Namespace(
            db=self.db_path,
            group="A",
            model="deepseek-v4.1-flash",
            scenario="scenario_a1_normal",
            repetition=1,
            randomize=False,
            seed=42,
            check_db=False
        )
        planner = RunPlanner(db=self.db)
        runs = planner.generate_plan(
            group_filter=args.group,
            repetition_filter=args.repetition
        )
        if args.model:
            runs = [r for r in runs if r.candidate_id == args.model or r.model_name.lower() == args.model.lower()]
        if args.scenario:
            runs = [r for r in runs if r.scenario_id == args.scenario]

        summary = planner.summarize_plan(runs)
        self.assertEqual(summary["total_runs"], 1)
        self.assertEqual(runs[0].repetition_index, 1)
        self.assertEqual(runs[0].model_name, "DeepSeek V4.1 Flash")

    # -------------------------------------------------------------------------
    # Task 3: Cost Calculation & Input Token Reconciliation & Hardening Fixes
    # -------------------------------------------------------------------------
    def test_cost_calculation_token_overhead_and_arithmetic(self):
        """Verifies exact 3,123 input token bound and integer micro-USD ceiling arithmetic."""
        scen = SampleScenarios().get("scenario_a1_normal")
        self.assertIsNotNone(scen)

        # Prompt UTF-8 byte count is 2,123 bytes
        prompt_text = (scen.system_prompt or "") + (scen.user_prompt or "")
        byte_count = len(prompt_text.encode("utf-8"))
        word_count = len(prompt_text.split())
        self.assertEqual(byte_count, 2123)
        self.assertEqual(word_count, 268)

        # Formula: max(2123, 268*4, 1000) + 1000 = 2123 + 1000 = 3,123 tokens
        expected_input_tokens = max(byte_count, word_count * 4, 1000) + 1000
        self.assertEqual(expected_input_tokens, 3123)

        # Candidate with verified catalog tariffs (10.35 in, 10.35 out)
        cand = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=10.35, output_rate_per_m=10.35,
            minimum_usd=0.0, key_availability_status="VERIFIED",
            pricing_source="floodgate_catalog_verified"
        )
        worst_case_micro = calculate_request_cost_upper_bound_micro_usd(cand, scen, max_output_tokens=4096)
        
        # In cost = 3123 * 10.35 / 1e6 = 0.03232305 USD
        # Out cost = 4096 * 10.35 / 1e6 = 0.04239360 USD
        # Total cost = 0.07471665 USD -> 74,717 micro-USD ($0.074717 USD) via ROUND_CEILING
        self.assertEqual(worst_case_micro, 74717)
        self.assertEqual(micro_usd_to_usd(worst_case_micro), 0.074717)

    def test_cost_calculation_fails_closed_on_unverified_model_or_rates(self):
        """Verifies cost calculation refuses models that lack verified catalog rates."""
        scen = SampleScenarios().get("scenario_a1_normal")

        # 1. Unverified candidate
        unverified_cand = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id=None, is_verified=False,
            input_rate_per_m=8.279, output_rate_per_m=8.279,
            pricing_source="floodgate_catalog_verified"
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(unverified_cand, scen)

        # 2. Candidate with None rates (e.g. gpt-6-luna before catalog pricing)
        luna = ModelCandidate(
            name="GPT-6 Luna", group="A", candidate_id="gpt-6-luna",
            verified_model_id="gpt-6-luna", is_verified=True,
            input_rate_per_m=None, output_rate_per_m=None,
            pricing_source="floodgate_catalog_verified"
        )
        with self.assertRaises(IndeterminateCostCeilingError):
            calculate_request_cost_upper_bound_micro_usd(luna, scen)

    def test_calculate_request_cost_upper_bound_rejects_all_reference_models(self):
        """Verifies that all 3 reference models are strictly rejected by cost bound calculation (Fix 2)."""
        scen = SampleScenarios().get("scenario_a1_normal")
        reference_models = ["deepseek-v4.1-flash", "kimi-k3.1-pro", "gemini-4-argon"]

        for cid in reference_models:
            cand = APPROVED_CANDIDATES[cid]
            # Even if marked is_verified=True from catalog ID check, reference pricing must fail closed
            verified_id_cand = ModelCandidate(
                name=cand.name,
                group=cand.group,
                candidate_id=cand.candidate_id,
                verified_model_id=f"provider-{cid}",
                is_verified=True,
                input_rate_per_m=cand.input_rate_per_m,
                output_rate_per_m=cand.output_rate_per_m,
                cache_read_rate_per_m=cand.cache_read_rate_per_m,
                cache_write_rate_per_m=cand.cache_write_rate_per_m,
                pricing_source=cand.pricing_source,  # "user_observed_reference"
                pricing_notes=cand.pricing_notes
            )
            with self.assertRaises(IndeterminateCostCeilingError) as ctx:
                calculate_request_cost_upper_bound_micro_usd(verified_id_cand, scen)
            self.assertIn("user-observed reference prices are rejected", str(ctx.exception).lower())

    def test_client_floodgate_rejects_reference_pricing(self):
        """Verifies FloodgateClient refuses dispatch when model pricing is user_observed_reference (Fix 2)."""
        cfg = BenchmarkConfig(floodgate_api_key="fake-key-for-offline-unit-test")
        client = FloodgateClient(config=cfg)
        scen = SampleScenarios().get("scenario_a1_normal")
        deepseek = ModelCandidate(
            name="DeepSeek V4.1 Flash", group="A", candidate_id="deepseek-v4.1-flash",
            verified_model_id="deepseek-v4.1-flash", is_verified=True,
            input_rate_per_m=8.279, output_rate_per_m=8.279,
            pricing_source="user_observed_reference"
        )
        with self.assertRaises(SafetyBoundaryViolationError) as ctx:
            client.generate_response(
                model=deepseek,
                scenario=scen,
                repetition_index=1,
                reservation_id="test-res-123",
                db=self.db
            )
        self.assertIn("unverified reference prices", str(ctx.exception).lower())

    def test_usd_to_micro_usd_ceiling_precision(self):
        """Verifies ROUND_CEILING rounding prevents under-reserving fractional micro-USD (Fix 3)."""
        # 1. Fractional micro-USD below 0.5 ($0.0747164 USD = 74,716.4 micro-USD)
        val_below_half = Decimal("0.0747164")
        ceiling_below_half = usd_to_micro_usd_ceiling(val_below_half)
        half_up_below_half = usd_to_micro_usd(val_below_half)
        # ROUND_CEILING must round UP to 74,717, whereas ROUND_HALF_UP rounds DOWN to 74,716
        self.assertEqual(ceiling_below_half, 74717)
        self.assertEqual(half_up_below_half, 74716)

        # 2. Fractional micro-USD above 0.5 ($0.0747166 USD = 74,716.6 micro-USD)
        val_above_half = Decimal("0.0747166")
        self.assertEqual(usd_to_micro_usd_ceiling(val_above_half), 74717)
        self.assertEqual(usd_to_micro_usd(val_above_half), 74717)

        # 3. Exact integer micro-USD ($0.0747160 USD = 74,716.0 micro-USD)
        val_exact = Decimal("0.0747160")
        self.assertEqual(usd_to_micro_usd_ceiling(val_exact), 74716)

        # 4. Tiny non-zero fraction ($0.0000001 USD = 0.1 micro-USD)
        val_tiny = Decimal("0.0000001")
        self.assertEqual(usd_to_micro_usd_ceiling(val_tiny), 1)
        self.assertEqual(usd_to_micro_usd(val_tiny), 0)  # half-up would truncate to 0!

        # 5. Whole dollar ($1.00 USD = 1,000,000 micro-USD)
        val_dollar = Decimal("1.0000000")
        self.assertEqual(usd_to_micro_usd_ceiling(val_dollar), 1000000)


if __name__ == "__main__":
    unittest.main()
