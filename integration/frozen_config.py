"""Frozen configuration loader and mechanical policy guards for local integration."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from integration.freeze_selection import REPO_DIR, verify_freeze_manifest
from runner.r3_policy import (
    AttemptObservation,
    AttemptOutcome,
    CapabilityVerdict,
    R3_REQUIRED_EVALUABLE_RESPONSES,
    evaluate_capability_state,
)


class FrozenConfigError(RuntimeError):
    """Raised when the frozen model selection configuration is tampered with or invalid."""


class FallbackQualificationError(RuntimeError):
    """Raised when attempting to enable an unqualified conditional fallback."""


class HumanAuthorizationRequiredError(RuntimeError):
    """Raised when attempting a G1 or production action without human authorization."""


class PaidDispatchBlockedError(RuntimeError):
    """Raised when a live paid API dispatch is attempted while paid dispatch is disabled."""


def get_frozen_paid_dispatch_policy(repo_dir: Path = REPO_DIR) -> Tuple[bool, str]:
    """Fail-closed check of `paid_benchmark_dispatch_allowed` in RECOMMENDED_SYSTEM_CONFIG.json."""
    cfg_path = repo_dir / "RECOMMENDED_SYSTEM_CONFIG.json"
    if not cfg_path.exists():
        return False, f"Frozen config missing ({cfg_path}); paid benchmark dispatch blocked fail-closed."
    try:
        doc = json.loads(cfg_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return False, f"Frozen config unreadable ({exc}); paid benchmark dispatch blocked fail-closed."
    allowed = doc.get("paid_benchmark_dispatch_allowed") is True
    status = str(doc.get("selection_status") or "UNKNOWN")
    if not allowed:
        return (
            False,
            f"OWNER FREEZE BLOCK: Paid benchmark dispatch is disabled "
            f"(selection_status={status}, paid_benchmark_dispatch_allowed=false in RECOMMENDED_SYSTEM_CONFIG.json). "
            "Model selection is concluded and frozen; no paid API requests are authorized.",
        )
    return True, "paid_benchmark_dispatch_allowed=true"


def assert_paid_benchmark_dispatch_allowed(repo_dir: Path = REPO_DIR) -> None:
    """Raises PaidDispatchBlockedError whenever the frozen owner policy prohibits paid benchmarks."""
    allowed, reason = get_frozen_paid_dispatch_policy(repo_dir=repo_dir)
    if not allowed:
        raise PaidDispatchBlockedError(reason)


@dataclass(frozen=True)
class RoleModelConfig:
    model_id: str
    display_name: str
    provider: str
    enabled: bool
    routing_group: str
    endpoint: str
    protocol_conversion: bool
    streaming: bool
    max_output_tokens_oneshot: int
    max_output_tokens_correction: int
    timeouts_seconds: Dict[str, float]
    provisional_status: Optional[str] = None
    # Which provider endpoint this route belongs to ("<profile id>@<origin>", integration/runtime_config.py). None is
    # the original FloodGate route, so grants signed before provider profiles existed keep their exact meaning.
    provider_binding: Optional[str] = None


@dataclass(frozen=True)
class ConditionalFallbackConfig:
    model_id: str
    display_name: str
    provider: str
    enabled: bool
    status: str
    enablement_prerequisites: Tuple[str, ...]


@dataclass(frozen=True)
class RoleRoutingConfig:
    role: str
    primary: RoleModelConfig
    fallback: Optional[RoleModelConfig]
    conditional_fallback_candidate: Optional[ConditionalFallbackConfig]
    no_qualified_fallback_policy: str

    def enabled_route_chain(self) -> Tuple[RoleModelConfig, ...]:
        """Returns ONLY active, enabled, qualified models in priority order."""
        chain = []
        if self.primary.enabled:
            chain.append(self.primary)
        if self.fallback is not None and self.fallback.enabled:
            chain.append(self.fallback)
        return tuple(chain)


@dataclass(frozen=True)
class FrozenSystemConfig:
    schema_version: str
    selection_status: str
    model_selection_campaign_concluded: bool
    paid_benchmark_dispatch_allowed: bool
    production_deployment_allowed: bool
    qualification_status: str
    unsupervised_production_execution_allowed: bool
    safe_stop_on_no_qualified_fallback: bool
    alert_human_operator_on_safe_stop: bool
    max_correction_turns: int
    manual_patch_repair_allowed: bool
    g1_actions: Tuple[str, ...]
    luna: RoleRoutingConfig
    sol: RoleRoutingConfig
    sol_candidate_decisions: Dict[str, Dict[str, Any]]
    qualification_limitations: Tuple[str, ...]
    config_sha256: str

    def get_role(self, role: str) -> RoleRoutingConfig:
        norm = role.strip().lower()
        if norm in ("luna", "luna_orchestration", "group_a", "a"):
            return self.luna
        if norm in ("sol", "sol_principal_engineering", "group_b", "b"):
            return self.sol
        raise FrozenConfigError(f"Unknown system role: {role!r}")

    def assert_production_action_allowed(self, action: str, *, human_approved: bool = False) -> None:
        if not self.production_deployment_allowed:
            raise HumanAuthorizationRequiredError(
                f"Production deployment is frozen/disabled (production_deployment_allowed=false); "
                f"blocked action: {action!r}."
            )
        if action in self.g1_actions and not human_approved:
            raise HumanAuthorizationRequiredError(
                f"Action {action!r} requires explicit Human G1 Authorization."
            )
        if not self.unsupervised_production_execution_allowed and not human_approved:
            raise HumanAuthorizationRequiredError(
                f"Unsupervised production execution is prohibited; blocked action: {action!r}."
            )


def _parse_model(doc: Dict[str, Any]) -> RoleModelConfig:
    return RoleModelConfig(
        model_id=str(doc["model_id"]),
        display_name=str(doc["display_name"]),
        provider=str(doc["provider"]),
        enabled=bool(doc.get("enabled", False)),
        routing_group=str(doc["routing_group"]),
        endpoint=str(doc["endpoint"]),
        protocol_conversion=bool(doc["protocol_conversion"]),
        streaming=bool(doc["streaming"]),
        max_output_tokens_oneshot=int(doc["max_output_tokens_oneshot"]),
        max_output_tokens_correction=int(doc["max_output_tokens_correction"]),
        timeouts_seconds={k: float(v) for k, v in (doc.get("timeouts_seconds") or {}).items()},
        provisional_status=doc.get("provisional_status"),
    )


def load_frozen_system_config(
    repo_dir: Path = REPO_DIR,
    *,
    verify_manifest: bool = True,
) -> FrozenSystemConfig:
    cfg_path = repo_dir / "RECOMMENDED_SYSTEM_CONFIG.json"
    if not cfg_path.exists():
        raise FrozenConfigError(f"Missing frozen config: {cfg_path}")

    raw_bytes = cfg_path.read_bytes()
    cfg_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    if verify_manifest:
        ver = verify_freeze_manifest(repo_dir)
        if not ver["ok"]:
            raise FrozenConfigError(
                f"Frozen selection manifest integrity check FAILED: {json.dumps(ver)}"
            )

    doc = json.loads(raw_bytes.decode("utf-8"))
    if doc.get("selection_status") != "FROZEN_BY_OWNER_DECISION":
        raise FrozenConfigError(
            f"Expected selection_status='FROZEN_BY_OWNER_DECISION', got {doc.get('selection_status')!r}"
        )

    gates = doc["mandatory_verification_and_safety_gates"]
    if gates.get("unsupervised_production_execution_allowed") is not False:
        raise FrozenConfigError("unsupervised_production_execution_allowed MUST remain false.")
    if gates.get("safe_stop_on_no_qualified_fallback") is not True:
        raise FrozenConfigError("safe_stop_on_no_qualified_fallback MUST remain true.")
    corr = gates["controlled_self_correction_loop"]
    if corr.get("manual_patch_repair_allowed") is not False:
        raise FrozenConfigError("manual_patch_repair_allowed MUST remain false.")

    luna_doc = doc["roles"]["luna_orchestration"]
    luna_primary = _parse_model(luna_doc["primary"])
    luna_fallback = _parse_model(luna_doc["fallback"])
    if luna_primary.model_id != "deepseek-v4.1-flash" or not luna_primary.enabled:
        raise FrozenConfigError(f"Unexpected Luna Primary: {luna_primary.model_id} (enabled={luna_primary.enabled})")
    if luna_fallback.model_id != "glm-5.3-flash" or not luna_fallback.enabled:
        raise FrozenConfigError(f"Unexpected Luna Fallback: {luna_fallback.model_id} (enabled={luna_fallback.enabled})")

    sol_doc = doc["roles"]["sol_principal_engineering"]
    sol_primary = _parse_model(sol_doc["primary"])
    if sol_primary.model_id != "glm-5.4" or not sol_primary.enabled:
        raise FrozenConfigError(f"Unexpected Sol Primary: {sol_primary.model_id} (enabled={sol_primary.enabled})")

    sol_fb_doc = sol_doc["fallback"]
    if sol_fb_doc.get("enabled") is True or sol_fb_doc.get("model_id") is not None:
        raise FrozenConfigError(
            "Sol Fallback MUST remain disabled (enabled=false, model_id=null) until route recovery and R3 qualification."
        )
    cand_doc = sol_fb_doc["conditional_fallback_candidate"]
    sol_cond = ConditionalFallbackConfig(
        model_id=str(cand_doc["model_id"]),
        display_name=str(cand_doc["display_name"]),
        provider=str(cand_doc["provider"]),
        enabled=bool(cand_doc.get("enabled", False)),
        status=str(cand_doc["status"]),
        enablement_prerequisites=tuple(cand_doc.get("enablement_prerequisites") or ()),
    )
    if sol_cond.model_id != "gemini-4-argon" or sol_cond.enabled:
        raise FrozenConfigError(
            f"Sol conditional fallback must be gemini-4-argon with enabled=false (got {sol_cond})."
        )

    # Verify owner decision invariants for all 5 Sol candidates
    cdec = sol_doc.get("candidate_decisions") or {}
    carbon_dec = cdec.get("gemini-4-carbon") or {}
    if carbon_dec.get("competitively_defeated") is not False:
        raise FrozenConfigError("Owner invariant violated: gemini-4-carbon must NOT be classified as competitively defeated.")

    return FrozenSystemConfig(
        schema_version=str(doc["schema_version"]),
        selection_status=str(doc["selection_status"]),
        model_selection_campaign_concluded=bool(doc["model_selection_campaign_concluded"]),
        paid_benchmark_dispatch_allowed=bool(doc["paid_benchmark_dispatch_allowed"]),
        production_deployment_allowed=bool(doc["production_deployment_allowed"]),
        qualification_status=str(doc["qualification_status"]),
        unsupervised_production_execution_allowed=bool(gates["unsupervised_production_execution_allowed"]),
        safe_stop_on_no_qualified_fallback=bool(gates["safe_stop_on_no_qualified_fallback"]),
        alert_human_operator_on_safe_stop=bool(gates["alert_human_operator_on_safe_stop"]),
        max_correction_turns=int(corr["max_correction_turns"]),
        manual_patch_repair_allowed=bool(corr["manual_patch_repair_allowed"]),
        g1_actions=tuple(gates["human_authorization_gates_G1"]),
        luna=RoleRoutingConfig(
            role="luna",
            primary=luna_primary,
            fallback=luna_fallback,
            conditional_fallback_candidate=None,
            no_qualified_fallback_policy=str(luna_doc["no_qualified_fallback_policy"]),
        ),
        sol=RoleRoutingConfig(
            role="sol",
            primary=sol_primary,
            fallback=None,
            conditional_fallback_candidate=sol_cond,
            no_qualified_fallback_policy=str(sol_doc["no_qualified_fallback_policy"]),
        ),
        sol_candidate_decisions=cdec,
        qualification_limitations=tuple(sol_doc.get("qualification_limitations") or ()),
        config_sha256=cfg_sha256,
    )


def validate_conditional_fallback_enablement(
    candidate_id: str,
    *,
    route_recovery_verified: bool,
    evaluable_observations: Tuple[AttemptObservation, ...],
    correction_verified: bool,
    owner_signoff: bool,
) -> None:
    """Mechanically enforces R3 + owner prerequisites before enabling a disabled conditional fallback."""
    if not route_recovery_verified:
        raise FallbackQualificationError(
            f"Cannot enable conditional fallback '{candidate_id}': fresh authoritative route recovery evidence is missing."
        )
    cap_state = evaluate_capability_state(
        candidate_id,
        evaluable_observations,
        required_evaluable=R3_REQUIRED_EVALUABLE_RESPONSES,
    )
    if cap_state.verdict != CapabilityVerdict.ELIGIBLE_FOR_JUDGMENT:
        raise FallbackQualificationError(
            f"Cannot enable conditional fallback '{candidate_id}': R3 capability state is "
            f"{cap_state.verdict.value} ({cap_state.evaluable_responses}/{R3_REQUIRED_EVALUABLE_RESPONSES} evaluable responses)."
        )
    if not correction_verified:
        raise FallbackQualificationError(
            f"Cannot enable conditional fallback '{candidate_id}': controlled interactive correction verification is missing."
        )
    if not owner_signoff:
        raise FallbackQualificationError(
            f"Cannot enable conditional fallback '{candidate_id}': explicit owner sign-off is required."
        )
