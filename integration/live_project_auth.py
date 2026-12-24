"""Trusted Local Operator Boundary and Separate Live-Project Authorization Policy.

Preserves `paid_benchmark_dispatch_allowed=false` in `RECOMMENDED_SYSTEM_CONFIG.json`
permanently for benchmark campaigns while providing a separate, default-disabled,
cryptographically bound authorization gate for future live local projects.

Security invariants:
  1. Trusted local operator boundary: privileged human authorizations require a
     cryptographic HMAC-SHA256 `OperatorAuthProof` signed by the host-local POSIX
     0600 operator key (`operator.key`). A plain actor string (e.g.
     `"human_operator_local"` or a model-generated name) is NEVER sufficient proof.
  2. Separate live-project authorization grant (disabled by default): binds exact
     `project_id`, canonical `workspace_path`, `approved_actions`, `approved_model_routes`,
     `plan_revision`, `plan_hash`, `max_spend_micro_usd`, `max_request_micro_usd`,
     `max_dispatch_count`, `expires_at_epoch`, and explicit owner approval HMAC.
  3. Fail-closed validation: rejects missing, tampered, revoked, expired, stale,
     out-of-scope, budget-exhausted, or dispatch-exhausted grants, and mechanically
     blocks disabled conditional fallbacks (`gemini-4-argon`) or non-frozen models.
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import stat
import time
import uuid
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple

from integration.frozen_config import FrozenSystemConfig
from integration.project_store import assert_human_actor, utc_now_iso
from runner.guard import get_operator_key_path, get_or_create_operator_secret
from integration.role_names import ARCHITECT, GUIDE
from backend.platform_support import PlatformFeatureUnavailable
from backend.platform_support.file_security import owner_only_problem

STANDARD_PLANNING_ACTIONS = frozenset({
    "plan",
    "plan_correction",
})

WRITE_EXECUTION_ACTIONS = frozenset({
    "oneshot",
    "correction",
})

READ_ONLY_REVIEW_ACTIONS = frozenset({
    "sol_review",
    "post_execution_eval",
})

LUNA_BRIDGE_ACTIONS = frozenset({
    "luna_relay",
    "state_update",
})

STANDARD_EXECUTION_ACTIONS = (
    WRITE_EXECUTION_ACTIONS
    | READ_ONLY_REVIEW_ACTIONS
    | LUNA_BRIDGE_ACTIONS
)

SEPARATELY_AUTHORIZED_SPECIAL_ACTIONS = frozenset({
    "recovery_probe",
    "replan_after_global_rejection",
})

CONVERSATION_ACTIONS = frozenset({
    "conversation",
})

VALID_GRANT_CATEGORIES = frozenset({
    "workflow",
    "conversation",
})

VALID_LIVE_PROJECT_ACTIONS = (
    STANDARD_PLANNING_ACTIONS
    | STANDARD_EXECUTION_ACTIONS
    | SEPARATELY_AUTHORIZED_SPECIAL_ACTIONS
    | CONVERSATION_ACTIONS
)

# Separate least-privilege action scopes under Sol Principal Intelligence / Luna Bridge architecture.
# Sol owns substantive conversation, planning, replanning, read-only review/evaluation, and scoped execution.
# Luna is strictly a communication/handoff bridge and can NEVER execute Sol reasoning, planning, review, or file writes.
SOL_ALLOWED_ACTIONS = frozenset({
    "conversation",
    "plan",
    "plan_correction",
    "replan_after_global_rejection",
    "sol_review",
    "post_execution_eval",
    "oneshot",
    "correction",
    "recovery_probe",
})

LUNA_ALLOWED_ACTIONS = frozenset({
    "conversation",
    "luna_relay",
    "state_update",
    "recovery_probe",
})

ROLE_ALLOWED_ACTIONS: Dict[str, frozenset[str]] = {
    "sol": SOL_ALLOWED_ACTIONS,
    "luna": LUNA_ALLOWED_ACTIONS,
}


def derive_role_action_scopes(approved_actions: Sequence[str]) -> Dict[str, List[str]]:
    """Computes separate least-privilege Sol and Luna action scopes from an approved action list."""
    clean = {str(a).strip() for a in approved_actions if str(a).strip()}
    return {
        "sol": sorted(clean & SOL_ALLOWED_ACTIONS),
        "luna": sorted(clean & LUNA_ALLOWED_ACTIONS),
    }


def verify_role_action_scope(role: str, action: str) -> None:
    """Fail-closed check enforcing separate least-privilege action scopes between Sol and Luna."""
    norm_role = str(role or "").strip().lower()
    if norm_role in ("sol_principal_engineering", "group_b", "b"):
        norm_role = "sol"
    elif norm_role in ("luna_orchestration", "group_a", "a"):
        norm_role = "luna"
    allowed = ROLE_ALLOWED_ACTIONS.get(norm_role)
    if allowed is None:
        raise LiveAuthorizationError(f"UNKNOWN_ROLE_SCOPE: unrecognized role {role!r}.")
    clean_action = str(action or "").strip()
    if clean_action not in allowed:
        raise LiveAuthorizationError(
            f"ROLE_ACTION_SCOPE_DENIED: role {norm_role!r} is not permitted to execute action {clean_action!r} "
            f"(permitted for {norm_role}: {sorted(allowed)})."
        )


def minimal_frozen_routes_for_actions(
    actions: Sequence[str],
    frozen_config: FrozenSystemConfig,
) -> Dict[str, List[Dict[str, str]]]:
    """Derives the minimal enabled frozen model route map required for the given action set."""
    all_routes = default_frozen_live_routes(frozen_config)
    s = {str(a).strip() for a in actions if str(a).strip()}
    out: Dict[str, List[Dict[str, str]]] = {}
    if s & (SOL_ALLOWED_ACTIONS - {"recovery_probe"}):
        out["sol"] = list(all_routes["sol"])
    if s & (LUNA_ALLOWED_ACTIONS - {"recovery_probe"}):
        out["luna"] = list(all_routes["luna"])
    if not out and "recovery_probe" in s:
        return all_routes
    return out or all_routes


def resolve_grant_category(approved_actions: Sequence[str]) -> str:
    """Deterministically classifies a grant's action set into 'conversation' or 'workflow'."""
    s = {str(a).strip() for a in approved_actions if str(a).strip()}
    if s and s.issubset(CONVERSATION_ACTIONS):
        return "conversation"
    return "workflow"


def validate_grant_action_separation(actions: Sequence[str]) -> List[str]:
    """Mechanically enforces separate authorization for planning, execution, recovery probes, global replanning, and conversation."""
    clean = sorted({str(a).strip() for a in actions if str(a).strip()})
    if not clean:
        raise LiveAuthorizationError("approved_actions must be non-empty.")
    invalid = [a for a in clean if a not in VALID_LIVE_PROJECT_ACTIONS]
    if invalid:
        raise LiveAuthorizationError(
            f"Unsupported live project actions {invalid}; allowed: {sorted(VALID_LIVE_PROJECT_ACTIONS)}."
        )
    s = set(clean)
    if (s & CONVERSATION_ACTIONS) and len(s) > 1:
        raise LiveAuthorizationError(
            f"CONVERSATION_ACTION_MUST_BE_SEPARATE: 'conversation' cannot be combined with planning, "
            f"correction, execution, or special actions (got {clean})."
        )
    for special in SEPARATELY_AUTHORIZED_SPECIAL_ACTIONS:
        if special in s and len(s) > 1:
            raise LiveAuthorizationError(
                f"SPECIAL_ACTION_MUST_BE_SEPARATELY_AUTHORIZED: '{special}' cannot be bundled with other actions "
                f"(got {clean}). Issue a dedicated single-purpose grant for '{special}'."
            )
    if (s & STANDARD_PLANNING_ACTIONS) and (s & STANDARD_EXECUTION_ACTIONS):
        raise LiveAuthorizationError(
            f"PLANNING_AND_EXECUTION_MUST_BE_SEPARATE: cannot combine planning actions and execution actions "
            f"in the same grant (got {clean})."
        )
    return clean

DEFAULT_PROOF_TTL_SECONDS: float = 300.0


class OperatorAuthenticationError(PermissionError):
    """Raised when trusted local operator authentication fails."""


class LiveAuthorizationError(PermissionError):
    """Raised fail-closed when live project authorization is missing, invalid, stale, expired, or exhausted."""


@dataclass(frozen=True)
class OperatorAuthProof:
    """HMAC-SHA256 proof generated strictly by a holder of the host-local 0600 operator key."""

    actor_id: str
    action: str
    target_id: str
    nonce: str
    issued_at_epoch: float
    hmac_sha256: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "actor_id": self.actor_id,
            "action": self.action,
            "target_id": self.target_id,
            "nonce": self.nonce,
            "issued_at_epoch": self.issued_at_epoch,
            "hmac_sha256": self.hmac_sha256,
        }


def resolve_local_operator_key_path(custom_path: Optional[str | Path] = None) -> Path:
    if custom_path is not None and str(custom_path).strip():
        return Path(custom_path).expanduser().resolve()
    env_p = os.getenv("LUNA_SOL_OPERATOR_KEY_PATH")
    if env_p and env_p.strip():
        return Path(env_p).expanduser().resolve()
    return get_operator_key_path().expanduser().resolve()


class TrustedLocalOperatorBoundary:
    """Host-local POSIX 0600 HMAC-SHA256 operator authentication boundary."""

    def __init__(
        self,
        key_path: Optional[str | Path] = None,
        *,
        clock_fn: Callable[[], float] = time.time,
        proof_ttl_seconds: float = DEFAULT_PROOF_TTL_SECONDS,
    ) -> None:
        self.key_path = resolve_local_operator_key_path(key_path)
        self.clock_fn = clock_fn
        self.proof_ttl_seconds = float(proof_ttl_seconds)

    def ensure_key_initialized(self) -> Path:
        get_or_create_operator_secret(self.key_path)
        return self.key_path

    def key_fingerprint(self) -> str:
        secret = self._load_existing_secret()
        return hashlib.sha256(secret.encode("utf-8")).hexdigest()[:16]

    def _load_existing_secret(self) -> str:
        if not self.key_path.exists():
            raise OperatorAuthenticationError(
                f"Trusted operator key not found at {self.key_path}. "
                "Initialize it via `operator_cli init-operator-key` before authorizing privileged actions."
            )
        # Reject keys anyone but the owner can read or write (fail closed on an insecure or uncheckable key file)
        try:
            problem = owner_only_problem(self.key_path)
        except PlatformFeatureUnavailable as exc:
            raise OperatorAuthenticationError(f"The operator key's permissions cannot be checked here: {exc}") from exc
        if problem is not None:
            raise OperatorAuthenticationError(
                f"Insecure operator key permissions ({problem}) on {self.key_path}; must be owner-only 0600."
            )
        secret = self.key_path.read_text(encoding="utf-8").strip()
        if len(secret) < 32:
            raise OperatorAuthenticationError("Operator key is missing or too short (< 32 chars).")
        return secret

    def _sign_canonical(self, payload: Dict[str, Any]) -> str:
        secret = self._load_existing_secret()
        raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        return hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()

    def issue_proof(
        self,
        *,
        actor_id: str,
        action: str,
        target_id: str,
        supplied_secret: Optional[str] = None,
    ) -> OperatorAuthProof:
        """Issues an HMAC-signed proof after verifying the caller holds the host-local operator secret."""
        clean_actor = assert_human_actor(actor_id, action)
        actual_secret = self._load_existing_secret()
        if supplied_secret is not None:
            if not hmac.compare_digest(supplied_secret.strip(), actual_secret):
                raise OperatorAuthenticationError(
                    f"Operator authentication failed for actor {clean_actor!r} on action {action!r}: invalid operator secret."
                )
        nonce = secrets.token_hex(16)
        issued_at = float(self.clock_fn())
        body = {
            "actor_id": clean_actor,
            "action": str(action),
            "target_id": str(target_id),
            "nonce": nonce,
            "issued_at_epoch": issued_at,
        }
        sig = self._sign_canonical(body)
        return OperatorAuthProof(
            actor_id=clean_actor,
            action=str(action),
            target_id=str(target_id),
            nonce=nonce,
            issued_at_epoch=issued_at,
            hmac_sha256=sig,
        )

    def verify_proof(
        self,
        proof: Optional[OperatorAuthProof],
        *,
        expected_action: str,
        expected_target_id: str,
        expected_actor: Optional[str] = None,
    ) -> str:
        """Verifies a trusted operator proof; rejects missing, forged, expired, or model-authored proofs."""
        if proof is None or not isinstance(proof, OperatorAuthProof):
            raise OperatorAuthenticationError(
                f"Trusted operator proof is required for '{expected_action}' on '{expected_target_id}'; "
                "a plain actor string is NOT sufficient proof of human authorization."
            )
        clean_actor = assert_human_actor(proof.actor_id, expected_action)
        if expected_actor is not None and clean_actor != expected_actor.strip():
            raise OperatorAuthenticationError(
                f"Operator proof actor mismatch: proof has {clean_actor!r}, expected {expected_actor!r}."
            )
        if proof.action != expected_action:
            raise OperatorAuthenticationError(
                f"Operator proof action mismatch: proof has {proof.action!r}, expected {expected_action!r}."
            )
        if proof.target_id != expected_target_id:
            raise OperatorAuthenticationError(
                f"Operator proof target mismatch: proof has {proof.target_id!r}, expected {expected_target_id!r}."
            )
        now = float(self.clock_fn())
        age = now - float(proof.issued_at_epoch)
        if age < -5.0 or age > self.proof_ttl_seconds:
            raise OperatorAuthenticationError(
                f"Operator proof expired or clock-skewed (age={age:.1f}s, ttl={self.proof_ttl_seconds:.0f}s)."
            )
        body = {
            "actor_id": clean_actor,
            "action": proof.action,
            "target_id": proof.target_id,
            "nonce": proof.nonce,
            "issued_at_epoch": proof.issued_at_epoch,
        }
        expected_sig = self._sign_canonical(body)
        if not hmac.compare_digest(proof.hmac_sha256, expected_sig):
            raise OperatorAuthenticationError(
                f"Operator proof HMAC signature invalid for '{expected_action}' on '{expected_target_id}'."
            )
        return clean_actor

    def sign_grant_payload(self, canonical_grant_fields: Dict[str, Any]) -> str:
        return self._sign_canonical(canonical_grant_fields)

    def verify_grant_signature(self, canonical_grant_fields: Dict[str, Any], signature: str) -> bool:
        expected = self._sign_canonical(canonical_grant_fields)
        return bool(signature) and hmac.compare_digest(str(signature), expected)


def canonical_grant_signing_fields(grant: Dict[str, Any]) -> Dict[str, Any]:
    """Exact immutable fields protected by the host-local HMAC-SHA256 grant signature."""
    return {
        "grant_id": str(grant["grant_id"]),
        "project_id": str(grant["project_id"]),
        "workspace_path": str(Path(grant["workspace_path"]).resolve()),
        "approved_actions": sorted(str(a) for a in grant["approved_actions"]),
        "approved_model_routes": {
            str(role): sorted(
                (_canonical_route(r) for r in routes),
                key=lambda x: (x["model_id"], x["endpoint"], x.get("provider_binding") or ""),
            )
            for role, routes in sorted(grant["approved_model_routes"].items())
        },
        "plan_revision": int(grant["plan_revision"]),
        "plan_hash": str(grant["plan_hash"]),
        "max_spend_micro_usd": int(grant["max_spend_micro_usd"]),
        "max_request_micro_usd": int(grant["max_request_micro_usd"]),
        "max_dispatch_count": int(grant["max_dispatch_count"]),
        "cumulative_max_dispatches": int(grant.get("cumulative_max_dispatches", grant["max_dispatch_count"])),
        "expires_at_epoch": float(grant["expires_at_epoch"]),
        "approved_by": str(grant["approved_by"]),
        "owner_approval_nonce": str(grant["owner_approval_nonce"]),
    }


def _canonical_route(r: Dict[str, Any]) -> Dict[str, str]:
    """A route as signed. The provider binding is included only when set, so grants signed before provider profiles
    existed (all on the original FloodGate route, binding None) keep exactly the signed form they had."""
    out = {"model_id": str(r["model_id"]), "endpoint": str(r["endpoint"])}
    if r.get("provider_binding"):
        out["provider_binding"] = str(r["provider_binding"])
    return out


def validate_approved_routes_against_frozen_config(
    approved_model_routes: Dict[str, Sequence[Dict[str, str]]],
    frozen_config: FrozenSystemConfig,
) -> Dict[str, List[Dict[str, str]]]:
    """Ensures a live project grant can ONLY authorize frozen enabled models on verified native endpoints."""
    if not approved_model_routes or not isinstance(approved_model_routes, dict):
        raise LiveAuthorizationError("approved_model_routes must be a non-empty role -> routes mapping.")
    normalized: Dict[str, List[Dict[str, str]]] = {}
    for role, routes in approved_model_routes.items():
        role_cfg = frozen_config.get_role(role)
        enabled_by_id = {m.model_id: m for m in role_cfg.enabled_route_chain()}
        cond = role_cfg.conditional_fallback_candidate
        disabled_cond_id = cond.model_id if (cond is not None and not cond.enabled) else None
        if not routes:
            raise LiveAuthorizationError(f"approved_model_routes for role {role!r} cannot be empty.")
        norm_role_routes: List[Dict[str, str]] = []
        for entry in routes:
            mid = str(entry.get("model_id") or "").strip()
            ep = str(entry.get("endpoint") or "").strip()
            if disabled_cond_id and mid == disabled_cond_id:
                raise LiveAuthorizationError(
                    f"DISABLED_FALLBACK_FORBIDDEN: cannot authorize disabled conditional fallback {mid!r}."
                )
            if mid not in enabled_by_id:
                raise LiveAuthorizationError(
                    f"UNAPPROVED_MODEL_FOR_FROZEN_ROLE: model {mid!r} is not an enabled frozen model for role {role_cfg.role!r} "
                    f"(enabled: {sorted(enabled_by_id.keys())})."
                )
            expected_ep = enabled_by_id[mid].endpoint
            if ep != expected_ep:
                raise LiveAuthorizationError(
                    f"ENDPOINT_MISMATCH: model {mid!r} requires verified native endpoint {expected_ep!r}, got {ep!r}."
                )
            # The route must belong to the provider this model is configured on now. A grant made for another
            # provider (or before a provider change) never reaches a different endpoint, even for the same model id.
            granted_binding = str(entry.get("provider_binding") or "") or None
            current_binding = getattr(enabled_by_id[mid], "provider_binding", None)
            if granted_binding != current_binding:
                raise LiveAuthorizationError(
                    f"PROVIDER_BINDING_MISMATCH: model {mid!r} for role {role_cfg.role!r} is now configured on "
                    f"{current_binding or 'the original FloodGate route'}, but this authorization was given for "
                    f"{granted_binding or 'the original FloodGate route'}. A new owner authorization is required."
                )
            route = {"model_id": mid, "endpoint": ep}
            if current_binding:
                route["provider_binding"] = current_binding
            norm_role_routes.append(route)
        normalized[role_cfg.role] = norm_role_routes
    return normalized


def default_frozen_live_routes(frozen_config: FrozenSystemConfig) -> Dict[str, List[Dict[str, str]]]:
    """Builds the exact frozen enabled model routes map (never includes disabled gemini-4-argon)."""
    def route(m: Any) -> Dict[str, str]:
        r = {"model_id": m.model_id, "endpoint": m.endpoint}
        if getattr(m, "provider_binding", None):
            r["provider_binding"] = m.provider_binding
        return r

    return {
        "luna": [route(m) for m in frozen_config.luna.enabled_route_chain()],
        "sol": [route(m) for m in frozen_config.sol.enabled_route_chain()],
    }


def create_signed_live_project_grant(
    *,
    boundary: TrustedLocalOperatorBoundary,
    frozen_config: FrozenSystemConfig,
    project_id: str,
    workspace_dir: str | Path,
    approved_actions: Sequence[str],
    approved_model_routes: Optional[Dict[str, Sequence[Dict[str, str]]]],
    plan_revision: int,
    plan_hash: str,
    max_spend_micro_usd: int = 0,
    max_request_micro_usd: int = 0,
    max_dispatch_count: int = 0,
    ttl_seconds: float = 0.0,
    owner_proof: OperatorAuthProof,
    approval_note: str = "",
    cumulative_max_dispatches: Optional[int] = None,
    prior_cumulative_dispatches: int = 0,
    prior_effective_liability_micro_usd: int = 0,
) -> Dict[str, Any]:
    """Creates a signed, owner-controlled, project-scoped standing live authorization grant.

    Enforces nonfinancial security boundaries:
      - Trusted host-local owner proof (agents cannot self-authorize).
      - Separate action scope for conversation, planning, execution, and special actions.
      - Frozen model routing & verified native endpoints (never enables disabled `gemini-4-argon`).
      - Exact project, workspace, plan_revision, and plan_hash binding.
    Local monetary ceilings, dispatch ceilings, and budget-related expiry are not enforced;
    historical cost accounting remains informational only.
    """
    approved_by = boundary.verify_proof(
        owner_proof,
        expected_action="grant_live_project_authorization",
        expected_target_id=project_id,
    )
    clean_actions = validate_grant_action_separation(approved_actions)
    grant_category = resolve_grant_category(clean_actions)
    if approved_model_routes is not None:
        routes_in = approved_model_routes
    elif grant_category == "conversation":
        all_frozen = default_frozen_live_routes(frozen_config)
        routes_in = {"luna": list(all_frozen["luna"]), "sol": list(all_frozen["sol"])}
    else:
        routes_in = minimal_frozen_routes_for_actions(clean_actions, frozen_config)
    norm_routes = validate_approved_routes_against_frozen_config(routes_in, frozen_config)
    if grant_category == "conversation":
        invalid_conv_roles = set(norm_routes.keys()) - {"luna", "sol"}
        if not norm_routes or invalid_conv_roles:
            raise LiveAuthorizationError(
                f"CONVERSATION_GRANT_INVALID_ROLES: conversation grants may only authorize enabled {GUIDE}/{ARCHITECT} routes "
                f"(got {sorted(norm_routes.keys())})."
            )
    if int(plan_revision) < 0:
        raise LiveAuthorizationError("plan_revision must be >= 0.")

    now_epoch = float(boundary.clock_fn())
    # Standing nonfinancial grants do not enforce local monetary caps or expiration.
    stored_spend = max(0, int(max_spend_micro_usd or 0))
    stored_req = max(0, int(max_request_micro_usd or 0))
    stored_disp = max(0, int(max_dispatch_count or 0))
    eff_cum_dispatches = max(0, int(cumulative_max_dispatches)) if cumulative_max_dispatches is not None else stored_disp
    expires_at_epoch = 0.0
    grant_id = f"lauth_{uuid.uuid4().hex[:12]}"
    resolved_ws = str(Path(workspace_dir).resolve())

    grant: Dict[str, Any] = {
        "grant_id": grant_id,
        "project_id": str(project_id),
        "workspace_path": resolved_ws,
        "approved_actions": clean_actions,
        "grant_category": grant_category,
        "approved_model_routes": norm_routes,
        "plan_revision": int(plan_revision),
        "plan_hash": str(plan_hash or ""),
        "max_spend_micro_usd": stored_spend,
        "max_request_micro_usd": stored_req,
        "max_dispatch_count": stored_disp,
        "cumulative_max_dispatches": eff_cum_dispatches,
        "dispatches_used": 0,
        "issued_at_epoch": now_epoch,
        "expires_at_epoch": expires_at_epoch,
        "approved_by": approved_by,
        "owner_approval_nonce": owner_proof.nonce,
        "owner_approval_hmac": owner_proof.hmac_sha256,
        "approval_note": approval_note,
        "status": "ACTIVE",
        "created_at_utc": utc_now_iso(),
    }
    grant["grant_hmac_sha256"] = boundary.sign_grant_payload(canonical_grant_signing_fields(grant))
    return grant


def verify_live_authorization_for_dispatch(
    *,
    grant: Optional[Dict[str, Any]],
    boundary: TrustedLocalOperatorBoundary,
    frozen_config: FrozenSystemConfig,
    project_id: str,
    workspace_dir: str | Path,
    action: str,
    role: str,
    model_id: str,
    endpoint: str,
    current_plan_revision: int,
    current_plan_hash: str,
    worst_case_micro_usd: int,
    current_effective_liability_micro_usd: int,
    project_cumulative_dispatches: int = 0,
    now_epoch: Optional[float] = None,
) -> Tuple[bool, str]:
    """Fail-closed validation of a project-scoped live authorization grant before ANY billable POST.

    Returns `(True, "authorized")` or raises `LiveAuthorizationError` with a precise code.
    """
    if grant is None:
        raise LiveAuthorizationError(
            "MISSING_LIVE_PROJECT_AUTHORIZATION: Live project execution is disabled by default; "
            f"no active owner-signed authorization grant exists for project {project_id!r}."
        )
    # 1. Cryptographic signature integrity check (blocks manual SQLite edits / forgery!)
    sig_ok = boundary.verify_grant_signature(
        canonical_grant_signing_fields(grant), str(grant.get("grant_hmac_sha256") or "")
    )
    if not sig_ok:
        raise LiveAuthorizationError(
            f"INVALID_AUTHORIZATION_SIGNATURE: grant {grant.get('grant_id')!r} failed host-local HMAC verification."
        )
    # 2. Status check (REVOKED / PAUSED grants stay strictly blocked)
    if grant.get("status") != "ACTIVE":
        raise LiveAuthorizationError(
            f"AUTHORIZATION_NOT_ACTIVE: grant {grant.get('grant_id')!r} is in status {grant.get('status')!r}."
        )
    # 3. Exact project & workspace binding
    if grant["project_id"] != project_id:
        raise LiveAuthorizationError(
            f"AUTHORIZATION_SCOPE_MISMATCH: grant bound to project {grant['project_id']!r}, not {project_id!r}."
        )
    resolved_ws = str(Path(workspace_dir).resolve())
    if str(Path(grant["workspace_path"]).resolve()) != resolved_ws:
        raise LiveAuthorizationError(
            f"AUTHORIZATION_WORKSPACE_MISMATCH: grant bound to {grant['workspace_path']!r}, not {resolved_ws!r}."
        )
    # 4. Exact plan revision & plan hash binding (stale grant rejection!)
    if int(grant["plan_revision"]) != int(current_plan_revision) or str(grant["plan_hash"]) != str(current_plan_hash):
        raise LiveAuthorizationError(
            f"STALE_AUTHORIZATION_PLAN_REVISION: grant bound to plan_revision={grant['plan_revision']} "
            f"(hash={str(grant['plan_hash'])[:12]}), but project is now at plan_revision={current_plan_revision} "
            f"(hash={str(current_plan_hash)[:12]})."
        )
    # 5. Approved action & grant category integrity check
    expected_cat = resolve_grant_category(grant["approved_actions"])
    recorded_cat = str(grant.get("grant_category") or expected_cat)
    if recorded_cat != expected_cat or recorded_cat not in VALID_GRANT_CATEGORIES:
        raise LiveAuthorizationError(
            f"GRANT_CATEGORY_MISMATCH: grant {grant['grant_id']!r} has grant_category={recorded_cat!r}, "
            f"expected {expected_cat!r} for actions={grant['approved_actions']}."
        )
    action_cat = resolve_grant_category([action])
    if action_cat != recorded_cat:
        raise LiveAuthorizationError(
            f"GRANT_CATEGORY_MISMATCH: action {action!r} requires a {action_cat!r} grant, "
            f"but grant {grant['grant_id']!r} has grant_category={recorded_cat!r}."
        )
    if action not in grant["approved_actions"]:
        raise LiveAuthorizationError(
            f"AUTHORIZATION_ACTION_DENIED: action {action!r} not in grant approved_actions={grant['approved_actions']}."
        )
    # 6. Exact model & route check against BOTH grant AND frozen config (never allow disabled fallback!)
    norm_routes = validate_approved_routes_against_frozen_config(grant["approved_model_routes"], frozen_config)
    role_cfg = frozen_config.get_role(role)
    verify_role_action_scope(role_cfg.role, action)
    allowed_for_role = norm_routes.get(role_cfg.role) or []
    if not any(r["model_id"] == model_id and r["endpoint"] == endpoint for r in allowed_for_role):
        raise LiveAuthorizationError(
            f"AUTHORIZATION_ROUTE_DENIED: ({role_cfg.role}, {model_id}, {endpoint}) not authorized in grant {grant['grant_id']!r}."
        )
    # Local monetary ceilings, dispatch limits, and budget-related grant expiry are removed by owner decision;
    # actual provider usage & costs remain recorded for informational accounting only.
    return True, "authorized"


# ---------------- Separate External Coding-Agent Authorizations (Phase 3A) ----------------

VALID_EXTERNAL_AGENT_GRANT_KINDS = frozenset({"codex", "claude_code", "antigravity"})


def canonical_external_agent_grant_signing_fields(grant: Dict[str, Any]) -> Dict[str, Any]:
    """Exact immutable fields protected by the host-local HMAC-SHA256 external-agent grant signature."""
    return {
        "grant_id": str(grant["grant_id"]),
        "project_id": str(grant["project_id"]),
        "workspace_path": str(Path(grant["workspace_path"]).resolve()),
        "approved_agent_kinds": sorted(str(a) for a in grant["approved_agent_kinds"]),
        "plan_revision": int(grant["plan_revision"]),
        "plan_hash": str(grant["plan_hash"]),
        "max_runs": int(grant["max_runs"]),
        "cumulative_max_runs": int(grant.get("cumulative_max_runs", grant["max_runs"])),
        "allow_dirty_git": bool(grant.get("allow_dirty_git", False)),
        "expires_at_epoch": float(grant["expires_at_epoch"]),
        "approved_by": str(grant["approved_by"]),
        "owner_approval_nonce": str(grant["owner_approval_nonce"]),
    }


def create_signed_external_agent_grant(
    *,
    boundary: TrustedLocalOperatorBoundary,
    project_id: str,
    workspace_dir: str | Path,
    approved_agent_kinds: Sequence[str],
    plan_revision: int,
    plan_hash: str,
    max_runs: int = 0,
    ttl_seconds: float = 0.0,
    owner_proof: OperatorAuthProof,
    allow_dirty_git: bool = False,
    cumulative_max_runs: Optional[int] = None,
    prior_cumulative_runs: int = 0,
    approval_note: str = "",
) -> Dict[str, Any]:
    """Creates an owner-signed authorization grant for external coding agents (Codex / Claude Code).

    Strictly bound to project, canonical workspace, plan revision/hash, and explicit agent kind allowlist.

    Limits contract (owner decision 2026-12-07: no automatic local run/expiry ceilings):
      * Default (``max_runs=0``, ``cumulative_max_runs=None``, ``ttl_seconds=0``) is a standing
        authorization with NO local run or expiry limit. The app's policy-derived grants use this.
      * Limits the caller states explicitly are opt-in and are enforced uniformly for EVERY external run
        (initial, handoff and correction) by ``verify_external_agent_grant_for_run`` and atomically by
        ``ProjectStateStore.consume_external_agent_grant_slot``. They are never silently ignored.
        - ``max_runs > 0``: runs under this grant.
        - ``cumulative_max_runs``: project-wide external runs across all grants (defaults to
          ``max_runs`` when only ``max_runs`` is given, which was the pre-2026-12-07 meaning).
        - ``ttl_seconds > 0``: the grant expires ``ttl_seconds`` after issue.
    """
    approved_by = boundary.verify_proof(
        owner_proof,
        expected_action="grant_external_agent_authorization",
        expected_target_id=project_id,
    )
    clean_kinds = sorted({str(k).strip().lower() for k in approved_agent_kinds if str(k).strip()})
    if not clean_kinds:
        raise LiveAuthorizationError("approved_agent_kinds must be non-empty.")
    invalid = [k for k in clean_kinds if k not in VALID_EXTERNAL_AGENT_GRANT_KINDS]
    if invalid:
        raise LiveAuthorizationError(
            f"Unsupported external agent kinds {invalid}; allowed: {sorted(VALID_EXTERNAL_AGENT_GRANT_KINDS)}."
        )
    if int(plan_revision) < 0:
        raise LiveAuthorizationError("plan_revision must be >= 0.")

    if int(max_runs or 0) < 0 or (cumulative_max_runs is not None and int(cumulative_max_runs) < 0):
        raise LiveAuthorizationError("max_runs / cumulative_max_runs must be >= 0 (0 = no explicit limit).")
    if float(ttl_seconds or 0.0) < 0.0:
        raise LiveAuthorizationError("ttl_seconds must be >= 0 (0 = no expiry).")
    stored_runs = int(max_runs or 0)
    eff_cum = int(cumulative_max_runs) if cumulative_max_runs is not None else stored_runs
    if stored_runs > 0 and eff_cum < stored_runs:
        raise LiveAuthorizationError(
            f"cumulative_max_runs ({eff_cum}) cannot be less than max_runs ({stored_runs})."
        )
    if eff_cum > 0 and int(prior_cumulative_runs) >= eff_cum:
        raise LiveAuthorizationError(
            f"EXTERNAL_AGENT_CUMULATIVE_RUN_LIMIT_REACHED: project already used {prior_cumulative_runs} external runs "
            f">= explicit cumulative_max_runs={eff_cum}; raise the limit or omit it (0 = no explicit limit)."
        )
    now_epoch = float(boundary.clock_fn())
    expires_at_epoch = now_epoch + float(ttl_seconds) if float(ttl_seconds or 0.0) > 0.0 else 0.0
    grant_id = f"eauth_{uuid.uuid4().hex[:12]}"
    resolved_ws = str(Path(workspace_dir).resolve())

    grant: Dict[str, Any] = {
        "grant_id": grant_id,
        "project_id": str(project_id),
        "workspace_path": resolved_ws,
        "approved_agent_kinds": clean_kinds,
        "plan_revision": int(plan_revision),
        "plan_hash": str(plan_hash or ""),
        "max_runs": stored_runs,
        "cumulative_max_runs": eff_cum,
        "runs_used": 0,
        "allow_dirty_git": bool(allow_dirty_git),
        "issued_at_epoch": now_epoch,
        "expires_at_epoch": expires_at_epoch,
        "approved_by": approved_by,
        "owner_approval_nonce": owner_proof.nonce,
        "owner_approval_hmac": owner_proof.hmac_sha256,
        "approval_note": approval_note,
        "status": "ACTIVE",
        "created_at_utc": utc_now_iso(),
    }
    grant["grant_hmac_sha256"] = boundary.sign_grant_payload(
        canonical_external_agent_grant_signing_fields(grant)
    )
    return grant


def verify_external_agent_grant_for_run(
    *,
    grant: Optional[Dict[str, Any]],
    boundary: TrustedLocalOperatorBoundary,
    project_id: str,
    workspace_dir: str | Path,
    agent_kind: str,
    current_plan_revision: int,
    current_plan_hash: str,
    project_cumulative_runs: int = 0,
    now_epoch: Optional[float] = None,
) -> Tuple[bool, str]:
    """Fail-closed validation of an external coding-agent authorization grant before spawning any subprocess."""
    if grant is None:
        raise LiveAuthorizationError(
            "MISSING_EXTERNAL_AGENT_AUTHORIZATION: External coding-agent execution is disabled by default; "
            f"no active owner-signed external-agent grant exists for project {project_id!r}."
        )
    sig_ok = boundary.verify_grant_signature(
        canonical_external_agent_grant_signing_fields(grant), str(grant.get("grant_hmac_sha256") or "")
    )
    if not sig_ok:
        raise LiveAuthorizationError(
            f"INVALID_EXTERNAL_GRANT_SIGNATURE: grant {grant.get('grant_id')!r} failed host-local HMAC check."
        )
    if grant.get("status") != "ACTIVE":
        raise LiveAuthorizationError(
            f"EXTERNAL_GRANT_NOT_ACTIVE: grant {grant.get('grant_id')!r} is in status {grant.get('status')!r}."
        )
    if grant["project_id"] != project_id:
        raise LiveAuthorizationError(
            f"EXTERNAL_GRANT_PROJECT_MISMATCH: grant bound to {grant['project_id']!r}, not {project_id!r}."
        )
    resolved_ws = str(Path(workspace_dir).resolve())
    if str(Path(grant["workspace_path"]).resolve()) != resolved_ws:
        raise LiveAuthorizationError(
            f"EXTERNAL_GRANT_WORKSPACE_MISMATCH: grant bound to {grant['workspace_path']!r}, not {resolved_ws!r}."
        )
    if int(grant["plan_revision"]) != int(current_plan_revision) or str(grant["plan_hash"]) != str(current_plan_hash):
        raise LiveAuthorizationError(
            f"STALE_EXTERNAL_GRANT_PLAN_REVISION: grant bound to plan_revision={grant['plan_revision']} "
            f"(hash={str(grant['plan_hash'])[:12]}), project is at plan_revision={current_plan_revision}."
        )
    if agent_kind not in grant["approved_agent_kinds"]:
        raise LiveAuthorizationError(
            f"EXTERNAL_AGENT_KIND_DENIED: agent {agent_kind!r} not in approved_agent_kinds={grant['approved_agent_kinds']}."
        )
    # Explicit, owner-stated limits only (0 = none). Enforced here for every external run (initial, handoff,
    # correction) so a stated limit is never honoured for one dispatch path and ignored for another.
    expires_at = float(grant.get("expires_at_epoch") or 0.0)
    if expires_at > 0.0:
        now = float(now_epoch if now_epoch is not None else boundary.clock_fn())
        if now >= expires_at:
            raise LiveAuthorizationError(
                f"EXTERNAL_GRANT_EXPIRED: grant {grant.get('grant_id')!r} reached its explicit expiry "
                f"(epoch {expires_at:.1f})."
            )
    max_r = int(grant.get("max_runs") or 0)
    if max_r > 0 and int(grant.get("runs_used") or 0) + 1 > max_r:
        raise LiveAuthorizationError(
            f"EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED: runs_used={grant.get('runs_used')} reached explicit max_runs={max_r}."
        )
    cum_cap = int(grant.get("cumulative_max_runs") or 0)
    if cum_cap > 0 and int(project_cumulative_runs) + 1 > cum_cap:
        raise LiveAuthorizationError(
            f"EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED: cumulative external runs={project_cumulative_runs} reached "
            f"explicit cumulative_max_runs={cum_cap}."
        )
    return True, "authorized"


# ---------------- Unified Owner-Controlled Project Execution Policy (Desktop Simplification) ----------------

VALID_POLICY_STATUSES = frozenset({"ACTIVE", "PAUSED", "REVOKED", "EXPIRED"})
ALLOWED_POLICY_ACTIONS = frozenset({
    "conversation",
    "plan",
    "plan_correction",
    "replan_after_global_rejection",
    "sol_review",
    "post_execution_eval",
    "oneshot",
    "correction",
    "luna_relay",
    "state_update",
})
CANONICAL_SYSTEM_REPO_ROOT = Path(__file__).resolve().parent.parent  # Deciplain's own source tree is never a writable workspace


def compute_workspace_contract_sha256(workspace_dir: str | Path) -> str:
    """Computes SHA-256 of `<workspace>/verification_contract.json` if present, else empty string."""
    ws = Path(workspace_dir).expanduser().resolve()
    cpath = ws / "verification_contract.json"
    if not cpath.is_file() or cpath.is_symlink():
        return ""
    return hashlib.sha256(cpath.read_bytes()).hexdigest()


def canonical_project_policy_signing_fields(policy: Dict[str, Any]) -> Dict[str, Any]:
    """Canonical immutable fields covered by the host-local HMAC-SHA256 policy signature."""
    return {
        "policy_id": str(policy["policy_id"]),
        "project_id": str(policy["project_id"]),
        "workspace_path": str(Path(policy["workspace_path"]).resolve()),
        "verification_contract_sha256": str(policy.get("verification_contract_sha256") or ""),
        "approved_actions": sorted(str(a).strip() for a in (policy.get("approved_actions") or ())),
        "approved_external_agents": sorted(str(a).strip().lower() for a in (policy.get("approved_external_agents") or ())),
        "max_total_spend_micro_usd": int(policy["max_total_spend_micro_usd"]),
        "max_request_micro_usd": int(policy["max_request_micro_usd"]),
        "max_total_dispatches": int(policy["max_total_dispatches"]),
        "max_external_agent_runs": int(policy.get("max_external_agent_runs") or 0),
        "external_agent_wall_time_seconds": int(policy.get("external_agent_wall_time_seconds") or 180),
        "issued_at_epoch": float(policy["issued_at_epoch"]),
        "expires_at_epoch": float(policy["expires_at_epoch"]),
        "approved_by": str(policy["approved_by"]),
        "owner_approval_nonce": str(policy["owner_approval_nonce"]),
        "owner_approval_hmac": str(policy["owner_approval_hmac"]),
    }


def default_standing_policy_actions(
    *,
    read_only_workspace: bool = True,
    has_verification_contract: bool = False,
    is_canonical_system: bool = False,
    allow_scoped_writes: bool = False,
) -> List[str]:
    """Returns default standing owner-controlled nonfinancial actions for a project.

    Read-only conversation, planning, replanning, and review are permitted without budget ceremony.
    File-modifying execution actions (`oneshot`, `correction`) remain gated on explicit owner
    scoped-write opt-in, a non-canonical workspace, and a valid `verification_contract.json`.
    """
    actions = [
        "conversation",
        "plan",
        "plan_correction",
        "replan_after_global_rejection",
        "sol_review",
        "post_execution_eval",
    ]
    if allow_scoped_writes and not read_only_workspace and not is_canonical_system and has_verification_contract:
        actions.extend(["oneshot", "correction"])
    return sorted(set(actions))


def create_signed_project_execution_policy(
    *,
    boundary: TrustedLocalOperatorBoundary,
    frozen_config: FrozenSystemConfig,
    project_id: str,
    workspace_dir: str | Path,
    approved_actions: Sequence[str],
    approved_external_agents: Sequence[str] = (),
    max_total_spend_micro_usd: int = 0,
    max_request_micro_usd: int = 0,
    max_total_dispatches: int = 0,
    max_external_agent_runs: int = 0,
    ttl_seconds: float = 0.0,
    owner_proof: OperatorAuthProof,
    external_agent_wall_time_seconds: int = 180,
    read_only_workspace: bool = False,
    prior_effective_liability_micro_usd: int = 0,
    prior_cumulative_dispatches: int = 0,
    prior_cumulative_external_runs: int = 0,
    approval_note: str = "",
) -> Dict[str, Any]:
    """Creates ONE owner-signed standing nonfinancial Project Execution Policy.

    Preserves all genuine nonfinancial security boundaries:
      - Trusted host-local owner proof (agents cannot self-authorize).
      - Exact project, workspace, and verification_contract_sha256 pinning.
      - Frozen model routing (gemini-4-argon strictly disabled; paid_benchmark_dispatch_allowed=false).
      - Protection of canonical System repo (`allowed_write_paths: []`) and read-only workspaces.
      - Explicit owner Pause and Revoke control.
    Local monetary ceilings, dispatch caps, and budget-related expiration are removed;
    historical cost accounting remains informational only.
    """
    approved_by = boundary.verify_proof(
        owner_proof,
        expected_action="create_project_execution_policy",
        expected_target_id=project_id,
    )
    resolved_ws = Path(workspace_dir).expanduser().resolve()
    clean_actions = sorted({str(a).strip() for a in approved_actions if str(a).strip()})
    if not clean_actions:
        raise LiveAuthorizationError("approved_actions must contain at least one allowed action.")
    unknown_actions = [a for a in clean_actions if a not in ALLOWED_POLICY_ACTIONS]
    if unknown_actions:
        raise LiveAuthorizationError(
            f"INVALID_POLICY_ACTIONS: {unknown_actions!r}; permitted actions are {sorted(ALLOWED_POLICY_ACTIONS)}."
        )
    clean_agents = sorted({str(a).strip().lower() for a in approved_external_agents if str(a).strip()})
    invalid_agents = [a for a in clean_agents if a not in VALID_EXTERNAL_AGENT_GRANT_KINDS]
    if invalid_agents:
        raise LiveAuthorizationError(
            f"INVALID_POLICY_AGENTS: {invalid_agents!r}; permitted agents are {sorted(VALID_EXTERNAL_AGENT_GRANT_KINDS)}."
        )

    # Protect canonical System repository, read-only workspaces, and contract-less folders from writes/agents
    contract_sha = compute_workspace_contract_sha256(resolved_ws)
    write_or_exec_actions = set(clean_actions) & {"oneshot", "correction"}
    is_canonical_system = (
        resolved_ws == CANONICAL_SYSTEM_REPO_ROOT
        or str(resolved_ws).startswith(str(CANONICAL_SYSTEM_REPO_ROOT) + os.sep)
    )
    if (read_only_workspace or is_canonical_system) and (write_or_exec_actions or clean_agents):
        raise LiveAuthorizationError(
            "READ_ONLY_WORKSPACE_WRITE_FORBIDDEN: execution actions (`oneshot`/`correction`) and "
            "external coding agents cannot be enabled on a read-only workspace or the canonical System repository. "
            "Conversation/planning remains permitted."
        )
    if not contract_sha and (write_or_exec_actions or clean_agents):
        raise LiveAuthorizationError(
            "VERIFICATION_CONTRACT_REQUIRED_FOR_WRITES: file modifications (`oneshot`/`correction`) and "
            "external coding agents require an explicit valid scoped `verification_contract.json` in the workspace. "
            "Read-only inspection, conversation, and planning remain permitted."
        )

    if int(external_agent_wall_time_seconds) < 15 or int(external_agent_wall_time_seconds) > 600:
        raise LiveAuthorizationError("external_agent_wall_time_seconds must be between 15 and 600.")

    # Validate routing of the configured roles (never enables disabled conditional fallbacks). A policy grants actions,
    # not models: a role without a configured model is simply not callable until one is chosen and authorized.
    configured_routes = {r: v for r, v in default_frozen_live_routes(frozen_config).items() if v}
    if configured_routes:
        validate_approved_routes_against_frozen_config(configured_routes, frozen_config)

    now_epoch = float(boundary.clock_fn())
    policy_id = f"pol_{uuid.uuid4().hex[:12]}"
    # Local monetary caps, dispatch caps, and policy expiry are not enforced (0 / 0.0 = standing nonfinancial policy).
    policy: Dict[str, Any] = {
        "policy_id": policy_id,
        "project_id": str(project_id),
        "workspace_path": str(resolved_ws),
        "verification_contract_sha256": contract_sha,
        "approved_actions": clean_actions,
        "approved_external_agents": clean_agents,
        "max_total_spend_micro_usd": 0,
        "max_request_micro_usd": 0,
        "max_total_dispatches": 0,
        "max_external_agent_runs": 0,
        "external_agent_wall_time_seconds": int(external_agent_wall_time_seconds),
        "issued_at_epoch": now_epoch,
        "expires_at_epoch": 0.0,
        "approved_by": approved_by,
        "owner_approval_nonce": owner_proof.nonce,
        "owner_approval_hmac": owner_proof.hmac_sha256,
        "approval_note": str(approval_note or "")[:500],
        "status": "ACTIVE",
        "created_at_utc": utc_now_iso(),
        "updated_at_utc": utc_now_iso(),
    }
    policy["policy_hmac_sha256"] = boundary.sign_grant_payload(canonical_project_policy_signing_fields(policy))
    return policy


def verify_project_execution_policy(
    *,
    policy: Optional[Dict[str, Any]],
    boundary: TrustedLocalOperatorBoundary,
    project_id: str,
    workspace_dir: str | Path,
    current_effective_liability_micro_usd: int = 0,
    project_cumulative_dispatches: int = 0,
    now_epoch: Optional[float] = None,
) -> Tuple[bool, str]:
    """Fail-closed cryptographic, scope, status, and contract-hash verification (no local budget ceilings or expiry)."""
    if policy is None:
        raise LiveAuthorizationError("NO_ACTIVE_PROJECT_POLICY: no owner-approved execution policy is active.")
    sig_ok = boundary.verify_grant_signature(
        canonical_project_policy_signing_fields(policy), str(policy.get("policy_hmac_sha256") or "")
    )
    if not sig_ok:
        raise LiveAuthorizationError(
            f"INVALID_POLICY_SIGNATURE: policy {policy.get('policy_id')!r} failed host-local HMAC check."
        )
    if policy.get("status") != "ACTIVE":
        raise LiveAuthorizationError(
            f"POLICY_NOT_ACTIVE: policy {policy.get('policy_id')!r} is in status {policy.get('status')!r}."
        )
    if policy["project_id"] != project_id:
        raise LiveAuthorizationError("POLICY_PROJECT_MISMATCH")
    resolved_ws = Path(workspace_dir).expanduser().resolve()
    if Path(policy["workspace_path"]).resolve() != resolved_ws:
        raise LiveAuthorizationError("POLICY_WORKSPACE_MISMATCH")
    pinned_sha = str(policy.get("verification_contract_sha256") or "")
    if pinned_sha:
        actual_sha = compute_workspace_contract_sha256(resolved_ws)
        if actual_sha != pinned_sha:
            raise LiveAuthorizationError(
                "POLICY_VERIFICATION_CONTRACT_DRIFT: verification_contract.json changed after policy approval; "
                "re-approval is required."
            )
    return True, "policy_valid"


def ensure_owner_standing_project_policy(
    *,
    store: Any,
    boundary: TrustedLocalOperatorBoundary,
    frozen_config: FrozenSystemConfig,
    project_id: str,
    workspace_dir: str | Path,
    owner_actor: str,
    read_only_workspace: bool = True,
    approval_note: str = "Standing owner-controlled project authorization",
    now_epoch: Optional[float] = None,
) -> Tuple[Optional[Dict[str, Any]], str]:
    """Ensures a standing nonfinancial owner-controlled policy exists without overriding PAUSED/REVOKED state.

    MUST ONLY be called from an authenticated owner-initiated action (never by an AI model or background worker).
    Returns `(policy_or_none, status_reason)`:
      - Existing ACTIVE policy -> returns it as-is (`EXISTING_ACTIVE`).
      - Latest policy is explicitly REVOKED or PAUSED -> respects owner control (`OWNER_REVOKED` / `OWNER_PAUSED`).
      - No policy exists OR latest policy is an obsolete `EXPIRED` legacy budget policy -> signs and saves a
        standing nonfinancial policy respecting canonical/read-only/contract boundaries (`CREATED_STANDING` /
        `UPGRADED_EXPIRED_BUDGET_POLICY`).
    """
    active = store.get_active_project_execution_policy(project_id)
    if active is not None:
        return active, "EXISTING_ACTIVE"

    latest = store.get_latest_project_execution_policy(project_id)
    if latest is not None:
        lstat = str(latest.get("status") or "").upper()
        if lstat == "REVOKED":
            return None, "OWNER_REVOKED"
        if lstat == "PAUSED":
            return None, "OWNER_PAUSED"

    resolved_ws = Path(workspace_dir).expanduser().resolve()
    is_canonical = (
        resolved_ws == CANONICAL_SYSTEM_REPO_ROOT
        or str(resolved_ws).startswith(str(CANONICAL_SYSTEM_REPO_ROOT) + os.sep)
    )
    contract_sha = compute_workspace_contract_sha256(resolved_ws)
    has_contract = bool(contract_sha)

    # Preserve any prior nonfinancial write/agent permissions from an obsolete EXPIRED policy if still eligible
    prior_actions = set((latest or {}).get("approved_actions") or ())
    prior_agents = [
        str(a).strip().lower()
        for a in ((latest or {}).get("approved_external_agents") or ())
        if str(a).strip().lower() in VALID_EXTERNAL_AGENT_GRANT_KINDS
    ]
    can_writes = (not read_only_workspace) and (not is_canonical) and has_contract
    allow_writes = can_writes and bool(prior_actions & {"oneshot", "correction"})
    actions = default_standing_policy_actions(
        read_only_workspace=read_only_workspace,
        has_verification_contract=has_contract,
        is_canonical_system=is_canonical,
        allow_scoped_writes=allow_writes,
    )
    agents = prior_agents if can_writes else []

    boundary.ensure_key_initialized()
    proof = boundary.issue_proof(
        actor_id=owner_actor,
        action="create_project_execution_policy",
        target_id=project_id,
    )
    upgraded = latest is not None and str(latest.get("status") or "").upper() == "EXPIRED"
    note = (
        f"Standing owner authorization (upgraded obsolete expired budget policy {latest['policy_id']})"
        if upgraded
        else approval_note
    )
    policy = create_signed_project_execution_policy(
        boundary=boundary,
        frozen_config=frozen_config,
        project_id=project_id,
        workspace_dir=resolved_ws,
        approved_actions=actions,
        approved_external_agents=agents,
        owner_proof=proof,
        read_only_workspace=read_only_workspace,
        approval_note=note,
    )
    saved = store.save_project_execution_policy(policy)
    return saved, ("UPGRADED_EXPIRED_BUDGET_POLICY" if upgraded else "CREATED_STANDING")


def sync_grants_from_active_project_policy(
    *,
    store: Any,
    boundary: TrustedLocalOperatorBoundary,
    frozen_config: FrozenSystemConfig,
    project_id: str,
    workspace_dir: str | Path,
    now_epoch: Optional[float] = None,
) -> Dict[str, Any]:
    """Deterministically derives revision- & plan_hash-bound sub-grants from an ACTIVE ProjectExecutionPolicy.

    Preserves nonfinancial boundaries (project/workspace/contract pinning, frozen routing, role scopes,
    and Global Rejection Hold isolation) without local monetary ceilings, dispatch limits, or policy expiry.
    """
    policy = store.get_active_project_execution_policy(project_id)
    if policy is None:
        return {"synced": False, "reason": "NO_ACTIVE_POLICY", "derived_grants": []}

    now = float(now_epoch if now_epoch is not None else boundary.clock_fn())

    try:
        verify_project_execution_policy(
            policy=policy,
            boundary=boundary,
            project_id=project_id,
            workspace_dir=workspace_dir,
            now_epoch=now,
        )
    except LiveAuthorizationError as exc:
        return {"synced": False, "reason": str(exc), "derived_grants": []}

    proj = store.get_project(project_id)
    if proj is None:
        return {"synced": False, "reason": "PROJECT_NOT_FOUND", "derived_grants": []}

    plan_rev = int(proj["plan_revision"])
    plan_hash = str(proj.get("plan_hash") or "")
    active_hold = store.get_active_global_rejection_hold(project_id)
    actions = set(policy.get("approved_actions") or ())
    agents = list(policy.get("approved_external_agents") or ())
    policy_note = f"Derived from owner policy {policy['policy_id']}"
    derived: List[Dict[str, Any]] = []
    skipped_no_model: List[str] = []

    def _revoke_active_workflow_grant() -> None:
        cur = store.get_active_live_project_authorization(project_id, grant_category="workflow")
        if cur is not None:
            store.update_live_project_authorization_status(cur["grant_id"], "REVOKED")

    def _revoke_active_external_grant() -> None:
        cur_ext_g = store.get_active_external_agent_authorization(project_id)
        if cur_ext_g is not None:
            store.update_external_agent_authorization_status(cur_ext_g["grant_id"], "REVOKED")

    def _ensure_live_subgrant(grant_cat: str, sub_actions: Sequence[str]) -> None:
        if grant_cat == "conversation":
            all_frozen = default_frozen_live_routes(frozen_config)
            expected_routes = {"luna": list(all_frozen["luna"]), "sol": list(all_frozen["sol"])}
        else:
            expected_routes = minimal_frozen_routes_for_actions(sub_actions, frozen_config)
        # A role without a chosen model is not callable, so the grant covers only the roles that have one. When no
        # role these actions need has a model, no model grant is issued at all (and a stale one is revoked); the
        # next sync, which runs before every conversation and worker start, issues it once a model is chosen.
        expected_routes = {role: routes for role, routes in expected_routes.items() if routes}
        cur = store.get_active_live_project_authorization(project_id, grant_category=grant_cat)
        if not expected_routes:
            if cur is not None:
                store.update_live_project_authorization_status(cur["grant_id"], "REVOKED")
            skipped_no_model.append(grant_cat)
            return
        if cur is not None:
            same_rev = (int(cur["plan_revision"]) == plan_rev and str(cur.get("plan_hash") or "") == plan_hash)
            same_acts = set(cur.get("approved_actions") or ()) == set(sub_actions)
            same_routes = cur.get("approved_model_routes") == expected_routes
            if same_rev and same_acts and same_routes:
                return
            store.update_live_project_authorization_status(cur["grant_id"], "REVOKED")

        proof = boundary.issue_proof(
            actor_id=policy["approved_by"],
            action="grant_live_project_authorization",
            target_id=project_id,
        )
        grant = create_signed_live_project_grant(
            boundary=boundary,
            frozen_config=frozen_config,
            project_id=project_id,
            workspace_dir=workspace_dir,
            approved_actions=list(sub_actions),
            approved_model_routes=expected_routes,
            plan_revision=plan_rev,
            plan_hash=plan_hash,
            owner_proof=proof,
            approval_note=policy_note,
        )
        saved = store.save_live_project_authorization(grant)
        derived.append({"category": grant_cat, "grant_id": saved["grant_id"], "actions": list(sub_actions)})

    # 1. Conversation sub-grant (read-only Luna + Sol frozen routes; allowed during hold strictly for clarification)
    if "conversation" in actions:
        _ensure_live_subgrant("conversation", ["conversation"])

    # 2. During GLOBAL_HUMAN_REJECTION_HOLD:
    #    - Execution and external coding-agent grants are NEVER active (revoked immediately).
    #    - ONLY if the policy explicitly authorizes `replan_after_global_rejection`, derive a
    #      single-purpose read-only Sol replanning sub-grant (NEVER releases the hold!).
    has_scoped_contract = bool(str(policy.get("verification_contract_sha256") or "").strip())
    if active_hold is not None:
        _revoke_active_external_grant()
        if "replan_after_global_rejection" in actions:
            _ensure_live_subgrant("workflow", ["replan_after_global_rejection"])
        else:
            _revoke_active_workflow_grant()
    else:
        if plan_rev == 0:
            plan_acts = sorted(actions & STANDARD_PLANNING_ACTIONS)
            if plan_acts:
                _ensure_live_subgrant("workflow", plan_acts)
            else:
                non_plan_ro = sorted(actions & (READ_ONLY_REVIEW_ACTIONS | LUNA_BRIDGE_ACTIONS))
                if non_plan_ro:
                    _ensure_live_subgrant("workflow", non_plan_ro)
                else:
                    _revoke_active_workflow_grant()
        else:
            allowed_post_plan = (
                (WRITE_EXECUTION_ACTIONS | READ_ONLY_REVIEW_ACTIONS | LUNA_BRIDGE_ACTIONS)
                if has_scoped_contract
                else (READ_ONLY_REVIEW_ACTIONS | LUNA_BRIDGE_ACTIONS)
            )
            exec_acts = sorted(actions & allowed_post_plan)
            if exec_acts:
                _ensure_live_subgrant("workflow", exec_acts)
            else:
                _revoke_active_workflow_grant()
            if has_scoped_contract and agents:
                cur_ext_g = store.get_active_external_agent_authorization(project_id)
                needs_ext = True
                if cur_ext_g is not None:
                    same_rev = (
                        int(cur_ext_g["plan_revision"]) == plan_rev
                        and str(cur_ext_g.get("plan_hash") or "") == plan_hash
                    )
                    same_agents = set(cur_ext_g.get("approved_agent_kinds") or ()) == set(agents)
                    if same_rev and same_agents:
                        needs_ext = False
                    else:
                        store.update_external_agent_authorization_status(cur_ext_g["grant_id"], "REVOKED")
                if needs_ext:
                    ext_proof = boundary.issue_proof(
                        actor_id=policy["approved_by"],
                        action="grant_external_agent_authorization",
                        target_id=project_id,
                    )
                    ext_grant = create_signed_external_agent_grant(
                        boundary=boundary,
                        project_id=project_id,
                        workspace_dir=workspace_dir,
                        approved_agent_kinds=agents,
                        plan_revision=plan_rev,
                        plan_hash=plan_hash,
                        allow_dirty_git=False,
                        owner_proof=ext_proof,
                        approval_note=policy_note,
                    )
                    saved_ext = store.save_external_agent_authorization(ext_grant)
                    derived.append({"category": "external_agents", "grant_id": saved_ext["grant_id"], "agents": agents})

    return {
        "synced": True,
        "policy_id": policy["policy_id"],
        "plan_revision": plan_rev,
        "role_action_scopes": derive_role_action_scopes(list(actions)),
        "derived_grants": derived,
        "skipped_no_model_configured": skipped_no_model,
    }


