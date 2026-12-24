"""Automated verification tests for Mandatory System Policy — R3: Three-Attempt Fairness Rule.

Mechanically proves all eight Rule 5 invariants plus Rule 4 equal-opportunity round-robin
scheduling and complete sanitized SSE wire evidence capture (including previously ignored
non-data lines):
  1. One transient failure cannot produce a DOWN / unavailable verdict.
  2. Two transient failures cannot produce a DOWN / unavailable verdict.
  3. Three documented fresh transient failures can produce temporary route unavailability
     (never permanent model failure / DOWN).
  4. A successful fresh diagnostic establishes current reachability (REACHABLE).
  5. Historical failures cannot satisfy fresh attempt requirements.
  6. Skipped requests do not count as dispatched attempts.
  7. Safety, authentication/authorization, unsupported endpoints, catalog unavailability,
     and financial safeguards remain strictly enforced as separate BLOCKED_* statuses.
  8. Insufficient capability evidence cannot produce a final competitive defeat; complete
     but incorrect solutions ARE evaluable and scored.
  9. Round-robin equal opportunity refuses discretionary extra opportunities while other
     eligible candidates lack required coverage and enforces bounded delays.
 10. Complete sanitized SSE evidence captures comment lines, id/retry/event/unknown
     non-data lines, and full sanitized wire transcripts with credential redaction
     across Chat Completions, Responses, Messages, and mid-stream timeouts.
"""

from __future__ import annotations

import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import requests

REPO = Path(__file__).resolve().parent.parent  # the source tree these tests belong to
sys.path.insert(0, str(REPO))

from client.floodgate import (
    FloodgateClient,
    _consume_sse_chat_completion_stream,
    _consume_sse_messages_stream,
    _consume_sse_responses_stream,
)
from config import BenchmarkConfig
from models import ModelCandidate, RunRecord, Scenario
from runner.guard import (
    build_authorization_request_scope,
    get_or_create_operator_secret,
    issue_execution_ticket,
)
from runner.r3_policy import (
    AttemptObservation,
    AttemptOutcome,
    AvailabilityStatus,
    CapabilityVerdict,
    R3PolicyViolationError,
    R3RoundRobinScheduler,
    assert_can_resume_blocked_candidate,
    assert_valid_availability_transition,
    assert_valid_capability_judgment,
    classify_provider_attempt_outcome,
    evaluate_availability_state,
    evaluate_capability_state,
)
from storage.db import BenchmarkDB
from tests.synthetic_fixtures import private_benchmark  # benchmark tooling: private tree only


class _MockStreamingResponse:
    def __init__(self, status_code=200, headers=None, chunks=None, raise_after_chunks=None):
        self.status_code = status_code
        self.headers = headers or {"content-type": "text/event-stream"}
        self._chunks = chunks or []
        self._raise_after_chunks = raise_after_chunks
        self.closed = False
        self.text = ""

    def iter_content(self, chunk_size=4096):
        for c in self._chunks:
            yield c
        if self._raise_after_chunks is not None:
            raise self._raise_after_chunks

    def close(self):
        self.closed = True


def _obs(
    candidate_id: str,
    attempt_id: str,
    outcome: AttemptOutcome,
    *,
    campaign_id: str = "sol_diag_2026_11_26",
    dispatched: bool = True,
    is_fresh: bool = True,
    round_index: int = 1,
    monotonic_ts: float = 100.0,
    http_status: int | None = 200,
    is_solution_correct: bool | None = None,
    score: float | None = None,
    error_message: str | None = None,
    recovery_evidence_verified: bool = False,
) -> AttemptObservation:
    return AttemptObservation(
        candidate_id=candidate_id,
        attempt_id=attempt_id,
        campaign_id=campaign_id,
        outcome=outcome,
        dispatched=dispatched,
        is_fresh=is_fresh,
        round_index=round_index,
        timestamp_utc="2026-11-26T23:00:00Z",
        monotonic_ts=monotonic_ts,
        http_status=http_status,
        error_message=error_message,
        is_solution_correct=is_solution_correct,
        score=score,
        recovery_evidence_verified=recovery_evidence_verified,
        evidence={"recorded": True},
    )


class TestR3PolicyInvariants(unittest.TestCase):
    def test_01_one_transient_failure_cannot_produce_down_or_unavailable(self):
        observations = [
            _obs(
                "gemini-4-argon",
                "a1",
                AttemptOutcome.TRANSIENT_FAILURE,
                round_index=1,
                error_message="Incomplete SSE stream",
            )
        ]
        avail = evaluate_availability_state(
            "gemini-4-argon", observations, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail.status, AvailabilityStatus.RETRY_REQUIRED)
        self.assertEqual(avail.fresh_transient_failures, 1)
        self.assertEqual(avail.remaining_attempts_for_availability, 2)
        self.assertFalse(avail.temporary_route_unavailability)
        self.assertFalse(avail.permanent_model_failure)

        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-argon", "DOWN", observations, active_campaign_id="sol_diag_2026_11_26"
            )
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-argon",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                observations,
                active_campaign_id="sol_diag_2026_11_26",
            )

        rec = RunRecord(
            run_id="r1",
            group="B",
            model_name="Gemini 4 Argon",
            model_id="gemini-4-argon",
            scenario_id="diag",
            repetition_index=1,
            status="failed_unresolved",
            error_message="HTTP 200 SSE (Incomplete stream)",
        )
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        iso = classify_campaign_run_failure_isolation(
            rec, http_status=200, settlement_status="SETTLED", fresh_transient_failures=1
        )
        self.assertEqual(iso["action"], "RETRY_AFTER_DELAY")
        self.assertEqual(iso["availability_status"], "RETRY_REQUIRED")
        self.assertFalse(iso["suspend_candidate"])
        self.assertFalse(iso["temporary_route_unavailability"])
        self.assertFalse(iso["permanent_model_failure"])

    def test_02_two_transient_failures_cannot_produce_down_or_unavailable(self):
        observations = [
            _obs("gemini-4-carbon", "a1", AttemptOutcome.TRANSIENT_FAILURE, round_index=1, monotonic_ts=100.0),
            _obs("gemini-4-carbon", "a2", AttemptOutcome.TRANSIENT_FAILURE, round_index=2, monotonic_ts=130.0),
        ]
        avail = evaluate_availability_state(
            "gemini-4-carbon", observations, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail.status, AvailabilityStatus.RETRY_REQUIRED)
        self.assertEqual(avail.fresh_transient_failures, 2)
        self.assertEqual(avail.remaining_attempts_for_availability, 1)
        self.assertFalse(avail.temporary_route_unavailability)
        self.assertFalse(avail.permanent_model_failure)

        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-carbon", "DOWN", observations, active_campaign_id="sol_diag_2026_11_26"
            )
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-carbon",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                observations,
                active_campaign_id="sol_diag_2026_11_26",
            )

        rec = RunRecord(
            run_id="r2",
            group="B",
            model_name="Gemini 4 Carbon",
            model_id="gemini-4-carbon",
            scenario_id="diag",
            repetition_index=2,
            status="failed_unresolved",
            error_message="HTTP 503: model_unavailable",
        )
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        iso = classify_campaign_run_failure_isolation(
            rec, http_status=503, settlement_status="SETTLED", fresh_transient_failures=2
        )
        self.assertEqual(iso["action"], "RETRY_AFTER_DELAY")
        self.assertEqual(iso["availability_status"], "RETRY_REQUIRED")
        self.assertFalse(iso["suspend_candidate"])
        self.assertEqual(iso["remaining_attempts_before_unavailable"], 1)

    def test_03_three_documented_transient_failures_establish_temporary_route_unavailability_only(self):
        observations = [
            _obs("gemini-4-carbon", "a1", AttemptOutcome.TRANSIENT_FAILURE, round_index=1, monotonic_ts=100.0),
            _obs("gemini-4-carbon", "a2", AttemptOutcome.TRANSIENT_FAILURE, round_index=2, monotonic_ts=130.0),
            _obs("gemini-4-carbon", "a3", AttemptOutcome.TRANSIENT_FAILURE, round_index=3, monotonic_ts=170.0),
        ]
        avail = assert_valid_availability_transition(
            "gemini-4-carbon",
            AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
            observations,
            active_campaign_id="sol_diag_2026_11_26",
        )
        self.assertEqual(avail.status, AvailabilityStatus.TEMPORARILY_UNAVAILABLE)
        self.assertEqual(avail.fresh_dispatched_attempts, 3)
        self.assertEqual(avail.fresh_transient_failures, 3)
        self.assertTrue(avail.temporary_route_unavailability)
        self.assertFalse(avail.permanent_model_failure)

        # Even after 3 failures, permanent DOWN status remains strictly forbidden
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-carbon", "DOWN", observations, active_campaign_id="sol_diag_2026_11_26"
            )
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-carbon",
                "PERMANENTLY_UNAVAILABLE",
                observations,
                active_campaign_id="sol_diag_2026_11_26",
            )

        rec = RunRecord(
            run_id="r3",
            group="B",
            model_name="Gemini 4 Carbon",
            model_id="gemini-4-carbon",
            scenario_id="diag",
            repetition_index=3,
            status="failed_unresolved",
            error_message="HTTP 503: temporarily unavailable",
        )
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        iso = classify_campaign_run_failure_isolation(
            rec, http_status=503, settlement_status="SETTLED", fresh_transient_failures=3
        )
        self.assertEqual(iso["action"], "SUSPEND_CANDIDATE")
        self.assertEqual(iso["availability_status"], "TEMPORARILY_UNAVAILABLE")
        self.assertTrue(iso["temporary_route_unavailability"])
        self.assertFalse(iso["permanent_model_failure"])

    def test_04_successful_fresh_diagnostic_establishes_current_reachability(self):
        # Success on attempt 1 -> REACHABLE
        obs_first = [
            _obs("gpt-6.1-sol", "a1", AttemptOutcome.SUCCESS_DIAGNOSTIC, round_index=1),
        ]
        avail_first = assert_valid_availability_transition(
            "gpt-6.1-sol", AvailabilityStatus.REACHABLE, obs_first, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail_first.status, AvailabilityStatus.REACHABLE)
        self.assertEqual(avail_first.fresh_successes, 1)

        # Two transient failures followed by 1 fresh success -> REACHABLE (cannot be marked unavailable!)
        obs_recover = [
            _obs("gemini-4-argon", "a1", AttemptOutcome.TRANSIENT_FAILURE, round_index=1),
            _obs("gemini-4-argon", "a2", AttemptOutcome.TRANSIENT_FAILURE, round_index=2),
            _obs("gemini-4-argon", "a3", AttemptOutcome.SUCCESS_DIAGNOSTIC, round_index=3),
        ]
        avail_rec = assert_valid_availability_transition(
            "gemini-4-argon", AvailabilityStatus.REACHABLE, obs_recover, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail_rec.status, AvailabilityStatus.REACHABLE)
        self.assertEqual(avail_rec.fresh_successes, 1)
        self.assertEqual(avail_rec.fresh_transient_failures, 2)
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-argon",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                obs_recover,
                active_campaign_id="sol_diag_2026_11_26",
            )

    def test_05_historical_failures_cannot_satisfy_fresh_attempt_requirements(self):
        # 3 historical failures (is_fresh=False or older campaign) + 0 fresh -> UNPROBED
        hist_only = [
            _obs("gemini-4-argon", "h1", AttemptOutcome.TRANSIENT_FAILURE, is_fresh=False),
            _obs("gemini-4-argon", "h2", AttemptOutcome.TRANSIENT_FAILURE, is_fresh=False),
            _obs("gemini-4-argon", "h3", AttemptOutcome.TRANSIENT_FAILURE, campaign_id="old_campaign_2026_11_25"),
        ]
        avail0 = evaluate_availability_state(
            "gemini-4-argon", hist_only, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail0.status, AvailabilityStatus.UNPROBED)
        self.assertEqual(avail0.fresh_dispatched_attempts, 0)
        self.assertEqual(avail0.historical_failures_ignored, 3)

        # 2 historical failures + 1 fresh failure -> still only 1 fresh failure (RETRY_REQUIRED)
        mixed = hist_only[:2] + [
            _obs("gemini-4-argon", "f1", AttemptOutcome.TRANSIENT_FAILURE, is_fresh=True),
        ]
        avail1 = evaluate_availability_state(
            "gemini-4-argon", mixed, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail1.status, AvailabilityStatus.RETRY_REQUIRED)
        self.assertEqual(avail1.fresh_transient_failures, 1)
        self.assertEqual(avail1.historical_failures_ignored, 2)
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "gemini-4-argon",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                mixed,
                active_campaign_id="sol_diag_2026_11_26",
            )

        # Executor isolation helper also ignores historical_failures
        rec = RunRecord(
            run_id="r-hist",
            group="B",
            model_name="Gemini 4 Argon",
            model_id="gemini-4-argon",
            scenario_id="diag",
            repetition_index=1,
            status="failed_unresolved",
            error_message="HTTP 500: model_unavailable",
        )
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        iso = classify_campaign_run_failure_isolation(
            rec,
            http_status=500,
            settlement_status="SETTLED",
            fresh_transient_failures=1,
            historical_failures=9,
        )
        self.assertEqual(iso["action"], "RETRY_AFTER_DELAY")
        self.assertEqual(iso["historical_failures_ignored"], 9)
        self.assertFalse(iso["suspend_candidate"])

    def test_06_skipped_requests_do_not_count_as_dispatched_attempts(self):
        # Attempting to mark SKIPPED or BLOCKED_CATALOG_UNAVAILABLE as dispatched=True is rejected
        with self.assertRaises(R3PolicyViolationError):
            AttemptObservation(
                candidate_id="glm-5.4",
                attempt_id="bad_skip",
                campaign_id="sol_diag_2026_11_26",
                outcome=AttemptOutcome.SKIPPED,
                dispatched=True,
            )
        with self.assertRaises(R3PolicyViolationError):
            AttemptObservation(
                candidate_id="glm-5.4",
                attempt_id="bad_cat",
                campaign_id="sol_diag_2026_11_26",
                outcome=AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE,
                dispatched=True,
            )

        # 3 skipped observations -> 0 dispatched attempts; cannot mark TEMPORARILY_UNAVAILABLE
        skips = [
            _obs("glm-5.4", "s1", AttemptOutcome.SKIPPED, dispatched=False),
            _obs("glm-5.4", "s2", AttemptOutcome.SKIPPED, dispatched=False),
            _obs("glm-5.4", "s3", AttemptOutcome.SKIPPED, dispatched=False),
        ]
        avail_skips = evaluate_availability_state(
            "glm-5.4", skips, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail_skips.status, AvailabilityStatus.UNPROBED)
        self.assertEqual(avail_skips.fresh_dispatched_attempts, 0)
        self.assertEqual(avail_skips.skipped_checks_ignored, 3)
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "glm-5.4",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                skips,
                active_campaign_id="sol_diag_2026_11_26",
            )

        # 3 catalog-unavailable checks -> BLOCKED_CATALOG_UNAVAILABLE, 0 dispatched attempts
        cat_checks = [
            _obs("glm-5.4", f"cat{i}", AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE, dispatched=False, http_status=None)
            for i in range(1, 4)
        ]
        avail_cat = evaluate_availability_state(
            "glm-5.4", cat_checks, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(avail_cat.status, AvailabilityStatus.BLOCKED_CATALOG_UNAVAILABLE)
        self.assertTrue(avail_cat.blocked)
        self.assertEqual(avail_cat.fresh_dispatched_attempts, 0)
        self.assertEqual(avail_cat.skipped_checks_ignored, 3)
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_availability_transition(
                "glm-5.4",
                AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
                cat_checks,
                active_campaign_id="sol_diag_2026_11_26",
            )

    def test_07_safety_authorization_endpoint_catalog_and_financial_restrictions_enforced(self):
        # Safety refusal (HTTP 422) -> BLOCKED_SAFETY_REFUSAL (never transient)
        out_422, _ = classify_provider_attempt_outcome(
            completed=False,
            has_content=False,
            http_status=422,
            error_message="FloodGate: Safety screening could not approve this request.",
        )
        self.assertEqual(out_422, AttemptOutcome.BLOCKED_SAFETY_REFUSAL)

        # Auth refusal (HTTP 401/403) -> BLOCKED_AUTH
        out_401, _ = classify_provider_attempt_outcome(
            completed=False, has_content=False, http_status=401, error_message="Invalid API key"
        )
        self.assertEqual(out_401, AttemptOutcome.BLOCKED_AUTH)

        # Unsupported endpoint (HTTP 404) -> BLOCKED_UNSUPPORTED_ENDPOINT
        out_404, _ = classify_provider_attempt_outcome(
            completed=False, has_content=False, http_status=404, error_message="unsupported endpoint"
        )
        self.assertEqual(out_404, AttemptOutcome.BLOCKED_UNSUPPORTED_ENDPOINT)

        # Unavailable catalog offering -> BLOCKED_CATALOG_UNAVAILABLE
        out_cat, _ = classify_provider_attempt_outcome(
            completed=False, has_content=False, catalog_available=False
        )
        self.assertEqual(out_cat, AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE)

        # Financial safeguard violation -> BLOCKED_FINANCIAL_SAFEGUARD
        out_fin, _ = classify_provider_attempt_outcome(
            completed=True, has_content=True, http_status=200, standard_tariff_verified=False
        )
        self.assertEqual(out_fin, AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD)

        # Transient HTTP 503 moderation service outage IS recoverable (not a refusal)
        out_503_mod, _ = classify_provider_attempt_outcome(
            completed=False,
            has_content=False,
            http_status=503,
            error_message='{"error":{"code":"policy_moderation_unavailable","message":"Safety screening is temporarily unavailable"}}',
        )
        self.assertEqual(out_503_mod, AttemptOutcome.TRANSIENT_FAILURE)

        # Cannot resume blocked candidate without verified fresh authoritative evidence, nor via bypass flag
        with self.assertRaises(R3PolicyViolationError):
            assert_can_resume_blocked_candidate("gpt-6.1-terra", AvailabilityStatus.BLOCKED_SAFETY_REFUSAL, None)
        with self.assertRaises(R3PolicyViolationError):
            assert_can_resume_blocked_candidate(
                "gpt-6.1-terra",
                AvailabilityStatus.BLOCKED_SAFETY_REFUSAL,
                {"verified": True, "bypass_requested": True, "authoritative_source": "manual", "checked_at_utc": "2026-11-26T23:00:00Z"},
            )
        # Valid fresh authoritative recovery evidence is accepted and unblocks scheduler cleanly without counting as dispatched
        rec_ev = {
            "verified": True,
            "authoritative_source": "GET https://floodgate.dev/api/payg/catalog",
            "checked_at_utc": "2026-11-26T23:05:00Z",
        }
        assert_can_resume_blocked_candidate("glm-5.4", AvailabilityStatus.BLOCKED_CATALOG_UNAVAILABLE, rec_ev)
        sched_rec = R3RoundRobinScheduler(["glm-5.4"], campaign_id="rec_test", mode="diagnostic")
        sched_rec.record_blocked_skip(
            candidate_id="glm-5.4",
            attempt_id="blk1",
            blocker_outcome=AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE,
            reason="Catalog unavailable",
        )
        self.assertIsNone(sched_rec.select_next(["glm-5.4"]))
        sched_rec.record_recovery_verified(candidate_id="glm-5.4", attempt_id="rec1", recovery_evidence=rec_ev)
        self.assertEqual(sched_rec.availability_for("glm-5.4").status, AvailabilityStatus.UNPROBED)
        self.assertEqual(sched_rec.availability_for("glm-5.4").fresh_dispatched_attempts, 0)
        nxt = sched_rec.select_next(["glm-5.4"])
        self.assertIsNotNone(nxt)
        self.assertEqual(nxt.attempt_number, 1)

        # Executor isolation helper preserves safety (422) and auth (401/403) blocks without retry
        rec_422 = RunRecord(
            run_id="r422",
            group="B",
            model_name="GPT-6.1 Terra",
            model_id="gpt-6.1-terra",
            scenario_id="advanced_sol_taskforge_v1",
            repetition_index=1,
            status="failed_unresolved",
            error_message="HTTP 422: FloodGate: Safety screening could not approve this request.",
        )
        classify_campaign_run_failure_isolation = private_benchmark("runner.executor").classify_campaign_run_failure_isolation
        iso_422 = classify_campaign_run_failure_isolation(rec_422, http_status=422, settlement_status="SETTLED")
        self.assertEqual(iso_422["action"], "BLOCKED_SAFETY_REFUSAL")
        self.assertEqual(iso_422["availability_status"], "BLOCKED_SAFETY_REFUSAL")
        self.assertFalse(iso_422["retry_eligible"])

    def test_08_insufficient_capability_evidence_cannot_produce_competitive_defeat(self):
        # 2 evaluable responses + 3 transport failures -> still INSUFFICIENT_EVIDENCE
        # (transport failures are NOT intelligence measurements!)
        obs = [
            _obs("gemini-4-argon", "e1", AttemptOutcome.SUCCESS_EVALUABLE, round_index=1, is_solution_correct=True, score=86.82),
            _obs("gemini-4-argon", "e2", AttemptOutcome.SUCCESS_EVALUABLE, round_index=2, is_solution_correct=False, score=13.76),
            _obs("gemini-4-argon", "t1", AttemptOutcome.TRANSIENT_FAILURE, round_index=3),
            _obs("gemini-4-argon", "t2", AttemptOutcome.TRANSIENT_FAILURE, round_index=3),
            _obs("gemini-4-argon", "t3", AttemptOutcome.TRANSIENT_FAILURE, round_index=3),
        ]
        cap = evaluate_capability_state("gemini-4-argon", obs, active_campaign_id="sol_diag_2026_11_26")
        self.assertEqual(cap.verdict, CapabilityVerdict.INSUFFICIENT_EVIDENCE)
        self.assertEqual(cap.evaluable_responses, 2)
        self.assertEqual(cap.complete_incorrect_evaluated, 1)
        self.assertEqual(cap.transport_failures_excluded, 3)
        self.assertFalse(cap.can_declare_competitive_defeat)
        self.assertFalse(cap.can_declare_final_judgment)

        with self.assertRaises(R3PolicyViolationError):
            assert_valid_capability_judgment(
                "gemini-4-argon", "COMPETITIVE_DEFEAT", obs, active_campaign_id="sol_diag_2026_11_26"
            )
        with self.assertRaises(R3PolicyViolationError):
            assert_valid_capability_judgment(
                "gemini-4-argon", "FINAL_WINNER", obs, active_campaign_id="sol_diag_2026_11_26"
            )

        # Complete-but-incorrect solutions ARE evaluable and scored; 3 evaluable unlocks final judgment!
        obs_3_incorrect = [
            _obs("gpt-6-luna", "e1", AttemptOutcome.SUCCESS_EVALUABLE, round_index=1, is_solution_correct=False, score=49.57),
            _obs("gpt-6-luna", "e2", AttemptOutcome.SUCCESS_EVALUABLE, round_index=2, is_solution_correct=False, score=59.91),
            _obs("gpt-6-luna", "e3", AttemptOutcome.SUCCESS_EVALUABLE, round_index=3, is_solution_correct=False, score=64.09),
        ]
        cap_ok = assert_valid_capability_judgment(
            "gpt-6-luna", "COMPETITIVE_DEFEAT", obs_3_incorrect, active_campaign_id="sol_diag_2026_11_26"
        )
        self.assertEqual(cap_ok.verdict, CapabilityVerdict.ELIGIBLE_FOR_JUDGMENT)
        self.assertEqual(cap_ok.evaluable_responses, 3)
        self.assertEqual(cap_ok.complete_incorrect_evaluated, 3)
        self.assertTrue(cap_ok.can_declare_competitive_defeat)
        self.assertAlmostEqual(cap_ok.mean_score, (49.57 + 59.91 + 64.09) / 3.0, places=3)

    def test_09_round_robin_equal_opportunity_scheduler_and_bounded_delay(self):
        roster = ["gpt-6.1-sol", "gpt-6.1-terra", "glm-5.4", "gemini-4-carbon", "gemini-4-argon"]
        sched = R3RoundRobinScheduler(
            roster,
            campaign_id="sol_diag_r3",
            mode="diagnostic",
            target_observations=3,
            min_delay_seconds=10.0,
            max_delay_seconds=60.0,
        )
        # Seed Round 1 fresh observations: 2 completed, 2 failed, 1 catalog-blocked (0 dispatched)
        sched.record_observation(_obs("gpt-6.1-sol", "r1_sol", AttemptOutcome.SUCCESS_DIAGNOSTIC, campaign_id="sol_diag_r3", round_index=1, monotonic_ts=100.0))
        sched.record_observation(_obs("gpt-6.1-terra", "r1_terra", AttemptOutcome.SUCCESS_DIAGNOSTIC, campaign_id="sol_diag_r3", round_index=1, monotonic_ts=105.0))
        sched.record_blocked_skip(
            candidate_id="glm-5.4",
            attempt_id="r1_glm_skip",
            blocker_outcome=AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE,
            reason="Catalog unavailable",
            monotonic_ts=106.0,
        )
        sched.record_observation(_obs("gemini-4-carbon", "r1_carbon", AttemptOutcome.TRANSIENT_FAILURE, campaign_id="sol_diag_r3", round_index=1, monotonic_ts=110.0))
        sched.record_observation(_obs("gemini-4-argon", "r1_argon", AttemptOutcome.TRANSIENT_FAILURE, campaign_id="sol_diag_r3", round_index=1, monotonic_ts=115.0))

        eligible = ["gpt-6.1-sol", "gpt-6.1-terra", "gemini-4-carbon", "gemini-4-argon"]

        # Blocked candidate cannot be dispatched even if passed in eligible list
        with self.assertRaises(R3PolicyViolationError):
            sched.assert_no_discretionary_bias(roster, "glm-5.4")

        # Execute remaining Round 2 and Round 3 via round-robin
        dispatch_log = []
        now = 120.0
        while True:
            slot = sched.select_next(eligible, now_monotonic=now)
            if slot is None:
                break
            dispatch_log.append((slot.round_index, slot.candidate_id, slot.attempt_number, slot.required_delay_seconds))
            now += slot.required_delay_seconds + 1.0
            outcome = (
                AttemptOutcome.SUCCESS_DIAGNOSTIC
                if slot.candidate_id.startswith("gpt-")
                else AttemptOutcome.TRANSIENT_FAILURE
            )
            sched.record_observation(
                _obs(
                    slot.candidate_id,
                    f"r{slot.round_index}_{slot.candidate_id}",
                    outcome,
                    campaign_id="sol_diag_r3",
                    round_index=slot.round_index,
                    monotonic_ts=now,
                )
            )
            # While Round 2 is incomplete, attempting to grant Round 3 to gpt-6.1-sol must fail!
            if slot.round_index == 2 and slot.candidate_id == "gpt-6.1-sol":
                with self.assertRaises(R3PolicyViolationError):
                    sched.assert_no_discretionary_bias(eligible, "gpt-6.1-sol")

        self.assertEqual(
            [(r, c, a) for r, c, a, _ in dispatch_log],
            [
                (2, "gpt-6.1-sol", 2),
                (2, "gpt-6.1-terra", 2),
                (2, "gemini-4-carbon", 2),
                (2, "gemini-4-argon", 2),
                (3, "gpt-6.1-sol", 3),
                (3, "gpt-6.1-terra", 3),
                (3, "gemini-4-carbon", 3),
                (3, "gemini-4-argon", 3),
            ],
        )
        # Verify bounded delay applied on repeated transient failures (attempt 3 backoff = 20s)
        r3_argon = [x for x in dispatch_log if x[0] == 3 and x[1] == "gemini-4-argon"][0]
        self.assertGreater(r3_argon[3], 0.0)
        self.assertLessEqual(r3_argon[3], 60.0)

        # Final availability states: GPT REACHABLE, Gemini TEMPORARILY_UNAVAILABLE, GLM BLOCKED_CATALOG_UNAVAILABLE
        self.assertEqual(sched.availability_for("gpt-6.1-sol").status, AvailabilityStatus.REACHABLE)
        self.assertEqual(sched.availability_for("gpt-6.1-terra").status, AvailabilityStatus.REACHABLE)
        self.assertEqual(sched.availability_for("gemini-4-carbon").status, AvailabilityStatus.TEMPORARILY_UNAVAILABLE)
        self.assertEqual(sched.availability_for("gemini-4-argon").status, AvailabilityStatus.TEMPORARILY_UNAVAILABLE)
        self.assertEqual(sched.availability_for("glm-5.4").status, AvailabilityStatus.BLOCKED_CATALOG_UNAVAILABLE)
        self.assertEqual(sched.availability_for("glm-5.4").fresh_dispatched_attempts, 0)

    def test_10_complete_sanitized_sse_evidence_captures_non_data_lines_and_redacts_secrets(self):
        secret = "sk-test-SECRET-SSE-LEAK-9876543210"
        model = ModelCandidate(
            name="Gemini 4 Carbon",
            group="B",
            candidate_id="gemini-4-carbon",
            verified_model_id="gemini-4-carbon",
            is_verified=True,
            input_rate_per_m=0.16,
            output_rate_per_m=0.16,
            pricing_source="floodgate_catalog_verified",
            key_availability_status="VERIFIED",
        )
        # Simulate the exact FloodGate empty-stream failure mode with comment keepalives,
        # retry/id headers, and unknown non-data lines (plus an embedded secret to confirm redaction)
        chunks = [
            f": floodgate keepalive proxy auth Bearer {secret}\n".encode("utf-8"),
            b"id: stream-evt-001\n",
            b"retry: 3000\n",
            b"x-upstream-note: channel_timeout_before_first_token\n",
            b": ping 2\n\n",
        ]
        res_chat = _consume_sse_chat_completion_stream(
            resp=_MockStreamingResponse(chunks=chunks),
            model=model,
            quota_units_per_usd=500_000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            api_key=secret,
        )
        self.assertFalse(res_chat["ok"])
        ev = res_chat["sse_evidence"]
        self.assertEqual(ev["raw_chunk_count"], 5)
        self.assertGreater(ev["raw_bytes_count"], 100)
        self.assertEqual(ev["data_line_count"], 0)
        self.assertEqual(ev["comment_line_count"], 2)
        self.assertEqual(ev["unknown_field_line_count"], 1)
        self.assertEqual(len(ev["id_lines"]), 1)
        self.assertEqual(len(ev["retry_lines"]), 1)
        self.assertEqual(ev["unknown_field_lines"][0]["field"], "x-upstream-note")
        self.assertEqual(ev["unknown_field_lines"][0]["value"], "channel_timeout_before_first_token")
        self.assertNotIn(secret, ev["sanitized_raw_transcript"])
        self.assertIn("<REDACTED", ev["sanitized_raw_transcript"])
        self.assertNotIn(secret, ev["comment_lines"][0]["raw_line"])

        # Responses SSE parser also captures non-data lines on incomplete stream
        res_resp = _consume_sse_responses_stream(
            resp=_MockStreamingResponse(chunks=[b": heartbeat\n", b"x-gw-status: upstream_closed\n\n"]),
            model=model,
            quota_units_per_usd=500_000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            api_key=secret,
        )
        self.assertFalse(res_resp["ok"])
        self.assertEqual(res_resp["sse_evidence"]["comment_line_count"], 1)
        self.assertEqual(res_resp["sse_evidence"]["unknown_field_line_count"], 1)

        # Messages SSE parser also captures non-data lines
        res_msg = _consume_sse_messages_stream(
            resp=_MockStreamingResponse(chunks=[b": keepalive\n", b"x-trace: msg_drop\n\n"]),
            model=model,
            quota_units_per_usd=500_000.0,
            overall_deadline_mono=time.monotonic() + 30.0,
            overall_target_deadline_seconds=30.0,
            api_key=secret,
        )
        self.assertFalse(res_msg["ok"])
        self.assertEqual(res_msg["sse_evidence"]["comment_line_count"], 1)
        self.assertEqual(res_msg["sse_evidence"]["unknown_field_line_count"], 1)

        # FloodgateClient.generate_response preserves partial SSE evidence EVEN on mid-stream ReadTimeout!
        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            db = BenchmarkDB(str(tdp / "t.db"))
            op_key = tdp / "op.key"
            op_sec = get_or_create_operator_secret(op_key)
            cfg = BenchmarkConfig.load_stage2(
                use_streaming=True,
                api_protocol="chat_completions",
                chat_temperature=None,
                max_output_tokens=8192,
                use_role_profiles=False,
            )
            cfg.floodgate_api_key = secret
            cfg.db_path = str(tdp / "t.db")
            sc = Scenario(
                id="diag_sse",
                group="B",
                category="diag",
                title="Diag",
                description="Diag",
                system_prompt="sys",
                user_prompt="usr",
                expected_output_format="text",
                assertions=[],
                scoring_rubric={},
            )
            ep, scope = build_authorization_request_scope(cfg, max_output_tokens=8192, model_id=model.candidate_id)
            ticket = issue_execution_ticket(
                operator_secret=op_sec,
                mode="real",
                group="B",
                budget_micro_usd=50_000,
                models=[model.name],
                scenarios=[sc.id],
                repetitions=1,
                custom_key_path=op_key,
                max_request_micro_usd=15_000,
                endpoint_path=ep,
                request_params_scope=scope,
            )
            db.claim_execution_ticket(
                ticket, session_id="s-sse", max_request_micro_usd=15_000, endpoint_path=ep, request_params_scope=scope
            )
            res_id = db.acquire_reservation(
                ticket_id=ticket,
                session_id="s-sse",
                model_id=model.candidate_id,
                scenario_id=sc.id,
                repetition_index=1,
                worst_case_micro_usd=2000,
                budget_ceiling_micro_usd=50_000,
                max_request_micro_usd=15_000,
            )
            timeout_resp = _MockStreamingResponse(
                chunks=[b": OPENROUTER PROCESSING\n", b"x-upstream-hop: stalled\n"],
                raise_after_chunks=requests.exceptions.ReadTimeout("Socket read timed out after 180s"),
            )
            fake_sess = mock.MagicMock()
            fake_sess.post.return_value = timeout_resp
            with FloodgateClient(config=cfg, session=fake_sess, allow_retries=False) as client:
                rec = client.generate_response(
                    model=model,
                    scenario=sc,
                    repetition_index=1,
                    reservation_id=res_id,
                    db=db,
                    worst_case_micro_usd=2000,
                )
                self.assertEqual(rec.status, "failed_unresolved")
                sse_ev = client.last_http_diagnostics["sse_evidence"]
                self.assertIsNotNone(sse_ev)
                self.assertEqual(sse_ev["comment_line_count"], 1)
                self.assertIn(": OPENROUTER PROCESSING", sse_ev["sanitized_raw_transcript"])
                self.assertEqual(sse_ev["unknown_field_lines"][0]["field"], "x-upstream-hop")
                self.assertTrue(timeout_resp.closed)


if __name__ == "__main__":
    unittest.main()

