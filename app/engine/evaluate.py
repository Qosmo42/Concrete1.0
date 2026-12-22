"""evaluate(snapshot, now, memory) -> Decision.

Pure and deterministic: injected clock only, no I/O, no wall-clock reads, no
randomness. Idempotent for duplicate or older ``evidenceSeq`` and never
regresses on an older ``observedAt``.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from .explain import build_explain
from .fog import AIRPORT_BY_STATION, FogAssessment, assess_fog, unavailable_fog
from .next_service import NextServiceResult, rank_next_services, to_next_service_info
from .platform import WalkEstimate, platform_walk, resolve_platform
from .risk import (
    DEFAULT_SIGMA_ARR_OBSERVED_SEC,
    DEFAULT_SIGMA_ARR_SCHEDULED_SEC,
    DEFAULT_SIGMA_DEP_OBSERVED_SEC,
    DEFAULT_SIGMA_DEP_SCHEDULED_SEC,
    DEFAULT_STALE_AFTER_SEC,
    LAST_SERVICE_THRESHOLD,
    apply_stale_cap,
    combine_sigma,
    escalate_for_last_service,
    hysteresis,
    is_missed,
    is_planned_infeasible,
    is_stale,
    next_check_delay_sec,
    probabilities,
    sigma_arr_effective_sec,
    slack_seconds,
)
from .stats import is_finite_num
from .time import format_utc_iso, ist_month_key, ist_parts
from .types import (
    ActiveState,
    Decision,
    DecisionParts,
    DecisionState,
    EngineOptions,
    EvaluateMemory,
    ExplainContext,
    FogObservation,
    LegSnapshot,
    NextServiceInfo,
    NextServiceOptions,
    Provenance,
    ProvenanceSource,
    Reason,
    Snapshot,
    SnapshotProvenance,
    StationParams,
    WalkInput,
)

ENGINE_NAME = "fogmode-engine"
ENGINE_VERSION = "1.0.0"

_INVALID_LEG_STATUSES = frozenset({"cancelled", "diverted", "short-terminated"})
_DECISION_STATES = frozenset({"SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN"})

_STALE_FEED_TEXT = "Leg-1 feed age exceeds the freshness limit."


def _stale_feed_reason() -> Reason:
    return Reason(rule_id="STALE_FEED", text=_STALE_FEED_TEXT)


def _is_decision_state(value: Any) -> bool:
    return value in _DECISION_STATES


def _resolve_arr_est(leg: LegSnapshot) -> float | None:
    if is_finite_num(leg.exp_arr):
        return float(leg.exp_arr)
    if is_finite_num(leg.sched_arr) and is_finite_num(leg.delay_min):
        return float(leg.sched_arr) + float(leg.delay_min) * 60
    return None


def _resolve_dep_est_raw(leg: LegSnapshot) -> float | None:
    if is_finite_num(leg.exp_dep):
        return float(leg.exp_dep)
    if is_finite_num(leg.sched_dep):
        delay = float(leg.dep_delay_min) if is_finite_num(leg.dep_delay_min) else 0.0
        return float(leg.sched_dep) + delay * 60
    return None


def _base_arr_sigma(leg: LegSnapshot) -> float:
    if is_finite_num(leg.sigma_arr_sec):
        return abs(float(leg.sigma_arr_sec))
    return DEFAULT_SIGMA_ARR_SCHEDULED_SEC if leg.type == "scheduled" else DEFAULT_SIGMA_ARR_OBSERVED_SEC


def _base_dep_sigma(leg: LegSnapshot) -> float:
    if is_finite_num(leg.sigma_dep_sec):
        return abs(float(leg.sigma_dep_sec))
    leg_type = leg.type if leg.type is not None else (
        "observed" if is_finite_num(leg.dep_delay_min) else "scheduled"
    )
    return DEFAULT_SIGMA_DEP_OBSERVED_SEC if leg_type == "observed" else DEFAULT_SIGMA_DEP_SCHEDULED_SEC


def _invalid_leg_reason(leg1: LegSnapshot, leg2: LegSnapshot) -> Reason | None:
    for label, leg in (("LEG1", leg1), ("LEG2", leg2)):
        status = leg.status if isinstance(leg.status, str) else None
        if status and status in _INVALID_LEG_STATUSES:
            return Reason(
                rule_id=f"{label}_INVALID_{status.upper().replace('-', '_')}",
                text=f"{label} is {status}: the leg cannot be evaluated as a running service.",
            )
    return None


def _coerce_snapshot(snapshot: Snapshot | Mapping[str, Any] | None) -> Snapshot:
    if isinstance(snapshot, Snapshot):
        return snapshot
    if isinstance(snapshot, Mapping):
        return Snapshot.model_validate(snapshot)
    return Snapshot()


def _coerce_memory(memory: EvaluateMemory | Mapping[str, Any] | None) -> EvaluateMemory:
    if memory is None:
        return EvaluateMemory()
    if isinstance(memory, EvaluateMemory):
        return memory
    if isinstance(memory, Mapping):
        return EvaluateMemory.model_validate(memory)
    return EvaluateMemory()


def _iso_or_none(epoch_sec: float | None) -> str | None:
    return format_utc_iso(epoch_sec) if is_finite_num(epoch_sec) else None


def _age_since(epoch_sec: float | None, now: float, fallback: float) -> float:
    # Sources without their own observation time inherit the snapshot's data age
    # so the UI's "latest update" line never looks fresher than the leg-1 feed.
    if is_finite_num(epoch_sec):
        return max(0.0, now - float(epoch_sec))
    return max(0.0, fallback)


def _build_provenance(
    snap: Snapshot,
    label: str,
    now_safe: float,
    staleness_sec: float,
    fog: FogAssessment,
    fog_snap: FogObservation | None,
    station: StationParams | None,
    walk_est: WalkEstimate | None,
) -> Provenance:
    """Build canonical provenance: {label, sources[{name, at, ageSec, basis}]}.

    Basis labels: leg feeds are ``measured`` (scheduled-only leg 1 is
    ``inferred``), the fog prior is ``inferred`` (airport-proxy estimate), and
    the platform-change model is ``inferred`` or ``guessed`` when it falls back
    to missing station data.
    """
    leg1 = snap.leg1
    leg2 = snap.leg2
    leg1_obs_at = leg1.observed_at if is_finite_num(leg1.observed_at) else None
    leg2_obs_at = leg2.observed_at if is_finite_num(leg2.observed_at) else None
    fallback_age = max(0.0, staleness_sec)

    sources: list[ProvenanceSource] = [
        ProvenanceSource(
            name=leg1.source
            if isinstance(leg1.source, str) and leg1.source
            else "leg-1 feed",
            at=_iso_or_none(leg1_obs_at),
            age_sec=fallback_age,
            basis="inferred" if leg1.type == "scheduled" else "measured",
        ),
        ProvenanceSource(
            name=leg2.source
            if isinstance(leg2.source, str) and leg2.source
            else "leg-2 timetable",
            at=_iso_or_none(leg2_obs_at),
            age_sec=_age_since(leg2_obs_at, now_safe, fallback_age),
            basis="measured",
        ),
    ]

    if fog.available:
        fog_obs_at = (
            fog_snap.observed_at
            if fog_snap is not None and is_finite_num(fog_snap.observed_at)
            else None
        )
        fog_name = (
            fog_snap.source
            if fog_snap is not None and isinstance(fog_snap.source, str) and fog_snap.source
            else f"fog: {fog.airport} winter-fog prior (airport proxy, estimate)"
        )
        sources.append(
            ProvenanceSource(
                name=fog_name,
                at=_iso_or_none(fog_obs_at),
                age_sec=_age_since(fog_obs_at, now_safe, fallback_age),
                basis="inferred",
            )
        )

    platform_fallback = station is None or (
        walk_est is not None and walk_est.kind == "station_fallback"
    )
    sources.append(
        ProvenanceSource(
            name=(
                f"platform change: {station.code} station fixture"
                if station is not None
                else "platform change: fallback (no station fixture)"
            ),
            at=None,
            age_sec=fallback_age,
            basis="guessed" if platform_fallback else "inferred",
        )
    )

    extra = snap.provenance.sources if isinstance(snap.provenance, SnapshotProvenance) else []
    for item in extra:
        if isinstance(item, ProvenanceSource):
            sources.append(item)
        elif isinstance(item, str) and item:
            sources.append(
                ProvenanceSource(
                    name=item,
                    at=None,
                    age_sec=fallback_age,
                    basis="inferred",
                )
            )

    deduped: list[ProvenanceSource] = []
    seen: set[tuple[Any, ...]] = set()
    for source in sources:
        key = (source.name, source.at, source.age_sec, source.basis)
        if key not in seen:
            seen.add(key)
            deduped.append(source)

    return Provenance(label=label, sources=deduped)  # type: ignore[arg-type]


def evaluate(
    snapshot: Snapshot | Mapping[str, Any] | None,
    now: float,
    memory: EvaluateMemory | Mapping[str, Any] | None = None,
) -> Decision:
    """Evaluate one snapshot at the injected clock ``now`` (epoch seconds).

    Returns the canonical Decision JSON. Older or duplicate evidence returns
    the previous decision verbatim.
    """
    mem = _coerce_memory(memory)
    now_safe = float(now) if is_finite_num(now) else 0.0
    snap = _coerce_snapshot(snapshot)
    leg1 = snap.leg1
    leg2 = snap.leg2
    seq: float | None = (
        float(snap.evidence_seq) if is_finite_num(snap.evidence_seq) else None
    )
    snap_observed_at: float | None = (
        float(snap.observed_at)
        if is_finite_num(snap.observed_at)
        else (float(leg1.observed_at) if is_finite_num(leg1.observed_at) else None)
    )

    # Monotonicity / idempotency: older or duplicate evidence returns the previous decision unchanged.
    prev_decision = mem.last_decision
    if prev_decision is not None:
        last_seq = float(mem.evidence_seq) if is_finite_num(mem.evidence_seq) else None
        last_obs = (
            float(mem.last_observed_at) if is_finite_num(mem.last_observed_at) else None
        )
        if seq is not None and last_seq is not None and seq <= last_seq:
            return prev_decision
        if snap_observed_at is not None and last_obs is not None and snap_observed_at < last_obs:
            return prev_decision

    prev_state: DecisionState | None = mem.state if _is_decision_state(mem.state) else None
    options = snap.options if isinstance(snap.options, EngineOptions) else EngineOptions()
    stale_after_sec = (
        max(0.0, float(options.stale_after_sec))
        if is_finite_num(options.stale_after_sec)
        else float(DEFAULT_STALE_AFTER_SEC)
    )
    threshold = (
        float(options.last_service_threshold)
        if is_finite_num(options.last_service_threshold)
        else LAST_SERVICE_THRESHOLD
    )

    station = snap.station if isinstance(snap.station, StationParams) else None
    station_code = station.code if station is not None and isinstance(station.code, str) else None

    # Fog estimate at `now` (IST month/hour).
    ist = ist_parts(now_safe)
    month_key = ist_month_key(now_safe)
    fog_snap = snap.fog if isinstance(snap.fog, FogObservation) else None
    airport = (
        fog_snap.airport
        if fog_snap is not None
        and isinstance(fog_snap.airport, str)
        and len(fog_snap.airport) > 0
        else (AIRPORT_BY_STATION.get(station_code) if station_code else None)
    )
    if fog_snap is not None:
        fog = assess_fog(
            {
                "airport": airport,
                "monthKey": month_key,
                "hour": ist.hour,
                "visibilityM": fog_snap.visibility_m,
                "tempC": fog_snap.temp_c,
                "dewPointC": fog_snap.dew_point_c,
            }
        )
    else:
        fog = unavailable_fog("NO_FOG_DATA")
    fog_risk_value = fog.risk if fog.available else 0.0

    label = snap.label if snap.label in ("LIVE", "REPLAY", "SIMULATED") else "SIMULATED"

    # Staleness is the age of the leg-1 observation.
    leg1_observed_at = float(leg1.observed_at) if is_finite_num(leg1.observed_at) else None
    staleness_sec = (
        max(0.0, now_safe - leg1_observed_at) if leg1_observed_at is not None else 0.0
    )
    stale = is_stale(staleness_sec, stale_after_sec)
    prev_streak = (
        max(0, math.floor(mem.stale_streak)) if is_finite_num(mem.stale_streak) else 0
    )
    new_streak = prev_streak + 1 if stale else 0

    arr_base_sigma = _base_arr_sigma(leg1)
    dep_base_sigma = _base_dep_sigma(leg2)

    def finish(
        *,
        state: DecisionState,
        p_make: float,
        p_low: float,
        slack_sec: float,
        sigma_sec: float,
        parts: DecisionParts,
        reasons: list[Reason],
        next_service: NextServiceInfo | None,
        alternatives: list[Any],
        dep_est_for_clamp: float | None,
        platform: float | None,
        provenance: Provenance,
    ) -> Decision:
        base_next = now_safe + next_check_delay_sec(state, stale, new_streak)
        next_check_at = (
            min(base_next, dep_est_for_clamp)
            if state != "MISSED"
            and dep_est_for_clamp is not None
            and dep_est_for_clamp > now_safe
            else base_next
        )
        decision = Decision(
            v=1,
            state=state,
            p_make=p_make,
            p_low=p_low,
            slack_sec=slack_sec,
            sigma_sec=sigma_sec,
            parts=parts,
            reasons=reasons,
            next_service=next_service,
            alternatives=alternatives,
            next_check_at=next_check_at,
            explain=[],
            provenance=provenance,
        )
        decision.explain = build_explain(
            decision,
            ExplainContext(
                stale_limit_sec=stale_after_sec,
                catch_threshold=threshold,
                platform=platform,
                now=now_safe,
            ),
        )
        return decision

    arr_est = _resolve_arr_est(leg1)
    dep_raw = _resolve_dep_est_raw(leg2)

    # UNKNOWN: missing or invalid leg data. Never from staleness alone. All numbers stay finite.
    missing: list[Reason] = []
    if arr_est is None:
        missing.append(
            Reason(
                rule_id="MISSING_LEG1_ARRIVAL_ESTIMATE",
                text="Leg 1 has no usable arrival estimate (expected arrival, or schedule with a delay).",
            )
        )
    if dep_raw is None:
        missing.append(
            Reason(
                rule_id="MISSING_LEG2_DEPARTURE_ESTIMATE",
                text="Leg 2 has no usable departure estimate (expected departure or schedule).",
            )
        )
    invalid = _invalid_leg_reason(leg1, leg2)
    if invalid is not None:
        missing.append(invalid)

    if missing:
        reasons = list(missing)
        if stale:
            reasons.append(_stale_feed_reason())
        parts = DecisionParts(
            arr_est=arr_est if arr_est is not None else 0.0,
            dep_est=dep_raw if dep_raw is not None else 0.0,
            walk=0.0,
            sigma_arr=sigma_arr_effective_sec(arr_base_sigma, staleness_sec, stale_after_sec),
            sigma_walk=0.0,
            sigma_dep=dep_base_sigma,
            stale_sec=staleness_sec,
            fog=fog_risk_value,
        )
        provenance = _build_provenance(
            snap, label, now_safe, staleness_sec, fog, fog_snap, station, None
        )
        return finish(
            state="UNKNOWN",
            p_make=0.0,
            p_low=0.0,
            slack_sec=0.0,
            sigma_sec=0.0,
            parts=parts,
            reasons=reasons,
            next_service=None,
            alternatives=[],
            dep_est_for_clamp=None,
            platform=None,
            provenance=provenance,
        )

    arr = float(arr_est)  # type: ignore[arg-type]
    dep_est = max(now_safe, float(dep_raw))  # type: ignore[arg-type]

    walk_est = platform_walk(
        WalkInput(
            leg1_platform=leg1.platform,
            leg2_platform=leg2.platform,
            station=station,
            fog_risk=fog_risk_value,
        )
    )
    sigma_arr_eff = sigma_arr_effective_sec(arr_base_sigma, staleness_sec, stale_after_sec)
    sigma_walk = walk_est.sigma_walk_sec
    sigma_dep = dep_base_sigma
    sigma_sec = combine_sigma(sigma_arr_eff, sigma_walk, sigma_dep)
    slack_sec = slack_seconds(arr, dep_est, walk_est.walk_sec)
    probs = probabilities(slack_sec, sigma_sec)
    p_make = probs.p_make
    p_low = probs.p_low

    next_res: NextServiceResult = rank_next_services(
        snap.next_services,
        NextServiceOptions(
            arr_est=arr,
            walk_sec=walk_est.walk_sec,
            sigma_arr_sec=sigma_arr_eff,
            sigma_walk_sec=sigma_walk,
            now=now_safe,
            exclude_train_no=leg2.train_no if isinstance(leg2.train_no, str) else None,
            threshold=threshold,
        ),
    )
    catchable_exists = next_res.earliest_catchable is not None
    next_service = to_next_service_info(next_res.earliest_catchable)
    alternatives = next_res.listed

    reasons = []

    if walk_est.kind == "same_island":
        reasons.append(
            Reason(rule_id="PLATFORM_SAME_ISLAND", text="Same platform or island: 3 min flat walk.")
        )
    elif walk_est.kind == "change_known":
        reasons.append(
            Reason(
                rule_id="PLATFORM_CHANGE",
                text="Observed platforms differ: station chg with fog stretch.",
            )
        )
    elif walk_est.kind == "tentative_default":
        reasons.append(
            Reason(
                rule_id="PLATFORM_TENTATIVE_DEFAULT",
                text="Tentative (*) platform: station chg default used, platform number not cached.",
            )
        )
    elif walk_est.kind == "unknown_widened":
        reasons.append(
            Reason(
                rule_id="PLATFORM_UNKNOWN_WIDENED",
                text="Platform unknown or tentative: station default (or fallback) +3 min and sigma_walk x1.5.",
            )
        )
    elif walk_est.kind == "station_fallback":
        reasons.append(
            Reason(
                rule_id="PLATFORM_STATION_FALLBACK",
                text="Station not in the platform fixture: fallback change used (guessed).",
            )
        )

    if fog.available:
        if fog_risk_value > 0:
            reasons.append(
                Reason(
                    rule_id="FOG_STRETCH",
                    text="Fog risk stretches the platform change by half and adds round(25 x fogRisk) minutes.",
                )
            )
        if fog.recommend_earlier_service:
            reasons.append(
                Reason(
                    rule_id="FOG_EARLIER_SERVICE",
                    text="Fog risk is at or above the earlier-service threshold.",
                )
            )
    else:
        reasons.append(
            Reason(rule_id="NO_FOG_DATA", text="No fog estimate available for this place and time.")
        )

    if float(dep_raw) < now_safe:  # type: ignore[arg-type]
        reasons.append(
            Reason(
                rule_id="DEP_CLAMPED_TO_NOW",
                text="Expected departure was in the past; clamped to now.",
            )
        )

    state: DecisionState
    missed = is_missed(now_safe, dep_est, arr)

    if missed:
        state = "MISSED"
        reasons.append(
            Reason(
                rule_id="MISSED_DEPARTURE_PASSED",
                text="Connecting train has departed and leg 1 had not arrived by then.",
            )
        )
    else:
        # 1. Corrected canonical hysteresis (all thresholds in pLow).
        raw: ActiveState = hysteresis(prev_state, p_make, p_low)
        if raw == "AT_RISK":
            if prev_state == "AT_RISK":
                reasons.append(
                    Reason(
                        rule_id="AT_RISK_HOLD",
                        text="AT_RISK held: pLow is not above the exit threshold.",
                    )
                )
            else:
                reasons.append(
                    Reason(
                        rule_id="AT_RISK_ENTER",
                        text="AT_RISK entered: pLow is below the entry threshold.",
                    )
                )
        else:
            if prev_state == "AT_RISK":
                reasons.append(
                    Reason(
                        rule_id="AT_RISK_EXIT",
                        text="AT_RISK exited: pLow is above the exit threshold.",
                    )
                )
            elif raw == "WATCH":
                if prev_state == "WATCH":
                    reasons.append(
                        Reason(
                            rule_id="WATCH_HOLD",
                            text="WATCH held: pLow has not risen above the exit threshold.",
                        )
                    )
                else:
                    reasons.append(
                        Reason(
                            rule_id="WATCH_ENTER",
                            text="WATCH entered: pLow is below the entry threshold.",
                        )
                    )
            elif prev_state == "WATCH":
                reasons.append(
                    Reason(
                        rule_id="WATCH_EXIT",
                        text="WATCH exited: pLow is above the exit threshold.",
                    )
                )
            else:
                reasons.append(
                    Reason(
                        rule_id="SAFE_HOLD",
                        text="SAFE: pLow is above the WATCH entry threshold.",
                    )
                )

        # 2. Last-service consequence scaling (threshold unchanged at 0.55; reason recorded).
        next_state: ActiveState = raw
        if not catchable_exists and p_make < threshold:
            reasons.append(
                Reason(
                    rule_id="LAST_SERVICE_ESCALATION",
                    text="No later service can be caught and pMake is below the last-service threshold.",
                )
            )
            next_state = escalate_for_last_service(next_state, p_make, False, threshold)

        # 3. Stale cap / hold.
        if stale:
            reasons.append(_stale_feed_reason())
            infeasible = is_planned_infeasible(leg1.sched_arr, leg2.sched_dep, now_safe)
            if infeasible:
                reasons.append(
                    Reason(
                        rule_id="STALE_PLANNED_INFEASIBLE",
                        text="Feed is stale but the timetable plan is already infeasible: stale cap not applied.",
                    )
                )
                state = next_state
            elif prev_state == "AT_RISK":
                reasons.append(
                    Reason(
                        rule_id="STALE_HOLD_AT_RISK",
                        text="Feed is stale: existing AT_RISK is held until fresh evidence arrives.",
                    )
                )
                state = apply_stale_cap(next_state, prev_state, True, False)
            else:
                state = apply_stale_cap(next_state, prev_state, True, False)
                if next_state == "AT_RISK" and state == "WATCH":
                    reasons.append(
                        Reason(
                            rule_id="STALE_CAP_WATCH",
                            text="Feed is stale: raw AT_RISK is capped at WATCH; stale data never raises AT_RISK.",
                        )
                    )
        else:
            state = next_state

    leg2_platform = resolve_platform(leg2.platform)
    counterfactual_platform = (
        leg2_platform.platform if leg2_platform.kind == "observed" else None
    )

    parts = DecisionParts(
        arr_est=arr,
        dep_est=dep_est,
        walk=walk_est.walk_sec,
        sigma_arr=sigma_arr_eff,
        sigma_walk=sigma_walk,
        sigma_dep=sigma_dep,
        stale_sec=staleness_sec,
        fog=fog_risk_value,
    )

    provenance = _build_provenance(
        snap, label, now_safe, staleness_sec, fog, fog_snap, station, walk_est
    )

    return finish(
        state=state,
        p_make=p_make,
        p_low=p_low,
        slack_sec=slack_sec,
        sigma_sec=sigma_sec,
        parts=parts,
        reasons=reasons,
        next_service=next_service,
        alternatives=alternatives,
        dep_est_for_clamp=dep_est,
        platform=counterfactual_platform,
        provenance=provenance,
    )


def advance_memory(
    prev: EvaluateMemory | Mapping[str, Any] | None,
    snapshot: Snapshot | Mapping[str, Any] | None,
    decision: Decision,
) -> EvaluateMemory:
    """Pure memory update to feed back into the next ``evaluate()`` call.

    Duplicate delivery and older evidence leave memory untouched.
    """
    base = _coerce_memory(prev)
    snap = _coerce_snapshot(snapshot)
    seq = float(snap.evidence_seq) if is_finite_num(snap.evidence_seq) else None
    prev_seq = float(base.evidence_seq) if is_finite_num(base.evidence_seq) else None
    if base.last_decision is decision:
        return base.model_copy()
    if seq is not None and prev_seq is not None and seq <= prev_seq:
        return base.model_copy()

    leg1_obs = (
        float(snap.leg1.observed_at) if is_finite_num(snap.leg1.observed_at) else None
    )
    snap_obs = (
        float(snap.observed_at) if is_finite_num(snap.observed_at) else leg1_obs
    )
    stale = any(reason.rule_id == "STALE_FEED" for reason in decision.reasons)
    prev_streak = (
        max(0, math.floor(base.stale_streak)) if is_finite_num(base.stale_streak) else 0
    )
    evidence_seq = seq if seq is not None else prev_seq
    last_observed_at = (
        snap_obs
        if snap_obs is not None
        else (float(base.last_observed_at) if is_finite_num(base.last_observed_at) else None)
    )
    return base.model_copy(
        update={
            "state": decision.state,
            "evidence_seq": evidence_seq,
            "last_observed_at": last_observed_at,
            "stale_streak": prev_streak + 1 if stale else 0,
            "next_check_at": decision.next_check_at,
            "last_decision": decision,
        }
    )


__all__ = [
    "ENGINE_NAME",
    "ENGINE_VERSION",
    "advance_memory",
    "evaluate",
]
