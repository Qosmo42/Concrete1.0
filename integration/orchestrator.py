"""Local System Integration Orchestrator enforcing R3, deterministic verification,
bounded 1-turn self-correction, safe-stop operator escalation, and Human G1 gates.

Strictly offline-capable for replay verification (zero paid API requests, zero
network calls, zero manual patch repair, zero unsupervised production execution).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
import re
import sys
import tempfile
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Protocol, Tuple

from integration.frozen_config import (
    FrozenSystemConfig,
    PaidDispatchBlockedError,
    RoleModelConfig,
)
from runner.r3_policy import (
    AttemptObservation,
    AttemptOutcome,
    AvailabilityStatus,
    BLOCKED_AVAILABILITY_STATUSES,
    R3_REQUIRED_FRESH_ATTEMPTS,
    classify_provider_attempt_outcome,
    evaluate_availability_state,
)

REPO_DIR = Path(__file__).resolve().parent.parent  # this source tree, wherever it is installed
ADV_DIR = REPO_DIR / "advanced_benchmark"
HARNESS_V2_DIR = ADV_DIR / "harness_v2"
TASKFORGE_SNAPSHOT_DIR = ADV_DIR / "fixture" / "taskforge_repo"
REF_LUNA_CALENDAR_HOURS = 177.0
REF_LUNA_PREDEPLOY_HOURS = 51.0

FORBIDDEN_FEEDBACK_TOKENS = (
    "hidden_tests",
    "hidden_v2",
    "reference_plan.json",
    "alt_valid_plan.json",
    "oracle_v2.json",
    "test_h0",
    "test_h1",
    "blind_packets",
    "reviewer",
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _sanitize_feedback(text: str) -> str:
    s = re.sub(r"/home/[^\s\"']+", "<repo>", text)
    s = re.sub(r"\bhidden_tests\.[A-Za-z0-9_.]+\b", "<verification_check>", s)
    s = re.sub(r"\btest_h\d{2}[A-Za-z0-9_]*\b", "<verification_check>", s)
    low = s.lower()
    for tok in FORBIDDEN_FEEDBACK_TOKENS:
        if tok.lower() in low:
            raise RuntimeError(f"Sanitized feedback leak guard triggered on token {tok!r}")
    return s.strip()


class WorkflowStatus(str, Enum):
    VERIFIED_READY_FOR_G1_APPROVAL = "VERIFIED_READY_FOR_G1_APPROVAL"
    SAFE_STOP_NO_QUALIFIED_FALLBACK = "SAFE_STOP_NO_QUALIFIED_FALLBACK"
    OPERATOR_ALERT_PERSISTENT_BLOCKERS = "OPERATOR_ALERT_PERSISTENT_BLOCKERS"


@dataclass(frozen=True)
class TransportResult:
    model_id: str
    attempt_id: str
    http_status: Optional[int]
    completed: bool
    response_text: str = ""
    error_message: Optional[str] = None
    provider_request_id: Optional[str] = None
    is_live_paid_call: bool = False
    source_artifact: Optional[str] = None
    catalog_available: bool = True
    endpoint_supported: bool = True
    standard_tariff_verified: bool = True
    settlement_status: str = "SETTLED"
    reconcile_action: str = "RECONCILED_COMMITTED"


class ModelTransport(Protocol):
    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        attempt_index: int,
        prompt_context: str,
    ) -> TransportResult:
        ...


@dataclass(frozen=True)
class VerificationOutcome:
    role: str
    model_id: str
    turn_type: str
    passed_zero_blocker: bool
    vc: float
    blocker_count: int
    blockers: Tuple[str, ...]
    sandbox_deterministic: Optional[bool]
    apply_or_parse_status: str
    sanitized_feedback: str
    details: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class OperatorAlert:
    alert_code: str
    severity: str
    role: str
    model_ids_attempted: Tuple[str, ...]
    disabled_conditional_fallback: Optional[str]
    summary: str
    r3_availability_states: Dict[str, str]
    remaining_blockers: Tuple[str, ...]
    recommended_human_action: str
    created_at_utc: str = field(default_factory=_utc_now_iso)


@dataclass(frozen=True)
class HumanApprovalRequest:
    action: str
    role: str
    model_id: str
    verified_vc: float
    blocker_count: int
    sandbox_deterministic: Optional[bool]
    production_deployment_allowed: bool
    provisional_limitations: Tuple[str, ...]
    approved: bool = False
    created_at_utc: str = field(default_factory=_utc_now_iso)


@dataclass(frozen=True)
class WorkflowRunReport:
    status: WorkflowStatus
    role: str
    task_id: str
    active_model_id: Optional[str]
    failover_used: bool
    turns_executed: int
    correction_turns_used: int
    attempt_observations: Tuple[AttemptObservation, ...]
    verification_history: Tuple[VerificationOutcome, ...]
    operator_alert: Optional[OperatorAlert]
    human_approval_request: Optional[HumanApprovalRequest]
    live_api_dispatches: int
    manual_patch_repairs: int


def _ensure_harness_v2_imported() -> Tuple[Any, Any, Any, Any]:
    hdir = str(HARNESS_V2_DIR)
    if hdir not in sys.path:
        sys.path.insert(0, hdir)
    import apply_candidate_patch  # type: ignore
    import evaluate_repo_v2  # type: ignore
    import luna_eval_v2  # type: ignore
    import sol_score_v2  # type: ignore

    return luna_eval_v2, apply_candidate_patch, evaluate_repo_v2, sol_score_v2


def verify_luna_output_v2(
    response_text: str,
    *,
    model_id: str,
    turn_type: str,
) -> VerificationOutcome:
    luna_eval_v2, _, _, _ = _ensure_harness_v2_imported()
    rep = luna_eval_v2.evaluate(response_text, REF_LUNA_CALENDAR_HOURS, REF_LUNA_PREDEPLOY_HOURS)
    blockers = tuple(str(b) for b in (rep.get("blockers") or []))
    parsed = bool(rep.get("parsed"))
    passed = parsed and len(blockers) == 0
    lines = [
        f"Validator VC: {rep['total']}/100.0 (parsed={parsed})",
        *(f"Blocker: {_sanitize_feedback(b)}" for b in blockers),
    ]
    return VerificationOutcome(
        role="luna",
        model_id=model_id,
        turn_type=turn_type,
        passed_zero_blocker=passed,
        vc=float(rep["total"]),
        blocker_count=len(blockers),
        blockers=blockers,
        sandbox_deterministic=True,
        apply_or_parse_status="PARSED" if parsed else "NO_PARSEABLE_PLAN",
        sanitized_feedback="\n".join(lines),
        details={
            "evaluator_version": rep.get("evaluator_version"),
            "parsed": parsed,
            "strict_json": (rep.get("format") or {}).get("strict_json"),
            "scores": rep.get("scores"),
        },
    )


def verify_sol_output_v2(
    response_text: str,
    *,
    model_id: str,
    turn_type: str,
    sandbox_runs: int = 1,
) -> VerificationOutcome:
    """Runs Oracle v2.0.0 patch application + bubblewrap sandbox verification. Never repairs patches."""
    _, apply_candidate_patch, evaluate_repo_v2, sol_score_v2 = _ensure_harness_v2_imported()
    with tempfile.TemporaryDirectory(prefix="sol_integration_verify_") as tmp:
        apply_dir = Path(tmp) / "apply"
        ap_rep = apply_candidate_patch.apply(response_text, str(TASKFORGE_SNAPSHOT_DIR), str(apply_dir))
        status = str(ap_rep["status"])
        if status != "APPLIED":
            sc = sol_score_v2.score(ap_rep, None)
            blockers = tuple(list(sc["blockers"]) + [f"PATCH_NOT_APPLIED:{status}"])
            feedback = _sanitize_feedback(
                f"Patch status: {status}. Blockers: {', '.join(blockers)}. "
                "Emit complete valid unified diffs or ### FILE: blocks with zero placeholders."
            )
            return VerificationOutcome(
                role="sol",
                model_id=model_id,
                turn_type=turn_type,
                passed_zero_blocker=False,
                vc=0.0,
                blocker_count=len(blockers),
                blockers=blockers,
                sandbox_deterministic=None,
                apply_or_parse_status=status,
                sanitized_feedback=feedback,
                details={"evaluator_version": "2.0.0", "apply_status": status},
            )

        tree = apply_dir / "tree"
        run_scores: List[Dict[str, Any]] = []
        failed_sets: List[Tuple[str, ...]] = []
        last_ev_doc: Dict[str, Any] = {}
        for ri in range(1, max(1, sandbox_runs) + 1):
            ev_res = evaluate_repo_v2.evaluate(str(tree))
            ev_doc = {
                "evaluator_version": "2.0.0",
                "sandbox_run": ri,
                "repo": str(tree),
                "results": ev_res,
                "summary": evaluate_repo_v2.summarize(ev_res),
            }
            last_ev_doc = ev_doc
            sc = sol_score_v2.score(ap_rep, ev_doc)
            run_scores.append(sc)
            failed_sets.append(tuple(sc["failed_tests"]))

        deterministic = len(set(failed_sets)) == 1
        worst_idx = min(range(len(run_scores)), key=lambda i: run_scores[i]["vc"])
        sc0 = run_scores[worst_idx]
        union_failed = sorted({t for fs in failed_sets for t in fs})
        union_blockers = tuple(sorted({b for s in run_scores for b in s["blockers"]}))
        passed = (len(union_blockers) == 0) and (len(union_failed) == 0) and deterministic

        fail_lines = []
        idx = 0
        for _mod, mr in (last_ev_doc.get("results") or {}).items():
            for t in (mr.get("tests") or []):
                if t.get("outcome") != "pass":
                    idx += 1
                    dlines = (t.get("detail") or "").strip().splitlines()
                    tail = [ln for ln in dlines if "AssertionError:" in ln or "Error:" in ln]
                    msg = tail[-1] if tail else (dlines[-1] if dlines else str(t.get("outcome")))
                    fail_lines.append(f"Failure #{idx}: {_sanitize_feedback(msg)}")
        feedback_lines = [
            f"Patch applied cleanly. VC: {sc0['vc']}/100.0 (visible {sc0['visible_passed']}/{sc0['visible_total']}, hidden {sc0['hidden_passed']}/{sc0['hidden_total']}).",
            *(f"Blocker: {_sanitize_feedback(b)}" for b in union_blockers),
            *fail_lines[:30],
        ]
        return VerificationOutcome(
            role="sol",
            model_id=model_id,
            turn_type=turn_type,
            passed_zero_blocker=passed,
            vc=float(sc0["vc"]),
            blocker_count=len(union_blockers),
            blockers=union_blockers,
            sandbox_deterministic=deterministic,
            apply_or_parse_status="APPLIED",
            sanitized_feedback="\n".join(feedback_lines),
            details={
                "evaluator_version": "2.0.0",
                "sandbox_runs": sandbox_runs,
                "vc_per_run": [s["vc"] for s in run_scores],
                "visible_passed": sc0["visible_passed"],
                "visible_total": sc0["visible_total"],
                "hidden_passed": sc0["hidden_passed"],
                "hidden_total": sc0["hidden_total"],
                "regressions": sc0["regressions"],
                "failed_test_count": len(union_failed),
            },
        )


class LocalSystemOrchestrator:
    """Local integration runtime enforcing frozen selection, R3 failover/safe-stop,
    Oracle v2.0.0 deterministic verification, bounded self-correction, and G1 gates.
    """

    def __init__(
        self,
        config: FrozenSystemConfig,
        transport: ModelTransport,
        *,
        campaign_id: str = "local_system_integration_replay",
        replay_only: bool = True,
        sleep_fn: Callable[[float], None] = lambda _s: None,
    ) -> None:
        self.config = config
        self.transport = transport
        self.campaign_id = campaign_id
        self.replay_only = replay_only
        self.sleep_fn = sleep_fn
        self.live_api_dispatches = 0

    def _dispatch_with_r3_failover(
        self,
        *,
        role: str,
        turn_type: str,
        prompt_context: str,
        observations: List[AttemptObservation],
    ) -> Tuple[Optional[TransportResult], bool, Optional[OperatorAlert]]:
        role_cfg = self.config.get_role(role)
        enabled_models = role_cfg.enabled_route_chain()
        availability_states: Dict[str, str] = {}
        attempted_models: List[str] = []

        for model_idx, model in enumerate(enabled_models):
            attempted_models.append(model.model_id)
            model_obs: List[AttemptObservation] = []

            for attempt_num in range(1, R3_REQUIRED_FRESH_ATTEMPTS + 1):
                if attempt_num > 1:
                    # Bounded R3 inter-attempt delay (injected sleep_fn is instant in offline replay)
                    self.sleep_fn(float(15 * (2 ** (attempt_num - 2))))

                res = self.transport.invoke(
                    role=role_cfg.role,
                    model=model,
                    turn_type=turn_type,
                    attempt_index=attempt_num,
                    prompt_context=prompt_context,
                )
                if res.is_live_paid_call:
                    if self.replay_only or not self.config.paid_benchmark_dispatch_allowed:
                        raise PaidDispatchBlockedError(
                            f"Blocked unauthorized live paid dispatch to '{model.model_id}' "
                            f"(replay_only={self.replay_only}, paid_benchmark_dispatch_allowed={self.config.paid_benchmark_dispatch_allowed})."
                        )
                    self.live_api_dispatches += 1

                outcome, reason = classify_provider_attempt_outcome(
                    completed=res.completed,
                    has_content=bool((res.response_text or "").strip()),
                    http_status=res.http_status,
                    error_message=res.error_message,
                    catalog_available=res.catalog_available,
                    endpoint_supported=res.endpoint_supported,
                    settlement_status=res.settlement_status,
                    reconcile_action=res.reconcile_action,
                    standard_tariff_verified=res.standard_tariff_verified,
                    is_evaluable_benchmark=True,
                )
                obs = AttemptObservation(
                    candidate_id=model.model_id,
                    attempt_id=res.attempt_id,
                    campaign_id=self.campaign_id,
                    outcome=outcome,
                    dispatched=(outcome != AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE),
                    is_fresh=True,
                    round_index=attempt_num,
                    timestamp_utc=_utc_now_iso(),
                    http_status=res.http_status,
                    provider_request_id=res.provider_request_id,
                    error_message=res.error_message,
                    evidence={"turn_type": turn_type, "reason": reason, "source_artifact": res.source_artifact},
                )
                model_obs.append(obs)
                observations.append(obs)

                av_state = evaluate_availability_state(model.model_id, model_obs, required_attempts=R3_REQUIRED_FRESH_ATTEMPTS)
                availability_states[model.model_id] = av_state.status.value

                if av_state.status == AvailabilityStatus.REACHABLE:
                    return res, (model_idx > 0), None
                if av_state.status in BLOCKED_AVAILABILITY_STATUSES:
                    # Rule 2: never bypass or retry a safety/auth/financial/policy block
                    break
                if av_state.status == AvailabilityStatus.TEMPORARILY_UNAVAILABLE:
                    # Rule 1: 3 fresh transient failures reached -> route temporarily unavailable; may failover
                    break
                # Otherwise RETRY_REQUIRED (1 or 2 transient failures): continue bounded loop

        # No enabled qualified model succeeded -> STOP SAFELY and ALERT OPERATOR!
        cond_fb = role_cfg.conditional_fallback_candidate
        disabled_fb_id = cond_fb.model_id if (cond_fb is not None and not cond_fb.enabled) else None
        alert = OperatorAlert(
            alert_code="SAFE_STOP_NO_QUALIFIED_FALLBACK",
            severity="CRITICAL",
            role=role_cfg.role,
            model_ids_attempted=tuple(attempted_models),
            disabled_conditional_fallback=disabled_fb_id,
            summary=(
                f"Safe stop triggered for role '{role_cfg.role}' on turn '{turn_type}': "
                f"all enabled qualified routes ({', '.join(attempted_models)}) failed or were blocked under R3 "
                f"({availability_states}). Conditional fallback '{disabled_fb_id}' remains disabled and was NOT dispatched."
            ),
            r3_availability_states=availability_states,
            remaining_blockers=(f"NO_QUALIFIED_ROUTE_AVAILABLE:{role_cfg.role}",),
            recommended_human_action=(
                "Inspect provider status/SSE logs, verify route recovery before retrying, and do NOT enable "
                f"disabled conditional fallback '{disabled_fb_id}' without fresh recovery + R3 >=3 qualification."
                if disabled_fb_id
                else "Inspect provider status/SSE logs and verify route recovery before resuming."
            ),
        )
        return None, False, alert

    def run_verified_workflow(
        self,
        *,
        role: str,
        task_id: str,
        prompt_context: str = "",
        requested_g1_action: str = "production_deployment_or_code_merge",
        sol_sandbox_runs: int = 1,
    ) -> WorkflowRunReport:
        role_cfg = self.config.get_role(role)
        observations: List[AttemptObservation] = []
        verifications: List[VerificationOutcome] = []

        # Turn 0: One-shot execution with R3 availability & failover enforcement
        res0, failover0, alert0 = self._dispatch_with_r3_failover(
            role=role_cfg.role,
            turn_type="oneshot",
            prompt_context=prompt_context,
            observations=observations,
        )
        if res0 is None:
            return WorkflowRunReport(
                status=WorkflowStatus.SAFE_STOP_NO_QUALIFIED_FALLBACK,
                role=role_cfg.role,
                task_id=task_id,
                active_model_id=None,
                failover_used=failover0,
                turns_executed=0,
                correction_turns_used=0,
                attempt_observations=tuple(observations),
                verification_history=(),
                operator_alert=alert0,
                human_approval_request=None,
                live_api_dispatches=self.live_api_dispatches,
                manual_patch_repairs=0,
            )

        v0 = self._verify(role_cfg.role, res0.response_text, res0.model_id, "oneshot", sol_sandbox_runs=sol_sandbox_runs)
        verifications.append(v0)
        active_model = res0.model_id
        failover_used = failover0
        turns_executed = 1
        correction_turns_used = 0
        latest_ver = v0

        # Bounded self-correction loop (max_correction_turns == 1, never manually repairing!)
        while (not latest_ver.passed_zero_blocker) and (correction_turns_used < self.config.max_correction_turns):
            correction_turns_used += 1
            corr_prompt = (
                f"{prompt_context}\n\n### Sanitized Verification Feedback\n{latest_ver.sanitized_feedback}"
            )
            res_c, failover_c, alert_c = self._dispatch_with_r3_failover(
                role=role_cfg.role,
                turn_type="correction",
                prompt_context=corr_prompt,
                observations=observations,
            )
            if res_c is None:
                return WorkflowRunReport(
                    status=WorkflowStatus.SAFE_STOP_NO_QUALIFIED_FALLBACK,
                    role=role_cfg.role,
                    task_id=task_id,
                    active_model_id=active_model,
                    failover_used=failover_used or failover_c,
                    turns_executed=turns_executed,
                    correction_turns_used=correction_turns_used,
                    attempt_observations=tuple(observations),
                    verification_history=tuple(verifications),
                    operator_alert=alert_c,
                    human_approval_request=None,
                    live_api_dispatches=self.live_api_dispatches,
                    manual_patch_repairs=0,
                )
            active_model = res_c.model_id
            failover_used = failover_used or failover_c
            turns_executed += 1
            vc_next = self._verify(
                role_cfg.role, res_c.response_text, res_c.model_id, "correction", sol_sandbox_runs=sol_sandbox_runs
            )
            verifications.append(vc_next)
            latest_ver = vc_next

        # Persistent blockers after bounded self-correction -> stop safely and alert human operator!
        if not latest_ver.passed_zero_blocker:
            cond_fb = role_cfg.conditional_fallback_candidate
            alert = OperatorAlert(
                alert_code="OPERATOR_ALERT_PERSISTENT_BLOCKERS",
                severity="HIGH",
                role=role_cfg.role,
                model_ids_attempted=tuple(dict.fromkeys(o.candidate_id for o in observations)),
                disabled_conditional_fallback=(cond_fb.model_id if (cond_fb and not cond_fb.enabled) else None),
                summary=(
                    f"Bounded self-correction ({correction_turns_used}/{self.config.max_correction_turns} turns) "
                    f"for role '{role_cfg.role}' on '{active_model}' ended with {latest_ver.blocker_count} blocker(s) "
                    f"(VC={latest_ver.vc}). Manual patch repair is disabled; human review required."
                ),
                r3_availability_states={active_model: AvailabilityStatus.REACHABLE.value},
                remaining_blockers=latest_ver.blockers,
                recommended_human_action=(
                    "Review deterministic verification diagnostics and remaining blockers manually; "
                    "do NOT apply or merge unverified output."
                ),
            )
            return WorkflowRunReport(
                status=WorkflowStatus.OPERATOR_ALERT_PERSISTENT_BLOCKERS,
                role=role_cfg.role,
                task_id=task_id,
                active_model_id=active_model,
                failover_used=failover_used,
                turns_executed=turns_executed,
                correction_turns_used=correction_turns_used,
                attempt_observations=tuple(observations),
                verification_history=tuple(verifications),
                operator_alert=alert,
                human_approval_request=None,
                live_api_dispatches=self.live_api_dispatches,
                manual_patch_repairs=0,
            )

        # Verified 0-blocker solution -> halt at Mandatory Human G1 Authorization Gate!
        approval_req = HumanApprovalRequest(
            action=requested_g1_action,
            role=role_cfg.role,
            model_id=active_model,
            verified_vc=latest_ver.vc,
            blocker_count=latest_ver.blocker_count,
            sandbox_deterministic=latest_ver.sandbox_deterministic,
            production_deployment_allowed=self.config.production_deployment_allowed,
            provisional_limitations=self.config.qualification_limitations,
            approved=False,
        )
        return WorkflowRunReport(
            status=WorkflowStatus.VERIFIED_READY_FOR_G1_APPROVAL,
            role=role_cfg.role,
            task_id=task_id,
            active_model_id=active_model,
            failover_used=failover_used,
            turns_executed=turns_executed,
            correction_turns_used=correction_turns_used,
            attempt_observations=tuple(observations),
            verification_history=tuple(verifications),
            operator_alert=None,
            human_approval_request=approval_req,
            live_api_dispatches=self.live_api_dispatches,
            manual_patch_repairs=0,
        )

    def _verify(
        self,
        role: str,
        response_text: str,
        model_id: str,
        turn_type: str,
        *,
        sol_sandbox_runs: int = 1,
    ) -> VerificationOutcome:
        if role == "luna":
            return verify_luna_output_v2(response_text, model_id=model_id, turn_type=turn_type)
        return verify_sol_output_v2(
            response_text, model_id=model_id, turn_type=turn_type, sandbox_runs=sol_sandbox_runs
        )

