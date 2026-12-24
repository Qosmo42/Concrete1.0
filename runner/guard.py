"""Centralized dispatch safety boundary, local operator authorization, and cost upper-bound calculation.

Enforces:
1. Local operator authorization via HMAC-signed execution tickets and POSIX 0600 key storage.
2. Defensible per-request cost upper bound with strict fail-closed policy.
3. Single point of entry for billable provider requests.
4. Integer micro-USD financial safety conversions.
"""

import os
import json
import time
import hmac
import hashlib
import secrets
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from typing import List, Optional, Tuple, Dict, Any

from models import ModelCandidate, Scenario
from config import (
    ANTHROPIC_MESSAGES_VERSION,
    DEFAULT_CHAT_TEMPERATURE,
    resolve_execution_profile,
    resolve_model_protocol,
    setup_logger,
)
from storage.db import (
    MICRO_USD_PER_USD,
    usd_to_micro_usd,
    usd_to_micro_usd_ceiling,
    micro_usd_to_usd,
    BudgetExceededException,
    DuplicateDispatchException,
    UnauthorizedExecutionException
)
from backend.platform_support import is_posix
from backend.platform_support.file_security import ensure_private_dir, make_owner_only

logger = setup_logger("runner.guard")


class SafetyBoundaryViolationError(Exception):
    """Raised when an operation violates dispatch safety invariants."""
    pass


class IndeterminateCostCeilingError(Exception):
    """Raised when a trustworthy request cost upper bound cannot be established."""
    pass


def get_operator_key_path() -> Path:
    """Returns the path to the local operator key file."""
    if os.getenv("BENCHMARK_OPERATOR_KEY_PATH"):
        return Path(os.getenv("BENCHMARK_OPERATOR_KEY_PATH"))
    config_dir = Path.home() / ".config" / "ai_benchmark"
    return config_dir / "operator.key"


def get_or_create_operator_secret(custom_path: Optional[Path] = None) -> str:
    """
    Retrieves or generates the local operator authorization secret.
    Stored with strict POSIX permissions 0600 (read/write by owner only).
    The secret is never logged, printed, or sent over unauthenticated channels.
    """
    key_path = custom_path or get_operator_key_path()
    ensure_private_dir(key_path.parent)  # POSIX 0700; Windows: owner-only access list the key inherits

    if key_path.exists():
        try:
            # Ensure permissions are 0600
            os.chmod(str(key_path), 0o600)
            secret = key_path.read_text(encoding="utf-8").strip()
            if secret:
                return secret
        except Exception as e:
            logger.warning("Could not read existing operator key: %s. Re-generating.", e)

    # Generate new 256-bit secure hex key
    secret = secrets.token_hex(32)
    fd = os.open(str(key_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(secret + "\n")
    if not is_posix():  # Windows: do not rely on inheritance alone for the key's own access list
        make_owner_only(key_path)
    return secret


def verify_operator_secret(candidate: str, custom_path: Optional[Path] = None) -> bool:
    """Performs constant-time comparison of operator secret."""
    if not candidate:
        return False
    actual = get_or_create_operator_secret(custom_path)
    return hmac.compare_digest(candidate.strip(), actual.strip())


def build_authorization_request_scope(
    config: Any,
    max_output_tokens: Optional[int] = None,
    model_id: Optional[str] = None,
    verified_model_id: Optional[str] = None,
    group: Optional[str] = None,
) -> Tuple[str, Dict[str, Any]]:
    """
    Resolves the canonical endpoint path and request parameter scope bound into an
    execution ticket's cryptographic scope_hash and dispatch-time verification.
    """
    if max_output_tokens is None:
        try:
            effective_max_tokens, _ = resolve_execution_profile(config, group=group)
        except ValueError as exc:
            raise SafetyBoundaryViolationError(
                f"Invalid execution profile for authorization scope: {exc}"
            ) from exc
    else:
        if isinstance(max_output_tokens, bool) or not isinstance(max_output_tokens, int) or max_output_tokens <= 0:
            raise SafetyBoundaryViolationError(
                f"Invalid max_output_tokens ({max_output_tokens!r}) for authorization scope."
            )
        effective_max_tokens = int(max_output_tokens)

    try:
        wire_protocol = resolve_model_protocol(
            config,
            candidate_id=model_id,
            verified_model_id=verified_model_id,
        )
    except ValueError as exc:
        raise SafetyBoundaryViolationError(str(exc)) from exc

    use_streaming = bool(getattr(config, "use_streaming", False))
    if wire_protocol == "responses":
        store_val = getattr(config, "responses_store", False)
        if store_val is not None and not isinstance(store_val, bool):
            raise SafetyBoundaryViolationError(
                f"Invalid responses_store ({store_val!r}) for authorization scope."
            )
        temp_val = getattr(config, "responses_temperature", None)
        if temp_val is not None:
            if isinstance(temp_val, bool) or not isinstance(temp_val, (int, float)):
                raise SafetyBoundaryViolationError(
                    f"Invalid responses_temperature ({temp_val!r}) for authorization scope."
                )
            temp_val = float(temp_val)
        return "/v1/responses", {
            "api_protocol": "responses",
            "max_output_tokens": int(effective_max_tokens),
            "store": store_val,
            "stream": use_streaming,
            "temperature": temp_val,
        }
    if wire_protocol == "messages":
        anth_ver = str(getattr(config, "anthropic_version", ANTHROPIC_MESSAGES_VERSION) or "").strip()
        if not anth_ver:
            raise SafetyBoundaryViolationError(
                "Invalid empty anthropic_version for Messages authorization scope."
            )
        return "/v1/messages", {
            "anthropic_version": anth_ver,
            "api_protocol": "messages",
            "max_tokens": int(effective_max_tokens),
            "stream": use_streaming,
        }
    if wire_protocol == "chat_completions":
        include_usage = bool(getattr(config, "stream_include_usage", True)) if use_streaming else None
        chat_temp = getattr(config, "chat_temperature", DEFAULT_CHAT_TEMPERATURE)
        if chat_temp is not None:
            if isinstance(chat_temp, bool) or not isinstance(chat_temp, (int, float)):
                raise SafetyBoundaryViolationError(
                    f"Invalid chat_temperature ({chat_temp!r}) for authorization scope."
                )
            chat_temp = float(chat_temp)
        return "/v1/chat/completions", {
            "api_protocol": "chat_completions",
            "max_tokens": int(effective_max_tokens),
            "stream": use_streaming,
            "stream_include_usage": include_usage,
            "temperature": chat_temp,
        }
    raise SafetyBoundaryViolationError(
        f"Unsupported api_protocol '{wire_protocol}' for authorization scope."
    )


def compute_scope_hash(
    mode: str,
    group: str,
    budget_micro_usd: int,
    models: List[str],
    scenarios: List[str],
    repetitions: int,
    max_request_micro_usd: Optional[int] = None,
    endpoint_path: Optional[str] = None,
    request_params_scope: Optional[Dict[str, Any]] = None,
) -> str:
    """Computes a canonical SHA-256 hash of execution scope parameters."""
    canonical_str = (
        f"mode={mode}|group={group}|budget={budget_micro_usd}|"
        f"models={','.join(sorted(models))}|"
        f"scenarios={','.join(sorted(scenarios))}|"
        f"reps={repetitions}"
    )
    if max_request_micro_usd is not None:
        canonical_str += f"|max_req={int(max_request_micro_usd)}"
    if endpoint_path is not None:
        if not isinstance(endpoint_path, str) or not endpoint_path.strip().startswith("/"):
            raise ValueError(f"Invalid endpoint_path '{endpoint_path}' in scope hash.")
        canonical_str += f"|endpoint={endpoint_path.strip()}"
    if request_params_scope is not None:
        if not isinstance(request_params_scope, dict):
            raise ValueError("request_params_scope must be a dict.")
        canonical_params = json.dumps(request_params_scope, sort_keys=True, separators=(",", ":"))
        canonical_str += f"|params={canonical_params}"
    return hashlib.sha256(canonical_str.encode("utf-8")).hexdigest()


def issue_execution_ticket(
    operator_secret: str,
    mode: str,
    group: str,
    budget_micro_usd: int,
    models: List[str],
    scenarios: List[str],
    repetitions: int,
    ttl_seconds: int = 14400,
    custom_key_path: Optional[Path] = None,
    max_request_micro_usd: Optional[int] = None,
    endpoint_path: Optional[str] = None,
    request_params_scope: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Issues an HMAC-signed execution ticket binding approval to exact parameters.
    Format: ticket_id:mode:group:budget:scope_hash:expires_at:signature
    When max_request_micro_usd, endpoint_path, or request_params_scope are supplied,
    they are bound cryptographically inside scope_hash.
    """
    if not verify_operator_secret(operator_secret, custom_key_path):
        raise UnauthorizedExecutionException("Invalid or missing local operator secret.")
    if budget_micro_usd <= 0:
        raise UnauthorizedExecutionException(f"Invalid ticket cumulative budget ({budget_micro_usd} micro-USD).")
    if max_request_micro_usd is not None:
        if isinstance(max_request_micro_usd, bool) or not isinstance(max_request_micro_usd, int) or max_request_micro_usd <= 0:
            raise UnauthorizedExecutionException(f"Invalid ticket per-request budget ({max_request_micro_usd} micro-USD).")
        if max_request_micro_usd > budget_micro_usd:
            raise UnauthorizedExecutionException(
                f"Per-request ceiling ({max_request_micro_usd} micro-USD) cannot exceed cumulative budget ({budget_micro_usd} micro-USD)."
            )
    if endpoint_path is not None:
        if not isinstance(endpoint_path, str) or not endpoint_path.strip().startswith("/"):
            raise UnauthorizedExecutionException(f"Invalid ticket endpoint_path ({endpoint_path!r}).")
    if request_params_scope is not None and not isinstance(request_params_scope, dict):
        raise UnauthorizedExecutionException("Invalid ticket request_params_scope: must be a dict.")

    ticket_id = secrets.token_hex(16)
    expires_at = int(time.time()) + ttl_seconds
    scope_hash = compute_scope_hash(
        mode, group, budget_micro_usd, models, scenarios, repetitions,
        max_request_micro_usd=max_request_micro_usd,
        endpoint_path=endpoint_path,
        request_params_scope=request_params_scope,
    )
    
    payload = f"{ticket_id}:{mode}:{group}:{budget_micro_usd}:{scope_hash}:{expires_at}"
    actual_secret = get_or_create_operator_secret(custom_key_path)
    signature = hmac.new(actual_secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    
    return f"{payload}:{signature}"


def validate_execution_ticket(
    ticket: str,
    expected_mode: str,
    expected_group: str,
    budget_micro_usd: int,
    models: List[str],
    scenarios: List[str],
    repetitions: int,
    custom_key_path: Optional[Path] = None,
    max_request_micro_usd: Optional[int] = None,
    endpoint_path: Optional[str] = None,
    request_params_scope: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, str]:
    """
    Validates signature, expiration, and exact scope binding of an execution ticket.
    Returns (is_valid, error_message).
    """
    if not ticket:
        return False, "Missing execution ticket."

    parts = ticket.strip().split(":")
    if len(parts) != 7:
        return False, "Malformed execution ticket structure."

    ticket_id, mode, group, budget_str, scope_hash, expires_str, signature = parts
    
    # 1. Verify signature
    payload = f"{ticket_id}:{mode}:{group}:{budget_str}:{scope_hash}:{expires_str}"
    actual_secret = get_or_create_operator_secret(custom_key_path)
    expected_sig = hmac.new(actual_secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    
    if not hmac.compare_digest(signature, expected_sig):
        return False, "Ticket signature verification failed (tampered or untrusted)."

    # 2. Verify expiration
    try:
        expires_at = int(expires_str)
        if time.time() > expires_at:
            return False, "Execution ticket has expired."
    except ValueError:
        return False, "Invalid expiration in ticket."

    # 3. Verify scope matching
    try:
        ticket_budget = int(budget_str)
    except ValueError:
        return False, "Invalid budget in ticket."

    if mode != expected_mode:
        return False, f"Ticket mode mismatch: ticket is for '{mode}', requested '{expected_mode}'."
    
    if group != expected_group and group != "all":
        return False, f"Ticket group mismatch: ticket is for group '{group}', requested '{expected_group}'."

    if budget_micro_usd > ticket_budget:
        return False, f"Requested budget (${micro_usd_to_usd(budget_micro_usd):.2f}) exceeds authorized ticket limit (${micro_usd_to_usd(ticket_budget):.2f})."

    try:
        expected_hash = compute_scope_hash(
            mode, group, ticket_budget, models, scenarios, repetitions,
            max_request_micro_usd=max_request_micro_usd,
            endpoint_path=endpoint_path,
            request_params_scope=request_params_scope,
        )
    except ValueError as exc:
        return False, f"Invalid validation scope parameters: {exc}"
    if not hmac.compare_digest(scope_hash, expected_hash):
        return False, (
            "Ticket scope mismatch: models, scenarios, per-request budget, endpoint, "
            "request parameters, or repetitions do not match authorization."
        )

    return True, "Ticket valid."


_RETIRED_CANDIDATE_IDS = {
    "qwen3.8-flash",
    "qwen-3.8-flash",
    "qwen3_8_flash",
}
_APPROVED_CANDIDATE_IDS = {
    "gpt-6-luna",
    "deepseek-v4.1-flash",
    "claude-haiku-5.5",
    "glm-5.3-flash",
    "glm-5.4",
    "gpt-6.1-sol",
    "kimi-k3.1-pro",
    "claude-opus-5.5",
    "gpt-6-astra",
    "gpt-6.1-terra",
    "gemini-4-argon",
    "gemini-4-carbon",
}


def _parse_guard_decimal(
    raw_val: Any,
    field_name: str,
    model_name: str,
    allow_zero: bool = False,
) -> Decimal:
    """Strictly parses a finite non-boolean Decimal billing value."""
    if raw_val is None or isinstance(raw_val, bool):
        raise IndeterminateCostCeilingError(
            f"Candidate '{model_name}' has missing/invalid '{field_name}' ({raw_val}); "
            "never silently assuming missing pricing fields mean zero."
        )
    try:
        dec = Decimal(str(raw_val).strip())
    except (InvalidOperation, ValueError) as exc:
        raise IndeterminateCostCeilingError(
            f"Candidate '{model_name}' has malformed '{field_name}'='{raw_val}': {exc}"
        ) from exc
    if not dec.is_finite():
        raise IndeterminateCostCeilingError(
            f"Candidate '{model_name}' has non-finite '{field_name}'='{raw_val}'."
        )
    if allow_zero:
        if dec < Decimal("0"):
            raise IndeterminateCostCeilingError(
                f"Candidate '{model_name}' has negative '{field_name}'={dec}."
            )
    else:
        if dec <= Decimal("0"):
            raise IndeterminateCostCeilingError(
                f"Candidate '{model_name}' has non-positive '{field_name}'={dec}."
            )
    return dec


def _resolve_model_decimal_field(
    model: ModelCandidate,
    field_name: str,
    float_val: Any,
    allow_zero: bool,
    required: bool,
) -> Optional[Decimal]:
    """Resolves a billing rate or floor preferring exact Decimal strings when present."""
    exact_map = getattr(model, "exact_rate_decimals", None)
    has_exact = isinstance(exact_map, dict) and exact_map.get(field_name) is not None
    if has_exact:
        dec_val = _parse_guard_decimal(
            exact_map[field_name], field_name, model.name, allow_zero=allow_zero
        )
        if float_val is not None:
            f_dec = _parse_guard_decimal(
                float_val, field_name, model.name, allow_zero=allow_zero
            )
            diff = abs(dec_val - f_dec)
            limit = max(Decimal("1e-12"), abs(dec_val) * Decimal("1e-11"))
            if diff > limit:
                raise IndeterminateCostCeilingError(
                    f"Candidate '{model.name}' has inconsistent '{field_name}' decimal vs float values "
                    f"({dec_val} vs {f_dec})."
                )
        return dec_val

    if float_val is None:
        if required:
            raise IndeterminateCostCeilingError(
                f"Candidate '{model.name}' lacks required '{field_name}'. "
                "Never silently assuming missing pricing fields mean zero."
            )
        return None

    return _parse_guard_decimal(float_val, field_name, model.name, allow_zero=allow_zero)


def calculate_request_cost_upper_bound_micro_usd(
    model: ModelCandidate,
    scenario: Scenario,
    max_output_tokens: int = 4096,
    cache_mode: Optional[str] = None,
    cache_ttl: Optional[str] = "default",
    fx_buffer_pct: Optional[float] = None,
) -> int:
    """
    Computes a provable worst-case cost bound for a single request in integer micro-USD.
    Covers token rates, cache creation/read billing, context-tier multipliers/rates,
    and per-request minimum_usd floors with Decimal arithmetic and ROUND_CEILING.
    Fails closed if any required dimension is missing, indeterminate, or unverified.
    """
    cand_id = str(getattr(model, "candidate_id", "") or "").strip()
    if cand_id.lower() in _RETIRED_CANDIDATE_IDS:
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' ({cand_id}) is RETIRED from Phase 1 and strictly blocked."
        )
    if cand_id not in _APPROVED_CANDIDATE_IDS:
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' ({cand_id}) is NOT in the Phase 1 approved 10-model roster."
        )

    # 1. Strict Fail-Closed Verification & Key-Scoped Availability Checks
    if not getattr(model, "is_verified", False) or not str(getattr(model, "verified_model_id", "") or "").strip():
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' has NOT been verified against the live provider catalog. "
            "Real paid execution is strictly blocked until catalog verification succeeds."
        )

    # 2. Strict Verified Tariff Provenance Check
    # Keep historical message for user_observed_reference rejections while blocking any non-verified source.
    pricing_source = getattr(model, "pricing_source", "unverified")
    if pricing_source != "floodgate_catalog_verified":
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' uses '{pricing_source}' pricing, which is NOT an independently "
            "established trustworthy provider tariff. Real paid execution strictly requires verified provider catalog tariffs. "
            "User-observed reference prices are rejected for real paid dispatches."
        )

    key_status = str(getattr(model, "key_availability_status", "UNVERIFIED") or "UNVERIFIED").strip().upper()
    if key_status != "VERIFIED":
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' key-scoped availability is '{key_status}'. "
            "Authenticated Gate A key-scoped verification is required before cost reservation or dispatch."
        )

    routing_group = getattr(model, "routing_group", None)
    if routing_group is not None and routing_group != "Standard":
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' specifies routing_group='{routing_group}'. "
            "Phase 1 benchmark execution is restricted to explicit 'Standard' routing."
        )

    missing_dims = tuple(getattr(model, "missing_billing_dimensions", ()) or ())
    if missing_dims:
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' has indeterminate billing dimensions {list(missing_dims)}; "
            "never silently assuming missing pricing fields mean zero."
        )

    if isinstance(max_output_tokens, bool) or not isinstance(max_output_tokens, int) or max_output_tokens <= 0:
        raise IndeterminateCostCeilingError(
            f"Invalid max_output_tokens={max_output_tokens}; must be a positive integer."
        )

    norm_cache_mode = None if cache_mode is None else str(cache_mode).strip().lower()
    if norm_cache_mode not in (None, "none", "cold", "warm"):
        raise IndeterminateCostCeilingError(
            f"Unsupported cache_mode '{cache_mode}'; cannot establish deterministic cost bound."
        )
    norm_cache_ttl = "default" if cache_ttl is None else str(cache_ttl).strip().lower()
    if norm_cache_ttl not in ("default", "5m", "1h"):
        raise IndeterminateCostCeilingError(
            f"Unsupported cache_ttl '{cache_ttl}'; cannot establish deterministic cache billing bound."
        )

    # 3. Resolve Exact Decimal Tariffs (No silent None -> 0.0 assumptions)
    in_rate_dec = _resolve_model_decimal_field(
        model, "input_rate_per_m", model.input_rate_per_m, allow_zero=False, required=True
    )
    out_rate_dec = _resolve_model_decimal_field(
        model, "output_rate_per_m", model.output_rate_per_m, allow_zero=False, required=True
    )
    min_usd_dec = _resolve_model_decimal_field(
        model, "minimum_usd", getattr(model, "minimum_usd", None), allow_zero=True, required=True
    )

    need_cache_read = norm_cache_mode == "warm"
    need_cache_write_default = norm_cache_mode == "cold" and norm_cache_ttl in ("default", "5m")
    need_cache_write_1h = norm_cache_mode == "cold" and norm_cache_ttl == "1h"

    cr_rate_dec = _resolve_model_decimal_field(
        model, "cache_read_rate_per_m", getattr(model, "cache_read_rate_per_m", None),
        allow_zero=True, required=need_cache_read,
    )
    cw_rate_dec = _resolve_model_decimal_field(
        model, "cache_write_rate_per_m", getattr(model, "cache_write_rate_per_m", None),
        allow_zero=True, required=need_cache_write_default,
    )
    cw_1h_rate_dec = _resolve_model_decimal_field(
        model, "cache_write_1h_rate_per_m", getattr(model, "cache_write_1h_rate_per_m", None),
        allow_zero=True, required=need_cache_write_1h,
    )

    # 4. Input Prompt & Output Generation Bounding
    # Formula: max(byte_count, word_count * 4, 1000) + 1000
    prompt_text = (scenario.system_prompt or "") + (scenario.user_prompt or "")
    byte_count = len(prompt_text.encode("utf-8"))
    word_count = len(prompt_text.split())
    estimated_input_tokens = max(byte_count, word_count * 4, 1000) + 1000
    output_tokens_bound = max_output_tokens
    context_tokens_bound = estimated_input_tokens + output_tokens_bound

    def _worst_input_rate(
        base_in: Decimal,
        base_cr: Optional[Decimal],
        base_cw: Optional[Decimal],
        base_cw_1h: Optional[Decimal],
    ) -> Decimal:
        candidates = [base_in]
        if base_cr is not None:
            candidates.append(base_cr)
        if norm_cache_mode == "cold":
            if norm_cache_ttl == "1h":
                if base_cw_1h is None:
                    raise IndeterminateCostCeilingError(
                        f"Candidate '{model.name}' lacks 1h cache creation rate for cache_mode='cold', cache_ttl='1h'."
                    )
                candidates.append(base_cw_1h)
            else:
                if base_cw is None:
                    raise IndeterminateCostCeilingError(
                        f"Candidate '{model.name}' lacks cache creation rate for cache_mode='cold'."
                    )
                candidates.append(base_cw)
        elif norm_cache_mode == "warm":
            # Guard against cache miss triggering cache write on a warm retry when write rate is known
            if norm_cache_ttl == "1h" and base_cw_1h is not None:
                candidates.append(base_cw_1h)
            elif base_cw is not None:
                candidates.append(base_cw)
        return max(candidates)

    # 5. Apply Base Rates + Optional Context-Tier Multipliers / Tiered Rates
    tiers = getattr(model, "context_tiers", ()) or ()
    if not isinstance(tiers, (list, tuple)):
        raise IndeterminateCostCeilingError(
            f"Candidate '{model.name}' has malformed context_tiers specification."
        )

    effective_in_rate = _worst_input_rate(in_rate_dec, cr_rate_dec, cw_rate_dec, cw_1h_rate_dec)
    effective_out_rate = out_rate_dec
    effective_min_usd = min_usd_dec

    if tiers:
        triggered_in_rates: List[Decimal] = []
        triggered_out_rates: List[Decimal] = []
        triggered_min_usds: List[Decimal] = []
        tier_mins: List[int] = []
        covers_context_bound = False

        for idx, tier in enumerate(tiers):
            if not isinstance(tier, dict):
                raise IndeterminateCostCeilingError(
                    f"Candidate '{model.name}' has malformed non-dict context_tier at index {idx}."
                )
            t_min = tier.get("min_tokens", 0)
            t_max = tier.get("max_tokens", None)
            if isinstance(t_min, bool) or not isinstance(t_min, int) or t_min < 0:
                raise IndeterminateCostCeilingError(
                    f"Candidate '{model.name}' has invalid context_tier min_tokens={t_min}."
                )
            if t_max is not None and (isinstance(t_max, bool) or not isinstance(t_max, int) or t_max < t_min):
                raise IndeterminateCostCeilingError(
                    f"Candidate '{model.name}' has invalid context_tier max_tokens={t_max}."
                )
            tier_mins.append(t_min)

            if t_min <= context_tokens_bound and (t_max is None or context_tokens_bound <= t_max):
                covers_context_bound = True

            if t_min <= context_tokens_bound:
                base_mult = Decimal("1")
                if tier.get("multiplier") is not None:
                    base_mult = _parse_guard_decimal(
                        tier["multiplier"], f"context_tiers[{idx}].multiplier", model.name, allow_zero=False
                    )
                in_mult = (
                    _parse_guard_decimal(
                        tier["input_multiplier"], f"context_tiers[{idx}].input_multiplier", model.name, allow_zero=False
                    )
                    if tier.get("input_multiplier") is not None
                    else base_mult
                )
                out_mult = (
                    _parse_guard_decimal(
                        tier["output_multiplier"], f"context_tiers[{idx}].output_multiplier", model.name, allow_zero=False
                    )
                    if tier.get("output_multiplier") is not None
                    else base_mult
                )
                cr_mult = (
                    _parse_guard_decimal(
                        tier["cache_read_multiplier"], f"context_tiers[{idx}].cache_read_multiplier", model.name, allow_zero=False
                    )
                    if tier.get("cache_read_multiplier") is not None
                    else in_mult
                )
                cw_mult = (
                    _parse_guard_decimal(
                        tier["cache_write_multiplier"], f"context_tiers[{idx}].cache_write_multiplier", model.name, allow_zero=False
                    )
                    if tier.get("cache_write_multiplier") is not None
                    else in_mult
                )
                cw_1h_mult = (
                    _parse_guard_decimal(
                        tier["cache_write_1h_multiplier"], f"context_tiers[{idx}].cache_write_1h_multiplier", model.name, allow_zero=False
                    )
                    if tier.get("cache_write_1h_multiplier") is not None
                    else cw_mult
                )

                t_in = (
                    _parse_guard_decimal(
                        tier["input_rate_per_m"], f"context_tiers[{idx}].input_rate_per_m", model.name, allow_zero=False
                    )
                    if tier.get("input_rate_per_m") is not None
                    else in_rate_dec * in_mult
                )
                t_out = (
                    _parse_guard_decimal(
                        tier["output_rate_per_m"], f"context_tiers[{idx}].output_rate_per_m", model.name, allow_zero=False
                    )
                    if tier.get("output_rate_per_m") is not None
                    else out_rate_dec * out_mult
                )

                t_cr = (
                    _parse_guard_decimal(
                        tier["cache_read_rate_per_m"], f"context_tiers[{idx}].cache_read_rate_per_m", model.name, allow_zero=True
                    )
                    if tier.get("cache_read_rate_per_m") is not None
                    else (cr_rate_dec * cr_mult if cr_rate_dec is not None else None)
                )
                t_cw = (
                    _parse_guard_decimal(
                        tier["cache_write_rate_per_m"], f"context_tiers[{idx}].cache_write_rate_per_m", model.name, allow_zero=True
                    )
                    if tier.get("cache_write_rate_per_m") is not None
                    else (cw_rate_dec * cw_mult if cw_rate_dec is not None else None)
                )
                t_cw_1h = (
                    _parse_guard_decimal(
                        tier["cache_write_1h_rate_per_m"], f"context_tiers[{idx}].cache_write_1h_rate_per_m", model.name, allow_zero=True
                    )
                    if tier.get("cache_write_1h_rate_per_m") is not None
                    else (cw_1h_rate_dec * cw_1h_mult if cw_1h_rate_dec is not None else None)
                )
                t_min_usd = (
                    _parse_guard_decimal(
                        tier["minimum_usd"], f"context_tiers[{idx}].minimum_usd", model.name, allow_zero=True
                    )
                    if tier.get("minimum_usd") is not None
                    else min_usd_dec
                )

                triggered_in_rates.append(_worst_input_rate(t_in, t_cr, t_cw, t_cw_1h))
                triggered_out_rates.append(t_out)
                triggered_min_usds.append(t_min_usd)

        lowest_tier_min = min(tier_mins) if tier_mins else 0
        # Requests strictly below lowest surcharge tier threshold use base rates; once inside or above
        # tier thresholds, fail closed if an uncovered gap or unbounded context excess exists.
        if context_tokens_bound >= lowest_tier_min and not covers_context_bound:
            raise IndeterminateCostCeilingError(
                f"Candidate '{model.name}' context_tiers do not cover context_tokens_bound={context_tokens_bound}; "
                "no defensible upper bound available."
            )
        if triggered_in_rates:
            effective_in_rate = max([effective_in_rate] + triggered_in_rates)
            effective_out_rate = max([effective_out_rate] + triggered_out_rates)
            effective_min_usd = max([effective_min_usd] + triggered_min_usds)

    # 6. Total Request Cost Upper Bound with Per-Request minimum_usd & Optional FX Buffer
    in_cost_usd = (Decimal(estimated_input_tokens) / Decimal("1000000")) * effective_in_rate
    out_cost_usd = (Decimal(output_tokens_bound) / Decimal("1000000")) * effective_out_rate
    total_cost_usd = max(in_cost_usd + out_cost_usd, effective_min_usd)

    if fx_buffer_pct is not None:
        buf_dec = _parse_guard_decimal(fx_buffer_pct, "fx_buffer_pct", model.name, allow_zero=True)
        if buf_dec > Decimal("100"):
            raise IndeterminateCostCeilingError(f"Unreasonable fx_buffer_pct={buf_dec} (> 100%).")
        total_cost_usd = total_cost_usd * (Decimal("1") + buf_dec / Decimal("100"))

    # Financial reservation ceiling: Use ROUND_CEILING to guarantee integer micro-USD
    # never underestimates calculated worst-case liability.
    return usd_to_micro_usd_ceiling(total_cost_usd)
