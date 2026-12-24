"""Stage 3 Local-Only Implementation Adversarial & Regression Test Suite.

Covers:
- F-03: Trusted Tariff Evidence (offline intake, provenance, model IDs, rates, units, expiry, HMAC tamper detection, BLOCKED_EXTERNAL_VERIFICATION)
- F-07: Authorization and Tickets (preflight ordering, single-use ticket non-burn on preflight failure, replay protection, CLI session binding, invalid scope, group/model mismatch, concurrency, crash recovery, budget ceilings)
- F-10: Export Correctness (header-only empty real CSVs, strict mock/real separation across CSV/JSON/Markdown/API, mislabeled mock exclusion from real evidence and real spend)
- F-12: Operator Status and Review UX (accurate FAILED/STOPPED/COMPLETED states, last_error exposure, blocked/unverified catalog & cost states, pending human reviews, provisional rankings, G2 blind-review preservation)
"""

import csv
import io
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import MagicMock, patch

import atexit

os.environ["SE_AVOID_STATS"] = "true"
os.environ["SE_OFFLINE"] = "true"
os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
if not os.environ.get("BENCHMARK_DB_PATH"):
    _mod_tmp = tempfile.mkdtemp(prefix="stage3_mod_")
    atexit.register(lambda: shutil.rmtree(_mod_tmp, ignore_errors=True))
    os.environ["BENCHMARK_DB_PATH"] = str(Path(_mod_tmp) / "mod_default.db")
    os.environ.setdefault("BENCHMARK_OPERATOR_KEY_PATH", str(Path(_mod_tmp) / "operator.key"))
    os.environ.setdefault("BENCHMARK_CATALOG_EVIDENCE_PATH", str(Path(_mod_tmp) / "catalog_evidence.json"))

from starlette.testclient import TestClient

from client.floodgate import FloodgateClient
from config import BenchmarkConfig
from models import (
    CacheExperimentRecord,
    CostBreakdown,
    EvaluationResult,
    ModelCandidate,
    RunRecord,
    Scenario,
    UsageMetrics,
)
from registry import (
    APPROVED_CANDIDATES,
    SUPPORTED_RATE_UNIT,
    ModelRegistry,
    build_catalog_evidence_payload,
    compute_evidence_fingerprint,
    compute_evidence_hmac,
    ingest_offline_tariff_evidence,
    load_catalog_evidence,
    save_catalog_evidence,
    validate_catalog_evidence_payload,
)
from runner.guard import (
    BudgetExceededException,
    DuplicateDispatchException,
    IndeterminateCostCeilingError,
    SafetyBoundaryViolationError,
    UnauthorizedExecutionException,
    get_or_create_operator_secret,
    issue_execution_ticket,
    usd_to_micro_usd,
)
from storage.db import BenchmarkDB
from tests.synthetic_fixtures import private_benchmark  # benchmark tooling: private tree only


class TestStage3LocalWorkstreams(unittest.TestCase):
    """Comprehensive offline verification of Stage 3 workstreams F-03, F-07, F-10, and F-12."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="stage3_test_")
        self.db_path = str(Path(self.temp_dir) / "stage3.db")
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

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.orig_env)
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def _build_verified_tariff_candidates(self) -> dict[str, ModelCandidate]:
        """Builds ephemeral test candidates with verified catalog IDs and tariffs for isolated tests."""
        verified_map = {}
        for cid, cand in APPROVED_CANDIDATES.items():
            verified_map[cid] = ModelCandidate(
                name=cand.name,
                group=cand.group,
                candidate_id=cand.candidate_id,
                verified_model_id=f"fg-{cid}",
                is_verified=True,
                input_rate_per_m=cand.input_rate_per_m or 5.0,
                output_rate_per_m=cand.output_rate_per_m or 15.0,
                cache_read_rate_per_m=cand.cache_read_rate_per_m or 1.25,
                cache_write_rate_per_m=cand.cache_write_rate_per_m or 5.0,
                minimum_usd=0.0,
                key_availability_status="VERIFIED",
                pricing_source="floodgate_catalog_verified",
                pricing_notes="Isolated synthetic test tariff schedule",
            )
        return verified_map

    def _build_official_api_response_body(self) -> dict:
        """Constructs a synthetic official Floodgate /models JSON response with exact tariffs."""
        data_items = []
        for cid, cand in APPROVED_CANDIDATES.items():
            data_items.append({
                "id": f"fg-{cid}",
                "candidate_id": cid,
                "pricing": {
                    "unit": SUPPORTED_RATE_UNIT,
                    "precision": "exact",
                    "input_rate_per_m": cand.input_rate_per_m or 5.0,
                    "output_rate_per_m": cand.output_rate_per_m or 15.0,
                    "cache_read_rate_per_m": cand.cache_read_rate_per_m or 1.25,
                    "cache_write_rate_per_m": cand.cache_write_rate_per_m or 5.0,
                    "minimum_usd": 0.0,
                },
            })
        return {
            "object": "list",
            "rate_unit": SUPPORTED_RATE_UNIT,
            "precision": "exact",
            "data": data_items,
        }

    def _build_injected_session(self, url_map: dict):
        """Returns a synthetic HTTP session mapping URL -> MagicMock response (zero live network)."""
        session = MagicMock()
        def _fake_get(url, headers=None, timeout=15, allow_redirects=False):
            if url not in url_map:
                raise RuntimeError(f"Unexpected URL in offline test: {url}")
            item = url_map[url]
            return item.pop(0) if isinstance(item, list) else item
        session.get.side_effect = _fake_get
        return session

    # =========================================================================
    # WORKSTREAM F-03: OFFICIAL-SOURCE TARIFF EVIDENCE & LOCAL SNAPSHOTS
    # =========================================================================

    def test_f03_operator_written_pricing_files_rejected_offline(self):
        """F-03: Operator-created pricing files and forged local HMAC claims cannot verify Floodgate tariffs offline."""
        cfg = BenchmarkConfig(floodgate_base_url="https://api.floodgate.dev/v1")
        verified_candidates = self._build_verified_tariff_candidates()
        results = {cid: (True, f"fg-{cid}", "Verified") for cid in APPROVED_CANDIDATES}

        # 1. save_catalog_evidence(tariffs_verified=True) without validated official HTTPS source_metadata & raw_evidence fails closed
        forged_path = Path(self.temp_dir) / "forged_local_tariffs.json"
        with self.assertRaises(ValueError) as ctx_save:
            save_catalog_evidence(
                results=results,
                candidates=verified_candidates,
                config=cfg,
                evidence_path=forged_path,
                operator_secret=self.secret,
                key_path=self.key_path,
                tariffs_verified=True,
                ttl_seconds=3600,
                evidence_origin="floodgate_api",
                tariff_provenance="floodgate_api_models_catalog",
            )
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", str(ctx_save.exception))
        self.assertFalse(forged_path.exists())

        # 2. Operator writes a JSON tariff file claiming trusted labels & valid local HMAC -> rejected by offline intake, CLI, and service
        forged_payload = build_catalog_evidence_payload(
            results=results,
            candidates=verified_candidates,
            config=cfg,
            tariffs_verified=True,
            ttl_seconds=3600,
            evidence_origin="floodgate_api",
            tariff_provenance="floodgate_api_models_catalog",
        )
        forged_payload["signature"] = compute_evidence_hmac(forged_payload, self.secret)
        with open(forged_path, "w", encoding="utf-8") as f:
            json.dump(forged_payload, f, indent=2)

        recon, err = validate_catalog_evidence_payload(
            forged_payload, config=cfg, operator_secret=self.secret, key_path=self.key_path
        )
        self.assertIsNone(recon)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", err)

        ok_in, msg_in, recon_in = ingest_offline_tariff_evidence(
            source=forged_path,
            config=cfg,
            target_evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
        )
        self.assertFalse(ok_in)
        self.assertIsNone(recon_in)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", msg_in)
        self.assertFalse(self.evidence_path.exists())

        # Direct placement in runtime path still leaves ModelRegistry unverified
        shutil.copy2(forged_path, self.evidence_path)
        reg = ModelRegistry(evidence_path=self.evidence_path, operator_secret=self.secret, key_path=self.key_path)
        for m in reg.list_all():
            self.assertFalse(m.is_verified)
            self.assertNotEqual(m.pricing_source, "floodgate_catalog_verified")

        BenchmarkService = private_benchmark("backend.service").BenchmarkService
        cli = private_benchmark("cli")
        svc = BenchmarkService(db_path=self.db_path)
        svc_ver = svc.verify_models(evidence_path=str(forged_path))
        self.assertEqual(svc_ver["status"], "blocked")
        self.assertEqual(svc_ver["tariffs_verified_count"], 0)

        args_cli = cli.argparse.Namespace(evidence_file=str(forged_path), operator_key_file=str(self.key_path))
        buf = io.StringIO()
        with redirect_stdout(buf):
            with self.assertRaises(SystemExit) as cm:
                cli.cmd_verify_models(args_cli, cfg)
        self.assertEqual(cm.exception.code, 1)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", buf.getvalue())

    def test_f03_official_https_verification_and_snapshot_integrity(self):
        """F-03: Validates official HTTPS retrieval, raw evidence preservation, local HMAC tamper detection, and adversarial rejections."""
        cfg = BenchmarkConfig(
            floodgate_api_key="ephemeral-synthetic-test-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
        )
        api_json = self._build_official_api_response_body()
        resp = MagicMock()
        resp.status_code = 200
        resp.url = "https://api.floodgate.dev/v1/models"
        resp.history = []
        resp.headers = {"Content-Type": "application/json"}
        resp.text = json.dumps(api_json)
        resp.json.return_value = api_json

        session = self._build_injected_session({"https://api.floodgate.dev/v1/models": resp})
        reg = ModelRegistry(load_evidence=False)
        outcome = reg.verify_from_official_sources(
            config=cfg,
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
            session=session,
        )
        self.assertEqual(outcome["status"], "success")
        self.assertEqual(outcome["verified_count"], 10)
        self.assertEqual(outcome["tariffs_verified_count"], 10)
        self.assertEqual(outcome["rate_precision"], "exact")
        self.assertTrue(self.evidence_path.exists())

        # Reload into fresh ModelRegistry from tamper-evident local snapshot
        reloaded = ModelRegistry(
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
        )
        for cid, m in [(c, reloaded.get(c)) for c in APPROVED_CANDIDATES]:
            self.assertTrue(m.is_verified)
            self.assertEqual(m.verified_model_id, f"fg-{cid}")
            self.assertEqual(m.pricing_source, "floodgate_catalog_verified")

        with open(self.evidence_path, "r", encoding="utf-8") as f:
            base_payload = json.load(f)

        # Raw evidence & source metadata preserved
        self.assertIn("raw_evidence", base_payload)
        self.assertIn("raw_evidence_sha256", base_payload)
        self.assertEqual(base_payload["source_metadata"]["source_type"], "floodgate_api")
        self.assertEqual(base_payload["source_metadata"]["rate_precision"], "exact")

        # 1. Tampering with rate without updating HMAC is caught
        tampered_rate = json.loads(json.dumps(base_payload))
        tampered_rate["models"]["gpt-6-luna"]["input_rate_per_m"] = 0.01
        recon_t, err_t = validate_catalog_evidence_payload(
            tampered_rate, config=cfg, operator_secret=self.secret
        )
        self.assertIsNone(recon_t)
        self.assertIn("hmac signature verification failed", err_t.lower())

        # 2. Tampering with snapshot rates even with recomputed local HMAC mismatches preserved raw_evidence
        tampered_with_hmac = json.loads(json.dumps(base_payload))
        tampered_with_hmac["models"]["gpt-6-luna"]["input_rate_per_m"] = 0.01
        tampered_with_hmac["signature"] = compute_evidence_hmac(tampered_with_hmac, self.secret)
        recon_m, err_m = validate_catalog_evidence_payload(
            tampered_with_hmac, config=cfg, operator_secret=self.secret
        )
        self.assertIsNone(recon_m)
        self.assertIn("rate mismatch", err_m.lower())

        # 3. Wrong operator secret fails HMAC check
        recon_w, err_w = validate_catalog_evidence_payload(
            base_payload, config=cfg, operator_secret="wrong-operator-secret"
        )
        self.assertIsNone(recon_w)
        self.assertIn("hmac signature verification failed", err_w.lower())

        # 4. Submitting even this snapshot file via ingest_offline_tariff_evidence rejects operator-supplied file verification
        ok_off, err_off, _ = ingest_offline_tariff_evidence(
            base_payload, config=cfg, operator_secret=self.secret
        )
        self.assertFalse(ok_off)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", err_off)

        # 5. Reject operator_created / synthetic / self_declared flags in snapshot
        for flag in ("operator_created", "synthetic", "self_declared"):
            bad = json.loads(json.dumps(base_payload))
            bad[flag] = True
            bad["signature"] = compute_evidence_hmac(bad, self.secret)
            r_bad, e_bad = validate_catalog_evidence_payload(bad, config=cfg, operator_secret=self.secret)
            self.assertIsNone(r_bad, f"Must reject {flag}=True")
            self.assertIn("untrusted", e_bad.lower())

        # 6. Reject invalid rate_unit, negative/zero rates, or placeholder verified_model_id
        for mutator, expected_sub in (
            (lambda d: d.__setitem__("rate_unit", "USD_PER_1K_TOKENS"), "rate unit"),
            (lambda d: d["models"]["gpt-6-luna"].__setitem__("input_rate_per_m", -1.0), "input_rate_per_m"),
            (lambda d: d["models"]["gpt-6-luna"].__setitem__("verified_model_id", "<unresolved>"), "verified_model_id"),
            (lambda d: d.pop("verified_at_timestamp", None), "verified_at_timestamp"),
            (lambda d: d.pop("ttl_seconds", None), "ttl_seconds"),
        ):
            bad = json.loads(json.dumps(base_payload))
            mutator(bad)
            bad["signature"] = compute_evidence_hmac(bad, self.secret)
            r_bad, e_bad = validate_catalog_evidence_payload(bad, config=cfg, operator_secret=self.secret)
            self.assertIsNone(r_bad)
            self.assertIn(expected_sub, e_bad.lower())

    def test_f03_missing_credentials_and_offline_mode_leave_verification_blocked(self):
        """F-03: Without Floodgate API key or in SE_OFFLINE mode, catalog & tariff verification stay blocked."""
        if self.evidence_path.exists():
            self.evidence_path.unlink()

        reg = ModelRegistry(load_evidence=False)
        cfg_no_key = BenchmarkConfig(floodgate_api_key=None)
        res_no_key = reg.verify_against_floodgate_catalog(cfg_no_key)
        for cid, (is_ver, vid, msg) in res_no_key.items():
            self.assertFalse(is_ver)
            self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", msg)
            self.assertIn("FLOODGATE_API_KEY", msg)

        # Even if a synthetic key is passed, SE_OFFLINE=true without an injected mock session blocks live network calls
        cfg_with_key = BenchmarkConfig(floodgate_api_key="ephemeral-synthetic-test-key")
        with patch("registry.requests.get") as mock_get:
            res_offline = reg.verify_against_floodgate_catalog(cfg_with_key)
            self.assertEqual(mock_get.call_count, 0, "Zero network calls permitted when SE_OFFLINE=true")
            for cid, (is_ver, vid, msg) in res_offline.items():
                self.assertFalse(is_ver)
                self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", msg)

    # =========================================================================
    # WORKSTREAM F-07: AUTHORIZATION AND TICKETS
    # =========================================================================

    def test_f07_preflight_ordering_does_not_burn_ticket_on_blocked_start(self):
        """F-07: Preflight failures (missing API key, unverified models/tariffs, budget exceeded) must NOT consume the ticket."""
        app = private_benchmark("backend.app").app
        reset_service = private_benchmark("backend.app").reset_service
        svc = reset_service(db_path=self.db_path)
        client = TestClient(app)

        # Issue a single-use ticket for Group A ($1.00 budget)
        auth_resp = client.post(
            "/api/benchmark/authorize",
            json={"operator_key": self.secret, "mode": "real", "group": "A", "budget_usd": 1.0},
        )
        self.assertEqual(auth_resp.status_code, 200)
        ticket = auth_resp.json()["ticket"]
        ticket_id = ticket.split(":")[0]

        # 1. Start fails because FLOODGATE_API_KEY is not set -> ticket must NOT be claimed in execution_tickets
        resp_no_key = client.post(
            "/api/benchmark/start",
            json={"mode": "real", "group": "A", "budget_usd": 1.0, "confirm_paid": True, "ticket": ticket},
        )
        self.assertEqual(resp_no_key.status_code, 400)
        self.assertIn("FLOODGATE_API_KEY", resp_no_key.json()["detail"])
        self.assertIsNone(svc.db.get_ticket(ticket_id), "Ticket must not be burned when FLOODGATE_API_KEY is missing")

        # 2. Configure synthetic key in-memory, but models are still unverified -> ticket must still NOT be burned
        svc.config.floodgate_api_key = "ephemeral-synthetic-test-key"
        resp_unver = client.post(
            "/api/benchmark/start",
            json={"mode": "real", "group": "A", "budget_usd": 1.0, "confirm_paid": True, "ticket": ticket},
        )
        self.assertEqual(resp_unver.status_code, 400)
        self.assertIn("not been verified", resp_unver.json()["detail"].lower())
        self.assertIsNone(svc.db.get_ticket(ticket_id), "Ticket must not be burned when models are unverified")

        # 3. Verify catalog IDs only (tariffs_verified=False) -> blocked by unverified tariffs, ticket still NOT burned
        id_only_results = {cid: (True, f"fg-{cid}", "Verified") for cid in APPROVED_CANDIDATES}
        save_catalog_evidence(
            results=id_only_results,
            candidates=dict(APPROVED_CANDIDATES),
            config=svc.config,
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
            tariffs_verified=False,
        )
        svc.registry = ModelRegistry(evidence_path=self.evidence_path)
        resp_no_tariff = client.post(
            "/api/benchmark/start",
            json={"mode": "real", "group": "A", "budget_usd": 1.0, "confirm_paid": True, "ticket": ticket},
        )
        self.assertEqual(resp_no_tariff.status_code, 400)
        self.assertIn("lack verified provider tariffs", resp_no_tariff.json()["detail"].lower())
        self.assertIsNone(svc.db.get_ticket(ticket_id), "Ticket must not be burned when tariffs are unverified")

    def test_f07_cli_session_binding_and_single_use_ticket_replay_protection(self):
        """F-07: CLI run and cache-test pass matching session_id and enforce single-use ticket replay protection."""
        cfg = BenchmarkConfig(
            floodgate_api_key="ephemeral-synthetic-test-key",
            floodgate_base_url="https://api.floodgate.dev/v1",
            max_budget_usd=5.0,
        )
        api_json = self._build_official_api_response_body()
        resp = MagicMock()
        resp.status_code = 200
        resp.url = "https://api.floodgate.dev/v1/models"
        resp.history = []
        resp.headers = {"Content-Type": "application/json"}
        resp.text = json.dumps(api_json)
        resp.json.return_value = api_json
        session = self._build_injected_session({"https://api.floodgate.dev/v1/models": resp})
        reg = ModelRegistry(load_evidence=False)
        outcome = reg.verify_from_official_sources(
            config=cfg,
            evidence_path=self.evidence_path,
            operator_secret=self.secret,
            key_path=self.key_path,
            session=session,
        )
        self.assertEqual(outcome["status"], "success")

        # Mock FloodgateClient.generate_response so zero network calls occur while testing real CLI workflow
        def _fake_generate_response(self_client, model, scenario, repetition_index, cache_mode=None, reservation_id=None, db=None, worst_case_micro_usd=None):
            # Verify reservation exists, is PENDING, and matches model/scenario/rep
            with db._get_connection() as conn:
                row = conn.execute(
                    "SELECT status, session_id, ticket_id FROM spending_reservations WHERE reservation_id = ?",
                    (reservation_id,),
                ).fetchone()
                self.assertIsNotNone(row)
                self.assertEqual(row["status"], "PENDING")
            db.mark_reservation_dispatched(reservation_id)
            db.settle_reservation(reservation_id, "COMMITTED", actual_billed_micro_usd=5000)
            return RunRecord(
                run_id=f"real-test-{uuid_str()}",
                group=model.group,
                model_name=model.name,
                model_id=model.verified_model_id,
                scenario_id=scenario.id,
                repetition_index=repetition_index,
                status="completed",
                is_mock=False,
                is_cache_experiment=(cache_mode is not None),
                cache_mode=cache_mode,
                response_text='{"summary": "ok", "status": "on_track", "owners": ["alice"], "risks": [], "next_actions": ["ship"]}',
                metrics=UsageMetrics(input_tokens=200, output_tokens=100, total_tokens=300, execution_latency_ms=42.0),
                cost=CostBreakdown(estimated_cost_usd=0.005, actual_billed_cost_usd=0.005, billed_quota_units=2500.0, is_actual_billed=True),
            )

        import uuid as _uuid
        def uuid_str():
            return _uuid.uuid4().hex[:8]

        cli = private_benchmark("cli")
        args_run = cli.argparse.Namespace(
            db=self.db_path,
            real=True,
            confirmed_budget=5.0,
            operator_key_file=str(self.key_path),
            group="A",
            model="deepseek-v4.1-flash",
            scenario="scenario_a1_normal",
            repetition=1,
            randomize=False,
            seed=42,
        )
        with patch.object(FloodgateClient, "generate_response", _fake_generate_response):
            buf = io.StringIO()
            with redirect_stdout(buf):
                cli.cmd_run(args_run, cfg)

        # Verify the ticket was claimed and completed in execution_tickets, and the run succeeded
        with self.db._get_connection() as conn:
            tickets = conn.execute("SELECT ticket_id, session_id, status FROM execution_tickets").fetchall()
            self.assertEqual(len(tickets), 1)
            self.assertEqual(tickets[0]["status"], "COMPLETED")
            self.assertTrue(tickets[0]["session_id"].startswith("cli-run-A-"))

            # Attempting to replay the completed ticket must raise UnauthorizedExecutionException
            t_id = tickets[0]["ticket_id"]
            fake_replay = f"{t_id}:real:A:5000000:deadbeef:{int(time.time()) + 600}:sig"
            with self.assertRaises(UnauthorizedExecutionException):
                self.db.claim_execution_ticket(fake_replay, session_id="replay-session")

        # Also test cmd_cache_test session binding
        args_cache = cli.argparse.Namespace(
            db=self.db_path,
            real=True,
            confirmed_budget=5.0,
            operator_key_file=str(self.key_path),
            model="deepseek-v4.1-flash",
            scenario="scenario_a1_normal",
        )
        with patch.object(FloodgateClient, "generate_response", _fake_generate_response):
            buf = io.StringIO()
            with redirect_stdout(buf):
                cli.cmd_cache_test(args_cache, cfg)

        with self.db._get_connection() as conn:
            tickets = conn.execute("SELECT ticket_id, session_id, status FROM execution_tickets").fetchall()
            self.assertEqual(len(tickets), 2)
            self.assertTrue(all(t["status"] == "COMPLETED" for t in tickets))

    def test_f07_ticket_concurrency_group_binding_and_session_enforcement(self):
        """F-07: Verifies concurrent single-use ticket claim serialization, group binding, and session binding."""
        ticket = issue_execution_ticket(
            operator_secret=self.secret,
            mode="real",
            group="A",
            budget_micro_usd=500_000,
            models=["DeepSeek V4.1 Flash"],
            scenarios=["scenario_a1_normal"],
            repetitions=3,
            custom_key_path=self.key_path,
        )

        # 1. 8 threads race to claim the same single-use ticket -> exactly 1 succeeds, 7 fail
        claim_results = []
        lock = threading.Lock()

        def _claim_worker(idx: int):
            try:
                self.db.claim_execution_ticket(ticket, session_id=f"concurrent-sess-{idx}")
                with lock:
                    claim_results.append(("ok", f"concurrent-sess-{idx}"))
            except UnauthorizedExecutionException as e:
                with lock:
                    claim_results.append(("rejected", str(e)))

        threads = [threading.Thread(target=_claim_worker, args=(i,)) for i in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        successes = [r for r in claim_results if r[0] == "ok"]
        rejections = [r for r in claim_results if r[0] == "rejected"]
        self.assertEqual(len(successes), 1, "Strictly one thread may claim a single-use ticket")
        self.assertEqual(len(rejections), 7)
        winning_session = successes[0][1]

        # 2. Reservation with wrong session_id is rejected
        with self.assertRaises(UnauthorizedExecutionException) as ctx_sess:
            self.db.acquire_reservation(
                ticket_id=ticket,
                session_id="wrong-session-id",
                model_id="deepseek-v4.1-flash",
                scenario_id="scenario_a1_normal",
                repetition_index=1,
                worst_case_micro_usd=50_000,
                budget_ceiling_micro_usd=500_000,
            )
        self.assertIn("session_id", str(ctx_sess.exception).lower())

        # 3. Reservation for a Group B model/scenario using a Group A ticket is rejected
        with self.assertRaises(UnauthorizedExecutionException) as ctx_grp:
            self.db.acquire_reservation(
                ticket_id=ticket,
                session_id=winning_session,
                model_id="claude-opus-5.5",
                scenario_id="scenario_b1_normal",
                repetition_index=1,
                worst_case_micro_usd=50_000,
                budget_ceiling_micro_usd=500_000,
            )
        self.assertIn("group", str(ctx_grp.exception).lower())

        # 4. Reservation matching ticket session, group, and budget succeeds
        res_id = self.db.acquire_reservation(
            ticket_id=ticket,
            session_id=winning_session,
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            worst_case_micro_usd=50_000,
            budget_ceiling_micro_usd=500_000,
        )
        self.assertIsNotNone(res_id)

    # =========================================================================
    # WORKSTREAM F-10: EXPORT CORRECTNESS & MOCK/REAL SEPARATION
    # =========================================================================

    def test_f10_empty_real_export_and_mislabeled_mock_isolation(self):
        """F-10: Empty real exports produce valid header-only CSVs, and mislabeled historical mock cache rows are excluded from real outputs."""
        # 1. Insert normal mock runs (is_mock=1)
        mock_run = RunRecord(
            run_id="mock-normal-1",
            group="A",
            model_name="DeepSeek V4.1 Flash",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            is_mock=True,
            response_text='{"status": "mock"}',
            metrics=UsageMetrics(input_tokens=100, output_tokens=50, total_tokens=150, execution_latency_ms=25.0),
            cost=CostBreakdown(estimated_cost_usd=0.002, actual_billed_cost_usd=0.002, is_actual_billed=False),
        )
        self.db.save_run(mock_run)

        mock_warm_run = RunRecord(
            run_id="mock-warm-1",
            group="A",
            model_name="DeepSeek V4.1 Flash",
            model_id="deepseek-v4.1-flash",
            scenario_id="scenario_a1_normal",
            repetition_index=2,
            status="completed",
            is_mock=True,
            is_cache_experiment=True,
            cache_mode="warm",
            response_text='{"status": "mock"}',
            metrics=UsageMetrics(input_tokens=100, output_tokens=50, total_tokens=150, execution_latency_ms=10.0),
            cost=CostBreakdown(estimated_cost_usd=0.001, actual_billed_cost_usd=0.001, is_actual_billed=False),
        )
        self.db.save_run(mock_warm_run)

        # 2. Insert historical mislabeled cache_experiments row (ce.is_mock=0, backed by mock runs is_mock=1)
        # AND an orphaned cache_experiments row (ce.is_mock=0, missing backing runs in `runs`).
        with self.db._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO cache_experiments (
                    experiment_id, model_name, scenario_id, cold_run_id, warm_run_id,
                    cold_latency_ms, warm_latency_ms, latency_savings_pct,
                    cold_cache_read_tokens, warm_cache_read_tokens,
                    cold_billed_cost_usd, warm_billed_cost_usd, cost_savings_pct,
                    caching_supported, notes, is_mock, created_at
                ) VALUES (
                    'hist-mislabeled-cache-1', 'DeepSeek V4.1 Flash', 'scenario_a1_normal', 'mock-normal-1', 'mock-warm-1',
                    25.0, 10.0, 60.0, 0, 80, 0.002, 0.001, 50.0, 1, 'Historical cache row', 0, '2026-11-04T00:00:00'
                )
                """
            )
            conn.execute(
                """
                INSERT INTO cache_experiments (
                    experiment_id, model_name, scenario_id, cold_run_id, warm_run_id,
                    cold_latency_ms, warm_latency_ms, latency_savings_pct,
                    cold_cache_read_tokens, warm_cache_read_tokens,
                    cold_billed_cost_usd, warm_billed_cost_usd, cost_savings_pct,
                    caching_supported, notes, is_mock, created_at
                ) VALUES (
                    'orphan-cache-1', 'DeepSeek V4.1 Flash', 'scenario_a1_normal', 'missing-cold-id', 'missing-warm-id',
                    100.0, 50.0, 50.0, 0, 100, 0.01, 0.005, 50.0, 1, 'Orphaned cache row', 0, '2026-11-04T00:00:00'
                )
                """
            )
            conn.commit()

        # Verify real spend is $0.00 and real queries exclude all mock runs & mislabeled/orphaned cache rows
        self.assertEqual(self.db.get_real_spent_usd(), 0.0)
        self.assertAlmostEqual(self.db.get_mock_simulated_spent_usd(), 0.003, places=6)
        self.assertEqual(len(self.db.get_all_run_data(is_mock=False)), 0)
        self.assertEqual(len(self.db.get_all_run_data(is_mock=True)), 2)
        self.assertEqual(len(self.db.get_cache_experiments(is_mock=False)), 0)
        self.assertEqual(len(self.db.get_cache_experiments(is_mock=True)), 2)

        # Verify empty real CSV export produces valid header-only CSVs (no error!)
        BenchmarkReportGenerator = private_benchmark("reports.generator").BenchmarkReportGenerator
        ResultsExporter = private_benchmark("storage.exporter").ResultsExporter
        exporter = ResultsExporter(self.db)
        real_csv_dir = Path(self.temp_dir) / "csv_real"
        csv_paths = exporter.export_csv(str(real_csv_dir), is_mock=False)
        for key, path in csv_paths.items():
            self.assertTrue(path.exists(), f"Missing {key} CSV")
            with open(path, "r", encoding="utf-8", newline="") as f:
                rows = list(csv.reader(f))
            self.assertEqual(len(rows), 1, f"{key} must have exactly 1 header row and 0 data rows")
            self.assertIn("data_source", rows[0])

        # Verify mock CSV export contains the 2 mock rows with data_source='mock'
        mock_csv_dir = Path(self.temp_dir) / "csv_mock"
        mock_csv_paths = exporter.export_csv(str(mock_csv_dir), is_mock=True)
        with open(mock_csv_paths["all_runs"], "r", encoding="utf-8", newline="") as f:
            mock_rows = list(csv.DictReader(f))
        self.assertEqual(len(mock_rows), 2)
        self.assertTrue(all(r["data_source"] == "mock" for r in mock_rows))

        # Verify JSON and Markdown report separation
        real_json_path = exporter.export_json(str(Path(self.temp_dir) / "real.json"), is_mock=False)
        with open(real_json_path, "r", encoding="utf-8") as f:
            real_json = json.load(f)
        self.assertEqual(real_json["data_source"], "real")
        self.assertEqual(real_json["total_runs"], 0)
        self.assertEqual(len(real_json["cache_experiments"]), 0)

        reporter = BenchmarkReportGenerator(self.db)
        real_md = reporter.generate_report(output_path=str(Path(self.temp_dir) / "real_report.md"), is_mock=False)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", real_md)
        self.assertIn("No verified benchmark results yet.", real_md)

    def test_f10_real_billed_run_with_mock_like_response_text_preserves_real_billing_and_budget(self):
        """Pre-Key Check 2 (F-10): A real billed run containing '[mock simulation]' text stays classified as real and counts toward actual billing and hard budget."""
        real_billed_run = RunRecord(
            run_id="real-billed-with-mock-text-1",
            group="A",
            model_name="GPT-6 Luna",
            model_id="gpt-6-luna",
            scenario_id="scenario_a1_normal",
            repetition_index=1,
            status="completed",
            is_mock=False,
            is_cache_experiment=False,
            response_text=(
                '{"summary": "Real production evaluation comparing against [mock simulation] '
                'and simulated offline response baselines."}'
            ),
            metrics=UsageMetrics(input_tokens=400, output_tokens=200, total_tokens=600, execution_latency_ms=110.0),
            cost=CostBreakdown(
                estimated_cost_usd=0.1234,
                actual_billed_cost_usd=0.1234,
                billed_quota_units=61700.0,
                is_actual_billed=True,
            ),
        )
        self.db.save_run(real_billed_run)

        # Also seed a second real billed run whose run_id looks historical/ambiguous and error_message mentions "[mock simulation]"
        real_failed_billed = RunRecord(
            run_id="mock-looking-id-real-charge",
            group="A",
            model_name="GPT-6 Luna",
            model_id="gpt-6-luna",
            scenario_id="scenario_a2_complex",
            repetition_index=1,
            status="failed",
            is_mock=False,
            is_cache_experiment=False,
            response_text="[MOCK SIMULATION] partial echoed prompt",
            error_message="Simulated HTTP 500: upstream echoed debug string",
            metrics=UsageMetrics(input_tokens=100, output_tokens=0, total_tokens=100, execution_latency_ms=55.0),
            cost=CostBreakdown(
                estimated_cost_usd=0.02,
                actual_billed_cost_usd=0.02,
                billed_quota_units=10000.0,
                is_actual_billed=True,
            ),
        )
        self.db.save_run(real_failed_billed)

        # 1. Both runs MUST stay classified as real (is_mock=0, data_source='real') and NEVER leak to mock
        real_rows = self.db.get_all_run_data(is_mock=False)
        mock_rows = self.db.get_all_run_data(is_mock=True)
        self.assertEqual(len(real_rows), 2)
        self.assertEqual(len(mock_rows), 0)
        self.assertTrue(all(r["data_source"] == "real" and r["is_mock"] == 0 for r in real_rows))

        # 2. Confirmed real spending and effective liability MUST retain full $0.1434 (143,400 micro-USD)
        self.assertEqual(self.db.get_effective_liability_micro_usd(), 143_400)
        self.assertAlmostEqual(self.db.get_real_spent_usd(), 0.1434, places=6)
        self.assertEqual(self.db.get_mock_simulated_spent_usd(), 0.0)

        fin = self.db.get_financial_summary(is_mock=False, include_cache_experiments=False)
        self.assertAlmostEqual(fin["confirmed_billed_cost_usd"], 0.1434, places=6)
        self.assertEqual(fin["confirmed_billed_runs"], 2)
        self.assertEqual(fin["cost_verification_status"], "VERIFIED")

        # 3. Hard-budget reservation ceiling MUST see the $0.1434 confirmed liability ($0.1434 + $0.02 > $0.15 -> blocked)
        with self.assertRaises(BudgetExceededException):
            self.db.acquire_reservation(
                ticket_id="t-budget-check",
                session_id="s-budget-check",
                model_id="gpt-6-luna",
                scenario_id="scenario_a3_contradictory",
                repetition_index=1,
                worst_case_micro_usd=20_000,
                budget_ceiling_micro_usd=150_000,
            )

        # 4. Real CSV and JSON exports preserve the real billed runs and confirmed spend
        ResultsExporter = private_benchmark("storage.exporter").ResultsExporter
        exporter = ResultsExporter(self.db)
        real_csv_paths = exporter.export_csv(str(Path(self.temp_dir) / "real_csv"), is_mock=False)
        with open(real_csv_paths["all_runs"], "r", encoding="utf-8", newline="") as f:
            exported_real = list(csv.DictReader(f))
        self.assertEqual(len(exported_real), 2)
        self.assertTrue(all(r["data_source"] == "real" for r in exported_real))

        mock_csv_paths = exporter.export_csv(str(Path(self.temp_dir) / "mock_csv"), is_mock=True)
        with open(mock_csv_paths["all_runs"], "r", encoding="utf-8", newline="") as f:
            exported_mock = list(csv.reader(f))
        self.assertEqual(len(exported_mock), 1, "Mock CSV must contain header only")

        real_json_path = exporter.export_json(str(Path(self.temp_dir) / "real_billed.json"), is_mock=False)
        with open(real_json_path, "r", encoding="utf-8") as f:
            rj = json.load(f)
        self.assertEqual(rj["total_runs"], 2)
        self.assertAlmostEqual(rj["metadata"]["total_spent_usd"], 0.1434, places=6)
        self.assertAlmostEqual(rj["metadata"]["confirmed_billed_cost_usd"], 0.1434, places=6)

    # =========================================================================
    # WORKSTREAM F-12: OPERATOR STATUS AND REVIEW UX
    # =========================================================================

    def test_f12_worker_failed_and_stopped_states_and_truthful_verification_ux(self):
        """F-12: Verifies worker FAILED/STOPPED states are never overwritten to COMPLETED/IDLE and status exposes accurate fields."""
        BenchmarkService = private_benchmark("backend.service").BenchmarkService
        MockFloodgateClient = private_benchmark("client.mock_client").MockFloodgateClient
        PlannedRun = private_benchmark("runner.planner").PlannedRun
        svc = BenchmarkService(db_path=self.db_path)

        # 1. verify_models() without FLOODGATE_API_KEY returns status='blocked' and BLOCKED_EXTERNAL_VERIFICATION
        ver_res = svc.verify_models()
        self.assertEqual(ver_res["status"], "blocked")
        self.assertEqual(ver_res["verified_count"], 0)
        self.assertEqual(ver_res["tariffs_verified_count"], 0)
        self.assertIn("BLOCKED_EXTERNAL_VERIFICATION", ver_res["message"])

        # 2. Worker where all runs fail transitions to state='failed' (not 'completed' or 'idle') and records last_error
        planned = [PlannedRun(1, "A", "DeepSeek V4.1 Flash", "deepseek-v4.1-flash", "scenario_a1_normal", 1)]
        svc.mode = "mock"
        svc.state = "running"
        svc.total_planned = 1
        with patch.object(
            MockFloodgateClient,
            "generate_response",
            return_value=RunRecord(
                run_id="mock-fail-1",
                group="A",
                model_name="DeepSeek V4.1 Flash",
                model_id="deepseek-v4.1-flash",
                scenario_id="scenario_a1_normal",
                repetition_index=1,
                status="failed",
                is_mock=True,
                error_message="Simulated transport failure",
            ),
        ):
            svc._run_worker(planned)

        st_failed = svc.get_status()
        self.assertEqual(st_failed["state"], "failed")
        self.assertEqual(st_failed["failed_count"], 1)
        self.assertEqual(st_failed["completed_count"], 0)
        self.assertIn("Simulated transport failure", st_failed["last_error"])

        # 3. Worker hitting budget ceiling transitions to state='stopped' (never overwritten to 'completed')
        svc.state = "running"
        svc.budget_usd = 0.000001
        svc.completed_count = 0
        svc.failed_count = 0
        svc._run_worker(planned)
        st_stopped = svc.get_status()
        self.assertEqual(st_stopped["state"], "stopped")
        self.assertIn("Budget ceiling reached", st_stopped["last_error"])

    def test_f12_pending_human_review_and_provisional_ranking_exposed_truthfully(self):
        """F-12: Verifies pending human reviews, G2 blind-review validation, and provisional rankings are exposed truthfully."""
        # Insert 3 completed real runs for Group B candidate Claude Opus 5.5 where human review is still pending
        for idx, sc_id in enumerate(("scenario_b1_normal", "scenario_b2_complex", "scenario_b3_contradictory"), start=1):
            r = RunRecord(
                run_id=f"real-b-{idx}",
                group="B",
                model_name="Claude Opus 5.5",
                model_id="claude-opus-5.5",
                scenario_id=sc_id,
                repetition_index=1,
                status="completed",
                is_mock=False,
                response_text="Detailed architectural analysis with >200 words...",
                metrics=UsageMetrics(input_tokens=500, output_tokens=500, total_tokens=1000, execution_latency_ms=120.0),
                cost=CostBreakdown(estimated_cost_usd=0.045, actual_billed_cost_usd=0.045, billed_quota_units=22500.0, is_actual_billed=True),
            )
            self.db.save_run(r)
            ev = EvaluationResult(
                run_id=r.run_id,
                model_name=r.model_name,
                group="B",
                scenario_id=sc_id,
                repetition_index=1,
                objective_passed=True,
                objective_score=95.0,
                rubric_score=90.0,
                composite_score=92.5,
                is_disqualified=False,
                requires_human_review=True,
                human_review_reasons=[
                    "[REVIEW_STATE:pending]",
                    "Group B scenario requires blind human review.",
                ],
                criteria_scores={"reasoning_quality": 90.0},
            )
            self.db.save_evaluation(ev)

        BenchmarkService = private_benchmark("backend.service").BenchmarkService
        svc = BenchmarkService(db_path=self.db_path)
        status = svc.get_status()
        self.assertEqual(status["pending_human_review_count"], 3)
        self.assertEqual(status["cost_verification_status"], "VERIFIED")

        comp = svc.get_comparison(data_source="real")
        self.assertEqual(len(comp["group_b"]), 1)
        m_summary = comp["group_b"][0]
        self.assertEqual(m_summary["eligibility_status"], "PENDING_REVIEW")
        self.assertFalse(m_summary["is_eligible"])
        self.assertEqual(m_summary["pending_human_review_runs"], 3)

        winners = svc.get_winners(data_source="real")
        self.assertIsNone(winners["winner_b"]["model"], "Must not crown a finalized real winner while human review is pending")
        dec_b = winners["winner_b"]["decision"]
        self.assertTrue(dec_b["is_provisional"])
        self.assertIn("Claude Opus 5.5", dec_b["blocking_candidates"])
        self.assertEqual(dec_b["review_status"], "pending")


if __name__ == "__main__":
    unittest.main()
