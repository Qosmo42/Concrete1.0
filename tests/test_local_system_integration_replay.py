"""Offline replay-based integration verification suite for Owner-Frozen Model Selection.

Zero network access, zero paid API dispatches, zero modification of historical DBs.
Replays actual captured Luna (`deepseek-v4.1-flash`, `glm-5.3-flash`) and Sol (`glm-5.4`)
submissions through the real Oracle v2.0.0 evaluators and bubblewrap sandbox.
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import tempfile
import unittest

from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import ARCHIVE_ABSENT_REASON, ARCHIVE_PRESENT
from integration.frozen_config import (
    FallbackQualificationError,
    FrozenConfigError,
    HumanAuthorizationRequiredError,
    PaidDispatchBlockedError,
    RoleModelConfig,
    load_frozen_system_config,
    validate_conditional_fallback_enablement,
)
from integration.orchestrator import (
    LocalSystemOrchestrator,
    TransportResult,
    WorkflowStatus,
)
from integration.replay_harness import (
    FF_RAW_CORR,
    FF_RAW_OS,
    OfflineReplayTransport,
    ReplayResponseSpec,
    SOL_RAW_CORR,
    SOL_RAW_OS,
)
from runner.r3_policy import AttemptObservation, AttemptOutcome, AvailabilityStatus


class _LivePaidAttemptTransport:
    """Malicious/misconfigured transport attempting a live paid call during offline replay."""

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        attempt_index: int,
        prompt_context: str,
    ) -> TransportResult:
        return TransportResult(
            model_id=model.model_id,
            attempt_id="forbidden_live_call_1",
            http_status=200,
            completed=True,
            response_text="{}",
            is_live_paid_call=True,
        )


@unittest.skipUnless(ARCHIVE_PRESENT, ARCHIVE_ABSENT_REASON)  # it replays the owner's frozen selection itself
class LocalSystemIntegrationReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = load_frozen_system_config(verify_manifest=True)

    def test_01_frozen_config_and_manifest_integrity(self) -> None:
        ver = verify_freeze_manifest()
        self.assertTrue(ver["ok"], ver)
        self.assertEqual(ver["historical_dbs_checked"], 14)
        self.assertEqual(ver["historical_db_diffs"], [])
        self.assertEqual(ver["challenge_files_checked"], 175)
        self.assertEqual(ver["challenge_mismatches"], [])

        # Selected frozen models
        self.assertEqual(self.cfg.selection_status, "FROZEN_BY_OWNER_DECISION")
        self.assertFalse(self.cfg.paid_benchmark_dispatch_allowed)
        self.assertFalse(self.cfg.production_deployment_allowed)
        self.assertFalse(self.cfg.unsupervised_production_execution_allowed)
        self.assertTrue(self.cfg.safe_stop_on_no_qualified_fallback)
        self.assertEqual(self.cfg.max_correction_turns, 1)
        self.assertFalse(self.cfg.manual_patch_repair_allowed)

        # Luna
        self.assertEqual(self.cfg.luna.primary.model_id, "deepseek-v4.1-flash")
        self.assertIsNotNone(self.cfg.luna.fallback)
        self.assertEqual(self.cfg.luna.fallback.model_id, "glm-5.3-flash")
        self.assertEqual([m.model_id for m in self.cfg.luna.enabled_route_chain()], ["deepseek-v4.1-flash", "glm-5.3-flash"])

        # Sol
        self.assertEqual(self.cfg.sol.primary.model_id, "glm-5.4")
        self.assertIsNone(self.cfg.sol.fallback)
        self.assertIsNotNone(self.cfg.sol.conditional_fallback_candidate)
        self.assertEqual(self.cfg.sol.conditional_fallback_candidate.model_id, "gemini-4-argon")
        self.assertFalse(self.cfg.sol.conditional_fallback_candidate.enabled)
        self.assertEqual([m.model_id for m in self.cfg.sol.enabled_route_chain()], ["glm-5.4"])

        # Owner candidate classifications
        cdec = self.cfg.sol_candidate_decisions
        self.assertEqual(cdec["glm-5.4"]["decision"], "SELECTED_PROVISIONAL_PRIMARY")
        self.assertEqual(cdec["gemini-4-argon"]["decision"], "CONDITIONAL_FALLBACK_CANDIDATE_DISABLED")
        self.assertEqual(cdec["gemini-4-carbon"]["decision"], "EVALUATION_SUSPENDED_BY_OWNER_RESOURCE_CONSUMPTION")
        self.assertFalse(cdec["gemini-4-carbon"]["competitively_defeated"])
        self.assertEqual(cdec["gpt-6.1-sol"]["decision"], "NOT_SELECTED")
        self.assertEqual(cdec["gpt-6.1-terra"]["decision"], "INSUFFICIENT_EVIDENCE")

    def test_02_tampered_config_and_production_gate_rejected(self) -> None:
        # Production deployment must be mechanically blocked
        with self.assertRaises(HumanAuthorizationRequiredError):
            self.cfg.assert_production_action_allowed("production_deployment_or_code_merge", human_approved=False)
        with self.assertRaises(HumanAuthorizationRequiredError):
            self.cfg.assert_production_action_allowed("production_deployment_or_code_merge", human_approved=True)

        # Tampering with Sol fallback enabled flag must be rejected even with verify_manifest=False
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            src = Path(__file__).resolve().parent.parent / "RECOMMENDED_SYSTEM_CONFIG.json"
            doc = json.loads(src.read_text(encoding="utf-8"))
            doc["roles"]["sol_principal_engineering"]["fallback"]["enabled"] = True
            doc["roles"]["sol_principal_engineering"]["fallback"]["model_id"] = "gemini-4-argon"
            (tdir / "RECOMMENDED_SYSTEM_CONFIG.json").write_text(json.dumps(doc), encoding="utf-8")
            with self.assertRaises(FrozenConfigError):
                load_frozen_system_config(repo_dir=tdir, verify_manifest=False)

    def test_03_conditional_fallback_enablement_requires_r3_and_recovery(self) -> None:
        obs_two = tuple(
            AttemptObservation(
                candidate_id="gemini-4-argon",
                attempt_id=f"ev_{i}",
                campaign_id="qual_test",
                outcome=AttemptOutcome.SUCCESS_EVALUABLE,
                dispatched=True,
                is_fresh=True,
            )
            for i in range(1, 3)
        )
        obs_three = obs_two + (
            AttemptObservation(
                candidate_id="gemini-4-argon",
                attempt_id="ev_3",
                campaign_id="qual_test",
                outcome=AttemptOutcome.SUCCESS_EVALUABLE,
                dispatched=True,
                is_fresh=True,
            ),
        )
        # Missing recovery -> rejected
        with self.assertRaises(FallbackQualificationError):
            validate_conditional_fallback_enablement(
                "gemini-4-argon",
                route_recovery_verified=False,
                evaluable_observations=obs_three,
                correction_verified=True,
                owner_signoff=True,
            )
        # Only 2 evaluable (< 3 R3 threshold) -> rejected
        with self.assertRaises(FallbackQualificationError):
            validate_conditional_fallback_enablement(
                "gemini-4-argon",
                route_recovery_verified=True,
                evaluable_observations=obs_two,
                correction_verified=True,
                owner_signoff=True,
            )
        # Missing correction verification -> rejected
        with self.assertRaises(FallbackQualificationError):
            validate_conditional_fallback_enablement(
                "gemini-4-argon",
                route_recovery_verified=True,
                evaluable_observations=obs_three,
                correction_verified=False,
                owner_signoff=True,
            )
        # Missing owner signoff -> rejected
        with self.assertRaises(FallbackQualificationError):
            validate_conditional_fallback_enablement(
                "gemini-4-argon",
                route_recovery_verified=True,
                evaluable_observations=obs_three,
                correction_verified=True,
                owner_signoff=False,
            )
        # All 4 satisfied -> allowed
        validate_conditional_fallback_enablement(
            "gemini-4-argon",
            route_recovery_verified=True,
            evaluable_observations=obs_three,
            correction_verified=True,
            owner_signoff=True,
        )

    def test_04_paid_live_dispatch_blocked_in_local_replay(self) -> None:
        orch = LocalSystemOrchestrator(self.cfg, _LivePaidAttemptTransport(), replay_only=True)
        with self.assertRaises(PaidDispatchBlockedError):
            orch.run_verified_workflow(role="luna", task_id="forbidden_live_dispatch")

    def test_05_luna_primary_oneshot_zero_blocker_halts_at_g1(self) -> None:
        transport = OfflineReplayTransport({
            ("deepseek-v4.1-flash", "oneshot"): [
                ReplayResponseSpec(completed=True, artifact_path=FF_RAW_OS / "ff_03_os_w1_deepseek-v4.1-flash_a1.txt"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="luna", task_id="luna_w1_oneshot_0blk")

        self.assertEqual(rep.status, WorkflowStatus.VERIFIED_READY_FOR_G1_APPROVAL)
        self.assertEqual(rep.active_model_id, "deepseek-v4.1-flash")
        self.assertFalse(rep.failover_used)
        self.assertEqual(rep.turns_executed, 1)
        self.assertEqual(rep.correction_turns_used, 0)
        self.assertEqual(rep.live_api_dispatches, 0)
        self.assertAlmostEqual(rep.verification_history[0].vc, 90.929, places=2)
        self.assertEqual(rep.verification_history[0].blocker_count, 0)
        self.assertIsNotNone(rep.human_approval_request)
        self.assertFalse(rep.human_approval_request.approved)

    def test_06_luna_primary_bounded_self_correction_and_r3_two_failure_retry(self) -> None:
        # 2 transient failures on deepseek-v4.1-flash MUST NOT prematurely failover; 3rd attempt succeeds!
        transport = OfflineReplayTransport({
            ("deepseek-v4.1-flash", "oneshot"): [
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary outage"),
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary outage"),
                ReplayResponseSpec(completed=True, artifact_path=FF_RAW_OS / "ff_12_os_w2_deepseek-v4.1-flash_a1.txt"),
            ],
            ("deepseek-v4.1-flash", "correction"): [
                ReplayResponseSpec(completed=True, artifact_path=FF_RAW_CORR / "ff_47_corr_w2_deepseek-v4.1-flash_a2.txt"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="luna", task_id="luna_w2_r3_retry_and_correct")

        self.assertEqual(rep.status, WorkflowStatus.VERIFIED_READY_FOR_G1_APPROVAL)
        self.assertEqual(rep.active_model_id, "deepseek-v4.1-flash")
        self.assertFalse(rep.failover_used)
        self.assertEqual(rep.turns_executed, 2)
        self.assertEqual(rep.correction_turns_used, 1)
        self.assertEqual(len(rep.attempt_observations), 4)
        self.assertEqual(rep.verification_history[0].blocker_count, 2)
        self.assertEqual(rep.verification_history[1].blocker_count, 0)
        self.assertAlmostEqual(rep.verification_history[1].vc, 98.688, places=2)
        self.assertEqual(rep.live_api_dispatches, 0)

    def test_07_luna_r3_three_failures_failover_to_glm53_flash(self) -> None:
        transport = OfflineReplayTransport({
            ("deepseek-v4.1-flash", "oneshot"): [
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
            ],
            ("glm-5.3-flash", "oneshot"): [
                ReplayResponseSpec(completed=True, artifact_path=FF_RAW_OS / "ff_15_os_w2_glm-5.3-flash_a1.txt"),
            ],
            ("deepseek-v4.1-flash", "correction"): [
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
                ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary unavailable"),
            ],
            ("glm-5.3-flash", "correction"): [
                ReplayResponseSpec(completed=True, artifact_path=FF_RAW_CORR / "ff_46_corr_w2_glm-5.3-flash_a2.txt"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="luna", task_id="luna_failover_to_glm53")

        self.assertEqual(rep.status, WorkflowStatus.VERIFIED_READY_FOR_G1_APPROVAL)
        self.assertEqual(rep.active_model_id, "glm-5.3-flash")
        self.assertTrue(rep.failover_used)
        self.assertEqual(rep.correction_turns_used, 1)
        self.assertAlmostEqual(rep.verification_history[1].vc, 98.629, places=2)
        self.assertEqual(rep.verification_history[1].blocker_count, 0)

    def test_08_sol_primary_glm54_sandbox_replay_reaches_100vc_and_halts_at_g1(self) -> None:
        transport = OfflineReplayTransport({
            ("glm-5.4", "oneshot"): [
                ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_OS / "sd_12_os_w3_glm-5.4_a1.txt"),
            ],
            ("glm-5.4", "correction"): [
                ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_CORR / "sd_21_corr_w3_glm-5.4_a1.txt"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="sol", task_id="sol_glm54_w3_replay", sol_sandbox_runs=1)

        self.assertEqual(rep.status, WorkflowStatus.VERIFIED_READY_FOR_G1_APPROVAL)
        self.assertEqual(rep.active_model_id, "glm-5.4")
        self.assertFalse(rep.failover_used)
        self.assertEqual(rep.turns_executed, 2)
        self.assertEqual(rep.correction_turns_used, 1)
        self.assertEqual(rep.manual_patch_repairs, 0)
        self.assertEqual(rep.live_api_dispatches, 0)
        self.assertAlmostEqual(rep.verification_history[0].vc, 84.524, places=2)
        self.assertEqual(rep.verification_history[0].blocker_count, 1)
        self.assertAlmostEqual(rep.verification_history[1].vc, 100.0, places=2)
        self.assertEqual(rep.verification_history[1].blocker_count, 0)
        self.assertEqual(rep.verification_history[1].details["visible_passed"], 17)
        self.assertEqual(rep.verification_history[1].details["hidden_passed"], 38)
        self.assertIsNotNone(rep.human_approval_request)
        self.assertFalse(rep.human_approval_request.approved)
        self.assertFalse(rep.human_approval_request.production_deployment_allowed)

    def test_09_sol_primary_persistent_blocker_escalates_after_1_correction_turn(self) -> None:
        transport = OfflineReplayTransport({
            ("glm-5.4", "oneshot"): [
                ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_OS / "sd_08_os_w2_glm-5.4_a1.txt"),
            ],
            ("glm-5.4", "correction"): [
                ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_CORR / "sd_19_corr_w2_glm-5.4_a1.txt"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="sol", task_id="sol_glm54_w2_persistent_blocker", sol_sandbox_runs=1)

        self.assertEqual(rep.status, WorkflowStatus.OPERATOR_ALERT_PERSISTENT_BLOCKERS)
        self.assertEqual(rep.correction_turns_used, 1)
        self.assertEqual(rep.turns_executed, 2)
        self.assertEqual(rep.manual_patch_repairs, 0)
        self.assertIsNotNone(rep.operator_alert)
        self.assertEqual(rep.operator_alert.alert_code, "OPERATOR_ALERT_PERSISTENT_BLOCKERS")
        self.assertEqual(rep.operator_alert.disabled_conditional_fallback, "gemini-4-argon")
        self.assertIsNone(rep.human_approval_request)

    def test_10_sol_safe_stop_after_3_r3_failures_never_dispatches_disabled_argon(self) -> None:
        transport = OfflineReplayTransport({
            ("glm-5.4", "oneshot"): [
                ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream deadline"),
                ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream deadline"),
                ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream deadline"),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="sol", task_id="sol_safe_stop_3_timeouts")

        self.assertEqual(rep.status, WorkflowStatus.SAFE_STOP_NO_QUALIFIED_FALLBACK)
        self.assertIsNone(rep.active_model_id)
        self.assertEqual(len(rep.attempt_observations), 3)
        self.assertTrue(all(o.candidate_id == "glm-5.4" for o in rep.attempt_observations))
        self.assertFalse(any(c["model_id"] == "gemini-4-argon" for c in transport.call_log))
        self.assertIsNotNone(rep.operator_alert)
        self.assertEqual(rep.operator_alert.alert_code, "SAFE_STOP_NO_QUALIFIED_FALLBACK")
        self.assertEqual(rep.operator_alert.disabled_conditional_fallback, "gemini-4-argon")
        self.assertEqual(
            rep.operator_alert.r3_availability_states["glm-5.4"],
            AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value,
        )

    def test_11_sol_rule2_safety_refusal_not_retried_and_triggers_safe_stop(self) -> None:
        transport = OfflineReplayTransport({
            ("glm-5.4", "oneshot"): [
                ReplayResponseSpec(
                    completed=False,
                    http_status=422,
                    error_message="HTTP 422: Safety screening could not approve this request.",
                ),
            ],
        })
        orch = LocalSystemOrchestrator(self.cfg, transport, replay_only=True)
        rep = orch.run_verified_workflow(role="sol", task_id="sol_rule2_safety_block")

        self.assertEqual(rep.status, WorkflowStatus.SAFE_STOP_NO_QUALIFIED_FALLBACK)
        # Rule 2: stopped after 1 attempt — NEVER retried safety screening and NEVER dispatched disabled argon!
        self.assertEqual(len(rep.attempt_observations), 1)
        self.assertIsNotNone(rep.operator_alert)
        self.assertEqual(
            rep.operator_alert.r3_availability_states["glm-5.4"],
            AvailabilityStatus.BLOCKED_SAFETY_REFUSAL.value,
        )
        self.assertEqual(rep.operator_alert.disabled_conditional_fallback, "gemini-4-argon")


if __name__ == "__main__":
    unittest.main()

