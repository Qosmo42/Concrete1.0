"""Offline regression & safety proofs for Gate B bounded smoke zero-retry enforcement.

Proves with strictly offline synthetic fixtures (zero network calls):
1. HTTP transport adapters (`HTTPAdapter` / `urllib3.Retry`) are explicitly pinned to 0 retries
   and `allow_redirects=False` is passed on every provider POST.
2. `BenchmarkConfig.load()` dynamically honors `BENCHMARK_MAX_RETRIES=0`.
3. In no-retry / smoke mode, HTTP 429 (explicitly unbilled, partially billed, and ambiguous),
   HTTP 5xx, HTTP 307 redirect, Timeout, and HTTP 200 each generate strictly 1 provider POST
   and 0 retries while preserving exact G3 billing classifications (`RELEASED`, `COMMITTED`,
   `UNRESOLVED_LIABILITY`).
4. Sequential CLI invocations (`cli.cmd_run --real --smoke`) share one cumulative budget ceiling
   in SQLite and cannot accidentally grant independent spending allowances, enforce per-request
   caps (`--max-request-budget`), and cap total smoke attempts at 2.
5. Call 2 is strictly blocked before ticket issuance and before `session.post` (0 POSTs) whenever
   Call 1 fails (zero-billed or partial-billed), incurs ambiguous liability (`UNRESOLVED_LIABILITY`),
   lacks confirmed billing reconciliation (`is_actual_billed=False`), or leaves active/orphaned state.
"""

import argparse
import io
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from client.floodgate import FloodgateClient
from config import BenchmarkConfig
from models import ModelCandidate, Scenario
from registry import ModelRegistry, OFFICIAL_FLOODGATE_PAYG_CATALOG_URL
from runner.guard import get_or_create_operator_secret, usd_to_micro_usd
from storage.db import BenchmarkDB
from tests.synthetic_fixtures import SampleScenarios, private_benchmark  # benchmark tooling: private tree only


# Observed Gate A live Standard catalog rates (offline fixture; zero network calls)
GATE_A_FIXTURE_CATALOG = {
    "gpt-6-luna": {
        "provider_id": "gpt-6-luna",
        "rate": "0.006121449559255631733595",
        "minimum_usd": "0.00020404831864185439112",
    },
    "deepseek-v4.1-flash": {
        "provider_id": "deepseek-v4.1-flash",
        "rate": "0.008161932745674175644793",
        "minimum_usd": "0.00020404831864185439112",
    },
    "claude-haiku-5.5": {
        "provider_id": "claude-haiku-5-5",
        "aliases": ["claude-haiku-5.5"],
        "rate": "0.030607247796278158667973",
        "minimum_usd": "0.00020404831864185439112",
    },
    "glm-5.3-flash": {
        "provider_id": "glm-5.3-flash",
        "rate": "0.010202415932092719555991",
        "minimum_usd": "0.00020404831864185439112",
    },
    "gpt-6.1-sol": {
        "provider_id": "gpt-6.1-sol",
        "rate": "0.071416911524649036891936",
        "minimum_usd": "0.00020404831864185439112",
    },
    "kimi-k3.1-pro": {
        "provider_id": "kimi-k3.1-pro",
        "rate": "0.051012079660463597779954",
        "minimum_usd": "0.00020404831864185439112",
    },
    "claude-opus-5.5": {
        "provider_id": "claude-opus-5-5",
        "aliases": ["claude-opus-5.5"],
        "rate": "0.102024159320927195559909",
        "minimum_usd": "0.002040483186418543911198",
    },
    "gpt-6-astra": {
        "provider_id": "gpt-6-astra",
        "rate": "0.163238654913483512895854",
        "minimum_usd": "0.00020404831864185439112",
    },
    "gpt-6.1-terra": {
        "provider_id": "gpt-6.1-terra",
        "rate": "0.030607247796278158667973",
        "minimum_usd": "0.00020404831864185439112",
    },
    "gemini-4-argon": {
        "provider_id": "gemini-4-argon",
        "rate": "0.081619327456741756447926",
        "minimum_usd": "0.00020404831864185439112",
    },
}


def _make_resp(status_code: int, headers=None, json_data=None, text: str = ""):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = headers if headers is not None else {}
    resp.text = text
    if json_data is not None:
        resp.json.return_value = json_data
    else:
        resp.json.side_effect = ValueError("No JSON body")
    return resp


def _make_success_resp(cost_usd: float, content: str, confirmed: bool = True):
    headers = {"x-request-cost-usd": f"{cost_usd:.6f}"} if confirmed else {"x-quota-used": "1234"}
    return _make_resp(
        200,
        headers=headers,
        json_data={
            "choices": [{"message": {"content": content}}],
            "usage": {"prompt_tokens": 300, "completion_tokens": 200, "total_tokens": 500},
        },
        text='{"ok": true}',
    )


def _write_verified_evidence(evidence_path: Path, key_path: Path, cfg: BenchmarkConfig) -> str:
    """Writes fresh HMAC-signed offline catalog evidence for all 10 approved candidates."""
    secret = get_or_create_operator_secret(key_path)
    now_ts = int(time.time())
    offerings = []
    availability = {}
    v1_models = []
    for cid, spec in GATE_A_FIXTURE_CATALOG.items():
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
    models_resp = _make_resp(
        200,
        headers={"content-type": "application/json"},
        json_data=models_payload,
        text=json.dumps(models_payload),
    )
    models_resp.url = "https://api.floodgate.dev/v1/models"
    payg_payload = {
        "success": True,
        "data": {
            "catalog": {
                "version": "catalog-offline-smoke-fixture",
                "currency": "USD",
                "fx_derived": True,
                "offerings": offerings,
                "updated_at": now_ts,
            },
            "availability": availability,
        },
    }
    payg_resp = _make_resp(
        200,
        headers={"content-type": "application/json"},
        json_data=payg_payload,
        text=json.dumps(payg_payload),
    )
    payg_resp.url = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL

    mock_get_sess = MagicMock()

    def _fake_get(url, **kwargs):
        if "/v1/models" in url:
            return models_resp
        return payg_resp

    mock_get_sess.get.side_effect = _fake_get
    reg = ModelRegistry(load_evidence=False)
    outcome = reg.verify_from_official_sources(
        config=cfg,
        evidence_path=evidence_path,
        operator_secret=secret,
        key_path=key_path,
        session=mock_get_sess,
        current_time=now_ts,
        include_payg_catalog=True,
        include_pricing_page=False,
        verify_fx_stability=False,
    )
    assert outcome["status"] == "success", f"Fixture verification failed: {outcome}"
    return secret


class TestGateBNoRetrySafety(unittest.TestCase):
    """Comprehensive offline proof of Gate B no-retry and sequential smoke safety."""

    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="gate_b_no_retry_")
        self.db_path = str(Path(self.tmp_dir) / "smoke_real.db")
        self.key_path = Path(self.tmp_dir) / "operator.key"
        self.evidence_path = Path(self.tmp_dir) / "catalog_evidence.json"

        self._orig_env = {
            "BENCHMARK_CATALOG_EVIDENCE_PATH": os.environ.get("BENCHMARK_CATALOG_EVIDENCE_PATH"),
            "BENCHMARK_OPERATOR_KEY_PATH": os.environ.get("BENCHMARK_OPERATOR_KEY_PATH"),
            "BENCHMARK_MAX_RETRIES": os.environ.get("BENCHMARK_MAX_RETRIES"),
            "FLOODGATE_API_KEY": os.environ.get("FLOODGATE_API_KEY"),
        }
        os.environ["BENCHMARK_CATALOG_EVIDENCE_PATH"] = str(self.evidence_path)
        os.environ["BENCHMARK_OPERATOR_KEY_PATH"] = str(self.key_path)

        self.cfg = BenchmarkConfig(
            floodgate_api_key="synthetic-offline-gate-b-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
            quota_units_per_usd=500_000.0,
            max_retries=0,
            retry_backoff_base=0.01,
        )
        _write_verified_evidence(self.evidence_path, self.key_path, self.cfg)
        self.db = BenchmarkDB(self.db_path)

        loader = SampleScenarios()
        self.sc_a1 = loader.get("scenario_a1_normal")
        self.sc_b1 = loader.get("scenario_b1_normal")
        reg = ModelRegistry()
        self.luna = reg.get("gpt-6-luna")
        self.sol = reg.get("gpt-6.1-sol")

    def tearDown(self):
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def _make_cli_args(
        self,
        db_path: str,
        group: str,
        model: str,
        scenario: str,
        repetition: int = 1,
        confirmed_budget: float = 0.25,
        max_request_budget: float = 0.125,
        smoke: bool = True,
        no_retry: bool = False,
        real: bool = True,
    ) -> argparse.Namespace:
        return argparse.Namespace(
            db=db_path,
            real=real,
            smoke=smoke,
            no_retry=no_retry,
            confirmed_budget=confirmed_budget,
            max_request_budget=max_request_budget,
            operator_key_file=str(self.key_path),
            group=group,
            model=model,
            scenario=scenario,
            repetition=repetition,
            randomize=False,
            seed=42,
        )

    # ------------------------------------------------------------------
    # 1. HTTP Transport Adapter & Dynamic Config Zero-Retry Proof
    # ------------------------------------------------------------------

    def test_01_http_transport_adapters_and_dynamic_config_zero_retry(self):
        """Real FloodgateClient pins urllib3 Retry=0 on http/https and honors BENCHMARK_MAX_RETRIES=0."""
        os.environ["BENCHMARK_MAX_RETRIES"] = "0"
        os.environ["FLOODGATE_API_KEY"] = "synthetic-env-key"
        loaded_cfg = BenchmarkConfig.load()
        self.assertEqual(loaded_cfg.max_retries, 0)

        client = FloodgateClient(config=loaded_cfg)
        self.assertFalse(client.allow_retries)
        for prefix in ("https://api.floodgate.dev", "http://api.floodgate.dev"):
            adapter = client.session.get_adapter(prefix)
            retry_cfg = adapter.max_retries
            self.assertEqual(retry_cfg.total, 0)
            self.assertEqual(retry_cfg.connect, 0)
            self.assertEqual(retry_cfg.read, 0)
            self.assertEqual(retry_cfg.redirect, 0)
            self.assertEqual(retry_cfg.status, 0)
            self.assertEqual(retry_cfg.other, 0)
            self.assertFalse(retry_cfg.raise_on_redirect)
            self.assertFalse(retry_cfg.raise_on_status)

        # Explicit allow_retries=False overrides config.max_retries=3
        cfg_retries = BenchmarkConfig(floodgate_api_key="synthetic-key", max_retries=3)
        client_forced = FloodgateClient(config=cfg_retries, allow_retries=False)
        self.assertFalse(client_forced.allow_retries)

    # ------------------------------------------------------------------
    # 2. Synthetic HTTP 429 / 5xx / 307 / Timeout / 200 Single-POST Proof
    # ------------------------------------------------------------------

    def test_02_no_retry_mode_strictly_one_post_across_all_outcomes(self):
        """One authorized canary generates strictly 1 POST (0 retries) across 429, 5xx, 307, Timeout, and 200."""
        fixtures = [
            # (name, side_effect_or_resp, expected_status, expected_res_status, expected_billed_micro, expected_is_actual)
            (
                "http_429_explicit_zero_tokens",
                _make_resp(
                    429,
                    headers={"x-quota-used": "75000", "x-quota-scope": "rolling_window"},
                    json_data={"error": "rate_limit", "generation_started": False, "usage": {"prompt_tokens": 0, "completion_tokens": 0}},
                    text='{"error":"rate_limit"}',
                ),
                "failed",
                "RELEASED",
                0,
                True,
            ),
            (
                "http_429_explicit_not_charged_header",
                _make_resp(
                    429,
                    headers={"x-billing-status": "not_charged"},
                    json_data={"error": "rate_limit", "charged": False},
                    text='{"error":"rate_limit","charged":false}',
                ),
                "failed",
                "RELEASED",
                0,
                True,
            ),
            (
                "http_429_partial_billed",
                _make_resp(
                    429,
                    json_data={
                        "error": "quota_mid_stream",
                        "partial_generation": True,
                        "request_cost_usd": 0.00012,
                        "usage": {"prompt_tokens": 100, "completion_tokens": 20},
                    },
                    text='{"error":"quota_mid_stream"}',
                ),
                "failed",
                "COMMITTED",
                120,
                True,
            ),
            (
                "http_429_bare_missing_zero_proof",
                _make_resp(429, json_data={"error": "rate_limited"}, text='{"error":"rate_limited"}'),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_429_ambiguous_bare_quota",
                _make_resp(
                    429,
                    headers={"x-quota-used": "1250"},
                    json_data={"error": "rate_limited", "quota": 1250},
                    text='{"error":"rate_limited","quota":1250}',
                ),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_500_ambiguous",
                _make_resp(500, text="Internal Server Error"),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_503_zero_billed",
                _make_resp(
                    503,
                    headers={"x-billing-status": "not_charged"},
                    json_data={"error": "upstream_unavailable", "generation_started": False},
                    text='{"error":"upstream_unavailable"}',
                ),
                "failed",
                "RELEASED",
                0,
                True,
            ),
            (
                "http_500_partial_billed",
                _make_resp(
                    500,
                    headers={"x-quota-used": "200", "x-quota-scope": "per_request"},
                    json_data={"error": "stream_aborted", "generation_started": True, "usage": {"prompt_tokens": 50, "completion_tokens": 10}},
                    text='{"error":"stream_aborted"}',
                ),
                "failed",
                "COMMITTED",
                400,
                True,
            ),
            (
                "http_307_redirect_blocked",
                _make_resp(307, headers={"Location": "https://api.floodgate.dev/v1/other"}, text="Temporary Redirect"),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "timeout_read_timeout",
                requests.exceptions.ReadTimeout("Simulated socket read timeout"),
                "failed_unresolved",
                "UNRESOLVED_LIABILITY",
                None,
                False,
            ),
            (
                "http_200_success_confirmed",
                _make_success_resp(0.000205, '{"status":"ok"}', confirmed=True),
                "completed",
                "COMMITTED",
                205,
                True,
            ),
        ]

        for idx, (label, outcome_obj, exp_status, exp_res_status, exp_billed_micro, exp_is_actual) in enumerate(fixtures, start=1):
            with self.subTest(fixture=label):
                sub_db = BenchmarkDB(str(Path(self.tmp_dir) / f"fix_{idx}_{label}.db"))
                sess = MagicMock()
                if isinstance(outcome_obj, Exception):
                    sess.post.side_effect = outcome_obj
                else:
                    # Supply two items so any attempted retry would consume a second response and fail call_count == 1
                    sess.post.side_effect = [outcome_obj, outcome_obj]

                # Verify both config.max_retries=0 AND allow_retries=False on default config
                cfg_case = self.cfg if idx % 2 == 1 else BenchmarkConfig(
                    floodgate_api_key="synthetic-key", max_retries=3, retry_backoff_base=0.01
                )
                allow_arg = None if idx % 2 == 1 else False
                client = FloodgateClient(config=cfg_case, session=sess, allow_retries=allow_arg)

                res_id = sub_db.acquire_reservation(
                    ticket_id=f"t-{idx}",
                    session_id=f"s-{idx}",
                    model_id=self.luna.candidate_id,
                    scenario_id=self.sc_a1.id,
                    repetition_index=1,
                    worst_case_micro_usd=500,
                    budget_ceiling_micro_usd=125_000,
                )

                with patch("client.floodgate.time.sleep") as mock_sleep:
                    run = client.generate_response(
                        model=self.luna,
                        scenario=self.sc_a1,
                        repetition_index=1,
                        reservation_id=res_id,
                        db=sub_db,
                        worst_case_micro_usd=500,
                    )

                self.assertEqual(sess.post.call_count, 1, f"{label}: must issue strictly 1 POST")
                self.assertEqual(mock_sleep.call_count, 0, f"{label}: must never sleep/backoff in no-retry mode")
                self.assertIs(sess.post.call_args.kwargs.get("allow_redirects"), False)
                self.assertEqual(run.metrics.retry_count, 0)
                self.assertEqual(run.status, exp_status)
                self.assertEqual(run.cost.is_actual_billed, exp_is_actual)

                with sub_db._get_connection() as conn:
                    row = conn.execute(
                        "SELECT status, actual_billed_micro_usd, dispatched_to_network FROM spending_reservations WHERE reservation_id = ?",
                        (res_id,),
                    ).fetchone()
                    self.assertEqual(row["status"], exp_res_status)
                    self.assertEqual(row["actual_billed_micro_usd"], exp_billed_micro)
                    self.assertEqual(row["dispatched_to_network"], 1)

                expected_liab = 500 if exp_res_status == "UNRESOLVED_LIABILITY" else (exp_billed_micro or 0)
                self.assertEqual(sub_db.get_effective_liability_micro_usd(), expected_liab)

    # ------------------------------------------------------------------
    # 3. Sequential CLI Smoke Invocations — Happy Path & 2-POST Hard Cap
    # ------------------------------------------------------------------

    def test_03_sequential_cli_smoke_two_canaries_and_hard_2_post_cap(self):
        """Two sequential smoke CLI calls execute 1 POST each (2 total); Call 3 & duplicate replay are blocked."""
        smoke_db = str(Path(self.tmp_dir) / "happy_smoke.db")
        post_calls = []

        def _fake_post(self_session, url, **kwargs):
            post_calls.append((url, kwargs))
            model_sent = kwargs["json"]["model"]
            if model_sent == "gpt-6-luna":
                return _make_success_resp(0.000205, '{"summary":"ok","status":"on_track","owners":["a"],"risks":[],"next_actions":["x"]}', confirmed=True)
            return _make_success_resp(0.000520, "## Root Cause\nDual-write race\n## Mitigation\nOutbox", confirmed=True)

        cfg_with_retries_set = BenchmarkConfig(
            floodgate_api_key="synthetic-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
            max_retries=3,  # --smoke MUST override this to 0
        )

        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", _fake_post):
            # Call 1: Luna canary (gpt-6-luna, scenario_a1_normal, rep 1)
            args1 = self._make_cli_args(
                smoke_db, group="A", model="gpt-6-luna", scenario="scenario_a1_normal",
                confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
            )
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args1, cfg_with_retries_set)

            self.assertEqual(len(post_calls), 1)
            self.assertIs(post_calls[0][1].get("allow_redirects"), False)
            db = BenchmarkDB(smoke_db)
            self.assertEqual(db.get_effective_liability_micro_usd(), 205)

            # Call 2: Sol canary (gpt-6.1-sol, scenario_b1_normal, rep 1)
            args2 = self._make_cli_args(
                smoke_db, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
            )
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args2, cfg_with_retries_set)

            self.assertEqual(len(post_calls), 2)
            self.assertEqual(db.get_effective_liability_micro_usd(), 725)

            with db._get_connection() as conn:
                tickets = conn.execute(
                    "SELECT group_name, budget_micro_usd, max_request_micro_usd, status FROM execution_tickets ORDER BY created_at"
                ).fetchall()
                self.assertEqual(len(tickets), 2)
                self.assertEqual(tickets[0]["budget_micro_usd"], 250_000)
                self.assertEqual(tickets[0]["max_request_micro_usd"], 125_000)
                self.assertEqual(tickets[0]["status"], "COMPLETED")
                self.assertEqual(tickets[1]["budget_micro_usd"], 250_000)
                self.assertEqual(tickets[1]["max_request_micro_usd"], 125_000)
                self.assertEqual(tickets[1]["status"], "COMPLETED")

            # Accidental Call 3 (different model) -> blocked BEFORE ticket issuance (0 additional POSTs)
            args3 = self._make_cli_args(
                smoke_db, group="A", model="deepseek-v4.1-flash", scenario="scenario_a1_normal",
                confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
            )
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as cm3:
                    cli.cmd_run(args3, cfg_with_retries_set)
            self.assertEqual(cm3.exception.code, 1)
            self.assertEqual(len(post_calls), 2)

            # Accidental duplicate replay of Call 1 -> blocked BEFORE ticket issuance (0 additional POSTs)
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as cm_dup:
                    cli.cmd_run(args1, cfg_with_retries_set)
            self.assertEqual(cm_dup.exception.code, 1)
            self.assertEqual(len(post_calls), 2)

            with db._get_connection() as conn:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM execution_tickets").fetchone()[0], 2)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM spending_reservations").fetchone()[0], 2)

    # ------------------------------------------------------------------
    # 4. Shared Cumulative Budget Ceiling Across Sequential CLI Calls
    # ------------------------------------------------------------------

    def test_04_sequential_cli_shared_cumulative_budget_and_per_request_cap(self):
        """Two sequential CLI invocations share ONE cumulative budget ceiling and enforce per-request caps."""
        # Case A: Cumulative ceiling $0.0006 (600 micro-USD) shared across Call 1 (205) and Call 2 (520)
        # Individually 205 <= 600 and 520 <= 600, but cumulatively 205 + 520 = 725 > 600 -> Call 2 MUST BLOCK!
        db_cum = str(Path(self.tmp_dir) / "cum_tight.db")
        calls_cum = []

        def _fake_post_cum(self_session, url, **kwargs):
            calls_cum.append(kwargs["json"]["model"])
            return _make_success_resp(0.000205, '{"ok": true}', confirmed=True)

        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", _fake_post_cum):
            args1 = self._make_cli_args(
                db_cum, group="A", model="gpt-6-luna", scenario="scenario_a1_normal",
                confirmed_budget=0.0006, max_request_budget=0.0006, smoke=True,
            )
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(args1, self.cfg)
            self.assertEqual(len(calls_cum), 1)

            # Call 2 passes the SAME --confirmed-budget 0.0006 -> must NOT get an independent $0.0006 allowance!
            args2 = self._make_cli_args(
                db_cum, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                confirmed_budget=0.0006, max_request_budget=0.0006, smoke=True,
            )
            buf = io.StringIO()
            with redirect_stdout(buf):
                with self.assertRaises(SystemExit) as cm:
                    cli.cmd_run(args2, self.cfg)
            self.assertEqual(cm.exception.code, 1)
            self.assertIn("exceeds confirmed budget ceiling", buf.getvalue())
            self.assertEqual(len(calls_cum), 1, "Call 2 must NOT dispatch when cumulative budget is exceeded")

            db_c = BenchmarkDB(db_cum)
            with db_c._get_connection() as conn:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM execution_tickets").fetchone()[0], 1)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM spending_reservations").fetchone()[0], 1)

        # Case B: Exact micro-USD boundary — $0.000724 blocks Call 2 (725 > 724); $0.000725 allows Call 2 (725 <= 725)
        db_bound = str(Path(self.tmp_dir) / "cum_boundary.db")
        calls_bound = []

        def _fake_post_bound(self_session, url, **kwargs):
            m = kwargs["json"]["model"]
            calls_bound.append(m)
            cost = 0.000205 if m == "gpt-6-luna" else 0.000520
            return _make_success_resp(cost, '{"ok": true}', confirmed=True)

        with patch.object(requests.Session, "post", _fake_post_bound):
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(
                    self._make_cli_args(
                        db_bound, group="A", model="gpt-6-luna", scenario="scenario_a1_normal",
                        confirmed_budget=0.000724, max_request_budget=0.000724, smoke=True,
                    ),
                    self.cfg,
                )
            self.assertEqual(len(calls_bound), 1)

            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit):
                    cli.cmd_run(
                        self._make_cli_args(
                            db_bound, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                            confirmed_budget=0.000724, max_request_budget=0.000724, smoke=True,
                        ),
                        self.cfg,
                    )
            self.assertEqual(len(calls_bound), 1)

            # With exact cumulative ceiling $0.000725 (725 micro-USD), Call 2 succeeds
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(
                    self._make_cli_args(
                        db_bound, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                        confirmed_budget=0.000725, max_request_budget=0.000725, smoke=True,
                    ),
                    self.cfg,
                )
            self.assertEqual(len(calls_bound), 2)

        # Case C: Per-request bound ($0.0004 = 400 micro-USD) blocks Sol (520) even under $0.25 cumulative ceiling
        db_req = str(Path(self.tmp_dir) / "per_req_cap.db")
        calls_req = []

        def _fake_post_req(self_session, url, **kwargs):
            calls_req.append(kwargs["json"]["model"])
            return _make_success_resp(0.000205, '{"ok": true}', confirmed=True)

        with patch.object(requests.Session, "post", _fake_post_req):
            with redirect_stdout(io.StringIO()):
                cli.cmd_run(
                    self._make_cli_args(
                        db_req, group="A", model="gpt-6-luna", scenario="scenario_a1_normal",
                        confirmed_budget=0.25, max_request_budget=0.0004, smoke=True,
                    ),
                    self.cfg,
                )
            self.assertEqual(len(calls_req), 1)

            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit):
                    cli.cmd_run(
                        self._make_cli_args(
                            db_req, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                            confirmed_budget=0.25, max_request_budget=0.0004, smoke=True,
                        ),
                        self.cfg,
                    )
            self.assertEqual(len(calls_req), 1)

            # Multi-run smoke invocation (>1 planned runs) is also blocked with 0 POSTs
            multi_args = self._make_cli_args(
                db_req, group="B", model=None, scenario="scenario_b1_normal",
                repetition=1, confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
            )
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit):
                    cli.cmd_run(multi_args, self.cfg)
            self.assertEqual(len(calls_req), 1)

    # ------------------------------------------------------------------
    # 5. Call 2 Strictly Blocked After ANY Call 1 Failure / Ambiguity / Unreconciled State
    # ------------------------------------------------------------------

    def test_05_call2_never_attempted_after_call1_failure_unresolved_or_unreconciled(self):
        """Call 2 sends 0 POSTs and issues 0 tickets if Call 1 fails, is unresolved, or lacks confirmed billing."""
        failure_scenarios = [
            (
                "call1_429_zero_billed",
                _make_resp(
                    429,
                    headers={"x-billing-status": "not_charged"},
                    json_data={"error": "rate_limit", "generation_started": False, "usage": {"prompt_tokens": 0, "completion_tokens": 0}},
                    text='{"error":"rate_limit"}',
                ),
            ),
            (
                "call1_429_partial_billed",
                _make_resp(
                    429,
                    json_data={
                        "error": "rate_limit_mid_stream",
                        "partial_generation": True,
                        "request_cost_usd": 0.00012,
                        "usage": {"prompt_tokens": 80, "completion_tokens": 15},
                    },
                    text='{"error":"rate_limit_mid_stream"}',
                ),
            ),
            (
                "call1_429_ambiguous_unresolved",
                _make_resp(429, json_data={"error": "rate_limited"}, text='{"error":"rate_limited"}'),
            ),
            (
                "call1_500_unresolved",
                _make_resp(500, text="Internal Server Error"),
            ),
            (
                "call1_timeout_unresolved",
                requests.exceptions.ReadTimeout("Timeout during Call 1"),
            ),
            (
                "call1_200_unconfirmed_billing_unreconciled",
                _make_success_resp(0.000205, '{"summary":"ok"}', confirmed=False),
            ),
        ]

        cli = private_benchmark("cli")
        for idx, (label, call1_outcome) in enumerate(failure_scenarios, start=1):
            with self.subTest(scenario=label):
                case_db = str(Path(self.tmp_dir) / f"stop_{idx}_{label}.db")
                call1_posts = []
                call2_posts = []

                def _post_call1(self_session, url, **kwargs):
                    call1_posts.append(kwargs["json"]["model"])
                    if isinstance(call1_outcome, Exception):
                        raise call1_outcome
                    return call1_outcome

                def _post_call2(self_session, url, **kwargs):
                    call2_posts.append(kwargs["json"]["model"])
                    return _make_success_resp(0.000520, "SHOULD NEVER BE SENT", confirmed=True)

                # Execute Call 1 (must make strictly 1 POST, 0 retries, and exit non-zero in smoke mode)
                args1 = self._make_cli_args(
                    case_db, group="A", model="gpt-6-luna", scenario="scenario_a1_normal",
                    confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
                )
                with patch("client.floodgate.time.sleep") as mock_sleep, patch.object(requests.Session, "post", _post_call1):
                    with redirect_stdout(io.StringIO()):
                        with self.assertRaises(SystemExit) as cm1:
                            cli.cmd_run(args1, self.cfg)
                    self.assertEqual(mock_sleep.call_count, 0)

                self.assertEqual(cm1.exception.code, 1, f"{label}: Call 1 must exit 1 on failure/unreconciled state")
                self.assertEqual(len(call1_posts), 1, f"{label}: Call 1 must execute strictly 1 POST")

                # Attempt Call 2 against the SAME DB -> MUST BE BLOCKED before ticket claim & POST
                args2 = self._make_cli_args(
                    case_db, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
                    confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
                )
                with patch.object(requests.Session, "post", _post_call2):
                    with redirect_stdout(io.StringIO()):
                        with self.assertRaises(SystemExit) as cm2:
                            cli.cmd_run(args2, self.cfg)

                self.assertEqual(cm2.exception.code, 1, f"{label}: Call 2 must exit 1")
                self.assertEqual(len(call2_posts), 0, f"{label}: Call 2 must issue ZERO provider POSTs")

                db_check = BenchmarkDB(case_db)
                with db_check._get_connection() as conn:
                    self.assertEqual(conn.execute("SELECT COUNT(*) FROM execution_tickets").fetchone()[0], 1)
                    self.assertEqual(conn.execute("SELECT COUNT(*) FROM spending_reservations").fetchone()[0], 1)

    def test_06_call2_blocked_on_orphaned_pending_reservation_or_active_ticket(self):
        """Call 2 is blocked (0 POSTs) when DB has a dead-PID orphaned reservation or ACTIVE ticket."""
        # Subcase 1: Orphaned dispatched PENDING reservation from dead PID
        db_orphan_path = str(Path(self.tmp_dir) / "orphan.db")
        db_orphan = BenchmarkDB(db_orphan_path)
        res_id = db_orphan.acquire_reservation(
            ticket_id="t-dead", session_id="s-dead", model_id="gpt-6-luna",
            scenario_id="scenario_a1_normal", repetition_index=1,
            worst_case_micro_usd=205, budget_ceiling_micro_usd=250_000,
        )
        db_orphan.mark_reservation_dispatched(res_id)
        with db_orphan._get_connection() as conn:
            conn.execute("UPDATE spending_reservations SET owner_pid = 999999 WHERE reservation_id = ?", (res_id,))

        post_spy = MagicMock()
        args2 = self._make_cli_args(
            db_orphan_path, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
            confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
        )
        cli = private_benchmark("cli")
        with patch.object(requests.Session, "post", post_spy):
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as cm:
                    cli.cmd_run(args2, self.cfg)
        self.assertEqual(cm.exception.code, 1)
        self.assertEqual(post_spy.call_count, 0)
        with db_orphan._get_connection() as conn:
            st = conn.execute("SELECT status FROM spending_reservations WHERE reservation_id = ?", (res_id,)).fetchone()["status"]
            self.assertEqual(st, "UNRESOLVED_LIABILITY")

        # Subcase 2: Unclosed ACTIVE execution ticket in DB
        db_active_path = str(Path(self.tmp_dir) / "active_ticket.db")
        db_active = BenchmarkDB(db_active_path)
        now = "2026-11-20T00:00:00"
        with db_active._get_connection() as conn:
            conn.execute(
                "INSERT INTO execution_tickets (ticket_id, session_id, mode, group_name, budget_micro_usd, scope_hash, status, created_at, updated_at) "
                "VALUES ('t-open', 's-open', 'real', 'A', 125000, 'abc', 'ACTIVE', ?, ?)",
                (now, now),
            )
        args2_b = self._make_cli_args(
            db_active_path, group="B", model="gpt-6.1-sol", scenario="scenario_b1_normal",
            confirmed_budget=0.25, max_request_budget=0.125, smoke=True,
        )
        with patch.object(requests.Session, "post", post_spy):
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as cm_b:
                    cli.cmd_run(args2_b, self.cfg)
        self.assertEqual(cm_b.exception.code, 1)
        self.assertEqual(post_spy.call_count, 0)


if __name__ == "__main__":
    unittest.main()
