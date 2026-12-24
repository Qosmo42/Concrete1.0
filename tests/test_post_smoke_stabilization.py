"""Offline post-smoke stabilization regression suite (zero network calls).

Covers all four post-smoke stabilization workstreams:
1. Request timeout configuration (`BENCHMARK_TIMEOUT`, `--timeout`, Stage 2 240s profile,
   strict `BENCHMARK_MAX_RETRIES=0`, strictly 1 POST per run, synthetic timeout fixtures).
2. `minimum_usd` accounting in `_compute_token_estimated_cost_usd` & HTTP 200 settlement:
   - Token cost below minimum (`gpt-6-luna` Stage 1 Call 1).
   - Token cost above minimum (`gpt-6.1-sol`).
   - Claude Opus 5.5 higher per-request minimum (`$0.00203539`).
   - Exact Decimal -> micro-USD `ROUND_CEILING` rounding.
   - Missing or unverified pricing (never interpreting missing fields as zero).
3. Execution-ticket budget enforcement audit (resolving Stage 1 Call 2 `125,204` vs `125,000`):
   - Per-request ceiling never exceeds `125,000` micro-USD.
   - Cumulative ceiling never exceeds `250,000` micro-USD.
   - Previous committed spend cannot inflate the next request's individual ceiling
     (including when prior liability is later reconciled downward).
   - Multi-run Stage 2 cumulative (`$0.10`) + per-request (`$0.015`) ceilings work together cleanly.
   - Ticket HMAC scope-hash binding, replay rejection, and duplicate dispatch rejection.
4. Quota reconciliation & sequential single-flight isolation:
   - In-process thread & cross-process OS flock rejection (`ConcurrentBenchmarkKeyError`)
     when two requests attempt to use the dedicated benchmark key concurrently.
   - SQLite `single_flight=True` rejection while another `PENDING` reservation is live.
   - Pre-request and settled post-request `/api/usage/token/` snapshots with explicit
     handling of temporary in-flight quota holds (`102 -> 264 -> 257 -> 257`).
   - Strict preservation of `UNRESOLVED_LIABILITY` on timed-out / ambiguous runs
     (never auto-releasing or auto-clearing unresolved liabilities).
"""

import argparse
import io
import json
import multiprocessing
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
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import (
    FloodgateClient,
    _compute_token_estimated_cost_decimal,
    _compute_token_estimated_cost_usd,
)
from config import (
    STAGE2_MAX_RETRIES,
    STAGE2_TIMEOUT_SECONDS,
    BenchmarkConfig,
)
from models import CostBreakdown, ModelCandidate, RunRecord, Scenario, UsageMetrics
from registry import ModelRegistry, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL
from runner.guard import (
    BudgetExceededException,
    DuplicateDispatchException,
    SafetyBoundaryViolationError,
    UnauthorizedExecutionException,
    get_or_create_operator_secret,
    issue_execution_ticket,
    usd_to_micro_usd,
    usd_to_micro_usd_ceiling,
    validate_execution_ticket,
)
from runner.quota_reconciliation import (
    ConcurrentBenchmarkKeyError,
    QuotaSnapshot,
    SingleFlightKeyLock,
    fetch_token_quota_snapshot,
    poll_settled_quota_snapshot,
    reconcile_run_with_quota_ledger,
)
from storage.db import BenchmarkDB, ConcurrentDispatchException
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


STAGE1_OBSERVED_CATALOG = {
    "gpt-6-luna": {
        "provider_id": "gpt-6-luna",
        "rate": "0.006106497313141182",
        "minimum_usd": "0.000203549910438039",
    },
    "deepseek-v4.1-flash": {
        "provider_id": "deepseek-v4.1-flash",
        "rate": "0.00814155449413808",
        "minimum_usd": "0.000203538862353452",
    },
    "claude-haiku-5.5": {
        "provider_id": "claude-haiku-5-5",
        "aliases": ["claude-haiku-5.5"],
        "rate": "0.0305308293530178",
        "minimum_usd": "0.000203538862353452",
    },
    "glm-5.3-flash": {
        "provider_id": "glm-5.3-flash",
        "rate": "0.010176943117672602",
        "minimum_usd": "0.000203538862353452",
    },
    "gpt-6.1-sol": {
        "provider_id": "gpt-6.1-sol",
        "rate": "0.07123860182370821",
        "minimum_usd": "0.000203538862353452",
    },
    "kimi-k3.1-pro": {
        "provider_id": "kimi-k3.1-pro",
        "rate": "0.05088471558836301",
        "minimum_usd": "0.000203538862353452",
    },
    "claude-opus-5.5": {
        "provider_id": "claude-opus-5-5",
        "aliases": ["claude-opus-5.5"],
        "rate": "0.10176943117672602",
        "minimum_usd": "0.00203538862353452",
    },
    "gpt-6-astra": {
        "provider_id": "gpt-6-astra",
        "rate": "0.16283108988276163",
        "minimum_usd": "0.000203538862353452",
    },
    "gpt-6.1-terra": {
        "provider_id": "gpt-6.1-terra",
        "rate": "0.0305308293530178",
        "minimum_usd": "0.000203538862353452",
    },
    "gemini-4-argon": {
        "provider_id": "gemini-4-argon",
        "rate": "0.08141554494138081",
        "minimum_usd": "0.000203538862353452",
    },
}


def _make_resp(status_code: int, headers=None, json_data=None, text: str = ""):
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


def _write_verified_evidence(evidence_path: Path, key_path: Path, cfg: BenchmarkConfig) -> str:
    secret = get_or_create_operator_secret(key_path)
    now_ts = int(time.time())
    offerings = []
    availability = {}
    v1_models = []
    for cid, spec in STAGE1_OBSERVED_CATALOG.items():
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
    models_resp = _make_resp(200, headers={"content-type": "application/json"}, json_data=models_payload)
    models_resp.url = "https://api.floodgate.dev/v1/models"
    payg_payload = {
        "success": True,
        "data": {
            "catalog": {
                "version": "catalog-post-smoke-offline-fixture",
                "currency": "USD",
                "fx_derived": True,
                "offerings": offerings,
                "updated_at": now_ts,
            },
            "availability": availability,
        },
    }
    payg_resp = _make_resp(200, headers={"content-type": "application/json"}, json_data=payg_payload)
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


def _subprocess_key_lock_worker(api_key: str, lock_dir_str: str, result_queue):
    """Child OS process helper verifying cross-process flock rejection."""
    try:
        lock = SingleFlightKeyLock(api_key, lock_dir=Path(lock_dir_str))
        with lock:
            result_queue.put("ACQUIRED")
    except ConcurrentBenchmarkKeyError as e:
        result_queue.put(f"BLOCKED:{type(e).__name__}")
    except Exception as e:
        result_queue.put(f"ERROR:{type(e).__name__}:{e}")


class TestPostSmokeStabilization(unittest.TestCase):
    """Comprehensive offline regression tests for post-smoke stabilization."""

    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="post_smoke_stab_")
        self.db_path = str(Path(self.tmp_dir) / "stab.db")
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
                "BENCHMARK_LOCK_DIR",
                "FLOODGATE_API_KEY",
            )
        }
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)
        os.environ["BENCHMARK_LOCK_DIR"] = str(self.lock_dir)
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"

        self.cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-post-smoke-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
            quota_units_per_usd=500_000.0,
            default_timeout_seconds=240.0,
            max_retries=0,
            retry_backoff_base=0.01,
        )
        self.secret = _write_verified_evidence(self.evidence_path, self.key_path, self.cfg)
        self.db = BenchmarkDB(self.db_path)

        loader = SampleScenarios()
        self.sc_a1 = loader.get("scenario_a1_normal")
        self.sc_b1 = loader.get("scenario_b1_normal")
        reg = ModelRegistry()
        self.luna = reg.get("gpt-6-luna")
        self.sol = reg.get("gpt-6.1-sol")
        self.opus = reg.get("claude-opus-5.5")

    def tearDown(self):
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    # =========================================================================
    # 1. REQUEST TIMEOUT CONFIGURATION & SYNTHETIC TIMEOUT HANDLING
    # =========================================================================

    def test_01_dynamic_timeout_stage2_profile_and_synthetic_timeout_behavior(self):
        """Verifies dynamic BENCHMARK_TIMEOUT, Stage 2 240s profile, 0 retries, and 1-POST timeout handling."""
        # 1a. Dynamic BENCHMARK_TIMEOUT in BenchmarkConfig.load()
        os.environ["BENCHMARK_TIMEOUT"] = "180.5"
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"
        os.environ["FLOODGATE_API_KEY"] = "synthetic-env-key"
        loaded = BenchmarkConfig.load()
        self.assertEqual(loaded.default_timeout_seconds, 180.5)
        self.assertEqual(loaded.max_retries, 0)

        # 1b. Stage 2 config defaults to 240.0s with BENCHMARK_MAX_RETRIES=0
        os.environ.pop("BENCHMARK_TIMEOUT", None)
        os.environ.pop("BENCHMARK_MAX_BUDGET_USD", None)
        os.environ.pop("BENCHMARK_MAX_REQUEST_BUDGET_USD", None)
        stage2_cfg = BenchmarkConfig.load_stage2()
        self.assertEqual(stage2_cfg.default_timeout_seconds, STAGE2_TIMEOUT_SECONDS)
        self.assertEqual(stage2_cfg.default_timeout_seconds, 240.0)
        self.assertEqual(stage2_cfg.max_retries, STAGE2_MAX_RETRIES)
        self.assertEqual(stage2_cfg.max_retries, 0)
        self.assertAlmostEqual(stage2_cfg.max_budget_usd, 0.10, places=6)
        self.assertAlmostEqual(stage2_cfg.max_request_budget_usd, 0.015, places=6)

        # Stage 2 rejects non-zero BENCHMARK_MAX_RETRIES
        os.environ["BENCHMARK_MAX_RETRIES"] = "1"
        with self.assertRaises(ValueError):
            BenchmarkConfig.load_stage2()
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"

        # Invalid / non-positive / NaN BENCHMARK_TIMEOUT rejected cleanly
        for bad_timeout in ("0", "-10", "nan", "inf", "not-a-number"):
            os.environ["BENCHMARK_TIMEOUT"] = bad_timeout
            with self.assertRaises(ValueError):
                BenchmarkConfig.load()
        os.environ["BENCHMARK_TIMEOUT"] = "240"

        # 1c. Synthetic offline ReadTimeout passes timeout=240.0, issues strictly 1 POST, 0 retries, UNRESOLVED_LIABILITY
        sess_to = MagicMock()
        sess_to.post.side_effect = requests.exceptions.ReadTimeout("Simulated 240s read timeout")
        client_to = FloodgateClient(config=BenchmarkConfig.load_stage2(), session=sess_to)
        res_id = self.db.acquire_reservation(
            ticket_id="t-to", session_id="s-to", model_id=self.sol.candidate_id,
            scenario_id=self.sc_b1.id, repetition_index=1,
            worst_case_micro_usd=519, budget_ceiling_micro_usd=100_000,
            max_request_micro_usd=15_000, single_flight=True,
        )
        with patch("client.floodgate.time.sleep") as mock_sleep:
            run_to = client_to.generate_response(
                model=self.sol, scenario=self.sc_b1, repetition_index=1,
                reservation_id=res_id, db=self.db, worst_case_micro_usd=519,
            )
        self.assertEqual(sess_to.post.call_count, 1)
        self.assertEqual(mock_sleep.call_count, 0)
        self.assertEqual(sess_to.post.call_args.kwargs.get("timeout"), 240.0)
        self.assertIs(sess_to.post.call_args.kwargs.get("allow_redirects"), False)
        self.assertEqual(run_to.status, "failed_unresolved")
        self.assertEqual(run_to.metrics.retry_count, 0)
        self.assertFalse(run_to.cost.is_actual_billed)
        with self.db._get_connection() as conn:
            row = conn.execute(
                "SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?",
                (res_id,),
            ).fetchone()
            self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")
            self.assertIsNone(row["actual_billed_micro_usd"])
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 519)

        # 1d. CLI --timeout override propagates directly to session.post(timeout=240.0)
        cli_db_path = str(Path(self.tmp_dir) / "cli_timeout.db")
        observed_timeouts = []

        def _fake_post_240(self_sess, url, **kwargs):
            observed_timeouts.append(kwargs.get("timeout"))
            return _make_resp(
                200,
                headers={"x-request-cost-usd": "0.000204"},
                json_data={
                    "choices": [{"message": {"content": '{"summary":"ok"}'}}],
                    "usage": {"prompt_tokens": 485, "completion_tokens": 1262, "total_tokens": 1747},
                },
            )

        args_t = argparse.Namespace(
            db=cli_db_path, real=True, smoke=True, no_retry=True,
            confirmed_budget=0.25, max_request_budget=0.125, timeout=240.0,
            operator_key_file=str(self.key_path),
            group="A", model="gpt-6-luna", scenario="scenario_a1_normal", repetition=1,
            randomize=False, seed=42,
        )
        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", _fake_post_240):
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args_t, BenchmarkConfig(floodgate_api_key="synthetic-cli-key", default_timeout_seconds=60.0))
        self.assertEqual(observed_timeouts, [240.0])

    # =========================================================================
    # 2. MINIMUM_USD ACCOUNTING IN _compute_token_estimated_cost_usd
    # =========================================================================

    def test_02_minimum_usd_accounting_exact_rounding_and_missing_pricing(self):
        """Tests token cost below/above minimum_usd, Claude Opus higher floor, exact micro-USD rounding, and fail-closed missing pricing."""
        # 2a. Token cost BELOW minimum_usd (Stage 1 Call 1: gpt-6-luna, 485 in / 1262 out = 1747 tok)
        # Raw token cost = 1747 * 0.006106497313141182 / 1e6 = $0.000010668... < $0.000203549910438039
        est_luna_dec = _compute_token_estimated_cost_decimal(self.luna, 485, 1262, 0)
        self.assertIsNotNone(est_luna_dec)
        self.assertEqual(est_luna_dec, Decimal("0.000203549910438039"))
        self.assertEqual(usd_to_micro_usd_ceiling(est_luna_dec), 204)
        self.assertAlmostEqual(_compute_token_estimated_cost_usd(self.luna, 485, 1262, 0), 0.000203549910438039, places=12)

        # Verify HTTP 200 without inline cost header settles COMMITTED reservation at 204 micro-USD (NOT 11!)
        db_min = BenchmarkDB(str(Path(self.tmp_dir) / "min_floor.db"))
        sess_luna = MagicMock()
        sess_luna.post.return_value = _make_resp(
            200,
            headers={},
            json_data={
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 485, "completion_tokens": 1262, "total_tokens": 1747},
            },
        )
        client_luna = FloodgateClient(config=self.cfg, session=sess_luna)
        res_l = db_min.acquire_reservation(
            "t-l", "s-l", self.luna.candidate_id, self.sc_a1.id, 1, 204, 100_000, single_flight=True
        )
        run_l = client_luna.generate_response(self.luna, self.sc_a1, 1, reservation_id=res_l, db=db_min, worst_case_micro_usd=204)
        self.assertEqual(run_l.status, "completed")
        self.assertFalse(run_l.cost.is_actual_billed)
        self.assertAlmostEqual(run_l.cost.estimated_cost_usd, 0.000203549910438039, places=12)
        with db_min._get_connection() as conn:
            r = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_l,)).fetchone()
            self.assertEqual(r["status"], "COMMITTED")
            self.assertEqual(r["actual_billed_micro_usd"], 204)

        # 2b. Token cost ABOVE minimum_usd (gpt-6.1-sol: 500 in / 3852 out = 4352 tok -> $0.000310030395... > $0.000203538...)
        est_sol_dec = _compute_token_estimated_cost_decimal(self.sol, 500, 3852, 0)
        expected_sol_dec = (Decimal(4352) / Decimal("1000000")) * Decimal("0.07123860182370821")
        self.assertEqual(est_sol_dec, expected_sol_dec)
        self.assertGreater(est_sol_dec, Decimal("0.000203538862353452"))
        self.assertEqual(usd_to_micro_usd_ceiling(est_sol_dec), 311)

        # 2c. Claude Opus 5.5 HIGHER per-request minimum ($0.00203538862353452 -> 2036 micro-USD)
        # Below minimum (500 in / 2000 out = 2500 tok -> $0.0002544 < $0.00203539)
        est_opus_below = _compute_token_estimated_cost_decimal(self.opus, 500, 2000, 0)
        self.assertEqual(est_opus_below, Decimal("0.00203538862353452"))
        self.assertEqual(usd_to_micro_usd_ceiling(est_opus_below), 2036)
        # Above minimum (5000 in / 20000 out = 25000 tok -> $0.0025442357... > $0.00203539)
        est_opus_above = _compute_token_estimated_cost_decimal(self.opus, 5000, 20000, 0)
        expected_opus_above = (Decimal(25000) / Decimal("1000000")) * Decimal("0.10176943117672602")
        self.assertEqual(est_opus_above, expected_opus_above)
        self.assertEqual(usd_to_micro_usd_ceiling(est_opus_above), 2545)

        # 2d. Exact micro-USD ROUND_CEILING boundaries (no false +1 on exact integer micro-USD; strict +1 on fractional)
        exact_model = ModelCandidate(
            name="ExactModel", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0,
            minimum_usd=0.000204, pricing_source="floodgate_catalog_verified",
            exact_rate_decimals={"input_rate_per_m": "1.0", "output_rate_per_m": "1.0", "minimum_usd": "0.000204"},
        )
        self.assertEqual(usd_to_micro_usd_ceiling(_compute_token_estimated_cost_decimal(exact_model, 10, 10, 0)), 204)

        frac_model = ModelCandidate(
            name="FracModel", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0,
            minimum_usd=0.000204000001, pricing_source="floodgate_catalog_verified",
            exact_rate_decimals={"input_rate_per_m": "1.0", "output_rate_per_m": "1.0", "minimum_usd": "0.000204000001"},
        )
        self.assertEqual(usd_to_micro_usd_ceiling(_compute_token_estimated_cost_decimal(frac_model, 10, 10, 0)), 205)

        # 2e. Missing or unverified pricing MUST return None (NEVER assume zero)
        missing_min_model = ModelCandidate(
            name="MissingMin", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0,
            minimum_usd=None, pricing_source="floodgate_catalog_verified",
        )
        self.assertIsNone(_compute_token_estimated_cost_usd(missing_min_model, 500, 500, 0))

        # HTTP 200 without inline cost header on model missing minimum_usd -> settles as UNRESOLVED_LIABILITY
        sess_miss = MagicMock()
        sess_miss.post.return_value = _make_resp(
            200,
            headers={},
            json_data={
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 500, "completion_tokens": 500, "total_tokens": 1000},
            },
        )
        db_miss = BenchmarkDB(str(Path(self.tmp_dir) / "missing_min.db"))
        res_m = db_miss.acquire_reservation("t-m", "s-m", "gpt-6-luna", self.sc_a1.id, 1, 500, 100_000)
        run_m = FloodgateClient(config=self.cfg, session=sess_miss).generate_response(
            missing_min_model, self.sc_a1, 1, reservation_id=res_m, db=db_miss, worst_case_micro_usd=500
        )
        self.assertEqual(run_m.status, "failed_unresolved")
        self.assertFalse(run_m.cost.is_actual_billed)
        with db_miss._get_connection() as conn:
            self.assertEqual(
                conn.execute("SELECT status FROM spending_reservations WHERE reservation_id = ?", (res_m,)).fetchone()["status"],
                "UNRESOLVED_LIABILITY",
            )

        # Other unverified/missing dimensions all fail closed to None
        unverified_source = ModelCandidate(
            name="RefPrice", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0, minimum_usd=0.0,
            pricing_source="user_observed_reference",
        )
        self.assertIsNone(_compute_token_estimated_cost_usd(unverified_source, 500, 500, 0))

        unverified_flag = ModelCandidate(
            name="NotVerified", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=False, input_rate_per_m=1.0, output_rate_per_m=1.0, minimum_usd=0.0,
            pricing_source="floodgate_catalog_verified",
        )
        self.assertIsNone(_compute_token_estimated_cost_usd(unverified_flag, 500, 500, 0))

        missing_cache_rate = ModelCandidate(
            name="NoCacheRate", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0, minimum_usd=0.0,
            cache_read_rate_per_m=None, pricing_source="floodgate_catalog_verified",
        )
        self.assertIsNone(_compute_token_estimated_cost_usd(missing_cache_rate, 500, 500, 200))

        missing_dims = ModelCandidate(
            name="MissingDims", group="A", candidate_id="gpt-6-luna", verified_model_id="gpt-6-luna",
            is_verified=True, input_rate_per_m=1.0, output_rate_per_m=1.0, minimum_usd=0.0,
            pricing_source="floodgate_catalog_verified", missing_billing_dimensions=("minimum_usd",),
        )
        self.assertIsNone(_compute_token_estimated_cost_usd(missing_dims, 500, 500, 0))

    # =========================================================================
    # 3. EXECUTION-TICKET BUDGET ENFORCEMENT AUDIT (125,000 PER-REQ vs 250,000 CUM)
    # =========================================================================

    def test_03_execution_ticket_per_request_and_cumulative_ceilings_strictly_separated(self):
        """Proves per-request ceiling never exceeds 125,000, cumulative never exceeds 250,000, prior spend cannot inflate per-request cap, and replay/duplicate stay blocked."""
        db_t = BenchmarkDB(str(Path(self.tmp_dir) / "ticket_audit.db"))

        # 3a. Cryptographic ticket binding rejects per-request > cumulative and rejects scope tampering
        with self.assertRaises(UnauthorizedExecutionException):
            issue_execution_ticket(
                operator_secret=self.secret, mode="real", group="A",
                budget_micro_usd=100_000, models=["GPT-6 Luna"], scenarios=["scenario_a1_normal"],
                repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=125_000,
            )

        t_call1 = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="A",
            budget_micro_usd=250_000, models=["GPT-6 Luna"], scenarios=["scenario_a1_normal"],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=125_000,
        )
        ok_valid, _ = validate_execution_ticket(
            ticket=t_call1, expected_mode="real", expected_group="A",
            budget_micro_usd=250_000, models=["GPT-6 Luna"], scenarios=["scenario_a1_normal"],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=125_000,
        )
        self.assertTrue(ok_valid)
        ok_tampered_req, _ = validate_execution_ticket(
            ticket=t_call1, expected_mode="real", expected_group="A",
            budget_micro_usd=250_000, models=["GPT-6 Luna"], scenarios=["scenario_a1_normal"],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=125_204,
        )
        self.assertFalse(ok_tampered_req, "Changing per-request ceiling must fail HMAC scope verification")

        # 3b. Claim Call 1 ticket and commit $0.10 (100,000 micro-USD) -> replay is blocked
        db_t.claim_execution_ticket(t_call1, session_id="sess-c1", max_request_micro_usd=125_000)
        with self.assertRaises(UnauthorizedExecutionException):
            db_t.claim_execution_ticket(t_call1, session_id="sess-c1-replay", max_request_micro_usd=125_000)

        res1 = db_t.acquire_reservation(
            ticket_id=t_call1, session_id="sess-c1", model_id="gpt-6-luna",
            scenario_id="scenario_a1_normal", repetition_index=1,
            worst_case_micro_usd=100_000, budget_ceiling_micro_usd=250_000,
            max_request_micro_usd=125_000, single_flight=True,
        )
        # Duplicate dispatch blocked even on active reservation
        with self.assertRaises(DuplicateDispatchException):
            db_t.acquire_reservation(
                ticket_id=t_call1, session_id="sess-c1", model_id="gpt-6-luna",
                scenario_id="scenario_a1_normal", repetition_index=1,
                worst_case_micro_usd=100_000, budget_ceiling_micro_usd=250_000,
                max_request_micro_usd=125_000, single_flight=False,
            )
        db_t.settle_reservation(res1, "COMMITTED", actual_billed_micro_usd=100_000)
        db_t.complete_execution_ticket(t_call1.split(":")[0])

        # 3c. Issue Call 2 ticket with prior committed spend = 100,000 micro-USD:
        # Cumulative remains 250,000 (NOT 350,000) and per-request remains 125,000 (NOT 225,000!)
        t_call2 = issue_execution_ticket(
            operator_secret=self.secret, mode="real", group="B",
            budget_micro_usd=250_000, models=["GPT-6.1 Sol"], scenarios=["scenario_b1_normal"],
            repetitions=1, custom_key_path=self.key_path, max_request_micro_usd=125_000,
        )
        db_t.claim_execution_ticket(t_call2, session_id="sess-c2", max_request_micro_usd=125_000)
        with db_t._get_connection() as conn:
            t2_row = conn.execute(
                "SELECT budget_micro_usd, max_request_micro_usd FROM execution_tickets WHERE ticket_id = ?",
                (t_call2.split(":")[0],),
            ).fetchone()
            self.assertEqual(t2_row["budget_micro_usd"], 250_000)
            self.assertEqual(t2_row["max_request_micro_usd"], 125_000)

        # Even though cumulative headroom is 150,000 (250,000 - 100,000), a single request of 125,001 MUST BE REJECTED!
        with self.assertRaises(BudgetExceededException):
            db_t.acquire_reservation(
                ticket_id=t_call2, session_id="sess-c2", model_id="gpt-6.1-sol",
                scenario_id="scenario_b1_normal", repetition_index=1,
                worst_case_micro_usd=125_001, budget_ceiling_micro_usd=250_000,
                max_request_micro_usd=125_000, single_flight=True,
            )

        # Caller trying to weaken per-request ceiling above ticket's 125,000 MUST BE REJECTED!
        with self.assertRaises(UnauthorizedExecutionException):
            db_t.acquire_reservation(
                ticket_id=t_call2, session_id="sess-c2", model_id="gpt-6.1-sol",
                scenario_id="scenario_b1_normal", repetition_index=1,
                worst_case_micro_usd=50_000, budget_ceiling_micro_usd=250_000,
                max_request_micro_usd=125_204, single_flight=True,
            )

        # Caller trying to exceed cumulative 250,000 MUST BE REJECTED!
        with self.assertRaises(UnauthorizedExecutionException):
            db_t.acquire_reservation(
                ticket_id=t_call2, session_id="sess-c2", model_id="gpt-6.1-sol",
                scenario_id="scenario_b1_normal", repetition_index=1,
                worst_case_micro_usd=50_000, budget_ceiling_micro_usd=250_001,
                max_request_micro_usd=125_000, single_flight=True,
            )

        # Prior committed spend of 200,000 reduces Call 2's effective allowance to 50,000 (250,000 - 200,000)
        res_extra = db_t.acquire_reservation(
            ticket_id=t_call2, session_id="sess-c2", model_id="kimi-k3.1-pro",
            scenario_id="scenario_b2_complex", repetition_index=1,
            worst_case_micro_usd=100_000, budget_ceiling_micro_usd=250_000,
            max_request_micro_usd=125_000, single_flight=True,
        )
        db_t.settle_reservation(res_extra, "COMMITTED", actual_billed_micro_usd=100_000)
        self.assertEqual(db_t.get_effective_liability_micro_usd(), 200_000)

        # 50,001 <= 125,000 per-request, YET 200,000 + 50,001 = 250,001 > 250,000 cumulative -> REJECTED!
        with self.assertRaises(BudgetExceededException):
            db_t.acquire_reservation(
                ticket_id=t_call2, session_id="sess-c2", model_id="gpt-6.1-sol",
                scenario_id="scenario_b1_normal", repetition_index=1,
                worst_case_micro_usd=50_001, budget_ceiling_micro_usd=250_000,
                max_request_micro_usd=125_000, single_flight=True,
            )

        # 50,000 fits BOTH per-request (<=125,000) AND cumulative (200,000 + 50,000 <= 250,000) -> ALLOWED!
        res_fit = db_t.acquire_reservation(
            ticket_id=t_call2, session_id="sess-c2", model_id="gpt-6.1-sol",
            scenario_id="scenario_b1_normal", repetition_index=1,
            worst_case_micro_usd=50_000, budget_ceiling_micro_usd=250_000,
            max_request_micro_usd=125_000, single_flight=True,
        )
        self.assertIsNotNone(res_fit)

        # 3d. Multi-run Stage 2 session (--confirmed-budget 0.001 --max-request-budget 0.0004)
        # Proves cumulative spend across 3 runs (3 * 204 = 612 micro-USD > 400 per-request cap!) succeeds
        # without crushing cumulative ceiling down to the per-request ceiling, while still rejecting any
        # single run exceeding the per-request ceiling (400 micro-USD).
        db_s2_path = str(Path(self.tmp_dir) / "stage2_multi.db")
        s2_posts = []

        def _fake_s2_post(self_sess, url, **kwargs):
            s2_posts.append(kwargs["json"]["model"])
            return _make_resp(
                200,
                headers={"x-request-cost-usd": "0.000204"},
                json_data={
                    "choices": [{"message": {"content": '{"summary":"ok"}'}}],
                    "usage": {"prompt_tokens": 485, "completion_tokens": 500, "total_tokens": 985},
                },
            )

        os.environ["FLOODGATE_API_KEY"] = "synthetic-stage2-key"
        args_s2 = argparse.Namespace(
            db=db_s2_path, real=True, smoke=False, no_retry=True,
            confirmed_budget=0.001, max_request_budget=0.0004, timeout=240.0,
            operator_key_file=str(self.key_path),
            group="A", model="gpt-6-luna", scenario=None, repetition=1,
            randomize=False, seed=42,
        )
        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", _fake_s2_post):
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args_s2, BenchmarkConfig.load_stage2())
        self.assertEqual(len(s2_posts), 3)
        db_s2 = BenchmarkDB(db_s2_path)
        self.assertEqual(db_s2.get_effective_liability_micro_usd(), 612)
        with db_s2._get_connection() as conn:
            t_s2 = conn.execute("SELECT budget_micro_usd, max_request_micro_usd FROM execution_tickets").fetchone()
            self.assertEqual(t_s2["budget_micro_usd"], 1_000)
            self.assertEqual(t_s2["max_request_micro_usd"], 400)

    # =========================================================================
    # 4. QUOTA RECONCILIATION & SINGLE-FLIGHT ISOLATION
    # =========================================================================

    def test_04_single_flight_key_lock_and_db_isolation(self):
        """Proves no concurrent requests can use the same benchmark key (in-process threads, cross-process flock, and SQLite single_flight)."""
        test_key = "synthetic-single-flight-dedicated-key-abc123"

        # 4a. In-process thread concurrency blocked immediately
        lock1 = SingleFlightKeyLock(test_key, lock_dir=self.lock_dir)
        thread_outcome = []
        with lock1:
            def _worker():
                try:
                    with SingleFlightKeyLock(test_key, lock_dir=self.lock_dir):
                        thread_outcome.append("ACQUIRED")
                except ConcurrentBenchmarkKeyError:
                    thread_outcome.append("BLOCKED_THREAD")

            t = threading.Thread(target=_worker)
            t.start()
            t.join()
            self.assertEqual(thread_outcome, ["BLOCKED_THREAD"])

            # 4b. Separate OS process using the same dedicated key is ALSO blocked via flock
            q = multiprocessing.Queue()
            p = multiprocessing.Process(
                target=_subprocess_key_lock_worker,
                args=(test_key, str(self.lock_dir), q),
            )
            p.start()
            p.join(timeout=10)
            self.assertEqual(q.get(timeout=5), "BLOCKED:ConcurrentBenchmarkKeyError")

            # Verify raw API key does not appear in lock filename or lock file content
            self.assertNotIn(test_key, str(lock1.lock_path))
            self.assertEqual(lock1.lock_path.read_text(encoding="utf-8"), "")

        # After release, sequential acquisition succeeds cleanly
        with SingleFlightKeyLock(test_key, lock_dir=self.lock_dir):
            pass

        # 4c. SQLite single_flight=True rejects second live PENDING reservation on different model/scenario
        db_sf = BenchmarkDB(str(Path(self.tmp_dir) / "single_flight.db"))
        res_a = db_sf.acquire_reservation(
            "t-sf", "s-sf", "gpt-6-luna", "scenario_a1_normal", 1,
            204, 100_000, single_flight=True,
        )
        with self.assertRaises(ConcurrentDispatchException):
            db_sf.acquire_reservation(
                "t-sf", "s-sf", "gpt-6.1-sol", "scenario_b1_normal", 1,
                519, 100_000, single_flight=True,
            )
        db_sf.settle_reservation(res_a, "COMMITTED", actual_billed_micro_usd=204)
        res_b = db_sf.acquire_reservation(
            "t-sf", "s-sf", "gpt-6.1-sol", "scenario_b1_normal", 1,
            519, 100_000, single_flight=True,
        )
        self.assertIsNotNone(res_b)

    def test_05_quota_settlement_inflight_holds_and_no_auto_release_of_unresolved(self):
        """Tests pre/post quota snapshots, Stage 1 transient hold release (102->264->257->257), unsettled deferral, and strict UNRESOLVED_LIABILITY preservation."""
        def _quota_resp(used: int, granted: int = 1_000_000):
            return _make_resp(
                200,
                json_data={
                    "code": True,
                    "data": {
                        "total_granted": granted,
                        "total_used": used,
                        "total_available": granted - used,
                        "unlimited_quota": False,
                    },
                    "message": "FloodGate: ok",
                },
            )

        # 5a. Completed HTTP 200 run (Stage 1 Call 1: 0 -> 102 -> 102) cleanly reconciles to $0.000204 (204 micro-USD)
        db_q = BenchmarkDB(str(Path(self.tmp_dir) / "quota_rec.db"))
        sess_c1 = MagicMock()
        sess_c1.get.side_effect = [_quota_resp(0), _quota_resp(102), _quota_resp(102)]
        pre_c1 = fetch_token_quota_snapshot("synthetic-key", session=sess_c1)
        self.assertEqual(pre_c1.total_used, 0)
        self.assertEqual(pre_c1.total_available, 1_000_000)

        res_c1 = db_q.acquire_reservation("t-q", "s-q", "gpt-6-luna", "scenario_a1_normal", 1, 204, 250_000, single_flight=True)
        db_q.mark_reservation_dispatched(res_c1)
        db_q.settle_reservation(res_c1, "COMMITTED", actual_billed_micro_usd=204)
        run_c1 = RunRecord(
            run_id="run-c1", group="A", model_name="GPT-6 Luna", model_id="gpt-6-luna",
            scenario_id="scenario_a1_normal", repetition_index=1, status="completed", is_mock=False,
            cost=CostBreakdown(estimated_cost_usd=0.00020355, actual_billed_cost_usd=None, is_actual_billed=False),
        )
        db_q.save_run(run_c1, reservation_id=res_c1)

        settlement_c1 = poll_settled_quota_snapshot(
            "synthetic-key", pre_c1, session=sess_c1, max_polls=4, poll_interval_seconds=0.0, sleep_fn=lambda _: None
        )
        self.assertEqual(settlement_c1.status, "SETTLED")
        self.assertFalse(settlement_c1.observed_inflight_hold_release)
        self.assertEqual(settlement_c1.settled_used_delta, 102)

        rec_c1 = reconcile_run_with_quota_ledger(db_q, run_c1, res_c1, settlement_c1, single_flight_verified=True)
        self.assertTrue(rec_c1["reconciled"])
        self.assertEqual(rec_c1["action"], "RECONCILED_COMMITTED")
        self.assertEqual(rec_c1["confirmed_micro_usd"], 204)
        fin_c1 = db_q.get_financial_summary(is_mock=False)
        self.assertEqual(fin_c1["confirmed_billed_cost_usd"], 0.000204)
        self.assertEqual(fin_c1["cost_verification_status"], "VERIFIED")

        # 5b. Stage 1 Call 2 transient in-flight hold pattern (102 -> 264 -> 257 -> 257) on failed_unresolved timeout:
        # Poller detects hold release (264 -> 257), YET reconcile_run_with_quota_ledger MUST preserve UNRESOLVED_LIABILITY!
        sess_c2 = MagicMock()
        sess_c2.get.side_effect = [_quota_resp(102), _quota_resp(264), _quota_resp(257), _quota_resp(257)]
        pre_c2 = fetch_token_quota_snapshot("synthetic-key", session=sess_c2)
        res_c2 = db_q.acquire_reservation("t-q", "s-q", "gpt-6.1-sol", "scenario_b1_normal", 1, 519, 250_000, single_flight=True)
        db_q.mark_reservation_dispatched(res_c2)
        db_q.settle_reservation(res_c2, "UNRESOLVED_LIABILITY", actual_billed_micro_usd=None)
        run_c2 = RunRecord(
            run_id="run-c2", group="B", model_name="GPT-6.1 Sol", model_id="gpt-6.1-sol",
            scenario_id="scenario_b1_normal", repetition_index=1, status="failed_unresolved", is_mock=False,
            error_message="Timeout error (Ambiguous outcome): Read timed out.",
            cost=CostBreakdown(estimated_cost_usd=0.000519, actual_billed_cost_usd=None, is_actual_billed=False),
        )
        db_q.save_run(run_c2, reservation_id=res_c2)

        settlement_c2 = poll_settled_quota_snapshot(
            "synthetic-key", pre_c2, session=sess_c2, max_polls=5, poll_interval_seconds=0.0, sleep_fn=lambda _: None
        )
        self.assertEqual(settlement_c2.status, "SETTLED")
        self.assertTrue(settlement_c2.observed_inflight_hold_release)
        self.assertEqual(settlement_c2.peak_used_delta, 162)
        self.assertEqual(settlement_c2.settled_used_delta, 155)

        rec_c2 = reconcile_run_with_quota_ledger(db_q, run_c2, res_c2, settlement_c2, single_flight_verified=True)
        self.assertFalse(rec_c2["reconciled"])
        self.assertEqual(rec_c2["action"], "PRESERVED_UNRESOLVED")
        self.assertEqual(rec_c2["observed_settled_used_delta"], 155)
        with db_q._get_connection() as conn:
            r2 = conn.execute("SELECT status, actual_billed_micro_usd FROM spending_reservations WHERE reservation_id = ?", (res_c2,)).fetchone()
            self.assertEqual(r2["status"], "UNRESOLVED_LIABILITY")
            self.assertIsNone(r2["actual_billed_micro_usd"])
        self.assertEqual(db_q.get_effective_liability_micro_usd(), 204 + 519)

        # 5c. Even if quota delta is 0 immediately after timeout, UNRESOLVED_LIABILITY MUST NOT be auto-released!
        sess_c3 = MagicMock()
        sess_c3.get.side_effect = [_quota_resp(257), _quota_resp(257)]
        settlement_zero_after_to = poll_settled_quota_snapshot(
            "synthetic-key", settlement_c2.settled_snapshot, session=sess_c3, max_polls=3,
            poll_interval_seconds=0.0, sleep_fn=lambda _: None,
        )
        rec_zero_to = reconcile_run_with_quota_ledger(db_q, run_c2, res_c2, settlement_zero_after_to, single_flight_verified=True)
        self.assertFalse(rec_zero_to["reconciled"])
        self.assertEqual(rec_zero_to["action"], "PRESERVED_UNRESOLVED")
        self.assertEqual(db_q.get_effective_liability_micro_usd(), 723)

        # 5d. Fluctuating in-flight hold (never stabilizes) returns IN_FLIGHT_UNSETTLED and defers reconciliation
        sess_fluct = MagicMock()
        sess_fluct.get.side_effect = [_quota_resp(300), _quota_resp(290), _quota_resp(280)]
        settlement_unsettled = poll_settled_quota_snapshot(
            "synthetic-key", settlement_c2.settled_snapshot, session=sess_fluct, max_polls=3,
            poll_interval_seconds=0.0, sleep_fn=lambda _: None,
        )
        self.assertEqual(settlement_unsettled.status, "IN_FLIGHT_UNSETTLED")
        self.assertTrue(settlement_unsettled.observed_inflight_hold_release)
        rec_defer = reconcile_run_with_quota_ledger(db_q, run_c1, res_c1, settlement_unsettled, single_flight_verified=True)
        self.assertFalse(rec_defer["reconciled"])
        self.assertEqual(rec_defer["action"], "DEFERRED_IN_FLIGHT_UNSETTLED")

        # 5e. Completed run with 0 quota delta (delayed ledger update) MUST NOT be silently confirmed as $0.00
        run_zero_delta = RunRecord(
            run_id="run-zero-delta", group="A", model_name="GPT-6 Luna", model_id="gpt-6-luna",
            scenario_id="scenario_a2_complex", repetition_index=1, status="completed", is_mock=False,
            cost=CostBreakdown(estimated_cost_usd=0.000204, actual_billed_cost_usd=None, is_actual_billed=False),
        )
        rec_zero_comp = reconcile_run_with_quota_ledger(
            db_q, run_zero_delta, res_c1, settlement_zero_after_to, single_flight_verified=True
        )
        self.assertFalse(rec_zero_comp["reconciled"])
        self.assertEqual(rec_zero_comp["action"], "DEFERRED_INCONSISTENT_OR_ZERO_DELTA")


if __name__ == "__main__":
    unittest.main()
