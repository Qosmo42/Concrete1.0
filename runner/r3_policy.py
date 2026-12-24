"""Mandatory System Policy — R3: Three-Attempt Fairness Rule.

Permanent owner policy enforced as a mandatory scheduler and state-transition invariant
across every model, benchmark group, diagnostic campaign, and future evaluation.

Summary of mechanically enforced invariants:
  - Rule 1 (Operational Availability):
      * Never classify a model as DOWN or permanently failed.
      * Never classify a model as operationally unavailable on 1 or 2 recoverable failures.
      * Require 3 fresh, separately dispatched diagnostic attempts with bounded delays
        before establishing temporary route unavailability (TEMPORARILY_UNAVAILABLE).
      * Historical failures cannot satisfy fresh attempt requirements.
      * Preserve evidence for every attempt; any successful fresh attempt establishes
        current reachability (REACHABLE).
  - Rule 2 (Exceptions):
      * Never bypass safety screening, authentication, authorization, provider restrictions,
        unsupported endpoints, catalog unavailability, or financial safeguards.
      * Assign distinct BLOCKED_* statuses; never falsely count skipped/blocked checks
        as dispatched executed tests.
      * Require fresh authoritative recovery evidence before resuming a blocked candidate.
  - Rule 3 (Capability Evaluation):
      * Operational availability and engineering intelligence are separate measurements.
      * Require 3 independent evaluable responses before any final capability, stability,
        or competitive defeat judgment.
      * Transport failures are excluded from intelligence measurements.
      * Complete-but-incorrect solutions ARE evaluable and MUST be evaluated and scored.
      * Candidates with < 3 evaluable responses MUST remain INSUFFICIENT_EVIDENCE.
  - Rule 4 (Equal Opportunity):
      * Apply the identical policy to every candidate with zero provider favoritism.
      * Enforce round-robin scheduling and fresh contexts.
      * Mechanically refuse discretionary extra opportunities for one candidate while
        another eligible candidate still lacks required coverage.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
import time
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple


R3_REQUIRED_FRESH_ATTEMPTS: int = 3
R3_REQUIRED_EVALUABLE_RESPONSES: int = 3
R3_DEFAULT_MIN_DELAY_SECONDS: float = 5.0
R3_DEFAULT_MAX_DELAY_SECONDS: float = 120.0


class R3PolicyViolationError(RuntimeError):
    """Raised whenever a caller attempts an illegal R3 state transition or unfair dispatch."""


class AvailabilityStatus(str, Enum):
    """Operational availability states (strictly separated from capability judgments)."""

    UNPROBED = "UNPROBED"
    REACHABLE = "REACHABLE"
    RETRY_REQUIRED = "RETRY_REQUIRED"
    TEMPORARILY_UNAVAILABLE = "TEMPORARILY_UNAVAILABLE"

    # Rule 2: Separate non-bypassable BLOCKED statuses (never counted as 3 executed tests)
    BLOCKED_SAFETY_REFUSAL = "BLOCKED_SAFETY_REFUSAL"
    BLOCKED_AUTH = "BLOCKED_AUTH"
    BLOCKED_UNSUPPORTED_ENDPOINT = "BLOCKED_UNSUPPORTED_ENDPOINT"
    BLOCKED_CATALOG_UNAVAILABLE = "BLOCKED_CATALOG_UNAVAILABLE"
    BLOCKED_PROVIDER_RESTRICTION = "BLOCKED_PROVIDER_RESTRICTION"
    BLOCKED_FINANCIAL_SAFEGUARD = "BLOCKED_FINANCIAL_SAFEGUARD"


BLOCKED_AVAILABILITY_STATUSES = frozenset(
    {
        AvailabilityStatus.BLOCKED_SAFETY_REFUSAL,
        AvailabilityStatus.BLOCKED_AUTH,
        AvailabilityStatus.BLOCKED_UNSUPPORTED_ENDPOINT,
        AvailabilityStatus.BLOCKED_CATALOG_UNAVAILABLE,
        AvailabilityStatus.BLOCKED_PROVIDER_RESTRICTION,
        AvailabilityStatus.BLOCKED_FINANCIAL_SAFEGUARD,
    }
)

FORBIDDEN_PERMANENT_UNAVAILABLE_LABELS = frozenset(
    {
        "DOWN",
        "PERMANENTLY_UNAVAILABLE",
        "PERMANENT_FAILURE",
        "PERMANENT_MODEL_FAILURE",
        "MODEL_DEAD",
        "OFFLINE_PERMANENT",
    }
)


class AttemptOutcome(str, Enum):
    """Canonical classification of a single diagnostic or benchmark observation."""

    SUCCESS_DIAGNOSTIC = "SUCCESS_DIAGNOSTIC"
    SUCCESS_EVALUABLE = "SUCCESS_EVALUABLE"
    TRANSIENT_FAILURE = "TRANSIENT_FAILURE"

    BLOCKED_SAFETY_REFUSAL = "BLOCKED_SAFETY_REFUSAL"
    BLOCKED_AUTH = "BLOCKED_AUTH"
    BLOCKED_UNSUPPORTED_ENDPOINT = "BLOCKED_UNSUPPORTED_ENDPOINT"
    BLOCKED_CATALOG_UNAVAILABLE = "BLOCKED_CATALOG_UNAVAILABLE"
    BLOCKED_PROVIDER_RESTRICTION = "BLOCKED_PROVIDER_RESTRICTION"
    BLOCKED_FINANCIAL_SAFEGUARD = "BLOCKED_FINANCIAL_SAFEGUARD"

    RECOVERY_VERIFIED = "RECOVERY_VERIFIED"
    SKIPPED = "SKIPPED"


BLOCKED_ATTEMPT_OUTCOMES = frozenset(
    {
        AttemptOutcome.BLOCKED_SAFETY_REFUSAL,
        AttemptOutcome.BLOCKED_AUTH,
        AttemptOutcome.BLOCKED_UNSUPPORTED_ENDPOINT,
        AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE,
        AttemptOutcome.BLOCKED_PROVIDER_RESTRICTION,
        AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD,
    }
)

_OUTCOME_TO_BLOCKED_STATUS: Dict[AttemptOutcome, AvailabilityStatus] = {
    AttemptOutcome.BLOCKED_SAFETY_REFUSAL: AvailabilityStatus.BLOCKED_SAFETY_REFUSAL,
    AttemptOutcome.BLOCKED_AUTH: AvailabilityStatus.BLOCKED_AUTH,
    AttemptOutcome.BLOCKED_UNSUPPORTED_ENDPOINT: AvailabilityStatus.BLOCKED_UNSUPPORTED_ENDPOINT,
    AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE: AvailabilityStatus.BLOCKED_CATALOG_UNAVAILABLE,
    AttemptOutcome.BLOCKED_PROVIDER_RESTRICTION: AvailabilityStatus.BLOCKED_PROVIDER_RESTRICTION,
    AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD: AvailabilityStatus.BLOCKED_FINANCIAL_SAFEGUARD,
}


class CapabilityVerdict(str, Enum):
    """Engineering capability judgment states (strictly separated from availability)."""

    INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE"
    ELIGIBLE_FOR_JUDGMENT = "ELIGIBLE_FOR_JUDGMENT"


FINAL_CAPABILITY_JUDGMENTS = frozenset(
    {
        "COMPETITIVE_DEFEAT",
        "DEFEATED",
        "FINAL_DEFEATED",
        "FINAL_WINNER",
        "FINAL_RANKED",
        "QUALIFIED_PRIMARY",
        "QUALIFIED_FALLBACK",
        "CAPABILITY_DISQUALIFIED",
        "STABILITY_VERDICT",
        "NOT_SELECTED_FINAL",
    }
)


@dataclass(frozen=True)
class AttemptObservation:
    """Immutable, evidence-preserving record of one attempt or blocked/skipped check."""

    candidate_id: str
    attempt_id: str
    campaign_id: str
    outcome: AttemptOutcome
    dispatched: bool
    is_fresh: bool = True
    round_index: Optional[int] = None
    timestamp_utc: Optional[str] = None
    monotonic_ts: Optional[float] = None
    http_status: Optional[int] = None
    provider_request_id: Optional[str] = None
    error_message: Optional[str] = None
    is_solution_correct: Optional[bool] = None
    score: Optional[float] = None
    recovery_evidence_verified: bool = False
    evidence: Dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.candidate_id or not str(self.candidate_id).strip():
            raise R3PolicyViolationError("AttemptObservation requires a non-empty candidate_id.")
        if not self.attempt_id or not str(self.attempt_id).strip():
            raise R3PolicyViolationError("AttemptObservation requires a non-empty attempt_id.")
        if not self.campaign_id or not str(self.campaign_id).strip():
            raise R3PolicyViolationError("AttemptObservation requires a non-empty campaign_id.")
        if self.outcome == AttemptOutcome.SKIPPED and self.dispatched:
            raise R3PolicyViolationError(
                f"R3 violation: SKIPPED observation '{self.attempt_id}' for '{self.candidate_id}' "
                "cannot be marked dispatched=True."
            )
        if self.outcome == AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE and self.dispatched:
            raise R3PolicyViolationError(
                f"R3 violation: BLOCKED_CATALOG_UNAVAILABLE observation '{self.attempt_id}' for "
                f"'{self.candidate_id}' cannot be marked dispatched=True."
            )
        if self.outcome == AttemptOutcome.RECOVERY_VERIFIED:
            if self.dispatched:
                raise R3PolicyViolationError(
                    f"R3 violation: RECOVERY_VERIFIED observation '{self.attempt_id}' for "
                    f"'{self.candidate_id}' is a preflight check and cannot be marked dispatched=True."
                )
            if not self.recovery_evidence_verified:
                raise R3PolicyViolationError(
                    f"R3 violation: RECOVERY_VERIFIED observation '{self.attempt_id}' must have "
                    "recovery_evidence_verified=True."
                )
        if self.outcome in (AttemptOutcome.SUCCESS_DIAGNOSTIC, AttemptOutcome.SUCCESS_EVALUABLE) and not self.dispatched:
            raise R3PolicyViolationError(
                f"R3 violation: successful observation '{self.attempt_id}' for '{self.candidate_id}' "
                "must have dispatched=True."
            )


@dataclass(frozen=True)
class AvailabilityEvaluation:
    """Computed operational availability state under R3 Rules 1 and 2."""

    candidate_id: str
    status: AvailabilityStatus
    fresh_dispatched_attempts: int
    fresh_successes: int
    fresh_transient_failures: int
    historical_failures_ignored: int
    skipped_checks_ignored: int
    remaining_attempts_for_availability: int
    temporary_route_unavailability: bool
    permanent_model_failure: bool
    blocked: bool
    blocker_reason: Optional[str]
    evidence_count: int
    rationale: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "candidate_id": self.candidate_id,
            "status": self.status.value,
            "fresh_dispatched_attempts": self.fresh_dispatched_attempts,
            "fresh_successes": self.fresh_successes,
            "fresh_transient_failures": self.fresh_transient_failures,
            "historical_failures_ignored": self.historical_failures_ignored,
            "skipped_checks_ignored": self.skipped_checks_ignored,
            "remaining_attempts_for_availability": self.remaining_attempts_for_availability,
            "temporary_route_unavailability": self.temporary_route_unavailability,
            "permanent_model_failure": self.permanent_model_failure,
            "blocked": self.blocked,
            "blocker_reason": self.blocker_reason,
            "evidence_count": self.evidence_count,
            "rationale": self.rationale,
        }


@dataclass(frozen=True)
class CapabilityEvaluation:
    """Computed capability judgment readiness under R3 Rule 3."""

    candidate_id: str
    verdict: CapabilityVerdict
    evaluable_responses: int
    complete_incorrect_evaluated: int
    transport_failures_excluded: int
    skipped_excluded: int
    blocked_excluded: int
    required_evaluable_responses: int
    remaining_evaluable_needed: int
    can_declare_final_judgment: bool
    can_declare_competitive_defeat: bool
    mean_score: Optional[float]
    rationale: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "candidate_id": self.candidate_id,
            "verdict": self.verdict.value,
            "evaluable_responses": self.evaluable_responses,
            "complete_incorrect_evaluated": self.complete_incorrect_evaluated,
            "transport_failures_excluded": self.transport_failures_excluded,
            "skipped_excluded": self.skipped_excluded,
            "blocked_excluded": self.blocked_excluded,
            "required_evaluable_responses": self.required_evaluable_responses,
            "remaining_evaluable_needed": self.remaining_evaluable_needed,
            "can_declare_final_judgment": self.can_declare_final_judgment,
            "can_declare_competitive_defeat": self.can_declare_competitive_defeat,
            "mean_score": self.mean_score,
            "rationale": self.rationale,
        }


@dataclass(frozen=True)
class ScheduledSlot:
    """Next fair round-robin dispatch unit selected by R3RoundRobinScheduler."""

    round_index: int
    candidate_id: str
    attempt_number: int
    required_delay_seconds: float
    reason: str


def classify_provider_attempt_outcome(
    *,
    completed: bool,
    has_content: bool,
    http_status: Optional[int] = None,
    error_message: Optional[str] = None,
    catalog_available: bool = True,
    endpoint_supported: bool = True,
    settlement_status: str = "SETTLED",
    reconcile_action: Optional[str] = None,
    standard_tariff_verified: bool = True,
    is_evaluable_benchmark: bool = False,
    is_provider_error_stub: bool = False,
) -> Tuple[AttemptOutcome, str]:
    """Deterministically classifies an attempt under R3 Rules 1 and 2.

    Rule 2 exceptions (financial safeguards, catalog unavailability, auth/authorization,
    safety refusals, unsupported endpoints, provider restrictions) ALWAYS take precedence
    and are NEVER misclassified as recoverable transient failures.
    """
    err = str(error_message or "")
    err_l = err.lower()

    # Rule 2A: Financial safeguards
    if settlement_status != "SETTLED":
        return (
            AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD,
            f"Financial safeguard halt: quota settlement status is '{settlement_status}'.",
        )
    if reconcile_action == "DISCREPANCY_DETECTED":
        return (
            AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD,
            "Financial safeguard halt: inline billing vs quota ledger discrepancy detected.",
        )
    if not standard_tariff_verified:
        return (
            AttemptOutcome.BLOCKED_FINANCIAL_SAFEGUARD,
            "Financial safeguard halt: settled tariff violated Standard routing bounds.",
        )

    # Rule 2B: Catalog offering unavailable
    if not catalog_available:
        return (
            AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE,
            "Catalog offering unavailable (verified=false / no verified endpoints).",
        )

    # Rule 2C: Authentication / authorization restrictions
    if http_status in (401, 403) or any(
        tok in err_l
        for tok in (
            "unauthorized",
            "invalid api key",
            "invalid_api_key",
            "forbidden",
            "http 401",
            "http 403",
            "policy_account",
        )
    ):
        return (
            AttemptOutcome.BLOCKED_AUTH,
            f"Authentication or authorization block (HTTP {http_status}): {err[:240]}".strip(),
        )

    # Transient HTTP 503 moderation-service outage is explicitly recoverable (service outage, NOT refusal)
    is_transient_503_moderation_outage = http_status == 503 and (
        "policy_moderation_unavailable" in err_l
        or ("safety screening" in err_l and "temporarily unavailable" in err_l)
    )

    # Rule 2D: Explicit safety screening refusal / content policy block
    if not is_transient_503_moderation_outage and (
        http_status == 422
        or "safety screening" in err_l
        or "content_filter" in err_l
        or "policy_moderation" in err_l
        or "safety refusal" in err_l
    ):
        return (
            AttemptOutcome.BLOCKED_SAFETY_REFUSAL,
            f"Safety screening refusal (HTTP {http_status}): {err[:240]}".strip(),
        )

    # Rule 2E: Unsupported endpoint
    if (
        not endpoint_supported
        or http_status in (404, 405)
        or "unsupported endpoint" in err_l
        or "model_not_found" in err_l
    ):
        return (
            AttemptOutcome.BLOCKED_UNSUPPORTED_ENDPOINT,
            f"Unsupported endpoint or unavailable route (HTTP {http_status}): {err[:240]}".strip(),
        )

    # Rule 2F: Other non-bypassable client/provider restrictions (HTTP 400/402/451)
    if http_status in (400, 402, 451):
        return (
            AttemptOutcome.BLOCKED_PROVIDER_RESTRICTION,
            f"Provider restriction or non-retryable client error (HTTP {http_status}): {err[:240]}".strip(),
        )

    # Completed usable response (note: complete-but-incorrect solutions STILL count here!)
    if completed and has_content and not is_provider_error_stub:
        if is_evaluable_benchmark:
            return AttemptOutcome.SUCCESS_EVALUABLE, "Completed evaluable response."
        return AttemptOutcome.SUCCESS_DIAGNOSTIC, "Completed diagnostic response."

    # Rule 1: Recoverable transport/provider outages, timeouts, incomplete streams, model_unavailable
    if is_transient_503_moderation_outage:
        return (
            AttemptOutcome.TRANSIENT_FAILURE,
            "Transient HTTP 503 safety-screening service outage (recoverable).",
        )
    if is_provider_error_stub:
        return (
            AttemptOutcome.TRANSIENT_FAILURE,
            "Recoverable provider fallback error stub emitted instead of model output.",
        )
    if http_status in (408, 429, 500, 502, 503, 504, 520, 522, 524):
        return (
            AttemptOutcome.TRANSIENT_FAILURE,
            f"Recoverable transient provider/gateway error (HTTP {http_status}).",
        )
    if (
        http_status is None
        or "timeout" in err_l
        or "timed out" in err_l
        or "connection" in err_l
        or "reset" in err_l
        or "incomplete" in err_l
        or "premature" in err_l
        or "empty" in err_l
        or "model_unavailable" in err_l
        or "temporarily unavailable" in err_l
        or "provider error" in err_l
        or "response.failed" in err_l
        or "response.incomplete" in err_l
    ):
        return (
            AttemptOutcome.TRANSIENT_FAILURE,
            f"Recoverable transport/stream/temporary unavailability failure: {err[:240]}".strip(),
        )

    return (
        AttemptOutcome.BLOCKED_PROVIDER_RESTRICTION,
        f"Unclassified non-recoverable failure (HTTP {http_status}): {err[:240]}".strip(),
    )


def _is_fresh_for_campaign(obs: AttemptObservation, active_campaign_id: Optional[str]) -> bool:
    if not obs.is_fresh:
        return False
    if active_campaign_id is not None and obs.campaign_id != active_campaign_id:
        return False
    return True


def evaluate_availability_state(
    candidate_id: str,
    observations: Sequence[AttemptObservation],
    *,
    active_campaign_id: Optional[str] = None,
    required_attempts: int = R3_REQUIRED_FRESH_ATTEMPTS,
) -> AvailabilityEvaluation:
    """Computes operational availability strictly enforcing R3 Rules 1 & 2.

    - Historical observations (`is_fresh=False` or from another campaign) NEVER satisfy
      fresh attempt requirements.
    - Skipped observations (`dispatched=False`) NEVER count as dispatched attempts.
    - Explicit Rule 2 blockers receive separate `BLOCKED_*` statuses unless superseded
      by verified fresh authoritative recovery evidence.
    - Any fresh successful attempt establishes `REACHABLE`.
    - 1 or 2 fresh transient failures produce `RETRY_REQUIRED` (NEVER unavailable / DOWN).
    - >= 3 fresh dispatched transient failures produce `TEMPORARILY_UNAVAILABLE`
      (`temporary_route_unavailability=True`, `permanent_model_failure=False`).
    """
    if required_attempts < R3_REQUIRED_FRESH_ATTEMPTS:
        raise R3PolicyViolationError(
            f"R3 requires at least {R3_REQUIRED_FRESH_ATTEMPTS} fresh attempts; got {required_attempts}."
        )

    cand_obs = [o for o in observations if o.candidate_id == candidate_id]
    fresh_obs: List[AttemptObservation] = []
    historical_failures_ignored = 0

    for obs in cand_obs:
        if _is_fresh_for_campaign(obs, active_campaign_id):
            fresh_obs.append(obs)
        else:
            if obs.outcome == AttemptOutcome.TRANSIENT_FAILURE or obs.outcome in BLOCKED_ATTEMPT_OUTCOMES:
                historical_failures_ignored += 1

    fresh_dispatched = [o for o in fresh_obs if o.dispatched]
    skipped_checks_ignored = sum(
        1 for o in fresh_obs if (not o.dispatched and o.outcome != AttemptOutcome.RECOVERY_VERIFIED)
    )

    # Track whether an active Rule 2 blocker is currently in force
    active_blocker: Optional[Tuple[AvailabilityStatus, str]] = None
    for obs in fresh_obs:
        if obs.outcome in _OUTCOME_TO_BLOCKED_STATUS:
            active_blocker = (
                _OUTCOME_TO_BLOCKED_STATUS[obs.outcome],
                obs.error_message or f"Blocked with {obs.outcome.value}",
            )
        elif obs.recovery_evidence_verified and (
            obs.outcome == AttemptOutcome.RECOVERY_VERIFIED or obs.dispatched
        ):
            active_blocker = None

    fresh_successes = sum(
        1
        for o in fresh_dispatched
        if o.outcome in (AttemptOutcome.SUCCESS_DIAGNOSTIC, AttemptOutcome.SUCCESS_EVALUABLE)
    )
    fresh_transient_failures = sum(
        1 for o in fresh_dispatched if o.outcome == AttemptOutcome.TRANSIENT_FAILURE
    )

    if active_blocker is not None:
        b_status, b_reason = active_blocker
        return AvailabilityEvaluation(
            candidate_id=candidate_id,
            status=b_status,
            fresh_dispatched_attempts=len(fresh_dispatched),
            fresh_successes=fresh_successes,
            fresh_transient_failures=fresh_transient_failures,
            historical_failures_ignored=historical_failures_ignored,
            skipped_checks_ignored=skipped_checks_ignored,
            remaining_attempts_for_availability=0,
            temporary_route_unavailability=False,
            permanent_model_failure=False,
            blocked=True,
            blocker_reason=b_reason,
            evidence_count=len(fresh_obs),
            rationale=(
                f"{candidate_id} is {b_status.value} ({b_reason}). "
                "Blocked status is kept separate and never counted as executed tests."
            ),
        )

    if fresh_successes >= 1:
        return AvailabilityEvaluation(
            candidate_id=candidate_id,
            status=AvailabilityStatus.REACHABLE,
            fresh_dispatched_attempts=len(fresh_dispatched),
            fresh_successes=fresh_successes,
            fresh_transient_failures=fresh_transient_failures,
            historical_failures_ignored=historical_failures_ignored,
            skipped_checks_ignored=skipped_checks_ignored,
            remaining_attempts_for_availability=0,
            temporary_route_unavailability=False,
            permanent_model_failure=False,
            blocked=False,
            blocker_reason=None,
            evidence_count=len(fresh_obs),
            rationale=(
                f"{candidate_id} is REACHABLE ({fresh_successes}/{len(fresh_dispatched)} "
                f"fresh dispatched attempt(s) succeeded)."
            ),
        )

    if fresh_transient_failures >= required_attempts:
        return AvailabilityEvaluation(
            candidate_id=candidate_id,
            status=AvailabilityStatus.TEMPORARILY_UNAVAILABLE,
            fresh_dispatched_attempts=len(fresh_dispatched),
            fresh_successes=0,
            fresh_transient_failures=fresh_transient_failures,
            historical_failures_ignored=historical_failures_ignored,
            skipped_checks_ignored=skipped_checks_ignored,
            remaining_attempts_for_availability=0,
            temporary_route_unavailability=True,
            permanent_model_failure=False,
            blocked=False,
            blocker_reason=None,
            evidence_count=len(fresh_obs),
            rationale=(
                f"{candidate_id} is TEMPORARILY_UNAVAILABLE on the tested provider route after "
                f"{fresh_transient_failures} documented fresh dispatched recoverable failures "
                "(temporary route unavailability, NOT permanent model failure)."
            ),
        )

    if fresh_transient_failures > 0:
        rem = required_attempts - fresh_transient_failures
        return AvailabilityEvaluation(
            candidate_id=candidate_id,
            status=AvailabilityStatus.RETRY_REQUIRED,
            fresh_dispatched_attempts=len(fresh_dispatched),
            fresh_successes=0,
            fresh_transient_failures=fresh_transient_failures,
            historical_failures_ignored=historical_failures_ignored,
            skipped_checks_ignored=skipped_checks_ignored,
            remaining_attempts_for_availability=rem,
            temporary_route_unavailability=False,
            permanent_model_failure=False,
            blocked=False,
            blocker_reason=None,
            evidence_count=len(fresh_obs),
            rationale=(
                f"{candidate_id} has {fresh_transient_failures}/{required_attempts} fresh "
                f"recoverable failure(s); cannot be marked unavailable ({rem} fresh attempt(s) remaining)."
            ),
        )

    return AvailabilityEvaluation(
        candidate_id=candidate_id,
        status=AvailabilityStatus.UNPROBED,
        fresh_dispatched_attempts=0,
        fresh_successes=0,
        fresh_transient_failures=0,
        historical_failures_ignored=historical_failures_ignored,
        skipped_checks_ignored=skipped_checks_ignored,
        remaining_attempts_for_availability=required_attempts,
        temporary_route_unavailability=False,
        permanent_model_failure=False,
        blocked=False,
        blocker_reason=None,
        evidence_count=len(fresh_obs),
        rationale=(
            f"{candidate_id} has 0 fresh dispatched diagnostic attempts "
            f"(historical_failures_ignored={historical_failures_ignored}, "
            f"skipped_checks_ignored={skipped_checks_ignored})."
        ),
    )


def assert_can_resume_blocked_candidate(
    candidate_id: str,
    blocker_status: AvailabilityStatus,
    recovery_evidence: Optional[Dict[str, Any]],
) -> None:
    """Enforces Rule 2: blocked candidates cannot resume without fresh authoritative evidence."""
    if blocker_status not in BLOCKED_AVAILABILITY_STATUSES:
        return
    if not isinstance(recovery_evidence, dict) or not recovery_evidence:
        raise R3PolicyViolationError(
            f"R3 Rule 2 violation: cannot resume {candidate_id} from {blocker_status.value} "
            "without fresh authoritative recovery evidence."
        )
    if recovery_evidence.get("bypass_requested") is True:
        raise R3PolicyViolationError(
            f"R3 Rule 2 violation: bypassing {blocker_status.value} for {candidate_id} is prohibited."
        )
    if recovery_evidence.get("verified") is not True:
        raise R3PolicyViolationError(
            f"R3 Rule 2 violation: recovery evidence for {candidate_id} ({blocker_status.value}) "
            "must have verified=True."
        )
    source = str(recovery_evidence.get("authoritative_source") or "").strip()
    checked_at = str(recovery_evidence.get("checked_at_utc") or "").strip()
    if not source or not checked_at:
        raise R3PolicyViolationError(
            f"R3 Rule 2 violation: recovery evidence for {candidate_id} ({blocker_status.value}) "
            "requires non-empty 'authoritative_source' and 'checked_at_utc'."
        )


def assert_valid_availability_transition(
    candidate_id: str,
    target_status: Any,
    observations: Sequence[AttemptObservation],
    *,
    active_campaign_id: Optional[str] = None,
    required_attempts: int = R3_REQUIRED_FRESH_ATTEMPTS,
    recovery_evidence: Optional[Dict[str, Any]] = None,
) -> AvailabilityEvaluation:
    """Mandatory state-transition invariant for operational availability (Rules 1 & 2).

    Raises R3PolicyViolationError on ANY illegal transition:
      - Declaring DOWN / permanent failure.
      - Declaring TEMPORARILY_UNAVAILABLE with < 3 fresh dispatched recoverable failures.
      - Counting historical failures or skipped checks toward the 3 fresh attempts.
      - Declaring REACHABLE without at least 1 fresh successful attempt.
      - Bypassing a Rule 2 BLOCKED_* status without fresh authoritative recovery evidence.
    """
    raw_label = (
        target_status.value
        if isinstance(target_status, AvailabilityStatus)
        else str(target_status or "").strip().upper()
    )
    if raw_label in FORBIDDEN_PERMANENT_UNAVAILABLE_LABELS:
        raise R3PolicyViolationError(
            f"R3 Rule 1 violation: forbidden permanent status '{raw_label}' for '{candidate_id}'. "
            "Three failed attempts establish TEMPORARILY_UNAVAILABLE on the tested route, NEVER DOWN."
        )

    try:
        target_enum = (
            target_status
            if isinstance(target_status, AvailabilityStatus)
            else AvailabilityStatus(raw_label)
        )
    except ValueError as exc:
        raise R3PolicyViolationError(
            f"Unknown R3 availability status '{target_status}' for '{candidate_id}'."
        ) from exc

    computed = evaluate_availability_state(
        candidate_id,
        observations,
        active_campaign_id=active_campaign_id,
        required_attempts=required_attempts,
    )

    if computed.blocked and target_enum not in BLOCKED_AVAILABILITY_STATUSES:
        assert_can_resume_blocked_candidate(candidate_id, computed.status, recovery_evidence)

    if target_enum == AvailabilityStatus.TEMPORARILY_UNAVAILABLE:
        if computed.blocked:
            raise R3PolicyViolationError(
                f"R3 Rule 2 violation: '{candidate_id}' is {computed.status.value} and must NOT "
                "be transitioned to TEMPORARILY_UNAVAILABLE or counted as 3 executed tests."
            )
        if computed.fresh_successes > 0:
            raise R3PolicyViolationError(
                f"R3 Rule 1 violation: '{candidate_id}' has {computed.fresh_successes} fresh "
                "successful attempt(s) and must be REACHABLE, not TEMPORARILY_UNAVAILABLE."
            )
        if computed.fresh_transient_failures < required_attempts:
            raise R3PolicyViolationError(
                f"R3 Rule 1 violation: cannot mark '{candidate_id}' TEMPORARILY_UNAVAILABLE with only "
                f"{computed.fresh_transient_failures}/{required_attempts} fresh dispatched transient "
                f"failures (historical_ignored={computed.historical_failures_ignored}, "
                f"skipped_ignored={computed.skipped_checks_ignored})."
            )

    if target_enum == AvailabilityStatus.REACHABLE and computed.fresh_successes < 1:
        raise R3PolicyViolationError(
            f"R3 Rule 1 violation: cannot mark '{candidate_id}' REACHABLE with 0 fresh successful attempts."
        )

    return computed


def evaluate_capability_state(
    candidate_id: str,
    observations: Sequence[AttemptObservation],
    *,
    active_campaign_id: Optional[str] = None,
    required_evaluable: int = R3_REQUIRED_EVALUABLE_RESPONSES,
) -> CapabilityEvaluation:
    """Computes capability judgment eligibility strictly enforcing R3 Rule 3.

    - Only dispatched SUCCESS_EVALUABLE observations count toward intelligence judgment.
    - Complete-but-incorrect solutions ARE evaluable and MUST be scored.
    - Transport failures, skipped checks, and Rule 2 blockers are strictly excluded.
    - Fewer than 3 evaluable responses MUST remain INSUFFICIENT_EVIDENCE.
    """
    if required_evaluable < R3_REQUIRED_EVALUABLE_RESPONSES:
        raise R3PolicyViolationError(
            f"R3 Rule 3 requires at least {R3_REQUIRED_EVALUABLE_RESPONSES} independent evaluable "
            f"responses; got {required_evaluable}."
        )

    cand_obs = [
        o
        for o in observations
        if o.candidate_id == candidate_id and _is_fresh_for_campaign(o, active_campaign_id)
    ]

    evaluable_obs = [
        o
        for o in cand_obs
        if o.dispatched and o.outcome == AttemptOutcome.SUCCESS_EVALUABLE
    ]
    complete_incorrect = sum(1 for o in evaluable_obs if o.is_solution_correct is False)
    transport_excluded = sum(
        1 for o in cand_obs if o.dispatched and o.outcome == AttemptOutcome.TRANSIENT_FAILURE
    )
    skipped_excluded = sum(1 for o in cand_obs if not o.dispatched or o.outcome == AttemptOutcome.SKIPPED)
    blocked_excluded = sum(
        1 for o in cand_obs if o.dispatched and o.outcome in BLOCKED_ATTEMPT_OUTCOMES
    )

    scores = [float(o.score) for o in evaluable_obs if o.score is not None]
    mean_score = round(sum(scores) / len(scores), 4) if scores else None

    n_eval = len(evaluable_obs)
    if n_eval < required_evaluable:
        rem = required_evaluable - n_eval
        return CapabilityEvaluation(
            candidate_id=candidate_id,
            verdict=CapabilityVerdict.INSUFFICIENT_EVIDENCE,
            evaluable_responses=n_eval,
            complete_incorrect_evaluated=complete_incorrect,
            transport_failures_excluded=transport_excluded,
            skipped_excluded=skipped_excluded,
            blocked_excluded=blocked_excluded,
            required_evaluable_responses=required_evaluable,
            remaining_evaluable_needed=rem,
            can_declare_final_judgment=False,
            can_declare_competitive_defeat=False,
            mean_score=mean_score,
            rationale=(
                f"{candidate_id} remains INSUFFICIENT_EVIDENCE ({n_eval}/{required_evaluable} "
                f"independent evaluable responses; {transport_excluded} transport failure(s) "
                "excluded from intelligence measurement)."
            ),
        )

    return CapabilityEvaluation(
        candidate_id=candidate_id,
        verdict=CapabilityVerdict.ELIGIBLE_FOR_JUDGMENT,
        evaluable_responses=n_eval,
        complete_incorrect_evaluated=complete_incorrect,
        transport_failures_excluded=transport_excluded,
        skipped_excluded=skipped_excluded,
        blocked_excluded=blocked_excluded,
        required_evaluable_responses=required_evaluable,
        remaining_evaluable_needed=0,
        can_declare_final_judgment=True,
        can_declare_competitive_defeat=True,
        mean_score=mean_score,
        rationale=(
            f"{candidate_id} has {n_eval}/{required_evaluable} independent evaluable responses "
            f"(including {complete_incorrect} complete-but-incorrect scored solution(s)) and is "
            "eligible for final capability/stability judgment."
        ),
    )


def assert_valid_capability_judgment(
    candidate_id: str,
    target_judgment: str,
    observations: Sequence[AttemptObservation],
    *,
    active_campaign_id: Optional[str] = None,
    required_evaluable: int = R3_REQUIRED_EVALUABLE_RESPONSES,
) -> CapabilityEvaluation:
    """Enforces Rule 3: insufficient capability evidence can NEVER produce a final defeat."""
    cap = evaluate_capability_state(
        candidate_id,
        observations,
        active_campaign_id=active_campaign_id,
        required_evaluable=required_evaluable,
    )
    norm_judgment = str(target_judgment or "").strip().upper()
    if norm_judgment in FINAL_CAPABILITY_JUDGMENTS and not cap.can_declare_final_judgment:
        raise R3PolicyViolationError(
            f"R3 Rule 3 violation: cannot assign final capability judgment '{norm_judgment}' to "
            f"'{candidate_id}' with only {cap.evaluable_responses}/{cap.required_evaluable_responses} "
            "independent evaluable responses. Candidate MUST remain INSUFFICIENT_EVIDENCE."
        )
    return cap


class R3RoundRobinScheduler:
    """Mandatory provider-neutral round-robin scheduler enforcing R3 Rules 1, 2, 4, and 5.

    Supports:
      - `mode="diagnostic"`: targets `target_observations` (default 3) fresh dispatched
        observations per eligible candidate (including successful candidates) in strict
        round-robin order (`round 1` -> `round 2` -> `round 3`) with bounded inter-attempt
        delays.
      - `mode="benchmark"`: targets `target_observations` (default 3) independent evaluable
        waves per eligible candidate, allowing up to `R3_REQUIRED_FRESH_ATTEMPTS` (3)
        recoverable transient attempts per wave slot while enforcing strict wave barriers
        and fewest-evaluable priority.
    """

    def __init__(
        self,
        candidate_order: Sequence[str],
        campaign_id: str,
        *,
        mode: str = "diagnostic",
        target_observations: int = R3_REQUIRED_FRESH_ATTEMPTS,
        min_delay_seconds: float = R3_DEFAULT_MIN_DELAY_SECONDS,
        max_delay_seconds: float = R3_DEFAULT_MAX_DELAY_SECONDS,
        initial_observations: Optional[Iterable[AttemptObservation]] = None,
    ) -> None:
        if mode not in ("diagnostic", "benchmark"):
            raise ValueError(f"Unsupported scheduler mode: {mode!r}")
        if target_observations < R3_REQUIRED_FRESH_ATTEMPTS:
            raise R3PolicyViolationError(
                f"R3 requires target_observations >= {R3_REQUIRED_FRESH_ATTEMPTS}; got {target_observations}."
            )
        if min_delay_seconds < 0.0 or max_delay_seconds < min_delay_seconds:
            raise ValueError("Invalid bounded delay range for R3RoundRobinScheduler.")
        deduped: List[str] = []
        for cid in candidate_order:
            if cid not in deduped:
                deduped.append(cid)
        if not deduped:
            raise ValueError("R3RoundRobinScheduler requires at least one candidate.")

        self.candidate_order: List[str] = deduped
        self.campaign_id: str = campaign_id
        self.mode: str = mode
        self.target_observations: int = target_observations
        self.min_delay_seconds: float = float(min_delay_seconds)
        self.max_delay_seconds: float = float(max_delay_seconds)
        self._observations: List[AttemptObservation] = []
        if initial_observations:
            for obs in initial_observations:
                self.record_observation(obs)

    @property
    def observations(self) -> Tuple[AttemptObservation, ...]:
        return tuple(self._observations)

    def record_observation(self, obs: AttemptObservation) -> None:
        """Appends immutable observation evidence (never deletes or overwrites prior attempts)."""
        if obs.candidate_id not in self.candidate_order:
            raise R3PolicyViolationError(
                f"Candidate '{obs.candidate_id}' is not registered in scheduler roster."
            )
        self._observations.append(obs)

    def record_blocked_skip(
        self,
        *,
        candidate_id: str,
        attempt_id: str,
        blocker_outcome: AttemptOutcome,
        reason: str,
        timestamp_utc: Optional[str] = None,
        monotonic_ts: Optional[float] = None,
        evidence: Optional[Dict[str, Any]] = None,
    ) -> AttemptObservation:
        """Records a non-dispatched Rule 2 blocker check (NEVER counts as a dispatched attempt)."""
        if blocker_outcome not in BLOCKED_ATTEMPT_OUTCOMES and blocker_outcome != AttemptOutcome.SKIPPED:
            raise R3PolicyViolationError(
                f"record_blocked_skip requires a BLOCKED_* or SKIPPED outcome, got {blocker_outcome}."
            )
        obs = AttemptObservation(
            candidate_id=candidate_id,
            attempt_id=attempt_id,
            campaign_id=self.campaign_id,
            outcome=blocker_outcome,
            dispatched=False,
            is_fresh=True,
            timestamp_utc=timestamp_utc,
            monotonic_ts=monotonic_ts,
            error_message=reason,
            evidence=dict(evidence or {}),
        )
        self.record_observation(obs)
        return obs

    def record_recovery_verified(
        self,
        *,
        candidate_id: str,
        attempt_id: str,
        recovery_evidence: Dict[str, Any],
        timestamp_utc: Optional[str] = None,
        monotonic_ts: Optional[float] = None,
    ) -> AttemptObservation:
        """Records verified fresh authoritative recovery evidence to unblock a Rule 2 blocker.

        Never counts as a dispatched attempt (`dispatched=False`).
        """
        avail = self.availability_for(candidate_id)
        if avail.blocked:
            assert_can_resume_blocked_candidate(candidate_id, avail.status, recovery_evidence)
        obs = AttemptObservation(
            candidate_id=candidate_id,
            attempt_id=attempt_id,
            campaign_id=self.campaign_id,
            outcome=AttemptOutcome.RECOVERY_VERIFIED,
            dispatched=False,
            is_fresh=True,
            timestamp_utc=timestamp_utc or str(recovery_evidence.get("checked_at_utc") or ""),
            monotonic_ts=monotonic_ts,
            recovery_evidence_verified=True,
            evidence=dict(recovery_evidence),
        )
        self.record_observation(obs)
        return obs

    def fresh_dispatched_for(self, candidate_id: str) -> List[AttemptObservation]:
        return [
            o
            for o in self._observations
            if o.candidate_id == candidate_id
            and _is_fresh_for_campaign(o, self.campaign_id)
            and o.dispatched
        ]

    def availability_for(self, candidate_id: str) -> AvailabilityEvaluation:
        return evaluate_availability_state(
            candidate_id,
            self._observations,
            active_campaign_id=self.campaign_id,
            required_attempts=R3_REQUIRED_FRESH_ATTEMPTS,
        )

    def capability_for(self, candidate_id: str) -> CapabilityEvaluation:
        return evaluate_capability_state(
            candidate_id,
            self._observations,
            active_campaign_id=self.campaign_id,
            required_evaluable=R3_REQUIRED_EVALUABLE_RESPONSES,
        )

    def _compute_bounded_delay(
        self,
        candidate_id: str,
        now_monotonic: Optional[float],
    ) -> float:
        dispatched = self.fresh_dispatched_for(candidate_id)
        if not dispatched:
            return 0.0
        last = dispatched[-1]
        # Bounded delay between repeated attempts (exponential backoff capped at max_delay_seconds
        # after recoverable failures; base min_delay_seconds between fresh diagnostic repetitions)
        consecutive_failures = 0
        for obs in reversed(dispatched):
            if obs.outcome == AttemptOutcome.TRANSIENT_FAILURE:
                consecutive_failures += 1
            else:
                break
        if consecutive_failures > 0:
            target_delay = min(
                self.max_delay_seconds,
                self.min_delay_seconds * (2 ** (consecutive_failures - 1)),
            )
        else:
            target_delay = self.min_delay_seconds

        if now_monotonic is None or last.monotonic_ts is None:
            return round(target_delay, 3)
        elapsed = max(0.0, now_monotonic - last.monotonic_ts)
        return round(max(0.0, target_delay - elapsed), 3)

    def _active_eligible_non_blocked(self, eligible_candidates: Sequence[str]) -> List[str]:
        elig_set = set(eligible_candidates)
        out: List[str] = []
        for cid in self.candidate_order:
            if cid not in elig_set:
                continue
            avail = self.availability_for(cid)
            if avail.blocked:
                continue
            out.append(cid)
        return out

    def assert_no_discretionary_bias(
        self,
        eligible_candidates: Sequence[str],
        proposed_candidate_id: str,
    ) -> None:
        """Mechanically rejects giving an extra opportunity to one candidate while another
        eligible non-blocked candidate still lacks required coverage (Rule 4)."""
        active = self._active_eligible_non_blocked(eligible_candidates)
        if proposed_candidate_id not in active:
            avail = self.availability_for(proposed_candidate_id)
            if avail.blocked:
                raise R3PolicyViolationError(
                    f"R3 Rule 2 violation: cannot dispatch blocked candidate '{proposed_candidate_id}' "
                    f"({avail.status.value}) without fresh authoritative recovery evidence."
                )
            raise R3PolicyViolationError(
                f"Candidate '{proposed_candidate_id}' is not in eligible candidate set."
            )

        if self.mode == "diagnostic":
            counts = {cid: len(self.fresh_dispatched_for(cid)) for cid in active}
            prop_cnt = counts[proposed_candidate_id]
            min_cnt = min(counts.values())
            if prop_cnt >= self.target_observations and any(
                c < self.target_observations for c in counts.values()
            ):
                raise R3PolicyViolationError(
                    f"R3 Rule 4 violation: cannot grant extra discretionary attempt to "
                    f"'{proposed_candidate_id}' ({prop_cnt}/{self.target_observations}) while "
                    f"other eligible candidates lack required coverage ({counts})."
                )
            if prop_cnt > min_cnt:
                lagging = [cid for cid, cnt in counts.items() if cnt == min_cnt]
                raise R3PolicyViolationError(
                    f"R3 Rule 4 violation: round-robin fairness breached — cannot dispatch "
                    f"attempt #{prop_cnt + 1} for '{proposed_candidate_id}' while {lagging} "
                    f"still have only {min_cnt} fresh dispatched attempt(s)."
                )
        else:
            # Benchmark mode: ensure no candidate advances to wave w+1 while another eligible
            # candidate has fewer completed/terminal waves
            wave_counts: Dict[str, int] = {}
            for cid in active:
                done_waves = 0
                for w in range(1, self.target_observations + 1):
                    if self._is_benchmark_wave_terminal(cid, w):
                        done_waves += 1
                    else:
                        break
                wave_counts[cid] = done_waves
            prop_w = wave_counts[proposed_candidate_id]
            min_w = min(wave_counts.values())
            if prop_w > min_w:
                lagging = [cid for cid, w in wave_counts.items() if w == min_w]
                raise R3PolicyViolationError(
                    f"R3 Rule 4 violation: cannot advance '{proposed_candidate_id}' to wave "
                    f"{prop_w + 1} while eligible candidate(s) {lagging} have not completed wave {min_w + 1}."
                )

    def _is_benchmark_wave_terminal(self, candidate_id: str, wave: int) -> bool:
        slot = [
            o
            for o in self.fresh_dispatched_for(candidate_id)
            if o.round_index == wave
        ]
        if any(o.outcome == AttemptOutcome.SUCCESS_EVALUABLE for o in slot):
            return True
        if any(o.outcome in BLOCKED_ATTEMPT_OUTCOMES for o in slot):
            return True
        transient_cnt = sum(1 for o in slot if o.outcome == AttemptOutcome.TRANSIENT_FAILURE)
        return transient_cnt >= R3_REQUIRED_FRESH_ATTEMPTS

    def select_next(
        self,
        eligible_candidates: Sequence[str],
        *,
        now_monotonic: Optional[float] = None,
    ) -> Optional[ScheduledSlot]:
        """Selects the next fair round-robin dispatch slot, or None when complete."""
        active = self._active_eligible_non_blocked(eligible_candidates)
        if not active:
            return None

        if self.mode == "diagnostic":
            for round_idx in range(1, self.target_observations + 1):
                pending: List[Tuple[int, int, str]] = []
                for order_idx, cid in enumerate(active):
                    cnt = len(self.fresh_dispatched_for(cid))
                    if cnt < round_idx:
                        pending.append((cnt, order_idx, cid))
                if pending:
                    pending.sort()
                    cnt, _, chosen_cid = pending[0]
                    self.assert_no_discretionary_bias(eligible_candidates, chosen_cid)
                    delay = self._compute_bounded_delay(chosen_cid, now_monotonic)
                    return ScheduledSlot(
                        round_index=round_idx,
                        candidate_id=chosen_cid,
                        attempt_number=cnt + 1,
                        required_delay_seconds=delay,
                        reason=(
                            f"R3 round-robin diagnostic round {round_idx}/{self.target_observations} "
                            f"(fresh attempt #{cnt + 1} for {chosen_cid})."
                        ),
                    )
            return None

        # Benchmark wave mode: wave 1 -> wave 2 -> wave 3 with fewest-evaluable priority
        for wave in range(1, self.target_observations + 1):
            pending_bm: List[Tuple[int, int, int, str, int]] = []
            for order_idx, cid in enumerate(active):
                if self._is_benchmark_wave_terminal(cid, wave):
                    continue
                slot = [o for o in self.fresh_dispatched_for(cid) if o.round_index == wave]
                attempt_num = len(slot) + 1
                if attempt_num > R3_REQUIRED_FRESH_ATTEMPTS:
                    continue
                eval_cnt = sum(
                    1
                    for o in self.fresh_dispatched_for(cid)
                    if o.outcome == AttemptOutcome.SUCCESS_EVALUABLE
                )
                disp_cnt = len(self.fresh_dispatched_for(cid))
                pending_bm.append((eval_cnt, disp_cnt, order_idx, cid, attempt_num))
            if pending_bm:
                pending_bm.sort()
                _, _, _, chosen_cid, attempt_num = pending_bm[0]
                self.assert_no_discretionary_bias(eligible_candidates, chosen_cid)
                delay = self._compute_bounded_delay(chosen_cid, now_monotonic)
                return ScheduledSlot(
                    round_index=wave,
                    candidate_id=chosen_cid,
                    attempt_number=attempt_num,
                    required_delay_seconds=delay,
                    reason=(
                        f"R3 round-robin benchmark wave {wave}/{self.target_observations} "
                        f"(attempt {attempt_num}/{R3_REQUIRED_FRESH_ATTEMPTS} for {chosen_cid})."
                    ),
                )
        return None


def wait_bounded_delay(delay_seconds: float, sleep_fn=time.sleep) -> float:
    """Sleeps for a bounded non-negative delay and returns the actual delay requested."""
    bounded = max(0.0, min(float(delay_seconds), R3_DEFAULT_MAX_DELAY_SECONDS))
    if bounded > 0.0:
        sleep_fn(bounded)
    return bounded

