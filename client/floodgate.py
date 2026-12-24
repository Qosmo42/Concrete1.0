"""Live Floodgate Standard Route client adapter.

Interacts with Floodgate's official native endpoints:
- `/chat/completions` (OpenAI-compatible Chat Completions; default)
- `/responses` (OpenAI-compatible Responses API; native for GPT-6 family)
- `/messages` (Anthropic-compatible Messages API; native for Claude family)
- `native` routing mode (automatically routes each approved candidate to its verified native endpoint)

Tracks latency, token usage (including reasoning and cache tokens without double-counting),
and distinguishes between estimated costs and actual billed quota.
"""

from collections.abc import Mapping
import codecs
import contextlib
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
import os
import re
import socket
import threading
import time
import uuid
from datetime import datetime
from typing import Callable, Optional, Dict, Any, Tuple, List
import requests
from requests.adapters import HTTPAdapter
from urllib3.exceptions import ReadTimeoutError as Urllib3ReadTimeoutError
from urllib3.util.retry import Retry
from urllib3.connection import HTTPConnection as _Urllib3HTTPConnection, HTTPSConnection as _Urllib3HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool as _Urllib3HTTPPool, HTTPSConnectionPool as _Urllib3HTTPSPool

from client.base import BaseLLMClient
from models import ModelCandidate, Scenario, RunRecord, UsageMetrics, CostBreakdown
from config import (
    ANTHROPIC_MESSAGES_VERSION,
    BenchmarkConfig,
    DEFAULT_API_PROTOCOL,
    DEFAULT_CHAT_TEMPERATURE,
    VALID_API_PROTOCOLS,
    DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
    DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
    resolve_execution_profile,
    resolve_model_protocol,
    setup_logger,
)
from runner.guard import (
    build_authorization_request_scope,
    usd_to_micro_usd,
    usd_to_micro_usd_ceiling,
    micro_usd_to_usd,
    SafetyBoundaryViolationError
)
from runner.quota_reconciliation import SingleFlightKeyLock

logger = setup_logger("client.floodgate")

PER_REQUEST_QUOTA_SCOPES = {
    "per_request",
    "per-request",
    "request",
    "single_request",
    "request_charge",
    "billed_per_request",
    "this_request",
}
NON_REQUEST_QUOTA_SCOPES = {
    "window",
    "rate_limit_window",
    "rolling_window",
    "account",
    "cumulative",
    "total",
    "balance",
    "remaining",
    "daily",
    "monthly",
    "session",
}
ZERO_CHARGE_BILLING_STATUSES = {
    "not_charged",
    "unbilled",
    "zero_charge",
    "no_charge",
    "none",
    "reverted",
}
BILLED_BILLING_STATUSES = {
    "billed",
    "charged",
    "partial_billed",
    "partial_charge",
    "settled",
}
VALID_STREAM_FINISH_REASONS = frozenset({"stop", "length"})
VALID_MESSAGES_STOP_REASONS = frozenset({"end_turn", "stop_sequence"})
SSE_KNOWN_EMPTY_FIELDS = frozenset({"data", "event", "id", "retry"})
MAX_SSE_EVENT_BYTES = 4 * 1024 * 1024
MAX_SSE_TOTAL_BYTES = 16 * 1024 * 1024
MAX_SSE_EVIDENCE_NON_DATA_LINES = 500
MAX_SSE_EVIDENCE_TRANSCRIPT_HEAD_CHARS = 16384
MAX_SSE_EVIDENCE_TRANSCRIPT_TAIL_CHARS = 8192
MAX_ERROR_BODY_CAPTURE_CHARS = 4096
_SENSITIVE_HEADER_NAMES = frozenset({
    "authorization",
    "proxy-authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "api-key",
    "x-auth-token",
})
_SECRET_TOKEN_RE = re.compile(
    r"(?i)(Bearer\s+[A-Za-z0-9._\-+/=]{8,}|(?:sk|fg|pat)[-_][A-Za-z0-9._\-]{12,})"
)


def redact_sensitive_text(text: Any, api_key: Optional[str] = None) -> str:
    """Redacts API keys, Bearer tokens, and secret-like credentials from text."""
    s = "" if text is None else str(text)
    if api_key and isinstance(api_key, str) and len(api_key) >= 6:
        s = s.replace(api_key, "<REDACTED_API_KEY>")
    s = _SECRET_TOKEN_RE.sub("<REDACTED_CREDENTIAL>", s)
    return s


def _sanitize_error_body(
    raw_text: Any,
    api_key: Optional[str] = None,
    max_chars: int = MAX_ERROR_BODY_CAPTURE_CHARS,
) -> str:
    """Preserves full provider error bodies (up to max_chars) while redacting credentials."""
    cleaned = redact_sensitive_text(raw_text or "", api_key=api_key)
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[:max_chars] + f"... [truncated {len(cleaned) - max_chars} chars]"


def _sanitize_response_headers(resp: Any, api_key: Optional[str] = None) -> Dict[str, str]:
    """Extracts lower-cased response headers with sensitive/cookie headers redacted."""
    raw = _safe_headers_lower(resp)
    out: Dict[str, str] = {}
    for hk, hv in raw.items():
        if hk in _SENSITIVE_HEADER_NAMES:
            out[hk] = "<REDACTED_HEADER>"
        else:
            out[hk] = redact_sensitive_text(hv, api_key=api_key)
    return out


def _extract_http_diagnostics(
    resp: Any,
    endpoint: str,
    api_key: Optional[str] = None,
    include_body: bool = False,
) -> Dict[str, Any]:
    """Extracts structured, credential-redacted HTTP response diagnostics."""
    hdrs = _sanitize_response_headers(resp, api_key=api_key)
    req_id = (
        hdrs.get("x-floodgate-request-id")
        or hdrs.get("x-oneapi-request-id")
        or hdrs.get("x-request-id")
    )
    diag: Dict[str, Any] = {
        "endpoint": endpoint,
        "http_status": getattr(resp, "status_code", None),
        "provider_request_id": req_id,
        "x_floodgate_request_id": hdrs.get("x-floodgate-request-id"),
        "x_oneapi_request_id": hdrs.get("x-oneapi-request-id"),
        "cf_ray": hdrs.get("cf-ray"),
        "retry_after": hdrs.get("retry-after"),
        "content_type": hdrs.get("content-type"),
        "date": hdrs.get("date"),
        "response_headers": hdrs,
        "error_body": None,
        "connection_closed": False,
    }
    if include_body:
        try:
            body_text = getattr(resp, "text", None)
        except Exception:
            body_text = None
        if body_text is not None:
            diag["error_body"] = _sanitize_error_body(
                body_text, api_key=api_key, max_chars=MAX_ERROR_BODY_CAPTURE_CHARS
            )
    return diag


def _parse_non_negative_int(val: Any) -> Tuple[Optional[int], bool]:
    """Parses an optional non-negative integer. Returns (value_or_None, is_valid)."""
    if val is None:
        return None, True
    if isinstance(val, bool) or not isinstance(val, int):
        return None, False
    if val < 0:
        return None, False
    return val, True


def _parse_non_negative_float(val: Any) -> Tuple[Optional[float], bool]:
    """Parses an optional non-negative finite float. Returns (value_or_None, is_valid)."""
    if val is None:
        return None, True
    if isinstance(val, bool):
        return None, False
    try:
        f = float(val)
    except (ValueError, TypeError):
        return None, False
    if not math.isfinite(f) or f < 0.0:
        return None, False
    return f, True


def _parse_optional_bool_flag(val: Any) -> Tuple[Optional[bool], bool]:
    """Parses bool or string 'true'/'false'. Returns (parsed_bool_or_None, is_valid)."""
    if val is None:
        return None, True
    if isinstance(val, bool):
        return val, True
    if isinstance(val, str):
        norm = val.strip().lower()
        if norm in ("true", "1", "yes"):
            return True, True
        if norm in ("false", "0", "no"):
            return False, True
    return None, False


def _safe_headers_lower(resp: Any) -> Dict[str, Any]:
    """Safely extracts lower-cased HTTP headers only from real Mapping objects."""
    raw_headers = getattr(resp, "headers", None)
    if isinstance(raw_headers, Mapping):
        return {str(hk).lower(): hv for hk, hv in raw_headers.items()}
    return {}


def _safe_json_dict(resp: Any) -> Tuple[Optional[Dict[str, Any]], bool]:
    """Attempts resp.json(); returns (dict_or_None, parsed_as_dict)."""
    try:
        data = resp.json()
        if isinstance(data, dict):
            return data, True
    except Exception:
        pass
    return None, False


def _parse_usage_fields(usage_raw: Any) -> Tuple[Dict[str, Optional[int]], bool, Optional[str]]:
    """Parses OpenAI-compatible usage object and verifies consistency across token fields."""
    empty: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
    }
    if usage_raw is None:
        return empty, True, None
    if not isinstance(usage_raw, dict):
        return empty, False, f"Malformed 'usage' field of type '{type(usage_raw).__name__}'"

    comp_details_raw = usage_raw.get("completion_tokens_details")
    if comp_details_raw is not None and not isinstance(comp_details_raw, dict):
        return empty, False, "Malformed 'completion_tokens_details' field"
    comp_details = comp_details_raw if isinstance(comp_details_raw, dict) else {}

    prompt_details_raw = usage_raw.get("prompt_tokens_details")
    if prompt_details_raw is not None and not isinstance(prompt_details_raw, dict):
        return empty, False, "Malformed 'prompt_tokens_details' field"
    prompt_details = prompt_details_raw if isinstance(prompt_details_raw, dict) else {}

    input_tokens, ok_in = _parse_non_negative_int(usage_raw.get("prompt_tokens"))
    output_tokens, ok_out = _parse_non_negative_int(usage_raw.get("completion_tokens"))
    total_tokens, ok_tot = _parse_non_negative_int(usage_raw.get("total_tokens"))
    reasoning_tokens, ok_reas = _parse_non_negative_int(comp_details.get("reasoning_tokens"))
    cache_detail_tokens, ok_cache_det = _parse_non_negative_int(prompt_details.get("cached_tokens"))
    cache_top_tokens, ok_cache_top = _parse_non_negative_int(usage_raw.get("cached_tokens"))
    cache_hit_tokens, ok_cache_hit = _parse_non_negative_int(usage_raw.get("prompt_cache_hit_tokens"))
    cache_create_top, ok_cc_top = _parse_non_negative_int(usage_raw.get("cache_creation_input_tokens"))
    cache_create_det, ok_cc_det = _parse_non_negative_int(prompt_details.get("cache_creation_tokens"))

    if not (
        ok_in and ok_out and ok_tot and ok_reas
        and ok_cache_det and ok_cache_top and ok_cache_hit
        and ok_cc_top and ok_cc_det
    ):
        return empty, False, "Malformed negative or non-integer token counts in usage metadata"

    cache_candidates = [v for v in (cache_detail_tokens, cache_top_tokens, cache_hit_tokens) if v is not None]
    if len(set(cache_candidates)) > 1:
        return empty, False, (
            f"Inconsistent usage metadata: conflicting cached token fields {cache_candidates}"
        )
    cache_read_tokens = cache_candidates[0] if cache_candidates else None

    if (cache_create_top is not None and cache_create_top > 0) or (
        cache_create_det is not None and cache_create_det > 0
    ):
        return empty, False, (
            "Ambiguous usage metadata: positive cache_creation_input_tokens in chat/completions "
            "cannot be unambiguously separated from prompt_tokens"
        )

    if cache_read_tokens is not None and input_tokens is not None and cache_read_tokens > input_tokens:
        return empty, False, (
            f"Inconsistent usage metadata: cached_tokens={cache_read_tokens} > prompt_tokens={input_tokens}"
        )

    if total_tokens is None and input_tokens is not None and output_tokens is not None:
        total_tokens = input_tokens + output_tokens

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "reasoning_tokens": reasoning_tokens,
        "cache_read_tokens": cache_read_tokens,
    }, True, None


def _parse_responses_usage_fields(usage_raw: Any) -> Tuple[Dict[str, Optional[int]], bool, Optional[str]]:
    """
    Parses OpenAI/Floodgate Responses API `usage` objects (`input_tokens`, `output_tokens`,
    `total_tokens`, `output_tokens_details.reasoning_tokens`, `input_tokens_details.cached_tokens`)
    with strict non-negative integer validation and zero synthetic token invention.
    """
    empty: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
    }
    if usage_raw is None:
        return empty, True, None
    if not isinstance(usage_raw, dict):
        return empty, False, f"Malformed 'usage' field of type '{type(usage_raw).__name__}'"

    out_details_raw = usage_raw.get("output_tokens_details")
    if out_details_raw is None and "completion_tokens_details" in usage_raw:
        out_details_raw = usage_raw.get("completion_tokens_details")
    if out_details_raw is not None and not isinstance(out_details_raw, dict):
        return empty, False, "Malformed 'output_tokens_details' field"
    out_details = out_details_raw if isinstance(out_details_raw, dict) else {}

    in_details_raw = usage_raw.get("input_tokens_details")
    if in_details_raw is None and "prompt_tokens_details" in usage_raw:
        in_details_raw = usage_raw.get("prompt_tokens_details")
    if in_details_raw is not None and not isinstance(in_details_raw, dict):
        return empty, False, "Malformed 'input_tokens_details' field"
    in_details = in_details_raw if isinstance(in_details_raw, dict) else {}

    raw_in = usage_raw.get("input_tokens") if "input_tokens" in usage_raw else usage_raw.get("prompt_tokens")
    raw_out = usage_raw.get("output_tokens") if "output_tokens" in usage_raw else usage_raw.get("completion_tokens")

    input_tokens, ok_in = _parse_non_negative_int(raw_in)
    output_tokens, ok_out = _parse_non_negative_int(raw_out)
    total_tokens, ok_tot = _parse_non_negative_int(usage_raw.get("total_tokens"))
    reasoning_tokens, ok_reas = _parse_non_negative_int(out_details.get("reasoning_tokens"))
    cache_read_tokens, ok_cache = _parse_non_negative_int(in_details.get("cached_tokens"))
    cache_create_top, ok_cc_top = _parse_non_negative_int(usage_raw.get("cache_creation_input_tokens"))
    cache_create_det, ok_cc_det = _parse_non_negative_int(in_details.get("cache_creation_tokens"))

    if not (ok_in and ok_out and ok_tot and ok_reas and ok_cache and ok_cc_top and ok_cc_det):
        return empty, False, "Malformed negative or non-integer token counts in Responses usage metadata"

    if (cache_create_top is not None and cache_create_top > 0) or (
        cache_create_det is not None and cache_create_det > 0
    ):
        return empty, False, (
            "Ambiguous Responses usage metadata: positive cache_creation_input_tokens "
            "cannot be unambiguously separated from input_tokens"
        )

    if cache_read_tokens is not None and input_tokens is not None and cache_read_tokens > input_tokens:
        return empty, False, (
            f"Inconsistent Responses usage metadata: cached_tokens={cache_read_tokens} > input_tokens={input_tokens}"
        )

    if total_tokens is None and input_tokens is not None and output_tokens is not None:
        total_tokens = input_tokens + output_tokens

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "reasoning_tokens": reasoning_tokens,
        "cache_read_tokens": cache_read_tokens,
    }, True, None


def _extract_responses_output_text(
    response_obj: Dict[str, Any],
) -> Tuple[Optional[str], bool, Optional[str]]:
    """
    Extracts finalized assistant text from a Responses API `response` object strictly from
    `output` items of `type == "message"` (role assistant/omitted) containing `output_text`
    content parts, ignoring non-message items such as `reasoning`.

    Returns `(text_or_None, is_valid, error_message_or_None)`.
    When `output` is omitted (`None`), returns `(None, True, None)`.
    """
    output = response_obj.get("output")
    if output is None:
        return None, True, None
    if not isinstance(output, list):
        return None, False, "Malformed non-list 'output' in Responses payload"

    parts: List[str] = []
    saw_refusal = False
    for item in output:
        if not isinstance(item, dict):
            return None, False, "Malformed non-object item in Responses 'output'"
        if item.get("type") != "message":
            continue
        role = item.get("role")
        if role is not None and role != "assistant":
            continue
        content = item.get("content")
        if content is None:
            continue
        if not isinstance(content, list):
            return None, False, "Malformed non-list 'content' in Responses message output item"
        for c_part in content:
            if not isinstance(c_part, dict):
                return None, False, "Malformed non-object content part in Responses message item"
            p_type = c_part.get("type")
            if p_type == "output_text":
                txt = c_part.get("text")
                if txt is None:
                    continue
                if not isinstance(txt, str):
                    return None, False, "Malformed non-string 'text' in Responses output_text part"
                parts.append(txt)
            elif p_type == "refusal":
                saw_refusal = True

    if parts:
        return "".join(parts), True, None
    if saw_refusal:
        return None, False, "Responses message output contained refusal without output_text"
    return "", True, None


def _build_responses_payload(
    model_id_to_call: str,
    scenario: Scenario,
    use_streaming: bool,
    responses_store: Optional[bool],
    responses_temperature: Optional[float],
    max_output_tokens: int = 4096,
) -> Dict[str, Any]:
    """
    Constructs a strict Floodgate `/v1/responses` JSON request body preserving exact
    frozen scenario prompts without Chat Completions-only fields (`stream_options`,
    `max_tokens`, `messages`).
    """
    payload: Dict[str, Any] = {
        "model": model_id_to_call,
        "input": [
            {"role": "system", "content": scenario.system_prompt},
            {"role": "user", "content": scenario.user_prompt},
        ],
        "max_output_tokens": int(max_output_tokens),
    }
    if use_streaming:
        payload["stream"] = True
    if responses_store is not None:
        payload["store"] = bool(responses_store)
    if responses_temperature is not None:
        payload["temperature"] = float(responses_temperature)
    return payload


def _merge_messages_usage_raw(
    raw_state: Dict[str, Optional[int]],
    usage_raw: Any,
) -> Tuple[Dict[str, Optional[int]], Dict[str, Optional[int]], bool, Optional[str]]:
    """
    Merges an Anthropic/Floodgate `/v1/messages` `usage` payload into cumulative raw
    token counters (`raw_input_tokens`, `cache_read_tokens`, `cache_write_tokens`,
    `output_tokens`) without double-counting cached input or thinking tokens.

    Anthropic Messages semantics:
    - `input_tokens` represents uncached input tokens only.
    - `cache_read_input_tokens` and `cache_creation_input_tokens` are separate prompt
      components; normalized `input_tokens = uncached + cache_read + cache_write`.
    - `output_tokens` already includes any internal thinking tokens; `reasoning_tokens`
      is preserved as `None` (never invented or double-counted).
    """
    state = {
        "raw_input_tokens": raw_state.get("raw_input_tokens"),
        "cache_read_tokens": raw_state.get("cache_read_tokens"),
        "cache_write_tokens": raw_state.get("cache_write_tokens"),
        "output_tokens": raw_state.get("output_tokens"),
    }
    empty: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
        "cache_write_tokens": None,
    }
    if usage_raw is None:
        norm_in = (
            state["raw_input_tokens"] + (state["cache_read_tokens"] or 0) + (state["cache_write_tokens"] or 0)
            if state["raw_input_tokens"] is not None
            else None
        )
        out_t = state["output_tokens"]
        tot_t = (norm_in + out_t) if (norm_in is not None and out_t is not None) else None
        return {
            "input_tokens": norm_in,
            "output_tokens": out_t,
            "total_tokens": tot_t,
            "reasoning_tokens": None,
            "cache_read_tokens": state["cache_read_tokens"],
            "cache_write_tokens": state["cache_write_tokens"],
        }, state, True, None

    if not isinstance(usage_raw, dict):
        return empty, state, False, f"Malformed Messages 'usage' field of type '{type(usage_raw).__name__}'"

    in_val, ok_in = _parse_non_negative_int(usage_raw.get("input_tokens"))
    out_val, ok_out = _parse_non_negative_int(usage_raw.get("output_tokens"))
    cr_val, ok_cr = _parse_non_negative_int(usage_raw.get("cache_read_input_tokens"))
    cw_val, ok_cw = _parse_non_negative_int(usage_raw.get("cache_creation_input_tokens"))

    if not (ok_in and ok_out and ok_cr and ok_cw):
        return empty, state, False, "Malformed negative or non-integer token counts in Messages usage metadata"

    if "input_tokens" in usage_raw and usage_raw["input_tokens"] is not None:
        state["raw_input_tokens"] = in_val
    if "cache_read_input_tokens" in usage_raw and usage_raw["cache_read_input_tokens"] is not None:
        state["cache_read_tokens"] = cr_val
    if "cache_creation_input_tokens" in usage_raw and usage_raw["cache_creation_input_tokens"] is not None:
        state["cache_write_tokens"] = cw_val
    if "output_tokens" in usage_raw and usage_raw["output_tokens"] is not None:
        state["output_tokens"] = out_val

    norm_in = (
        state["raw_input_tokens"] + (state["cache_read_tokens"] or 0) + (state["cache_write_tokens"] or 0)
        if state["raw_input_tokens"] is not None
        else None
    )
    out_t = state["output_tokens"]
    tot_t = (norm_in + out_t) if (norm_in is not None and out_t is not None) else None

    return {
        "input_tokens": norm_in,
        "output_tokens": out_t,
        "total_tokens": tot_t,
        "reasoning_tokens": None,
        "cache_read_tokens": state["cache_read_tokens"],
        "cache_write_tokens": state["cache_write_tokens"],
    }, state, True, None


def _parse_messages_usage_fields(
    usage_raw: Any,
) -> Tuple[Dict[str, Optional[int]], bool, Optional[str]]:
    """Parses a single Anthropic/Floodgate `/v1/messages` `usage` object."""
    norm, _, ok, err = _merge_messages_usage_raw({}, usage_raw)
    return norm, ok, err


def _extract_messages_output_text(
    resp_data: Dict[str, Any],
) -> Tuple[Optional[str], bool, Optional[str]]:
    """
    Extracts finalized assistant text from a `/v1/messages` JSON response strictly
    from `content` blocks of `type == "text"`, ignoring `thinking` and
    `redacted_thinking` blocks so internal reasoning never leaks into benchmark output.
    """
    content = resp_data.get("content")
    if not isinstance(content, list):
        return None, False, "Malformed or missing non-list 'content' in Messages payload"

    parts: List[str] = []
    for block in content:
        if not isinstance(block, dict):
            return None, False, "Malformed non-object block in Messages 'content'"
        b_type = block.get("type")
        if b_type == "text":
            txt = block.get("text")
            if not isinstance(txt, str):
                return None, False, "Malformed non-string 'text' in Messages text block"
            parts.append(txt)
        elif b_type in ("thinking", "redacted_thinking"):
            continue
    return "".join(parts), True, None


def _build_messages_payload(
    model_id_to_call: str,
    scenario: Scenario,
    use_streaming: bool,
    max_output_tokens: int = 4096,
) -> Dict[str, Any]:
    """
    Constructs a strict Floodgate `/v1/messages` (Anthropic-compatible) JSON request body.
    Preserves exact frozen scenario prompts (`system` + user message) and required
    `max_tokens`, without inventing unsupported parameters (`thinking`, `temperature`,
    `stream_options`, or `store`).
    """
    payload: Dict[str, Any] = {
        "model": model_id_to_call,
        "max_tokens": int(max_output_tokens),
        "messages": [
            {"role": "user", "content": scenario.user_prompt},
        ],
    }
    if scenario.system_prompt:
        payload["system"] = scenario.system_prompt
    if use_streaming:
        payload["stream"] = True
    return payload


def _parse_verified_decimal_rate(
    model: ModelCandidate,
    field_name: str,
    float_val: Any,
    allow_zero: bool = False,
) -> Optional[Decimal]:
    """Resolves a verified pricing rate or per-request floor as exact Decimal; returns None if missing/invalid."""
    exact_map = getattr(model, "exact_rate_decimals", None)
    raw = (
        exact_map.get(field_name)
        if isinstance(exact_map, dict) and exact_map.get(field_name) is not None
        else float_val
    )
    if raw is None or isinstance(raw, bool):
        return None
    try:
        dec = Decimal(str(raw).strip())
    except (InvalidOperation, ValueError):
        return None
    if not dec.is_finite():
        return None
    if allow_zero:
        if dec < Decimal("0"):
            return None
    else:
        if dec <= Decimal("0"):
            return None
    return dec


def _compute_token_estimated_cost_decimal(
    model: ModelCandidate,
    input_tokens: Optional[int],
    output_tokens: Optional[int],
    cache_read_tokens: Optional[int],
    cache_write_tokens: Optional[int] = None,
) -> Optional[Decimal]:
    """
    Computes exact Decimal estimated request cost in USD when verified tariffs,
    per-request minimum_usd, and token counts are known.

    Fail-closed invariants:
    - Rejects unverified models or non-catalog pricing sources (never treats missing as $0).
    - Requires verified non-negative `minimum_usd` and applies `max(token_cost, minimum_usd)`.
    - Requires verified `cache_read_rate_per_m` whenever `cache_read_tokens > 0`.
    - Requires verified `cache_write_rate_per_m` whenever `cache_write_tokens > 0`.
    - Ensures `cache_read_tokens + cache_write_tokens <= input_tokens` (no double-counting).
    """
    if not getattr(model, "is_verified", False):
        return None
    if getattr(model, "pricing_source", "") != "floodgate_catalog_verified":
        return None
    if tuple(getattr(model, "missing_billing_dimensions", ()) or ()):
        return None

    if input_tokens is None or output_tokens is None:
        return None
    if isinstance(input_tokens, bool) or not isinstance(input_tokens, int):
        return None
    if isinstance(output_tokens, bool) or not isinstance(output_tokens, int):
        return None
    if input_tokens < 0 or output_tokens < 0:
        return None
    if cache_read_tokens is not None:
        if isinstance(cache_read_tokens, bool) or not isinstance(cache_read_tokens, int) or cache_read_tokens < 0:
            return None
    if cache_write_tokens is not None:
        if isinstance(cache_write_tokens, bool) or not isinstance(cache_write_tokens, int) or cache_write_tokens < 0:
            return None

    cache_read = cache_read_tokens or 0
    cache_write = cache_write_tokens or 0
    if cache_read + cache_write > input_tokens:
        return None

    in_rate = _parse_verified_decimal_rate(model, "input_rate_per_m", model.input_rate_per_m, allow_zero=False)
    out_rate = _parse_verified_decimal_rate(model, "output_rate_per_m", model.output_rate_per_m, allow_zero=False)
    min_usd = _parse_verified_decimal_rate(
        model, "minimum_usd", getattr(model, "minimum_usd", None), allow_zero=True
    )
    if in_rate is None or out_rate is None or min_usd is None:
        return None

    uncached_in = input_tokens - cache_read - cache_write
    if cache_read > 0:
        cache_rate = _parse_verified_decimal_rate(
            model, "cache_read_rate_per_m", getattr(model, "cache_read_rate_per_m", None), allow_zero=True
        )
        if cache_rate is None:
            return None
    else:
        cache_rate = Decimal("0")

    if cache_write > 0:
        cache_write_rate = _parse_verified_decimal_rate(
            model, "cache_write_rate_per_m", getattr(model, "cache_write_rate_per_m", None), allow_zero=True
        )
        if cache_write_rate is None:
            return None
    else:
        cache_write_rate = Decimal("0")

    one_million = Decimal("1000000")
    in_cost = (Decimal(uncached_in) / one_million) * in_rate
    cache_cost = (Decimal(cache_read) / one_million) * cache_rate
    cache_write_cost = (Decimal(cache_write) / one_million) * cache_write_rate
    out_cost = (Decimal(output_tokens) / one_million) * out_rate
    token_cost = in_cost + cache_cost + cache_write_cost + out_cost
    return max(token_cost, min_usd)


def _compute_token_estimated_cost_usd(
    model: ModelCandidate,
    input_tokens: Optional[int],
    output_tokens: Optional[int],
    cache_read_tokens: Optional[int],
    cache_write_tokens: Optional[int] = None,
) -> Optional[float]:
    """Computes list-price token estimate in USD respecting verified per-request minimum_usd."""
    est_dec = _compute_token_estimated_cost_decimal(
        model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens
    )
    return float(est_dec) if est_dec is not None else None


def _extract_quota_and_cost_evidence(
    resp: Any,
    parsed_json: Optional[Dict[str, Any]],
    quota_units_per_usd: float,
    inspect_raw_text: bool = True,
) -> Dict[str, Any]:
    """
    Inspects response headers and JSON body for billing/quota/generation evidence.

    Critically: NEVER assumes bare `x-quota-used` or bare `quota` represents a per-request
    charge without explicit per-request semantic evidence (header/JSON scope or explicit
    per-request field names).
    """
    headers_lower = _safe_headers_lower(resp)
    body = parsed_json if isinstance(parsed_json, dict) else {}
    billing_sub = body.get("billing") if isinstance(body.get("billing"), dict) else {}
    error_sub = body.get("error") if isinstance(body.get("error"), dict) else {}
    usage_sub = body.get("usage") if isinstance(body.get("usage"), dict) else {}
    quota_sub = body.get("quota") if isinstance(body.get("quota"), dict) else {}

    out: Dict[str, Any] = {
        "malformed": False,
        "malformed_reason": None,
        "per_request_cost_usd": None,
        "per_request_quota_units": None,
        "ambiguous_quota_units": None,
        "has_ambiguous_quota": False,
        "has_window_quota_only": False,
        "explicit_zero_charge_flag": None,
        "generation_started": None,
    }

    # 1. Inspect generation_started / partial_generation flags
    gen_vals = []
    for k in ("generation_started", "partial_generation"):
        for src in (body, billing_sub, error_sub):
            if k in src and src[k] is not None:
                parsed_b, ok_b = _parse_optional_bool_flag(src[k])
                if not ok_b:
                    out["malformed"] = True
                    out["malformed_reason"] = f"Malformed boolean flag '{k}'"
                    return out
                gen_vals.append(parsed_b)
    if "x-generation-started" in headers_lower and headers_lower["x-generation-started"] is not None:
        parsed_b, ok_b = _parse_optional_bool_flag(headers_lower["x-generation-started"])
        if not ok_b:
            out["malformed"] = True
            out["malformed_reason"] = "Malformed x-generation-started header"
            return out
        gen_vals.append(parsed_b)
    if gen_vals:
        if len(set(gen_vals)) > 1:
            out["malformed"] = True
            out["malformed_reason"] = "Contradictory generation_started flags"
            return out
        out["generation_started"] = gen_vals[0]

    # 2. Inspect charged / billable / billing_status flags
    zero_claims = []
    for src in (body, billing_sub, error_sub):
        for flag_k in ("charged", "billable"):
            if flag_k in src and src[flag_k] is not None:
                parsed_b, ok_b = _parse_optional_bool_flag(src[flag_k])
                if not ok_b:
                    out["malformed"] = True
                    out["malformed_reason"] = f"Malformed '{flag_k}' boolean"
                    return out
                zero_claims.append(not parsed_b)
        if "billing_status" in src and src["billing_status"] is not None:
            st = str(src["billing_status"]).strip().lower()
            if st in ZERO_CHARGE_BILLING_STATUSES:
                zero_claims.append(True)
            elif st in BILLED_BILLING_STATUSES:
                zero_claims.append(False)
            elif st:
                out["malformed"] = True
                out["malformed_reason"] = f"Unknown billing_status '{st}'"
                return out
    if "x-billing-status" in headers_lower and headers_lower["x-billing-status"] is not None:
        st = str(headers_lower["x-billing-status"]).strip().lower()
        if st in ZERO_CHARGE_BILLING_STATUSES:
            zero_claims.append(True)
        elif st in BILLED_BILLING_STATUSES:
            zero_claims.append(False)
        elif st:
            out["malformed"] = True
            out["malformed_reason"] = f"Unknown x-billing-status '{st}'"
            return out
    if zero_claims:
        if len(set(zero_claims)) > 1:
            out["malformed"] = True
            out["malformed_reason"] = "Contradictory charged/billing_status indicators"
            return out
        out["explicit_zero_charge_flag"] = zero_claims[0]

    # 3. Determine explicit quota scope semantics (per_request vs non_request vs unknown)
    seen_scopes = set()
    for hk in ("x-quota-scope", "x-billing-scope", "x-quota-semantics", "x-usage-scope"):
        if hk in headers_lower and headers_lower[hk] is not None:
            seen_scopes.add(str(headers_lower[hk]).strip().lower())
    for src in (body, billing_sub, error_sub):
        for sk in ("quota_scope", "billing_scope", "quota_semantics", "usage_scope"):
            if sk in src and src[sk] is not None:
                seen_scopes.add(str(src[sk]).strip().lower())
    if quota_sub:
        if "scope" in quota_sub and quota_sub["scope"] is not None:
            seen_scopes.add(str(quota_sub["scope"]).strip().lower())
        if "semantics" in quota_sub and quota_sub["semantics"] is not None:
            seen_scopes.add(str(quota_sub["semantics"]).strip().lower())
        if "per_request" in quota_sub and quota_sub["per_request"] is not None:
            pr_b, ok_pr = _parse_optional_bool_flag(quota_sub["per_request"])
            if not ok_pr:
                out["malformed"] = True
                out["malformed_reason"] = "Malformed quota.per_request flag"
                return out
            seen_scopes.add("per_request" if pr_b else "window")

    scope_kind: Optional[str] = None
    if seen_scopes:
        resolved_kinds = set()
        for s_val in seen_scopes:
            if s_val in PER_REQUEST_QUOTA_SCOPES:
                resolved_kinds.add("per_request")
            elif s_val in NON_REQUEST_QUOTA_SCOPES:
                resolved_kinds.add("non_request")
            else:
                resolved_kinds.add("unknown")
        if len(resolved_kinds) > 1 or "unknown" in resolved_kinds:
            out["malformed"] = True
            out["malformed_reason"] = f"Conflicting or unrecognized quota scope semantics: {sorted(seen_scopes)}"
            return out
        scope_kind = next(iter(resolved_kinds))

    # 4. Extract explicit unambiguous per-request USD cost fields
    explicit_usd_vals = []
    for hk in ("x-request-cost-usd", "x-billed-cost-usd"):
        if hk in headers_lower and headers_lower[hk] is not None:
            v, ok = _parse_non_negative_float(headers_lower[hk])
            if not ok:
                out["malformed"] = True
                out["malformed_reason"] = f"Malformed {hk} header"
                return out
            if v is not None:
                explicit_usd_vals.append(v)
    for src in (body, billing_sub, error_sub):
        for ck in ("request_cost_usd", "billed_cost_usd", "actual_billed_cost_usd"):
            if ck in src and src[ck] is not None:
                v, ok = _parse_non_negative_float(src[ck])
                if not ok:
                    out["malformed"] = True
                    out["malformed_reason"] = f"Malformed '{ck}' field"
                    return out
                if v is not None:
                    explicit_usd_vals.append(v)
    for ck in ("cost_usd", "request_cost_usd"):
        if ck in usage_sub and usage_sub[ck] is not None:
            v, ok = _parse_non_negative_float(usage_sub[ck])
            if not ok:
                out["malformed"] = True
                out["malformed_reason"] = f"Malformed usage.'{ck}' field"
                return out
            if v is not None:
                explicit_usd_vals.append(v)

    explicit_usd: Optional[float] = None
    if explicit_usd_vals:
        if max(explicit_usd_vals) - min(explicit_usd_vals) > 1e-6:
            out["malformed"] = True
            out["malformed_reason"] = "Conflicting per-request USD cost values reported"
            return out
        explicit_usd = explicit_usd_vals[0]

    # 5. Extract explicit unambiguous per-request quota fields
    explicit_req_quotas = []
    if "x-request-quota-used" in headers_lower and headers_lower["x-request-quota-used"] is not None:
        v, ok = _parse_non_negative_float(headers_lower["x-request-quota-used"])
        if not ok:
            out["malformed"] = True
            out["malformed_reason"] = "Malformed x-request-quota-used header"
            return out
        if v is not None:
            explicit_req_quotas.append(v)
    for src in (body, billing_sub, error_sub):
        for qk in ("request_quota_used", "per_request_quota_used"):
            if qk in src and src[qk] is not None:
                v, ok = _parse_non_negative_float(src[qk])
                if not ok:
                    out["malformed"] = True
                    out["malformed_reason"] = f"Malformed '{qk}' field"
                    return out
                if v is not None:
                    explicit_req_quotas.append(v)

    # 6. Extract bare quota fields (JSON 'quota' or header 'x-quota-used')
    bare_body_quota: Optional[float] = None
    bare_body_present = False
    if "quota" in body and body["quota"] is not None:
        bare_body_present = True
        if quota_sub:
            raw_q_val = None
            for sub_k in ("used", "amount", "units", "value"):
                if sub_k in quota_sub and quota_sub[sub_k] is not None:
                    raw_q_val = quota_sub[sub_k]
                    break
            bare_body_quota, ok_q = _parse_non_negative_float(raw_q_val)
        else:
            bare_body_quota, ok_q = _parse_non_negative_float(body["quota"])
        if not ok_q or bare_body_quota is None:
            out["malformed"] = True
            out["malformed_reason"] = f"Malformed 'quota' field: {body['quota']!r}"
            return out

    bare_hdr_quota: Optional[float] = None
    bare_hdr_present = False
    if "x-quota-used" in headers_lower and headers_lower["x-quota-used"] is not None:
        bare_hdr_present = True
        bare_hdr_quota, ok_hq = _parse_non_negative_float(headers_lower["x-quota-used"])
        if not ok_hq or bare_hdr_quota is None:
            out["malformed"] = True
            out["malformed_reason"] = f"Malformed 'x-quota-used' header: {headers_lower['x-quota-used']!r}"
            return out

    if inspect_raw_text and not parsed_json and not bare_hdr_present:
        raw_text = getattr(resp, "text", None)
        if isinstance(raw_text, str) and "quota" in raw_text.lower():
            out["has_ambiguous_quota"] = True

    if bare_body_present or bare_hdr_present:
        chosen_bare = bare_body_quota if bare_body_present else bare_hdr_quota
        if scope_kind == "per_request":
            if (
                bare_body_present
                and bare_hdr_present
                and abs(float(bare_body_quota) - float(bare_hdr_quota)) > 1e-6
            ):
                out["malformed"] = True
                out["malformed_reason"] = "Conflicting per-request body 'quota' and 'x-quota-used' values"
                return out
            if chosen_bare is not None:
                explicit_req_quotas.append(chosen_bare)
        elif scope_kind == "non_request":
            out["has_window_quota_only"] = True
        else:
            out["has_ambiguous_quota"] = True
            if chosen_bare is not None and chosen_bare > 0.0:
                out["ambiguous_quota_units"] = chosen_bare

    if explicit_req_quotas:
        if max(explicit_req_quotas) - min(explicit_req_quotas) > 1e-6:
            out["malformed"] = True
            out["malformed_reason"] = "Conflicting authoritative per-request quota values"
            return out
        out["per_request_quota_units"] = explicit_req_quotas[0]

    # Reconcile explicit_usd vs per_request_quota_units
    if out["per_request_quota_units"] is not None:
        quota_usd = out["per_request_quota_units"] / quota_units_per_usd
        if explicit_usd is not None and abs(explicit_usd - quota_usd) > 1e-5:
            out["malformed"] = True
            out["malformed_reason"] = (
                f"Conflicting per-request USD ({explicit_usd}) and quota USD ({quota_usd})"
            )
            return out
        out["per_request_cost_usd"] = explicit_usd if explicit_usd is not None else quota_usd
    elif explicit_usd is not None:
        out["per_request_cost_usd"] = explicit_usd

    return out


def _classify_failed_response_billing(
    resp: Any,
    model: ModelCandidate,
    quota_units_per_usd: float,
    status_override: Optional[int] = None,
    api_protocol: str = DEFAULT_API_PROTOCOL,
) -> Dict[str, Any]:
    """
    Classifies any failed or truncated provider response into one of three G3 billing outcomes:
      - ZERO_BILLED (Case A): failed before billable generation with authoritative zero-usage evidence
      - PARTIAL_BILLED (Case B): generation started then failed with authoritative per-request charge
      - UNRESOLVED_LIABILITY (Case C): missing, ambiguous, bare-quota, or contradictory evidence
    """
    status_code = status_override if status_override is not None else getattr(resp, "status_code", None)
    parsed_json, has_json_dict = _safe_json_dict(resp)
    q_info = _extract_quota_and_cost_evidence(resp, parsed_json if has_json_dict else None, quota_units_per_usd)

    raw_usage = None
    if parsed_json is not None:
        raw_usage = parsed_json.get("usage") if parsed_json.get("usage") is not None else parsed_json.get("partial_usage")
        if raw_usage is None and api_protocol == "responses" and isinstance(parsed_json.get("response"), dict):
            nested_resp = parsed_json["response"]
            raw_usage = nested_resp.get("usage") if nested_resp.get("usage") is not None else nested_resp.get("partial_usage")
        if raw_usage is None and api_protocol == "messages" and isinstance(parsed_json.get("message"), dict):
            nested_msg = parsed_json["message"]
            raw_usage = nested_msg.get("usage") if nested_msg.get("usage") is not None else nested_msg.get("partial_usage")
    if api_protocol == "responses":
        usage_vals, usage_ok, _ = _parse_responses_usage_fields(raw_usage)
    elif api_protocol == "messages":
        usage_vals, usage_ok, _ = _parse_messages_usage_fields(raw_usage)
    else:
        usage_vals, usage_ok, _ = _parse_usage_fields(raw_usage)

    in_tok = usage_vals["input_tokens"]
    out_tok = usage_vals["output_tokens"]
    cache_tok = usage_vals["cache_read_tokens"]
    cache_write_tok = usage_vals.get("cache_write_tokens")
    has_positive_tokens = (in_tok is not None and in_tok > 0) or (out_tok is not None and out_tok > 0)
    token_est_usd = _compute_token_estimated_cost_usd(model, in_tok, out_tok, cache_tok, cache_write_tok)

    per_req_cost = q_info["per_request_cost_usd"]
    per_req_quota = q_info["per_request_quota_units"]
    amb_quota = q_info["ambiguous_quota_units"]

    has_explicit_zero_evidence = (
        (in_tok == 0 and out_tok == 0)
        or (per_req_cost == 0.0)
        or (q_info["generation_started"] is False)
        or (q_info["explicit_zero_charge_flag"] is True)
    )

    contradictory = (
        q_info["malformed"]
        or not usage_ok
        or q_info["has_ambiguous_quota"]
        or (
            has_explicit_zero_evidence
            and (
                has_positive_tokens
                or (per_req_cost is not None and per_req_cost > 0.0)
                or q_info["explicit_zero_charge_flag"] is False
                or q_info["generation_started"] is True
            )
        )
        or (
            (q_info["generation_started"] is True or q_info["explicit_zero_charge_flag"] is False)
            and (per_req_cost is None or per_req_cost <= 0.0)
        )
    )

    if contradictory:
        return {
            "outcome": "UNRESOLVED_LIABILITY",
            "confirmed_cost_usd": None,
            "is_actual_billed": False,
            "billed_quota_units": amb_quota,
            "estimated_cost_usd": token_est_usd,
            "usage": usage_vals,
        }

    # Case B: authoritative positive per-request charge after generation started / error
    if per_req_cost is not None and per_req_cost > 0.0:
        return {
            "outcome": "PARTIAL_BILLED",
            "confirmed_cost_usd": per_req_cost,
            "is_actual_billed": True,
            "billed_quota_units": per_req_quota,
            "estimated_cost_usd": token_est_usd,
            "usage": usage_vals,
        }

    # Case A: definitive pre-execution client error (400/401/403/404) without charges,
    # OR 429/5xx/truncated response carrying authoritative zero-usage evidence.
    if (
        (status_code in (400, 401, 403, 404) and not has_positive_tokens)
        or (has_explicit_zero_evidence and not has_positive_tokens)
    ):
        return {
            "outcome": "ZERO_BILLED",
            "confirmed_cost_usd": 0.0,
            "is_actual_billed": True,
            "billed_quota_units": 0.0 if per_req_quota == 0.0 else None,
            "estimated_cost_usd": 0.0,
            "usage": usage_vals,
        }

    # Case C: missing usage/billing evidence -> preserve UNRESOLVED_LIABILITY
    return {
        "outcome": "UNRESOLVED_LIABILITY",
        "confirmed_cost_usd": None,
        "is_actual_billed": False,
        "billed_quota_units": amb_quota,
        "estimated_cost_usd": token_est_usd,
        "usage": usage_vals,
    }


def _classify_stream_error_billing(
    resp: Any,
    error_payload: Optional[Dict[str, Any]],
    model: ModelCandidate,
    quota_units_per_usd: float,
    generation_started_in_stream: bool,
    latest_usage_vals: Optional[Dict[str, Optional[int]]] = None,
    api_protocol: str = DEFAULT_API_PROTOCOL,
) -> Dict[str, Any]:
    """
    Fail-closed G3 billing classification for mid-stream SSE errors or malformed streams.

    Invariant: Once any stream generation delta or partial output has been observed,
    a stream failure can NEVER be downgraded to ZERO_BILLED (RELEASED); it must settle
    as PARTIAL_BILLED (only with authoritative per-request positive charge) or
    UNRESOLVED_LIABILITY.
    """
    q_info = _extract_quota_and_cost_evidence(
        resp, error_payload, quota_units_per_usd, inspect_raw_text=False
    )
    raw_usage = None
    if isinstance(error_payload, dict):
        raw_usage = (
            error_payload.get("usage")
            if error_payload.get("usage") is not None
            else error_payload.get("partial_usage")
        )
        if raw_usage is None and api_protocol == "responses" and isinstance(error_payload.get("response"), dict):
            nested_resp = error_payload["response"]
            raw_usage = (
                nested_resp.get("usage")
                if nested_resp.get("usage") is not None
                else nested_resp.get("partial_usage")
            )
        if raw_usage is None and api_protocol == "messages" and isinstance(error_payload.get("message"), dict):
            nested_msg = error_payload["message"]
            raw_usage = (
                nested_msg.get("usage")
                if nested_msg.get("usage") is not None
                else nested_msg.get("partial_usage")
            )
    if api_protocol == "responses":
        usage_vals, usage_ok, _ = _parse_responses_usage_fields(raw_usage)
    elif api_protocol == "messages":
        usage_vals, usage_ok, _ = _parse_messages_usage_fields(raw_usage)
    else:
        usage_vals, usage_ok, _ = _parse_usage_fields(raw_usage)
    if (
        raw_usage is None
        and latest_usage_vals is not None
        and any(v is not None for v in latest_usage_vals.values())
    ):
        usage_vals = dict(latest_usage_vals)

    in_tok = usage_vals.get("input_tokens")
    out_tok = usage_vals.get("output_tokens")
    cache_tok = usage_vals.get("cache_read_tokens")
    cache_write_tok = usage_vals.get("cache_write_tokens")
    has_positive_tokens = (in_tok is not None and in_tok > 0) or (out_tok is not None and out_tok > 0)
    token_est_usd = _compute_token_estimated_cost_usd(model, in_tok, out_tok, cache_tok, cache_write_tok)

    per_req_cost = q_info["per_request_cost_usd"]
    per_req_quota = q_info["per_request_quota_units"]
    amb_quota = q_info["ambiguous_quota_units"]

    has_explicit_zero_evidence = (
        (in_tok == 0 and out_tok == 0)
        or (per_req_cost == 0.0)
        or (q_info["generation_started"] is False)
        or (q_info["explicit_zero_charge_flag"] is True)
    )

    contradictory = (
        q_info["malformed"]
        or not usage_ok
        or q_info["has_ambiguous_quota"]
        or (
            has_explicit_zero_evidence
            and (
                generation_started_in_stream
                or has_positive_tokens
                or (per_req_cost is not None and per_req_cost > 0.0)
                or q_info["explicit_zero_charge_flag"] is False
                or q_info["generation_started"] is True
            )
        )
        or (
            (q_info["generation_started"] is True or q_info["explicit_zero_charge_flag"] is False)
            and (per_req_cost is None or per_req_cost <= 0.0)
        )
    )

    if contradictory:
        return {
            "outcome": "UNRESOLVED_LIABILITY",
            "confirmed_cost_usd": None,
            "is_actual_billed": False,
            "billed_quota_units": amb_quota,
            "estimated_cost_usd": token_est_usd,
            "usage": usage_vals,
        }

    if per_req_cost is not None and per_req_cost > 0.0:
        return {
            "outcome": "PARTIAL_BILLED",
            "confirmed_cost_usd": per_req_cost,
            "is_actual_billed": True,
            "billed_quota_units": per_req_quota,
            "estimated_cost_usd": token_est_usd,
            "usage": usage_vals,
        }

    if not generation_started_in_stream and has_explicit_zero_evidence and not has_positive_tokens:
        return {
            "outcome": "ZERO_BILLED",
            "confirmed_cost_usd": 0.0,
            "is_actual_billed": True,
            "billed_quota_units": 0.0 if per_req_quota == 0.0 else None,
            "estimated_cost_usd": 0.0,
            "usage": usage_vals,
        }

    return {
        "outcome": "UNRESOLVED_LIABILITY",
        "confirmed_cost_usd": None,
        "is_actual_billed": False,
        "billed_quota_units": amb_quota,
        "estimated_cost_usd": token_est_usd,
        "usage": usage_vals,
    }


def _is_wrapped_read_timeout(exc: BaseException) -> bool:
    """Returns True if exc is a direct Timeout or a requests ConnectionError wrapping urllib3 ReadTimeoutError."""
    if isinstance(exc, (requests.exceptions.Timeout, Urllib3ReadTimeoutError)):
        return True
    seen = set()
    queue: List[BaseException] = [exc]
    while queue:
        cur = queue.pop()
        if id(cur) in seen:
            continue
        seen.add(id(cur))
        if isinstance(cur, (requests.exceptions.Timeout, Urllib3ReadTimeoutError)):
            return True
        for nxt in (getattr(cur, "__cause__", None), getattr(cur, "__context__", None)):
            if isinstance(nxt, BaseException):
                queue.append(nxt)
        for arg in getattr(cur, "args", ()):
            if isinstance(arg, BaseException):
                queue.append(arg)
    return "read timed out" in str(exc).lower()


def _resolve_streaming_timeout_phases(
    config: BenchmarkConfig,
    overall_target_deadline_seconds: float,
) -> Tuple[float, float, float, float]:
    """
    Resolves the bounded two-phase SSE streaming timeout policy:
      - connect_timeout: bounded TCP/TLS connect timeout (default 30s), clamped to overall deadline.
      - initial_response_timeout: bounded wait for HTTP response headers (Phase 1). Defaults to
        `stream_read_timeout_seconds` (60s) when `stream_initial_response_timeout_seconds` is None
        for full backwards compatibility, or honors an explicit value (e.g. 180s), clamped to overall deadline.
      - streaming_inactivity_timeout: bounded per-read socket inactivity timeout AFTER headers arrive
        (Phase 2, default 60s), clamped to overall deadline.
      - overall_target_deadline_seconds: monotonic overall target deadline (e.g. 480s Luna / 600s Sol).

    Note: Because blocking C-level socket reads in requests/urllib3 cannot be preempted mid-call on the
    same thread, an idle stall starting just before the overall target deadline can extend elapsed time
    up to `overall_target_deadline_seconds + active_socket_read_timeout` (not a preemptive hard kill).
    """
    raw_connect = float(
        getattr(config, "stream_connect_timeout_seconds", DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS)
    )
    raw_read = float(
        getattr(config, "stream_read_timeout_seconds", DEFAULT_STREAM_READ_TIMEOUT_SECONDS)
    )
    raw_initial = getattr(config, "stream_initial_response_timeout_seconds", None)
    if not math.isfinite(raw_connect) or raw_connect <= 0.0:
        raise SafetyBoundaryViolationError(
            f"Direct paid dispatch rejected: invalid streaming connect timeout ({raw_connect}s)."
        )
    if not math.isfinite(raw_read) or raw_read <= 0.0:
        raise SafetyBoundaryViolationError(
            f"Direct paid dispatch rejected: invalid streaming read inactivity timeout ({raw_read}s)."
        )
    if raw_initial is None:
        effective_initial = raw_read
    else:
        if isinstance(raw_initial, bool):
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: invalid initial response timeout ({raw_initial!r})."
            )
        effective_initial = float(raw_initial)
        if not math.isfinite(effective_initial) or effective_initial <= 0.0:
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: invalid initial response timeout ({effective_initial}s)."
            )
    connect_timeout = min(raw_connect, overall_target_deadline_seconds)
    initial_response_timeout = min(effective_initial, overall_target_deadline_seconds)
    streaming_inactivity_timeout = min(raw_read, overall_target_deadline_seconds)
    return connect_timeout, initial_response_timeout, streaming_inactivity_timeout, overall_target_deadline_seconds


def _resolve_streaming_timeout_policy(
    config: BenchmarkConfig,
    overall_target_deadline_seconds: float,
) -> Tuple[float, float, float]:
    """Backwards-compatible wrapper returning `(connect_timeout, read_timeout, overall_deadline)`."""
    connect_t, _init_t, read_t, overall_t = _resolve_streaming_timeout_phases(
        config, overall_target_deadline_seconds
    )
    return connect_t, read_t, overall_t


def _apply_streaming_inactivity_timeout(resp: Any, inactivity_timeout_seconds: float) -> bool:
    """
    Transitions a live requests/urllib3 streaming response socket from the Phase 1 initial-response
    read timeout (e.g. 180s) to the Phase 2 per-read streaming inactivity timeout (e.g. 60s) right
    after response headers arrive and before SSE chunk consumption begins.

    Returns True iff an underlying live socket timeout was updated; returns False on mock/synthetic
    response objects or adapters that do not expose an underlying socket.
    """
    if not math.isfinite(inactivity_timeout_seconds) or inactivity_timeout_seconds <= 0.0:
        return False
    raw = getattr(resp, "raw", None)
    if raw is None:
        return False
    sock = None
    conn = getattr(raw, "_connection", None)
    if conn is not None and getattr(conn, "sock", None) is not None:
        sock = conn.sock
    if sock is None:
        fp = getattr(raw, "_fp", None)
        if fp is not None:
            inner = getattr(fp, "fp", None)
            if inner is not None and getattr(inner, "raw", None) is not None:
                sock = getattr(inner.raw, "_sock", None)
    if sock is not None and hasattr(sock, "settimeout"):
        try:
            sock.settimeout(float(inactivity_timeout_seconds))
            return True
        except Exception:
            return False
    return False


class _SseWireEvidenceRecorder:
    """Bounded, credential-redacted SSE wire recorder preserving all non-data lines and raw transcript.

    Explicitly captures previously ignored SSE lines:
      - comment / heartbeat lines (`: ...`)
      - `event:`, `id:`, `retry:` lines
      - unrecognized `field: value` lines (unknown non-data fields)
      - malformed non-colon framing lines
    Plus a bounded sanitized raw wire transcript (100% verbatim up to head+tail budget)
    and SHA-256 digest so transport failures (e.g. empty/incomplete HTTP 200 streams)
    can be forensically inspected without leaking credentials.
    """

    def __init__(self, api_key: Optional[str] = None, protocol: str = "chat_completions") -> None:
        self.api_key = api_key
        self.protocol = protocol
        self.raw_chunk_count: int = 0
        self.raw_bytes_count: int = 0
        self.total_lines: int = 0
        self.blank_lines: int = 0
        self.data_line_count: int = 0
        self.comment_lines: List[Dict[str, Any]] = []
        self.non_data_lines: List[Dict[str, Any]] = []
        self.unknown_field_lines: List[Dict[str, Any]] = []
        self.event_lines: List[Dict[str, Any]] = []
        self.id_lines: List[Dict[str, Any]] = []
        self.retry_lines: List[Dict[str, Any]] = []
        self.malformed_lines: List[Dict[str, Any]] = []
        self.truncated_non_data_lines: int = 0
        self._head_parts: List[str] = []
        self._head_len: int = 0
        self._tail_buf: str = ""
        self._transcript_truncated: bool = False
        self._total_decoded_chars: int = 0
        self._hasher = hashlib.sha256()

    def record_chunk(self, chunk_bytes_len: int, decoded_text: str = "") -> None:
        self.raw_chunk_count += 1
        self.raw_bytes_count += int(chunk_bytes_len)
        if decoded_text:
            sanitized = redact_sensitive_text(decoded_text, api_key=self.api_key)
            self._total_decoded_chars += len(sanitized)
            self._hasher.update(sanitized.encode("utf-8", errors="replace"))
            if self._head_len < MAX_SSE_EVIDENCE_TRANSCRIPT_HEAD_CHARS:
                rem = MAX_SSE_EVIDENCE_TRANSCRIPT_HEAD_CHARS - self._head_len
                self._head_parts.append(sanitized[:rem])
                self._head_len += min(len(sanitized), rem)
                overflow = sanitized[rem:]
                if overflow:
                    self._transcript_truncated = True
                    self._tail_buf = (self._tail_buf + overflow)[-MAX_SSE_EVIDENCE_TRANSCRIPT_TAIL_CHARS:]
            else:
                self._transcript_truncated = True
                self._tail_buf = (self._tail_buf + sanitized)[-MAX_SSE_EVIDENCE_TRANSCRIPT_TAIL_CHARS:]

    def record_line(
        self,
        raw_line: str,
        *,
        kind: str,
        field_name: Optional[str] = None,
        field_value: Optional[str] = None,
    ) -> None:
        self.total_lines += 1
        if kind == "blank":
            self.blank_lines += 1
            return
        if kind == "data":
            self.data_line_count += 1
            return

        sanitized_line = redact_sensitive_text(raw_line, api_key=self.api_key)
        entry: Dict[str, Any] = {
            "line_index": self.total_lines,
            "kind": kind,
            "raw_line": sanitized_line[:1024],
        }
        if field_name is not None:
            entry["field"] = redact_sensitive_text(field_name, api_key=self.api_key)[:128]
        if field_value is not None:
            entry["value"] = redact_sensitive_text(field_value, api_key=self.api_key)[:1024]

        if len(self.non_data_lines) < MAX_SSE_EVIDENCE_NON_DATA_LINES:
            self.non_data_lines.append(entry)
            if kind == "comment":
                self.comment_lines.append(entry)
            elif kind == "event":
                self.event_lines.append(entry)
            elif kind == "id":
                self.id_lines.append(entry)
            elif kind == "retry":
                self.retry_lines.append(entry)
            elif kind == "unknown_field":
                self.unknown_field_lines.append(entry)
            elif kind == "malformed_line":
                self.malformed_lines.append(entry)
        else:
            self.truncated_non_data_lines += 1

    def snapshot(self) -> Dict[str, Any]:
        head_str = "".join(self._head_parts)
        if self._transcript_truncated:
            omitted = max(0, self._total_decoded_chars - len(head_str) - len(self._tail_buf))
            transcript = f"{head_str}\n...[sanitized transcript truncated {omitted} chars]...\n{self._tail_buf}"
        else:
            transcript = head_str
        return {
            "protocol": self.protocol,
            "raw_chunk_count": self.raw_chunk_count,
            "raw_bytes_count": self.raw_bytes_count,
            "total_lines": self.total_lines,
            "blank_lines": self.blank_lines,
            "data_line_count": self.data_line_count,
            "non_data_line_count": len(self.non_data_lines) + self.truncated_non_data_lines,
            "comment_line_count": len(self.comment_lines),
            "unknown_field_line_count": len(self.unknown_field_lines),
            "truncated_non_data_lines": self.truncated_non_data_lines,
            "comment_lines": list(self.comment_lines),
            "event_lines": list(self.event_lines),
            "id_lines": list(self.id_lines),
            "retry_lines": list(self.retry_lines),
            "unknown_field_lines": list(self.unknown_field_lines),
            "malformed_lines": list(self.malformed_lines),
            "non_data_lines": list(self.non_data_lines),
            "sanitized_raw_transcript": transcript,
            "raw_transcript_truncated": self._transcript_truncated,
            "raw_transcript_sha256": self._hasher.hexdigest(),
        }


def _close_socket_now(sock: Any) -> bool:
    """Ends a socket at once, also while another thread is blocked reading from it.

    Linux and macOS: shutdown() wakes the blocked read, which then sees the end of the connection; the socket itself is
    closed afterwards by whoever holds it. It must stay open until then: a reader that waits again would wait on a
    detached socket's -1, which poll() ignores, until its read timeout (seen on macOS).
    Windows: shutdown() does not wake a blocked read there, and socket.close() does nothing while a response file still
    holds the socket. So the handle is detached from the socket object (later calls on it fail instead of reaching a
    reused handle) and closed, which cancels the pending read; select() on the closed handle fails at once.
    """
    if sock is None:
        return False
    done = False
    try:
        sock.shutdown(socket.SHUT_RDWR)
        done = True
    except (OSError, AttributeError, ValueError):
        pass
    if os.name != "nt":
        return done
    try:
        fd = sock.detach()
    except (OSError, AttributeError, ValueError):
        fd = -1
    if isinstance(fd, int) and fd >= 0:
        try:
            socket.close(fd)
            done = True
        except OSError:
            pass
    return done

class _InFlightSockets:
    """The sockets one request has sent on, so Stop can end it even before the response headers arrive."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._socks: List[Any] = []
        self._aborted = False

    def add(self, sock: Any) -> None:
        if sock is None:
            return
        with self._lock:
            aborted = self._aborted
            if not aborted:
                self._socks.append(sock)
        if aborted:  # Stop came first: this request must not go on
            _close_socket_now(sock)

    def abort(self) -> bool:
        with self._lock:
            self._aborted = True
            socks, self._socks = self._socks, []
        return any([_close_socket_now(s) for s in socks])

    def forget(self) -> None:
        with self._lock:
            self._socks = []


_in_flight = threading.local()


def _note_in_flight_socket(conn: Any) -> None:
    tracker = getattr(_in_flight, "tracker", None)
    if tracker is not None:
        tracker.add(getattr(conn, "sock", None))


class _TrackedHTTPConnection(_Urllib3HTTPConnection):
    def request(self, *args: Any, **kwargs: Any) -> Any:  # also covers a kept-alive connection reused from the pool
        if getattr(self, "sock", None) is None:
            self.connect()
        _note_in_flight_socket(self)
        return super().request(*args, **kwargs)


class _TrackedHTTPSConnection(_Urllib3HTTPSConnection):
    def request(self, *args: Any, **kwargs: Any) -> Any:
        if getattr(self, "sock", None) is None:
            self.connect()
        _note_in_flight_socket(self)
        return super().request(*args, **kwargs)


class _TrackedHTTPPool(_Urllib3HTTPPool):
    ConnectionCls = _TrackedHTTPConnection


class _TrackedHTTPSPool(_Urllib3HTTPSPool):
    ConnectionCls = _TrackedHTTPSConnection


class _TrackingHTTPAdapter(HTTPAdapter):
    """An HTTPAdapter whose connections report the socket each request is sent on (see _InFlightSockets)."""

    def init_poolmanager(self, *args: Any, **kwargs: Any) -> None:
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {"http": _TrackedHTTPPool, "https": _TrackedHTTPSPool}


def _abort_active_http_response(resp: Any, session: Any = None, wait: bool = True) -> bool:
    """Best-effort immediate abort of an in-flight streaming HTTP response/socket.

    Closing and shutting down the underlying client socket unblocks `iter_content()`
    promptly when the owner clicks Stop Generation. Never claims provider-side
    computation termination was confirmed.
    """
    closed_any = False
    if resp is not None:
        raw = getattr(resp, "raw", None)
        try:
            fp = getattr(raw, "_fp", None)
            fp_inner = getattr(fp, "fp", None)
            sock = getattr(getattr(fp_inner, "raw", None), "_sock", None) or getattr(fp_inner, "_sock", None)
            if sock is None:
                conn = getattr(raw, "_connection", None)
                sock = getattr(conn, "sock", None)
            if sock is not None and hasattr(sock, "shutdown"):
                closed_any = _close_socket_now(sock) or closed_any
        except Exception:
            pass
    if not wait:
        # resp.close() waits for a read still running in another thread; the socket is already closed, so finish in
        # the background and let the caller (the Stop button) return at once.
        threading.Thread(target=_close_response_and_session, args=(resp, session), daemon=True,
                         name="floodgate-abort-close").start()
        return closed_any or resp is not None or session is not None
    return _close_response_and_session(resp, session) or closed_any


def _close_response_and_session(resp: Any, session: Any) -> bool:
    closed_any = False
    if resp is not None:
        try:
            resp.close()
            closed_any = True
        except Exception:
            pass
    if session is not None and hasattr(session, "close"):
        try:
            session.close()
            closed_any = True
        except Exception:
            pass
    return closed_any


def _consume_sse_chat_completion_stream(
    resp: Any,
    model: ModelCandidate,
    quota_units_per_usd: float,
    overall_deadline_mono: float,
    overall_target_deadline_seconds: float,
    api_key: Optional[str] = None,
    sse_recorder: Optional[_SseWireEvidenceRecorder] = None,
    on_text_delta: Optional[Callable[[str], None]] = None,
    cancel_event: Optional[threading.Event] = None,
) -> Dict[str, Any]:
    """
    Bounded OpenAI-compatible Server-Sent Events (SSE) parser for `/v1/chat/completions`.

    Handles:
    - Arbitrary network chunk splits (including split UTF-8 characters and split CRLF delimiters).
    - Comment / heartbeat lines (`: ...`).
    - Empty `choices: []` and usage-only final events (even after `finish_reason`).
    - Content delta reconstruction (`choices[0].delta.content`) without inventing token counts.
    - Mid-stream provider error events (`event: error` or JSON `{"error": ...}`) and malformed SSE/JSON.
    - Strict completion invariants: requires BOTH terminal `[DONE]` AND a valid `finish_reason`
      (`stop` or `length`) AND non-empty reconstructed content; otherwise fails closed as
      `UNRESOLVED_LIABILITY` with `content=None`.
    """
    empty_usage: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
    }

    recorder = sse_recorder if sse_recorder is not None else _SseWireEvidenceRecorder(
        api_key=api_key, protocol="chat_completions"
    )

    def _fail(
        err_msg: str,
        cls_override: Optional[Dict[str, Any]] = None,
        err_payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        cls_val = (
            cls_override
            if cls_override is not None
            else _classify_stream_error_billing(
                resp=resp,
                error_payload=err_payload,
                model=model,
                quota_units_per_usd=quota_units_per_usd,
                generation_started_in_stream=generation_started,
                latest_usage_vals=latest_usage_vals,
            )
        )
        return {
            "ok": False,
            "content": None,
            "finish_reason": finish_reason,
            "saw_done": saw_done,
            "heartbeat_count": heartbeat_count,
            "event_count": event_count,
            "received_partial_content": received_partial_content,
            "generation_started": generation_started,
            "usage": dict(latest_usage_vals),
            "has_usage": has_usage,
            "quota_evidence": merged_q_info,
            "error_message": err_msg,
            "failure_classification": cls_val,
            "sse_evidence": recorder.snapshot(),
        }

    generation_started = False
    received_partial_content = False
    saw_done = False
    finish_reason: Optional[str] = None
    heartbeat_count = 0
    event_count = 0
    has_usage = False
    latest_usage_vals: Dict[str, Optional[int]] = dict(empty_usage)
    content_parts: List[str] = []

    # Validate HTTP 200 Content-Type (reject obvious non-SSE responses such as HTML error pages or JSON)
    headers_lower = _safe_headers_lower(resp)
    raw_ct = headers_lower.get("content-type")
    if raw_ct is not None and str(raw_ct).strip():
        media_type = str(raw_ct).strip().lower().split(";", 1)[0].strip()
        if media_type != "text/event-stream":
            cls_non_sse = _classify_failed_response_billing(
                resp, model, quota_units_per_usd, status_override=200
            )
            return {
                "ok": False,
                "content": None,
                "finish_reason": None,
                "saw_done": False,
                "heartbeat_count": 0,
                "event_count": 0,
                "received_partial_content": False,
                "generation_started": False,
                "usage": dict(empty_usage),
                "has_usage": False,
                "quota_evidence": {},
                "error_message": (
                    f"HTTP 200 SSE (Ambiguous unexpected non-SSE Content-Type '{media_type}' "
                    "on streaming request)"
                ),
                "failure_classification": cls_non_sse,
            }

    # Inspect response headers once upfront for authoritative or malformed billing headers.
    # CRITICAL: pass inspect_raw_text=False so requests.Response.text NEVER eagerly drains
    # the entire streaming HTTP body before chunk-by-chunk SSE parsing begins.
    merged_q_info = _extract_quota_and_cost_evidence(
        resp, None, quota_units_per_usd, inspect_raw_text=False
    )
    if merged_q_info["malformed"]:
        return _fail(
            f"HTTP 200 SSE (Ambiguous billing header metadata: {merged_q_info['malformed_reason']})"
        )

    event_type: Optional[str] = None
    data_lines: List[str] = []
    stream_failure: Optional[Dict[str, Any]] = None

    def _merge_chunk_quota(chunk_dict: Dict[str, Any]) -> Optional[str]:
        nonlocal merged_q_info
        billing_keys = (
            "billing",
            "quota",
            "request_cost_usd",
            "billed_cost_usd",
            "actual_billed_cost_usd",
            "request_quota_used",
            "per_request_quota_used",
            "charged",
            "billable",
            "billing_status",
            "quota_scope",
            "billing_scope",
            "quota_semantics",
            "usage_scope",
        )
        has_billing_field = any(k in chunk_dict for k in billing_keys)
        usage_sub = chunk_dict.get("usage")
        if isinstance(usage_sub, dict) and any(k in usage_sub for k in ("cost_usd", "request_cost_usd")):
            has_billing_field = True
        if not has_billing_field:
            return None

        cq = _extract_quota_and_cost_evidence(
            resp, chunk_dict, quota_units_per_usd, inspect_raw_text=False
        )
        if cq["malformed"]:
            return f"HTTP 200 SSE (Ambiguous billing metadata in chunk: {cq['malformed_reason']})"
        if cq["per_request_cost_usd"] is not None:
            prev_cost = merged_q_info.get("per_request_cost_usd")
            if prev_cost is not None and abs(float(prev_cost) - float(cq["per_request_cost_usd"])) > 1e-6:
                return "HTTP 200 SSE (Conflicting per-request USD cost values across stream chunks)"
            merged_q_info["per_request_cost_usd"] = cq["per_request_cost_usd"]
        if cq["per_request_quota_units"] is not None:
            prev_q = merged_q_info.get("per_request_quota_units")
            if prev_q is not None and abs(float(prev_q) - float(cq["per_request_quota_units"])) > 1e-6:
                return "HTTP 200 SSE (Conflicting per-request quota values across stream chunks)"
            merged_q_info["per_request_quota_units"] = cq["per_request_quota_units"]
        if cq["has_ambiguous_quota"]:
            merged_q_info["has_ambiguous_quota"] = True
            if cq["ambiguous_quota_units"] is not None:
                merged_q_info["ambiguous_quota_units"] = cq["ambiguous_quota_units"]
        return None

    def _dispatch_event(ev_type: Optional[str], ev_data_lines: List[str]) -> bool:
        """Processes one complete SSE event. Returns True to stop reading (done or failed)."""
        nonlocal saw_done, finish_reason, event_count, has_usage
        nonlocal latest_usage_vals, generation_started, received_partial_content, stream_failure

        if not ev_data_lines and ev_type is None:
            return False

        data_str = "\n".join(ev_data_lines)
        ev_type_norm = ev_type.strip().lower() if isinstance(ev_type, str) else None

        # Explicit SSE `event: error`
        if ev_type_norm == "error":
            err_dict: Optional[Dict[str, Any]] = None
            try:
                parsed = json.loads(data_str) if data_str.strip() else None
                if isinstance(parsed, dict):
                    err_dict = parsed
            except Exception:
                err_dict = None
            stream_failure = _fail(
                f"HTTP 200 SSE (Provider error event: {_sanitize_error_body(data_str)})",
                err_payload=err_dict,
            )
            return True

        if not data_str.strip():
            return False

        event_count += 1
        if data_str.strip() == "[DONE]":
            saw_done = True
            return True

        try:
            chunk = json.loads(data_str)
        except Exception as exc:
            stream_failure = _fail(
                f"HTTP 200 SSE (Malformed JSON event: {type(exc).__name__}: {str(exc)[:160]})"
            )
            return True

        if not isinstance(chunk, dict):
            stream_failure = _fail(
                f"HTTP 200 SSE (Unexpected non-object JSON event type '{type(chunk).__name__}')"
            )
            return True

        # Mid-stream provider error envelope inside JSON data frame
        if "error" in chunk and chunk["error"] is not None:
            stream_failure = _fail(
                f"HTTP 200 SSE (Provider error payload: {_sanitize_error_body(chunk['error'])})",
                err_payload=chunk,
            )
            return True

        # Merge and validate any inline billing/quota metadata
        billing_err = _merge_chunk_quota(chunk)
        if billing_err is not None:
            stream_failure = _fail(billing_err, err_payload=chunk)
            return True

        # Validate & retain final usage metadata without inventing missing token counts
        if "usage" in chunk and chunk["usage"] is not None:
            u_vals, u_ok, u_err = _parse_usage_fields(chunk["usage"])
            if not u_ok:
                stream_failure = _fail(f"HTTP 200 SSE (Ambiguous {u_err})", err_payload=chunk)
                return True
            if any(v is not None for v in u_vals.values()):
                latest_usage_vals = u_vals
                has_usage = True

        # Process choices (empty list [] is valid, e.g., usage-only final chunk)
        choices = chunk.get("choices")
        if choices is not None:
            if not isinstance(choices, list):
                stream_failure = _fail("HTTP 200 SSE (Malformed non-list 'choices' in event)")
                return True
            if len(choices) > 0:
                if not all(isinstance(ch, dict) for ch in choices):
                    stream_failure = _fail("HTTP 200 SSE (Malformed non-object choice item in event)")
                    return True
                primary_choice = next(
                    (ch for ch in choices if ch.get("index") == 0),
                    choices[0],
                )
                delta = primary_choice.get("delta")
                if delta is not None:
                    if not isinstance(delta, dict):
                        stream_failure = _fail("HTTP 200 SSE (Malformed non-object 'delta' in choice)")
                        return True
                    if delta:
                        generation_started = True
                    delta_content = delta.get("content")
                    if delta_content is not None:
                        if isinstance(delta_content, str):
                            content_parts.append(delta_content)
                            if delta_content != "":
                                received_partial_content = True
                                if cancel_event is not None and cancel_event.is_set():
                                    stream_failure = _fail("HTTP 200 SSE (Cancelled by owner during stream)")
                                    stream_failure["cancelled_by_owner"] = True
                                    return True
                                if on_text_delta is not None:
                                    try:
                                        on_text_delta(delta_content)
                                    except Exception:
                                        pass
                        elif isinstance(delta_content, list):
                            for part in delta_content:
                                if not isinstance(part, dict):
                                    stream_failure = _fail(
                                        "HTTP 200 SSE (Malformed non-string 'delta.content' in choice)"
                                    )
                                    return True
                                ptype = str(part.get("type") or "").strip().lower()
                                if ptype in ("thinking", "reasoning", "thought", "reasoning_text", "thinking_delta"):
                                    generation_started = True
                                elif ptype in ("text", "output_text", "") and isinstance(part.get("text"), str):
                                    txt = part["text"]
                                    content_parts.append(txt)
                                    if txt != "":
                                        received_partial_content = True
                                        if cancel_event is not None and cancel_event.is_set():
                                            stream_failure = _fail("HTTP 200 SSE (Cancelled by owner during stream)")
                                            stream_failure["cancelled_by_owner"] = True
                                            return True
                                        if on_text_delta is not None:
                                            try:
                                                on_text_delta(txt)
                                            except Exception:
                                                pass
                                else:
                                    stream_failure = _fail(
                                        "HTTP 200 SSE (Malformed non-string 'delta.content' in choice)"
                                    )
                                    return True
                        else:
                            stream_failure = _fail(
                                "HTTP 200 SSE (Malformed non-string 'delta.content' in choice)"
                            )
                            return True
                c_finish = primary_choice.get("finish_reason")
                if c_finish is not None:
                    if not isinstance(c_finish, str) or not c_finish.strip():
                        stream_failure = _fail("HTTP 200 SSE (Malformed 'finish_reason' in choice)")
                        return True
                    finish_reason = c_finish.strip()

        return False

    def _process_line(line: str) -> bool:
        """Processes one decoded SSE line. Returns True to stop reading (done or failed)."""
        nonlocal event_type, data_lines, heartbeat_count, stream_failure

        if line == "":
            recorder.record_line(line, kind="blank")
            stop = _dispatch_event(event_type, data_lines)
            event_type = None
            data_lines = []
            return stop

        if line.startswith(":"):
            heartbeat_count += 1
            recorder.record_line(line, kind="comment", field_value=line[1:])
            return False

        if ":" in line:
            field, _, value = line.partition(":")
            if value.startswith(" "):
                value = value[1:]
        else:
            if line not in SSE_KNOWN_EMPTY_FIELDS:
                recorder.record_line(line, kind="malformed_line")
                stream_failure = _fail(
                    f"HTTP 200 SSE (Malformed non-SSE framing line: {redact_sensitive_text(line[:120], api_key=api_key)!r})"
                )
                return True
            field, value = line, ""

        if field == "data":
            recorder.record_line(line, kind="data")
            data_lines.append(value)
        elif field == "event":
            recorder.record_line(line, kind="event", field_name=field, field_value=value)
            event_type = value
        elif field in ("id", "retry"):
            recorder.record_line(line, kind=field, field_name=field, field_value=value)
        else:
            recorder.record_line(line, kind="unknown_field", field_name=field, field_value=value)
        return False

    utf8_decoder = codecs.getincrementaldecoder("utf-8")(errors="strict")
    line_buf = ""
    pending_cr = False
    total_bytes = 0
    stop_reading = False

    if cancel_event is not None and cancel_event.is_set():
        res_cancel = _fail("HTTP 200 SSE (Cancelled by owner before first chunk)")
        res_cancel["cancelled_by_owner"] = True
        return res_cancel

    for raw_chunk in resp.iter_content(chunk_size=4096):
        if cancel_event is not None and cancel_event.is_set():
            res_cancel = _fail("HTTP 200 SSE (Cancelled by owner during stream)")
            res_cancel["cancelled_by_owner"] = True
            return res_cancel
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )
        if not raw_chunk:
            continue

        if isinstance(raw_chunk, (bytes, bytearray)):
            chunk_len = len(raw_chunk)
            total_bytes += chunk_len
            if total_bytes > MAX_SSE_TOTAL_BYTES:
                return _fail(f"HTTP 200 SSE (Stream exceeded hard byte bound {MAX_SSE_TOTAL_BYTES})")
            try:
                text_chunk = utf8_decoder.decode(bytes(raw_chunk), final=False)
            except UnicodeDecodeError as exc:
                recorder.record_chunk(chunk_len, "")
                return _fail(f"HTTP 200 SSE (Malformed UTF-8 byte sequence: {exc})")
            recorder.record_chunk(chunk_len, text_chunk)
        elif isinstance(raw_chunk, str):
            chunk_len = len(raw_chunk.encode("utf-8"))
            total_bytes += chunk_len
            if total_bytes > MAX_SSE_TOTAL_BYTES:
                return _fail(f"HTTP 200 SSE (Stream exceeded hard byte bound {MAX_SSE_TOTAL_BYTES})")
            text_chunk = raw_chunk
            recorder.record_chunk(chunk_len, text_chunk)
        else:
            return _fail(f"HTTP 200 SSE (Unexpected stream chunk type '{type(raw_chunk).__name__}')")

        if not text_chunk:
            continue

        if pending_cr:
            pending_cr = False
            if text_chunk.startswith("\n"):
                text_chunk = text_chunk[1:]

        line_buf += text_chunk
        if len(line_buf) > MAX_SSE_EVENT_BYTES:
            return _fail(f"HTTP 200 SSE (Single SSE line exceeded {MAX_SSE_EVENT_BYTES} chars)")

        while line_buf:
            nl_idx = line_buf.find("\n")
            cr_idx = line_buf.find("\r")
            if nl_idx == -1 and cr_idx == -1:
                break
            if cr_idx != -1 and (nl_idx == -1 or cr_idx < nl_idx):
                line = line_buf[:cr_idx]
                if cr_idx == len(line_buf) - 1:
                    line_buf = ""
                    pending_cr = True
                elif line_buf[cr_idx + 1] == "\n":
                    line_buf = line_buf[cr_idx + 2:]
                else:
                    line_buf = line_buf[cr_idx + 1:]
            else:
                line = line_buf[:nl_idx]
                line_buf = line_buf[nl_idx + 1:]

            if _process_line(line):
                stop_reading = True
                break

        if stop_reading:
            break
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )

    if stream_failure is not None:
        return stream_failure

    if not stop_reading:
        # Flush trailing UTF-8 bytes and any unterminated final SSE frame at EOF
        try:
            tail = utf8_decoder.decode(b"", final=True)
        except UnicodeDecodeError as exc:
            return _fail(f"HTTP 200 SSE (Truncated UTF-8 sequence at EOF: {exc})")
        if tail:
            line_buf += tail
        if line_buf:
            if _process_line(line_buf):
                if stream_failure is not None:
                    return stream_failure
                stop_reading = True
        if not stop_reading and (data_lines or event_type is not None):
            _dispatch_event(event_type, data_lines)
            if stream_failure is not None:
                return stream_failure

    # Strict completion invariants: partial/truncated streams can NEVER be marked completed
    if not saw_done:
        partial_note = " after partial output" if received_partial_content else ""
        return _fail(
            f"HTTP 200 SSE (Incomplete stream{partial_note}: missing terminal [DONE] event)"
        )
    if finish_reason is None:
        partial_note = " after partial output" if received_partial_content else ""
        return _fail(
            f"HTTP 200 SSE (Incomplete stream{partial_note}: missing terminal finish_reason)"
        )
    if finish_reason not in VALID_STREAM_FINISH_REASONS:
        return _fail(
            f"HTTP 200 SSE (Abnormal terminal finish_reason '{finish_reason}'; refusing completion)"
        )

    full_content = "".join(content_parts)
    if not full_content:
        return _fail("HTTP 200 SSE (Incomplete stream: empty reconstructed assistant content)")

    return {
        "ok": True,
        "content": full_content,
        "finish_reason": finish_reason,
        "saw_done": saw_done,
        "heartbeat_count": heartbeat_count,
        "event_count": event_count,
        "received_partial_content": received_partial_content,
        "generation_started": generation_started,
        "usage": dict(latest_usage_vals),
        "has_usage": has_usage,
        "quota_evidence": merged_q_info,
        "error_message": None,
        "failure_classification": None,
        "sse_evidence": recorder.snapshot(),
    }


def _consume_sse_responses_stream(
    resp: Any,
    model: ModelCandidate,
    quota_units_per_usd: float,
    overall_deadline_mono: float,
    overall_target_deadline_seconds: float,
    api_key: Optional[str] = None,
    sse_recorder: Optional[_SseWireEvidenceRecorder] = None,
    on_text_delta: Optional[Callable[[str], None]] = None,
    cancel_event: Optional[threading.Event] = None,
) -> Dict[str, Any]:
    """
    Bounded OpenAI/Floodgate Responses API Server-Sent Events (SSE) parser for `/v1/responses`.

    Handles:
    - Arbitrary network chunk splits (including split UTF-8 characters and split CRLF delimiters).
    - Comment / heartbeat lines (`: ...`).
    - Typed Responses SSE events: `response.created`, `response.in_progress`,
      `response.output_text.delta`, `response.output_text.done`, `response.output_item.done`,
      `response.completed`, `response.failed`, `response.incomplete`, `error`.
    - Strict text deduplication: streamed deltas, `response.output_text.done`,
      `response.output_item.done`, and `response.completed.response.output` are kept strictly
      separate so assistant text is NEVER duplicated.
    - Immediate clean stop upon receiving terminal `response.completed` (even if the upstream
      chunked HTTP connection remains open without EOF).
    - Strict fail-closed invariants: NEVER marks a run completed on `response.failed`,
      `response.incomplete`, `response.output_text.done` alone, `[DONE]` without
      `response.completed`, premature EOF, empty output, or malformed SSE/JSON.
    """
    empty_usage: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
    }

    generation_started = False
    received_partial_content = False
    saw_completed = False
    saw_done = False
    terminal_status: Optional[str] = None
    heartbeat_count = 0
    event_count = 0
    has_usage = False
    latest_usage_vals: Dict[str, Optional[int]] = dict(empty_usage)
    delta_buffers: Dict[Tuple[int, int], List[str]] = {}
    done_texts: Dict[Tuple[int, int], str] = {}
    item_done_texts: Dict[int, str] = {}
    completed_response_text: Optional[str] = None
    completed_has_explicit_output = False
    merged_q_info: Dict[str, Any] = {}
    recorder = sse_recorder if sse_recorder is not None else _SseWireEvidenceRecorder(
        api_key=api_key, protocol="responses"
    )

    def _fail(
        err_msg: str,
        cls_override: Optional[Dict[str, Any]] = None,
        err_payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        cls_val = (
            cls_override
            if cls_override is not None
            else _classify_stream_error_billing(
                resp=resp,
                error_payload=err_payload,
                model=model,
                quota_units_per_usd=quota_units_per_usd,
                generation_started_in_stream=generation_started,
                latest_usage_vals=latest_usage_vals,
                api_protocol="responses",
            )
        )
        return {
            "ok": False,
            "content": None,
            "finish_reason": terminal_status,
            "saw_done": saw_completed,
            "saw_completed": saw_completed,
            "heartbeat_count": heartbeat_count,
            "event_count": event_count,
            "received_partial_content": received_partial_content,
            "generation_started": generation_started,
            "usage": dict(latest_usage_vals),
            "has_usage": has_usage,
            "quota_evidence": merged_q_info,
            "error_message": err_msg,
            "failure_classification": cls_val,
            "sse_evidence": recorder.snapshot(),
        }

    # Validate HTTP 200 Content-Type (reject non-SSE responses such as HTML error pages or JSON)
    headers_lower = _safe_headers_lower(resp)
    raw_ct = headers_lower.get("content-type")
    if raw_ct is not None and str(raw_ct).strip():
        media_type = str(raw_ct).strip().lower().split(";", 1)[0].strip()
        if media_type != "text/event-stream":
            cls_non_sse = _classify_failed_response_billing(
                resp, model, quota_units_per_usd, status_override=200, api_protocol="responses"
            )
            return {
                "ok": False,
                "content": None,
                "finish_reason": None,
                "saw_done": False,
                "saw_completed": False,
                "heartbeat_count": 0,
                "event_count": 0,
                "received_partial_content": False,
                "generation_started": False,
                "usage": dict(empty_usage),
                "has_usage": False,
                "quota_evidence": {},
                "error_message": (
                    f"HTTP 200 Responses SSE (Ambiguous unexpected non-SSE Content-Type '{media_type}' "
                    "on streaming request)"
                ),
                "failure_classification": cls_non_sse,
            }

    # Inspect response headers upfront with inspect_raw_text=False so requests.Response.text
    # NEVER eagerly drains the streaming HTTP body.
    merged_q_info = _extract_quota_and_cost_evidence(
        resp, None, quota_units_per_usd, inspect_raw_text=False
    )
    if merged_q_info["malformed"]:
        return _fail(
            f"HTTP 200 Responses SSE (Ambiguous billing header metadata: {merged_q_info['malformed_reason']})"
        )

    event_type: Optional[str] = None
    data_lines: List[str] = []
    stream_failure: Optional[Dict[str, Any]] = None

    def _merge_chunk_quota(chunk_dict: Dict[str, Any]) -> Optional[str]:
        nonlocal merged_q_info
        billing_keys = (
            "billing",
            "quota",
            "request_cost_usd",
            "billed_cost_usd",
            "actual_billed_cost_usd",
            "request_quota_used",
            "per_request_quota_used",
            "charged",
            "billable",
            "billing_status",
            "quota_scope",
            "billing_scope",
            "quota_semantics",
            "usage_scope",
        )
        has_billing_field = any(k in chunk_dict for k in billing_keys)
        usage_sub = chunk_dict.get("usage")
        if isinstance(usage_sub, dict) and any(k in usage_sub for k in ("cost_usd", "request_cost_usd")):
            has_billing_field = True
        if not has_billing_field:
            return None

        cq = _extract_quota_and_cost_evidence(
            resp, chunk_dict, quota_units_per_usd, inspect_raw_text=False
        )
        if cq["malformed"]:
            return f"HTTP 200 Responses SSE (Ambiguous billing metadata in event: {cq['malformed_reason']})"
        if cq["per_request_cost_usd"] is not None:
            prev_cost = merged_q_info.get("per_request_cost_usd")
            if prev_cost is not None and abs(float(prev_cost) - float(cq["per_request_cost_usd"])) > 1e-6:
                return "HTTP 200 Responses SSE (Conflicting per-request USD cost values across stream events)"
            merged_q_info["per_request_cost_usd"] = cq["per_request_cost_usd"]
        if cq["per_request_quota_units"] is not None:
            prev_q = merged_q_info.get("per_request_quota_units")
            if prev_q is not None and abs(float(prev_q) - float(cq["per_request_quota_units"])) > 1e-6:
                return "HTTP 200 Responses SSE (Conflicting per-request quota values across stream events)"
            merged_q_info["per_request_quota_units"] = cq["per_request_quota_units"]
        if cq["has_ambiguous_quota"]:
            merged_q_info["has_ambiguous_quota"] = True
            if cq["ambiguous_quota_units"] is not None:
                merged_q_info["ambiguous_quota_units"] = cq["ambiguous_quota_units"]
        return None

    def _parse_non_neg_index(val: Any, field_name: str, default: int = 0) -> Tuple[Optional[int], Optional[str]]:
        if val is None:
            return default, None
        parsed_idx, ok_idx = _parse_non_negative_int(val)
        if not ok_idx or parsed_idx is None:
            return None, f"HTTP 200 Responses SSE (Malformed '{field_name}' index: {val!r})"
        return parsed_idx, None

    def _dispatch_event(ev_type: Optional[str], ev_data_lines: List[str]) -> bool:
        """Processes one complete Responses SSE event. Returns True to stop reading."""
        nonlocal saw_completed, saw_done, terminal_status, event_count, has_usage
        nonlocal latest_usage_vals, generation_started, received_partial_content
        nonlocal completed_response_text, completed_has_explicit_output, stream_failure

        if not ev_data_lines and ev_type is None:
            return False

        data_str = "\n".join(ev_data_lines)
        ev_type_norm = ev_type.strip().lower() if isinstance(ev_type, str) and ev_type.strip() else None

        if ev_type_norm == "error":
            err_dict: Optional[Dict[str, Any]] = None
            try:
                parsed = json.loads(data_str) if data_str.strip() else None
                if isinstance(parsed, dict):
                    err_dict = parsed
            except Exception:
                err_dict = None
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Provider error event: {_sanitize_error_body(data_str)})",
                err_payload=err_dict,
            )
            return True

        if not data_str.strip():
            return False

        event_count += 1
        if data_str.strip() == "[DONE]":
            saw_done = True
            return True

        try:
            chunk = json.loads(data_str)
        except Exception as exc:
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Malformed JSON event: {type(exc).__name__}: {str(exc)[:160]})"
            )
            return True

        if not isinstance(chunk, dict):
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Unexpected non-object JSON event type '{type(chunk).__name__}')"
            )
            return True

        # Top-level provider error payload
        if "error" in chunk and chunk["error"] is not None:
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Provider error payload: {_sanitize_error_body(chunk['error'])})",
                err_payload=chunk,
            )
            return True

        raw_json_type = chunk.get("type")
        json_type_norm: Optional[str] = None
        if raw_json_type is not None:
            if not isinstance(raw_json_type, str) or not raw_json_type.strip():
                stream_failure = _fail("HTTP 200 Responses SSE (Malformed non-string event 'type')")
                return True
            json_type_norm = raw_json_type.strip().lower()

        if ev_type_norm is not None and json_type_norm is not None and ev_type_norm != json_type_norm:
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Conflicting SSE event '{ev_type_norm}' vs JSON type '{json_type_norm}')"
            )
            return True

        resolved_type = json_type_norm or ev_type_norm
        if resolved_type is None:
            stream_failure = _fail("HTTP 200 Responses SSE (Missing event type in SSE frame)")
            return True

        if resolved_type == "error":
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Provider error event: {_sanitize_error_body(chunk)})",
                err_payload=chunk,
            )
            return True

        billing_err = _merge_chunk_quota(chunk)
        if billing_err is not None:
            stream_failure = _fail(billing_err, err_payload=chunk)
            return True

        if resolved_type in ("response.created", "response.in_progress", "response.queued"):
            generation_started = True
            resp_obj = chunk.get("response")
            if resp_obj is not None and not isinstance(resp_obj, dict):
                stream_failure = _fail(
                    f"HTTP 200 Responses SSE (Malformed non-object 'response' in {resolved_type})"
                )
                return True
            if isinstance(resp_obj, dict):
                b_err = _merge_chunk_quota(resp_obj)
                if b_err is not None:
                    stream_failure = _fail(b_err, err_payload=resp_obj)
                    return True
            return False

        if resolved_type == "response.output_text.delta":
            generation_started = True
            delta_text = chunk.get("delta")
            if not isinstance(delta_text, str):
                stream_failure = _fail(
                    "HTTP 200 Responses SSE (Malformed non-string 'delta' in response.output_text.delta)"
                )
                return True
            out_idx, idx_err = _parse_non_neg_index(chunk.get("output_index"), "output_index", 0)
            if idx_err is not None or out_idx is None:
                stream_failure = _fail(idx_err or "HTTP 200 Responses SSE (Invalid output_index)")
                return True
            cnt_idx, c_err = _parse_non_neg_index(chunk.get("content_index"), "content_index", 0)
            if c_err is not None or cnt_idx is None:
                stream_failure = _fail(c_err or "HTTP 200 Responses SSE (Invalid content_index)")
                return True
            delta_buffers.setdefault((out_idx, cnt_idx), []).append(delta_text)
            if delta_text != "":
                received_partial_content = True
                if cancel_event is not None and cancel_event.is_set():
                    stream_failure = _fail("HTTP 200 Responses SSE (Cancelled by owner during stream)")
                    stream_failure["cancelled_by_owner"] = True
                    return True
                if on_text_delta is not None:
                    try:
                        on_text_delta(delta_text)
                    except Exception:
                        pass
            return False

        if resolved_type == "response.output_text.done":
            generation_started = True
            done_text = chunk.get("text")
            if done_text is not None and not isinstance(done_text, str):
                stream_failure = _fail(
                    "HTTP 200 Responses SSE (Malformed non-string 'text' in response.output_text.done)"
                )
                return True
            out_idx, idx_err = _parse_non_neg_index(chunk.get("output_index"), "output_index", 0)
            if idx_err is not None or out_idx is None:
                stream_failure = _fail(idx_err or "HTTP 200 Responses SSE (Invalid output_index)")
                return True
            cnt_idx, c_err = _parse_non_neg_index(chunk.get("content_index"), "content_index", 0)
            if c_err is not None or cnt_idx is None:
                stream_failure = _fail(c_err or "HTTP 200 Responses SSE (Invalid content_index)")
                return True
            if isinstance(done_text, str) and done_text != "":
                done_texts[(out_idx, cnt_idx)] = done_text
                received_partial_content = True
            return False

        if resolved_type == "response.output_item.done":
            generation_started = True
            out_idx, idx_err = _parse_non_neg_index(chunk.get("output_index"), "output_index", 0)
            if idx_err is not None or out_idx is None:
                stream_failure = _fail(idx_err or "HTTP 200 Responses SSE (Invalid output_index)")
                return True
            item = chunk.get("item")
            if item is not None:
                if not isinstance(item, dict):
                    stream_failure = _fail(
                        "HTTP 200 Responses SSE (Malformed non-object 'item' in response.output_item.done)"
                    )
                    return True
                if item.get("type") == "message" and item.get("role") in (None, "assistant"):
                    item_text, item_ok, item_err = _extract_responses_output_text({"output": [item]})
                    if not item_ok:
                        stream_failure = _fail(f"HTTP 200 Responses SSE ({item_err})")
                        return True
                    if item_text:
                        item_done_texts[out_idx] = item_text
                        received_partial_content = True
            return False

        if resolved_type == "response.completed":
            generation_started = True
            resp_obj = chunk.get("response")
            if not isinstance(resp_obj, dict):
                stream_failure = _fail(
                    "HTTP 200 Responses SSE (Malformed or missing 'response' object in response.completed)"
                )
                return True

            b_err = _merge_chunk_quota(resp_obj)
            if b_err is not None:
                stream_failure = _fail(b_err, err_payload=resp_obj)
                return True

            raw_usage = resp_obj.get("usage") if resp_obj.get("usage") is not None else chunk.get("usage")
            if raw_usage is not None:
                u_vals, u_ok, u_err = _parse_responses_usage_fields(raw_usage)
                if not u_ok:
                    stream_failure = _fail(f"HTTP 200 Responses SSE (Ambiguous {u_err})", err_payload=resp_obj)
                    return True
                if any(v is not None for v in u_vals.values()):
                    latest_usage_vals = u_vals
                    has_usage = True

            resp_status = resp_obj.get("status")
            if resp_status != "completed":
                terminal_status = str(resp_status) if resp_status is not None else None
                stream_failure = _fail(
                    f"HTTP 200 Responses SSE (response.completed carried non-completed status {resp_status!r})",
                    err_payload=resp_obj,
                )
                return True

            if resp_obj.get("error") is not None:
                stream_failure = _fail(
                    f"HTTP 200 Responses SSE (response.completed carried non-null error: {_sanitize_error_body(resp_obj['error'])})",
                    err_payload=resp_obj,
                )
                return True

            if resp_obj.get("incomplete_details") is not None:
                stream_failure = _fail(
                    f"HTTP 200 Responses SSE (response.completed carried incomplete_details: {resp_obj['incomplete_details']!r})",
                    err_payload=resp_obj,
                )
                return True

            if "output" in resp_obj and resp_obj.get("output") is not None:
                completed_has_explicit_output = True
                extracted_text, text_ok, text_err = _extract_responses_output_text(resp_obj)
                if not text_ok:
                    stream_failure = _fail(f"HTTP 200 Responses SSE ({text_err})", err_payload=resp_obj)
                    return True
                completed_response_text = extracted_text

            terminal_status = "completed"
            saw_completed = True
            return True

        if resolved_type in ("response.failed", "response.incomplete", "response.cancelled", "response.canceled"):
            generation_started = True
            terminal_status = resolved_type.split(".", 1)[-1]
            resp_obj = chunk.get("response") if isinstance(chunk.get("response"), dict) else {}
            raw_usage = resp_obj.get("usage") if resp_obj.get("usage") is not None else chunk.get("usage")
            if raw_usage is not None:
                u_vals, u_ok, _ = _parse_responses_usage_fields(raw_usage)
                if u_ok and any(v is not None for v in u_vals.values()):
                    latest_usage_vals = u_vals
                    has_usage = True
            detail_str = ""
            if resolved_type == "response.incomplete":
                inc_det = resp_obj.get("incomplete_details")
                detail_str = f" details={inc_det!r}"
            elif resolved_type == "response.failed":
                err_det = resp_obj.get("error") or chunk.get("error")
                detail_str = f" error={_sanitize_error_body(err_det)}"
            stream_failure = _fail(
                f"HTTP 200 Responses SSE (Terminal non-completed event '{resolved_type}'{detail_str})",
                err_payload=resp_obj if resp_obj else chunk,
            )
            return True

        # Other benign non-terminal Responses lifecycle/reasoning events (e.g. response.output_item.added,
        # response.content_part.added, response.content_part.done, response.reasoning_summary_text.*)
        if resolved_type.startswith("response."):
            generation_started = True
            return False

        if resolved_type in ("ping", "keepalive", "heartbeat"):
            heartbeat_count += 1
            return False

        stream_failure = _fail(
            f"HTTP 200 Responses SSE (Unrecognized non-Responses SSE event type '{resolved_type}')"
        )
        return True

    def _process_line(line: str) -> bool:
        nonlocal event_type, data_lines, heartbeat_count, stream_failure

        if line == "":
            recorder.record_line(line, kind="blank")
            stop = _dispatch_event(event_type, data_lines)
            event_type = None
            data_lines = []
            return stop

        if line.startswith(":"):
            heartbeat_count += 1
            recorder.record_line(line, kind="comment", field_value=line[1:])
            return False

        if ":" in line:
            field, _, value = line.partition(":")
            if value.startswith(" "):
                value = value[1:]
        else:
            if line not in SSE_KNOWN_EMPTY_FIELDS:
                recorder.record_line(line, kind="malformed_line")
                stream_failure = _fail(
                    f"HTTP 200 Responses SSE (Malformed non-SSE framing line: {redact_sensitive_text(line[:120], api_key=api_key)!r})"
                )
                return True
            field, value = line, ""

        if field == "data":
            recorder.record_line(line, kind="data")
            data_lines.append(value)
        elif field == "event":
            recorder.record_line(line, kind="event", field_name=field, field_value=value)
            event_type = value
        elif field in ("id", "retry"):
            recorder.record_line(line, kind=field, field_name=field, field_value=value)
        else:
            recorder.record_line(line, kind="unknown_field", field_name=field, field_value=value)
        return False

    utf8_decoder = codecs.getincrementaldecoder("utf-8")(errors="strict")
    line_buf = ""
    pending_cr = False
    total_bytes = 0
    stop_reading = False

    if cancel_event is not None and cancel_event.is_set():
        res_cancel = _fail("HTTP 200 Responses SSE (Cancelled by owner before first chunk)")
        res_cancel["cancelled_by_owner"] = True
        return res_cancel

    for raw_chunk in resp.iter_content(chunk_size=4096):
        if cancel_event is not None and cancel_event.is_set():
            res_cancel = _fail("HTTP 200 Responses SSE (Cancelled by owner during stream)")
            res_cancel["cancelled_by_owner"] = True
            return res_cancel
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )
        if not raw_chunk:
            continue

        if isinstance(raw_chunk, (bytes, bytearray)):
            chunk_len = len(raw_chunk)
            total_bytes += chunk_len
            if total_bytes > MAX_SSE_TOTAL_BYTES:
                return _fail(f"HTTP 200 Responses SSE (Stream exceeded hard byte bound {MAX_SSE_TOTAL_BYTES})")
            try:
                text_chunk = utf8_decoder.decode(bytes(raw_chunk), final=False)
            except UnicodeDecodeError as exc:
                recorder.record_chunk(chunk_len, "")
                return _fail(f"HTTP 200 Responses SSE (Malformed UTF-8 byte sequence: {exc})")
            recorder.record_chunk(chunk_len, text_chunk)
        elif isinstance(raw_chunk, str):
            chunk_len = len(raw_chunk.encode("utf-8"))
            total_bytes += chunk_len
            if total_bytes > MAX_SSE_TOTAL_BYTES:
                return _fail(f"HTTP 200 Responses SSE (Stream exceeded hard byte bound {MAX_SSE_TOTAL_BYTES})")
            text_chunk = raw_chunk
            recorder.record_chunk(chunk_len, text_chunk)
        else:
            return _fail(f"HTTP 200 Responses SSE (Unexpected stream chunk type '{type(raw_chunk).__name__}')")

        if not text_chunk:
            continue

        if pending_cr:
            pending_cr = False
            if text_chunk.startswith("\n"):
                text_chunk = text_chunk[1:]

        line_buf += text_chunk
        if len(line_buf) > MAX_SSE_EVENT_BYTES:
            return _fail(f"HTTP 200 Responses SSE (Single SSE line exceeded {MAX_SSE_EVENT_BYTES} chars)")

        while line_buf:
            nl_idx = line_buf.find("\n")
            cr_idx = line_buf.find("\r")
            if nl_idx == -1 and cr_idx == -1:
                break
            if cr_idx != -1 and (nl_idx == -1 or cr_idx < nl_idx):
                line = line_buf[:cr_idx]
                if cr_idx == len(line_buf) - 1:
                    line_buf = ""
                    pending_cr = True
                elif line_buf[cr_idx + 1] == "\n":
                    line_buf = line_buf[cr_idx + 2:]
                else:
                    line_buf = line_buf[cr_idx + 1:]
            else:
                line = line_buf[:nl_idx]
                line_buf = line_buf[nl_idx + 1:]

            if _process_line(line):
                stop_reading = True
                break

        if stop_reading:
            break
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )

    if stream_failure is not None:
        return stream_failure

    if not stop_reading:
        try:
            tail = utf8_decoder.decode(b"", final=True)
        except UnicodeDecodeError as exc:
            return _fail(f"HTTP 200 Responses SSE (Truncated UTF-8 sequence at EOF: {exc})")
        if tail:
            line_buf += tail
        if line_buf:
            if _process_line(line_buf):
                if stream_failure is not None:
                    return stream_failure
                stop_reading = True
        if not stop_reading and (data_lines or event_type is not None):
            _dispatch_event(event_type, data_lines)
            if stream_failure is not None:
                return stream_failure

    # Strict completion invariant: MUST have observed authoritative terminal `response.completed`
    # with `response.status == "completed"`. Never treat `output_text.done`, `output_item.done`,
    # or `[DONE]` alone as completion.
    if not saw_completed or terminal_status != "completed":
        partial_note = " after partial output" if received_partial_content else ""
        done_note = " (received [DONE] without response.completed)" if saw_done else ""
        return _fail(
            f"HTTP 200 Responses SSE (Incomplete stream{partial_note}: missing terminal response.completed event{done_note})"
        )

    # Deduplicated final text resolution:
    # 1. Prefer authoritative `response.completed.response.output` when explicitly present and non-empty.
    # 2. Otherwise fall back without duplication to `item_done_texts`, then per-part
    #    `done_texts[k]` else `"".join(delta_buffers[k])` (handling protocol_conversion gateways
    #    that stream `response.output_text.delta` without repeating full text in `done`/`completed`).
    if completed_has_explicit_output and completed_response_text:
        full_content = completed_response_text
    elif item_done_texts:
        full_content = "".join(item_done_texts[idx] for idx in sorted(item_done_texts.keys()))
    else:
        all_part_keys = sorted(set(delta_buffers.keys()) | set(done_texts.keys()))
        reconstructed_parts: List[str] = []
        for k in all_part_keys:
            if k in done_texts and done_texts[k]:
                reconstructed_parts.append(done_texts[k])
            else:
                reconstructed_parts.append("".join(delta_buffers.get(k, [])))
        full_content = "".join(reconstructed_parts)

    if not full_content:
        return _fail("HTTP 200 Responses SSE (Incomplete stream: empty reconstructed assistant content)")

    return {
        "ok": True,
        "content": full_content,
        "finish_reason": terminal_status,
        "saw_done": saw_completed,
        "saw_completed": saw_completed,
        "heartbeat_count": heartbeat_count,
        "event_count": event_count,
        "received_partial_content": received_partial_content,
        "generation_started": generation_started,
        "usage": dict(latest_usage_vals),
        "has_usage": has_usage,
        "quota_evidence": merged_q_info,
        "error_message": None,
        "failure_classification": None,
        "sse_evidence": recorder.snapshot(),
    }


def _consume_sse_messages_stream(
    resp: Any,
    model: ModelCandidate,
    quota_units_per_usd: float,
    overall_deadline_mono: float,
    overall_target_deadline_seconds: float,
    api_key: Optional[str] = None,
    sse_recorder: Optional[_SseWireEvidenceRecorder] = None,
    on_text_delta: Optional[Callable[[str], None]] = None,
    cancel_event: Optional[threading.Event] = None,
) -> Dict[str, Any]:
    """
    Bounded Anthropic-compatible Server-Sent Events (SSE) parser for Floodgate `/v1/messages`.

    Handles:
    - Arbitrary network chunk splits (including split UTF-8 characters and split CRLF delimiters).
    - `ping` events and comment heartbeats (`: ...`).
    - `message_start`, `content_block_start`, `content_block_delta`, `content_block_stop`,
      `message_delta`, `message_stop`, and `error` events.
    - Strict isolation of `thinking` / `redacted_thinking` blocks and `thinking_delta` /
      `signature_delta` deltas so internal reasoning never leaks into benchmark output.
    - Cumulative Anthropic usage merging across `message_start.message.usage` and
      `message_delta.usage` without double-counting cache or thinking tokens.
    - Immediate termination on `message_stop` without waiting for remote socket EOF.
    - Fail-closed completion invariants: requires BOTH `message_stop` AND a valid
      `stop_reason` in `{"end_turn", "stop_sequence"}` AND non-empty extracted text.
      Rejects `stop_reason="max_tokens"`, `"refusal"`, `"pause_turn"`, `None`,
      missing `message_stop`, `error` events, malformed JSON/SSE, or premature EOF as
      `failed_unresolved` + `UNRESOLVED_LIABILITY` with `content=None`.
    """
    empty_usage: Dict[str, Optional[int]] = {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "reasoning_tokens": None,
        "cache_read_tokens": None,
        "cache_write_tokens": None,
    }
    raw_usage_state: Dict[str, Optional[int]] = {
        "raw_input_tokens": None,
        "cache_read_tokens": None,
        "cache_write_tokens": None,
        "output_tokens": None,
    }

    generation_started = False
    received_partial_content = False
    saw_message_stop = False
    stop_reason: Optional[str] = None
    heartbeat_count = 0
    event_count = 0
    has_usage = False
    latest_usage_vals: Dict[str, Optional[int]] = dict(empty_usage)
    block_types: Dict[int, str] = {}
    text_buffers: Dict[int, List[str]] = {}
    recorder = sse_recorder if sse_recorder is not None else _SseWireEvidenceRecorder(
        api_key=api_key, protocol="messages"
    )

    def _fail(
        err_msg: str,
        cls_override: Optional[Dict[str, Any]] = None,
        err_payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        cls_val = (
            cls_override
            if cls_override is not None
            else _classify_stream_error_billing(
                resp=resp,
                error_payload=err_payload,
                model=model,
                quota_units_per_usd=quota_units_per_usd,
                generation_started_in_stream=generation_started,
                latest_usage_vals=latest_usage_vals,
                api_protocol="messages",
            )
        )
        return {
            "ok": False,
            "content": None,
            "finish_reason": stop_reason,
            "saw_done": saw_message_stop,
            "saw_completed": saw_message_stop,
            "heartbeat_count": heartbeat_count,
            "event_count": event_count,
            "received_partial_content": received_partial_content,
            "generation_started": generation_started,
            "usage": dict(latest_usage_vals),
            "has_usage": has_usage,
            "quota_evidence": merged_q_info,
            "error_message": err_msg,
            "failure_classification": cls_val,
            "sse_evidence": recorder.snapshot(),
        }

    headers_lower = _safe_headers_lower(resp)
    raw_ct = headers_lower.get("content-type")
    if raw_ct is not None and str(raw_ct).strip():
        media_type = str(raw_ct).strip().lower().split(";", 1)[0].strip()
        if media_type != "text/event-stream":
            cls_non_sse = _classify_failed_response_billing(
                resp, model, quota_units_per_usd, status_override=200, api_protocol="messages"
            )
            return {
                "ok": False,
                "content": None,
                "finish_reason": None,
                "saw_done": False,
                "saw_completed": False,
                "heartbeat_count": 0,
                "event_count": 0,
                "received_partial_content": False,
                "generation_started": False,
                "usage": dict(empty_usage),
                "has_usage": False,
                "quota_evidence": {},
                "error_message": (
                    f"HTTP 200 Messages SSE (Ambiguous unexpected non-SSE Content-Type '{media_type}' "
                    "on streaming request)"
                ),
                "failure_classification": cls_non_sse,
            }

    # CRITICAL: inspect_raw_text=False so requests.Response.text NEVER eagerly drains the stream.
    merged_q_info = _extract_quota_and_cost_evidence(
        resp, None, quota_units_per_usd, inspect_raw_text=False
    )
    if merged_q_info["malformed"]:
        return _fail(
            f"HTTP 200 Messages SSE (Ambiguous billing header metadata: {merged_q_info['malformed_reason']})"
        )

    event_type: Optional[str] = None
    data_lines: List[str] = []
    stream_failure: Optional[Dict[str, Any]] = None

    def _merge_event_quota(obj: Dict[str, Any]) -> Optional[str]:
        nonlocal merged_q_info
        billing_keys = (
            "billing",
            "quota",
            "request_cost_usd",
            "billed_cost_usd",
            "actual_billed_cost_usd",
            "request_quota_used",
            "per_request_quota_used",
            "charged",
            "billable",
            "billing_status",
            "quota_scope",
            "billing_scope",
            "quota_semantics",
            "usage_scope",
        )
        has_billing_field = any(k in obj for k in billing_keys)
        usage_sub = obj.get("usage")
        if isinstance(usage_sub, dict) and any(k in usage_sub for k in ("cost_usd", "request_cost_usd")):
            has_billing_field = True
        if not has_billing_field:
            return None

        cq = _extract_quota_and_cost_evidence(
            resp, obj, quota_units_per_usd, inspect_raw_text=False
        )
        if cq["malformed"]:
            return f"HTTP 200 Messages SSE (Ambiguous billing metadata in event: {cq['malformed_reason']})"
        if cq["per_request_cost_usd"] is not None:
            prev_cost = merged_q_info.get("per_request_cost_usd")
            if prev_cost is not None and abs(float(prev_cost) - float(cq["per_request_cost_usd"])) > 1e-6:
                return "HTTP 200 Messages SSE (Conflicting per-request USD cost values across stream events)"
            merged_q_info["per_request_cost_usd"] = cq["per_request_cost_usd"]
        if cq["per_request_quota_units"] is not None:
            prev_q = merged_q_info.get("per_request_quota_units")
            if prev_q is not None and abs(float(prev_q) - float(cq["per_request_quota_units"])) > 1e-6:
                return "HTTP 200 Messages SSE (Conflicting per-request quota values across stream events)"
            merged_q_info["per_request_quota_units"] = cq["per_request_quota_units"]
        if cq["has_ambiguous_quota"]:
            merged_q_info["has_ambiguous_quota"] = True
            if cq["ambiguous_quota_units"] is not None:
                merged_q_info["ambiguous_quota_units"] = cq["ambiguous_quota_units"]
        return None

    def _apply_usage(raw_usage: Any) -> Optional[str]:
        nonlocal latest_usage_vals, raw_usage_state, has_usage
        if raw_usage is None:
            return None
        norm_vals, next_raw, usage_ok, usage_err = _merge_messages_usage_raw(raw_usage_state, raw_usage)
        if not usage_ok:
            return f"HTTP 200 Messages SSE (Ambiguous {usage_err})"
        raw_usage_state = next_raw
        latest_usage_vals = norm_vals
        if any(v is not None for v in norm_vals.values()):
            has_usage = True
        return None

    def _dispatch_event(cur_event: Optional[str], cur_data_lines: List[str]) -> bool:
        """Processes one complete Anthropic Messages SSE event. Returns True to stop reading immediately."""
        nonlocal generation_started, received_partial_content, saw_message_stop, stop_reason
        nonlocal event_count, heartbeat_count, stream_failure

        if not cur_data_lines:
            if cur_event and cur_event.strip().lower() == "ping":
                heartbeat_count += 1
            elif cur_event and cur_event.strip().lower() == "error":
                stream_failure = _fail("HTTP 200 Messages SSE (Provider sent empty error event)")
                return True
            return False

        payload_str = "\n".join(cur_data_lines)
        if len(payload_str) > MAX_SSE_EVENT_BYTES:
            stream_failure = _fail(
                f"HTTP 200 Messages SSE (Single SSE event exceeded {MAX_SSE_EVENT_BYTES} bytes)"
            )
            return True

        stripped = payload_str.strip()
        if not stripped:
            return False

        event_count += 1
        try:
            parsed = json.loads(payload_str)
        except Exception as exc:
            stream_failure = _fail(
                f"HTTP 200 Messages SSE (Malformed JSON event payload: {type(exc).__name__}: {exc})"
            )
            return True

        if not isinstance(parsed, dict):
            stream_failure = _fail(
                f"HTTP 200 Messages SSE (Unexpected JSON event root type '{type(parsed).__name__}')"
            )
            return True

        payload_type = parsed.get("type")
        if payload_type is not None and not isinstance(payload_type, str):
            stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-string 'type' field in event)")
            return True

        ev_name = cur_event.strip() if isinstance(cur_event, str) and cur_event.strip() else None
        if ev_name is not None and payload_type is not None and ev_name != payload_type:
            stream_failure = _fail(
                f"HTTP 200 Messages SSE (Conflicting SSE event '{ev_name}' vs JSON type '{payload_type}')"
            )
            return True

        effective_type = payload_type or ev_name
        if not effective_type:
            stream_failure = _fail("HTTP 200 Messages SSE (Missing event type in SSE frame)")
            return True

        if effective_type == "ping":
            heartbeat_count += 1
            return False

        if effective_type == "error" or parsed.get("error") is not None:
            err_obj = parsed.get("error")
            if isinstance(err_obj, dict):
                err_type_s = err_obj.get("type") or "error"
                err_msg_s = err_obj.get("message") or str(err_obj)
                err_desc = f"{err_type_s}: {err_msg_s}"
            else:
                err_desc = str(err_obj if err_obj is not None else parsed)
            stream_failure = _fail(
                f"HTTP 200 Messages SSE (Provider error event: {err_desc[:200]})",
                err_payload=parsed,
            )
            return True

        q_err = _merge_event_quota(parsed)
        if q_err:
            stream_failure = _fail(q_err, err_payload=parsed)
            return True

        if effective_type == "message_start":
            msg_obj = parsed.get("message")
            if not isinstance(msg_obj, dict):
                stream_failure = _fail("HTTP 200 Messages SSE (Missing or malformed 'message' in message_start)")
                return True
            mq_err = _merge_event_quota(msg_obj)
            if mq_err:
                stream_failure = _fail(mq_err, err_payload=msg_obj)
                return True
            u_err = _apply_usage(msg_obj.get("usage"))
            if u_err:
                stream_failure = _fail(u_err, err_payload=msg_obj)
                return True
            if msg_obj.get("stop_reason") is not None:
                if not isinstance(msg_obj["stop_reason"], str):
                    stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-string 'stop_reason' in message_start)")
                    return True
                stop_reason = msg_obj["stop_reason"]
            return False

        if effective_type == "content_block_start":
            idx = parsed.get("index")
            if isinstance(idx, bool) or not isinstance(idx, int) or idx < 0:
                stream_failure = _fail("HTTP 200 Messages SSE (Malformed 'index' in content_block_start)")
                return True
            cblock = parsed.get("content_block")
            if not isinstance(cblock, dict):
                stream_failure = _fail("HTTP 200 Messages SSE (Malformed 'content_block' in content_block_start)")
                return True
            b_type = cblock.get("type")
            if not isinstance(b_type, str) or not b_type:
                stream_failure = _fail("HTTP 200 Messages SSE (Missing 'type' in content_block_start)")
                return True
            block_types[idx] = b_type
            generation_started = True
            if b_type == "text":
                init_txt = cblock.get("text")
                if init_txt is not None:
                    if not isinstance(init_txt, str):
                        stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-string initial 'text' in content_block_start)")
                        return True
                    if init_txt:
                        text_buffers.setdefault(idx, []).append(init_txt)
                        received_partial_content = True
            return False

        if effective_type == "content_block_delta":
            idx = parsed.get("index")
            if isinstance(idx, bool) or not isinstance(idx, int) or idx < 0:
                stream_failure = _fail("HTTP 200 Messages SSE (Malformed 'index' in content_block_delta)")
                return True
            delta = parsed.get("delta")
            if not isinstance(delta, dict):
                stream_failure = _fail("HTTP 200 Messages SSE (Malformed 'delta' in content_block_delta)")
                return True
            d_type = delta.get("type")
            if not isinstance(d_type, str) or not d_type:
                stream_failure = _fail("HTTP 200 Messages SSE (Missing 'type' in content_block_delta)")
                return True
            generation_started = True
            if d_type == "text_delta":
                declared_type = block_types.get(idx, "text")
                if declared_type != "text":
                    return False
                txt_piece = delta.get("text")
                if not isinstance(txt_piece, str):
                    stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-string 'text' in text_delta)")
                    return True
                text_buffers.setdefault(idx, []).append(txt_piece)
                if txt_piece:
                    received_partial_content = True
                    if cancel_event is not None and cancel_event.is_set():
                        stream_failure = _fail("HTTP 200 Messages SSE (Cancelled by owner during stream)")
                        stream_failure["cancelled_by_owner"] = True
                        return True
                    if on_text_delta is not None:
                        try:
                            on_text_delta(txt_piece)
                        except Exception:
                            pass
            elif d_type in ("thinking_delta", "signature_delta"):
                # Strictly isolated from benchmark output text.
                return False
            return False

        if effective_type == "content_block_stop":
            idx = parsed.get("index")
            if idx is not None and (isinstance(idx, bool) or not isinstance(idx, int) or idx < 0):
                stream_failure = _fail("HTTP 200 Messages SSE (Malformed 'index' in content_block_stop)")
                return True
            return False

        if effective_type == "message_delta":
            delta = parsed.get("delta")
            if delta is not None:
                if not isinstance(delta, dict):
                    stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-object 'delta' in message_delta)")
                    return True
                if delta.get("stop_reason") is not None:
                    if not isinstance(delta["stop_reason"], str):
                        stream_failure = _fail("HTTP 200 Messages SSE (Malformed non-string 'stop_reason' in message_delta)")
                        return True
                    stop_reason = delta["stop_reason"]
            u_err = _apply_usage(parsed.get("usage"))
            if u_err:
                stream_failure = _fail(u_err, err_payload=parsed)
                return True
            return False

        if effective_type == "message_stop":
            saw_message_stop = True
            # Stop reading immediately so an idle keep-alive tail after message_stop
            # can never stall until socket read timeout.
            return True

        return False

    def _process_line(raw_line: str) -> bool:
        nonlocal event_type, data_lines, heartbeat_count, stream_failure
        if raw_line == "":
            recorder.record_line(raw_line, kind="blank")
            should_stop = _dispatch_event(event_type, data_lines)
            event_type = None
            data_lines = []
            return should_stop
        if raw_line.startswith(":"):
            heartbeat_count += 1
            recorder.record_line(raw_line, kind="comment", field_value=raw_line[1:])
            return False
        if ":" in raw_line:
            field, value = raw_line.split(":", 1)
            if value.startswith(" "):
                value = value[1:]
        else:
            field = raw_line.strip()
            if field not in SSE_KNOWN_EMPTY_FIELDS:
                recorder.record_line(raw_line, kind="malformed_line")
                stream_failure = _fail(
                    f"HTTP 200 Messages SSE (Malformed non-SSE line without field delimiter: {redact_sensitive_text(raw_line[:120], api_key=api_key)!r})"
                )
                return True
            value = ""

        if field == "data":
            recorder.record_line(raw_line, kind="data")
            data_lines.append(value)
        elif field == "event":
            recorder.record_line(raw_line, kind="event", field_name=field, field_value=value)
            event_type = value
        elif field in ("id", "retry"):
            recorder.record_line(raw_line, kind=field, field_name=field, field_value=value)
        else:
            recorder.record_line(raw_line, kind="unknown_field", field_name=field, field_value=value)
        return False

    utf8_decoder = codecs.getincrementaldecoder("utf-8")()
    line_buf = ""
    pending_cr = False
    total_bytes = 0
    stop_reading = False

    if cancel_event is not None and cancel_event.is_set():
        res_cancel = _fail("HTTP 200 Messages SSE (Cancelled by owner before first chunk)")
        res_cancel["cancelled_by_owner"] = True
        return res_cancel

    for raw_chunk in resp.iter_content(chunk_size=1024):
        if cancel_event is not None and cancel_event.is_set():
            res_cancel = _fail("HTTP 200 Messages SSE (Cancelled by owner during stream)")
            res_cancel["cancelled_by_owner"] = True
            return res_cancel
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )
        if not raw_chunk:
            continue
        if isinstance(raw_chunk, str):
            chunk_bytes = raw_chunk.encode("utf-8")
        else:
            chunk_bytes = bytes(raw_chunk)
        total_bytes += len(chunk_bytes)
        if total_bytes > MAX_SSE_TOTAL_BYTES:
            return _fail(f"HTTP 200 Messages SSE (Total stream exceeded {MAX_SSE_TOTAL_BYTES} bytes)")

        try:
            text_chunk = utf8_decoder.decode(chunk_bytes, final=False)
        except UnicodeDecodeError as exc:
            recorder.record_chunk(len(chunk_bytes), "")
            return _fail(f"HTTP 200 Messages SSE (Invalid UTF-8 byte sequence: {exc})")
        recorder.record_chunk(len(chunk_bytes), text_chunk)

        if not text_chunk:
            continue

        if pending_cr:
            pending_cr = False
            if text_chunk.startswith("\n"):
                text_chunk = text_chunk[1:]

        line_buf += text_chunk
        if len(line_buf) > MAX_SSE_EVENT_BYTES:
            return _fail(f"HTTP 200 Messages SSE (Single SSE line exceeded {MAX_SSE_EVENT_BYTES} chars)")

        while line_buf:
            nl_idx = line_buf.find("\n")
            cr_idx = line_buf.find("\r")
            if nl_idx == -1 and cr_idx == -1:
                break
            if cr_idx != -1 and (nl_idx == -1 or cr_idx < nl_idx):
                line = line_buf[:cr_idx]
                if cr_idx == len(line_buf) - 1:
                    line_buf = ""
                    pending_cr = True
                elif line_buf[cr_idx + 1] == "\n":
                    line_buf = line_buf[cr_idx + 2:]
                else:
                    line_buf = line_buf[cr_idx + 1:]
            else:
                line = line_buf[:nl_idx]
                line_buf = line_buf[nl_idx + 1:]

            if _process_line(line):
                stop_reading = True
                break

        if stop_reading:
            break
        if time.monotonic() > overall_deadline_mono:
            raise requests.exceptions.ReadTimeout(
                f"Streaming monotonic overall deadline exceeded ({overall_target_deadline_seconds:.1f}s)"
            )

    if stream_failure is not None:
        return stream_failure

    if not stop_reading:
        try:
            tail = utf8_decoder.decode(b"", final=True)
        except UnicodeDecodeError as exc:
            return _fail(f"HTTP 200 Messages SSE (Truncated UTF-8 sequence at EOF: {exc})")
        if tail:
            line_buf += tail
        if line_buf:
            if _process_line(line_buf):
                if stream_failure is not None:
                    return stream_failure
                stop_reading = True
        if not stop_reading and (data_lines or event_type is not None):
            _dispatch_event(event_type, data_lines)
            if stream_failure is not None:
                return stream_failure

    if not saw_message_stop:
        partial_note = " after partial output" if received_partial_content else ""
        return _fail(
            f"HTTP 200 Messages SSE (Incomplete stream{partial_note}: missing terminal message_stop event)"
        )

    if stop_reason not in VALID_MESSAGES_STOP_REASONS:
        return _fail(
            f"HTTP 200 Messages SSE (Incomplete or invalid terminal stop_reason={stop_reason!r})"
        )

    full_content = "".join("".join(text_buffers[idx]) for idx in sorted(text_buffers.keys()))
    if not full_content:
        return _fail("HTTP 200 Messages SSE (Incomplete stream: empty reconstructed assistant content)")

    return {
        "ok": True,
        "content": full_content,
        "finish_reason": stop_reason,
        "saw_done": saw_message_stop,
        "saw_completed": saw_message_stop,
        "heartbeat_count": heartbeat_count,
        "event_count": event_count,
        "received_partial_content": received_partial_content,
        "generation_started": generation_started,
        "usage": dict(latest_usage_vals),
        "has_usage": has_usage,
        "quota_evidence": merged_q_info,
        "error_message": None,
        "failure_classification": None,
        "sse_evidence": recorder.snapshot(),
    }


class FloodgateClient(BaseLLMClient):
    """Client for Floodgate Standard Route API."""

    is_mock: bool = False

    def __init__(
        self,
        config: Optional[BenchmarkConfig] = None,
        session: Optional[requests.Session] = None,
        allow_retries: Optional[bool] = None,
    ):
        self.config = config or BenchmarkConfig.load()
        if allow_retries is None:
            self.allow_retries = int(getattr(self.config, "max_retries", 0)) > 0
        else:
            self.allow_retries = bool(allow_retries)
        self.session = session or requests.Session()
        if isinstance(self.session, requests.Session):
            # Explicitly disable urllib3 transport-level retries (connect/read/status/redirect/other)
            # so no hidden transport retry can ever send a second billable POST.
            no_retry_adapter = _TrackingHTTPAdapter(
                max_retries=Retry(
                    total=0,
                    connect=0,
                    read=0,
                    redirect=0,
                    status=0,
                    other=0,
                    raise_on_redirect=False,
                    raise_on_status=False,
                )
            )
            self.session.mount("https://", no_retry_adapter)
            self.session.mount("http://", no_retry_adapter)
        if not self.config.floodgate_api_key:
            raise ValueError(
                "FLOODGATE_API_KEY is not set. Real API calls cannot be initialized without a key."
            )
        self.last_http_diagnostics: Optional[Dict[str, Any]] = None

    def close(self) -> None:
        """Closes underlying HTTP session pools deterministically."""
        if getattr(self, "session", None) is not None and hasattr(self.session, "close"):
            try:
                self.session.close()
            except Exception:
                pass

    def __enter__(self) -> "FloodgateClient":
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.close()

    def generate_response(
        self,
        model: ModelCandidate,
        scenario: Scenario,
        repetition_index: int,
        cache_mode: Optional[str] = None,
        reservation_id: Optional[str] = None,
        db: Optional[Any] = None,
        worst_case_micro_usd: Optional[int] = None,
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        enforce_single_flight_key_lock: bool = True,
    ) -> RunRecord:
        # 1. Enforce spending reservation requirement
        if not reservation_id:
            raise SafetyBoundaryViolationError(
                "Direct paid dispatch rejected: reservation_id is strictly required. "
                "No billable HTTP request can bypass a valid, persisted spending reservation."
            )
        if db is None:
            raise SafetyBoundaryViolationError(
                "Direct paid dispatch rejected: database reference is strictly required "
                "to verify the spending reservation."
            )

        # 2. Enforce catalog verification
        if not getattr(model, "is_verified", False) or not model.verified_model_id:
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: model candidate '{model.name}' has NOT been verified "
                "against the provider catalog. Live paid dispatch is blocked."
            )
        if (
            model.input_rate_per_m is None
            or model.output_rate_per_m is None
            or model.input_rate_per_m <= 0
            or model.output_rate_per_m <= 0
        ):
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: model candidate '{model.name}' lacks verified tariff rates."
            )
        if getattr(model, "pricing_source", "") != "floodgate_catalog_verified":
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: model candidate '{model.name}' has pricing source "
                f"'{getattr(model, 'pricing_source', 'unverified')}'. Real paid execution strictly forbids "
                "dispatching on unverified reference prices."
            )

        # 2b. Validate protocol, role execution profile, and canonical authorization scope
        raw_api_protocol = str(getattr(self.config, "api_protocol", DEFAULT_API_PROTOCOL) or DEFAULT_API_PROTOCOL).strip().lower()
        if raw_api_protocol not in VALID_API_PROTOCOLS:
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: unsupported api_protocol '{raw_api_protocol}'."
            )
        try:
            wire_protocol = resolve_model_protocol(
                self.config,
                candidate_id=model.candidate_id,
                verified_model_id=model.verified_model_id,
            )
            effective_max_tokens, effective_deadline_seconds = resolve_execution_profile(
                self.config,
                group=model.group,
            )
        except ValueError as exc:
            raise SafetyBoundaryViolationError(f"Direct paid dispatch rejected: {exc}") from exc

        endpoint_path, actual_request_params_scope = build_authorization_request_scope(
            self.config,
            max_output_tokens=effective_max_tokens,
            model_id=model.candidate_id,
            verified_model_id=model.verified_model_id,
            group=model.group,
        )

        # 3. Enforce valid persisted reservation in database (including exact model and namespace binding)
        with db._get_connection() as conn:
            c = conn.cursor()
            c.execute(
                "SELECT reservation_id, ticket_id, session_id, model_id, scenario_id, repetition_index, is_cache_experiment, reserved_micro_usd, status "
                "FROM spending_reservations WHERE reservation_id = ?",
                (reservation_id,)
            )
            res_row = c.fetchone()
            if not res_row:
                raise SafetyBoundaryViolationError(
                    f"Direct paid dispatch rejected: reservation '{reservation_id}' does not exist in spending_reservations."
                )
            if res_row["status"] != "PENDING":
                raise SafetyBoundaryViolationError(
                    f"Direct paid dispatch rejected: reservation '{reservation_id}' is in status '{res_row['status']}', not PENDING."
                )
            res_ticket_id = res_row["ticket_id"]
            if res_ticket_id:
                norm_tid = res_ticket_id.split(":")[0] if ":" in res_ticket_id else res_ticket_id
                c.execute(
                    "SELECT * FROM execution_tickets WHERE ticket_id = ?",
                    (norm_tid,)
                )
                t_row = c.fetchone()
                if t_row and t_row["status"] != "ACTIVE":
                    raise SafetyBoundaryViolationError(
                        f"Direct paid dispatch rejected: reservation '{reservation_id}' is bound to ticket '{norm_tid[:8]}' "
                        f"in non-active status '{t_row['status']}'."
                    )
                if t_row and "request_scope_json" in t_row.keys() and t_row["request_scope_json"]:
                    try:
                        authorized_scope = json.loads(t_row["request_scope_json"])
                    except Exception as exc:
                        raise SafetyBoundaryViolationError(
                            f"Direct paid dispatch rejected: ticket '{norm_tid[:8]}' has malformed request_scope_json: {exc}"
                        ) from exc
                    if not isinstance(authorized_scope, dict):
                        raise SafetyBoundaryViolationError(
                            f"Direct paid dispatch rejected: ticket '{norm_tid[:8]}' has non-object request_scope_json."
                        )
                    auth_ep = authorized_scope.get("endpoint_path")
                    auth_params = authorized_scope.get("request_params_scope")
                    if (
                        auth_ep == "/v1/native"
                        and isinstance(auth_params, dict)
                        and auth_params.get("api_protocol") == "native"
                        and isinstance(auth_params.get("models"), dict)
                    ):
                        model_auth = auth_params["models"].get(model.candidate_id)
                        if not isinstance(model_auth, dict):
                            raise SafetyBoundaryViolationError(
                                f"Direct paid dispatch rejected: candidate '{model.candidate_id}' is not present "
                                "in native multi-model ticket scope."
                            )
                        if model_auth.get("endpoint_path") != endpoint_path:
                            raise SafetyBoundaryViolationError(
                                f"Direct paid dispatch rejected: outbound endpoint '{endpoint_path}' does not match "
                                f"authorized native endpoint '{model_auth.get('endpoint_path')}'."
                            )
                        if model_auth.get("params") != actual_request_params_scope:
                            raise SafetyBoundaryViolationError(
                                f"Direct paid dispatch rejected: outbound request parameters {actual_request_params_scope!r} "
                                f"do not match authorized native scope {model_auth.get('params')!r}."
                            )
                    else:
                        if auth_ep is not None and auth_ep != endpoint_path:
                            raise SafetyBoundaryViolationError(
                                f"Direct paid dispatch rejected: outbound endpoint '{endpoint_path}' does not match "
                                f"authorized ticket endpoint '{auth_ep}'."
                            )
                        if auth_params is not None and auth_params != actual_request_params_scope:
                            raise SafetyBoundaryViolationError(
                                f"Direct paid dispatch rejected: outbound request parameters {actual_request_params_scope!r} "
                                f"do not match authorized ticket scope {auth_params!r}."
                            )
            if res_row["model_id"] != model.candidate_id:
                raise SafetyBoundaryViolationError(
                    f"Direct paid dispatch rejected: reservation '{reservation_id}' model mismatch. "
                    f"Expected model_id='{model.candidate_id}'; got model_id='{res_row['model_id']}'."
                )
            expected_is_cache = 1 if cache_mode is not None else 0
            if int(res_row["is_cache_experiment"]) != expected_is_cache:
                raise SafetyBoundaryViolationError(
                    f"Direct paid dispatch rejected: reservation '{reservation_id}' cache experiment scope mismatch. "
                    f"Expected is_cache_experiment={expected_is_cache}; got is_cache_experiment={res_row['is_cache_experiment']}."
                )
            if res_row["scenario_id"] != scenario.id or res_row["repetition_index"] != repetition_index:
                raise SafetyBoundaryViolationError(
                    f"Direct paid dispatch rejected: reservation '{reservation_id}' scope mismatch. "
                    f"Expected scenario={scenario.id}, rep={repetition_index}; "
                    f"got scenario={res_row['scenario_id']}, rep={res_row['repetition_index']}."
                )
            if not worst_case_micro_usd or worst_case_micro_usd <= 0:
                worst_case_micro_usd = res_row["reserved_micro_usd"]

        run_id = str(uuid.uuid4())
        model_id_to_call = model.verified_model_id or model.candidate_id
        
        use_streaming = bool(getattr(self.config, "use_streaming", False))
        stream_include_usage = bool(getattr(self.config, "stream_include_usage", True))

        headers = {
            "Authorization": f"Bearer {self.config.floodgate_api_key}",
            "Content-Type": "application/json",
            "User-Agent": "FloodgateBenchmarkRunner/1.0",
        }
        if use_streaming:
            headers["Accept"] = "text/event-stream"

        if wire_protocol == "responses":
            endpoint = f"{self.config.floodgate_base_url.rstrip('/')}/responses"
            payload = _build_responses_payload(
                model_id_to_call=model_id_to_call,
                scenario=scenario,
                use_streaming=use_streaming,
                responses_store=getattr(self.config, "responses_store", False),
                responses_temperature=getattr(self.config, "responses_temperature", None),
                max_output_tokens=effective_max_tokens,
            )
        elif wire_protocol == "messages":
            anth_ver = str(getattr(self.config, "anthropic_version", ANTHROPIC_MESSAGES_VERSION) or "").strip()
            headers["anthropic-version"] = anth_ver
            endpoint = f"{self.config.floodgate_base_url.rstrip('/')}/messages"
            payload = _build_messages_payload(
                model_id_to_call=model_id_to_call,
                scenario=scenario,
                use_streaming=use_streaming,
                max_output_tokens=effective_max_tokens,
            )
        else:
            endpoint = f"{self.config.floodgate_base_url.rstrip('/')}/chat/completions"
            # Enforce max_tokens output limit via single standard OpenAI-compatible parameter
            payload = {
                "model": model_id_to_call,
                "messages": [
                    {"role": "system", "content": scenario.system_prompt},
                    {"role": "user", "content": scenario.user_prompt}
                ],
                "max_tokens": int(effective_max_tokens),
            }
            chat_temp = getattr(self.config, "chat_temperature", DEFAULT_CHAT_TEMPERATURE)
            if chat_temp is not None:
                payload["temperature"] = float(chat_temp)
            if use_streaming:
                payload["stream"] = True
                if stream_include_usage:
                    payload["stream_options"] = {"include_usage": True}

        retries = 0
        configured_max_retries = max(0, int(getattr(self.config, "max_retries", 0)))
        # Strictly capped at 1 in standard mode and 0 in no-retry / smoke mode;
        # never retry ambiguous 5xx/timeouts/post-dispatch parse errors.
        max_retries = 0 if not self.allow_retries else min(1, configured_max_retries)
        max_attempts = 1 + max_retries
        attempts_made = 0
        backoff = self.config.retry_backoff_base

        timeout_seconds = float(effective_deadline_seconds)
        if not math.isfinite(timeout_seconds) or timeout_seconds <= 0.0:
            raise SafetyBoundaryViolationError(
                f"Direct paid dispatch rejected: invalid request timeout ({timeout_seconds}s)."
            )

        stream_connect_timeout: Optional[float] = None
        stream_initial_response_timeout: Optional[float] = None
        stream_read_timeout: Optional[float] = None
        if use_streaming:
            (
                stream_connect_timeout,
                stream_initial_response_timeout,
                stream_read_timeout,
                timeout_seconds,
            ) = _resolve_streaming_timeout_phases(self.config, timeout_seconds)
            if stream_initial_response_timeout != stream_read_timeout:
                timeout_log_desc = (
                    f"connect={stream_connect_timeout:.1f}s, initial_headers={stream_initial_response_timeout:.1f}s, "
                    f"stream_inactivity={stream_read_timeout:.1f}s, target_deadline={timeout_seconds:.1f}s"
                )
            else:
                timeout_log_desc = (
                    f"connect={stream_connect_timeout:.1f}s, read={stream_read_timeout:.1f}s, "
                    f"target_deadline={timeout_seconds:.1f}s"
                )
        else:
            timeout_log_desc = f"{timeout_seconds:.1f}s"

        logger.info(
            "Executing run %s: Model '%s' (%s), Scenario '%s', Repetition %d/%d "
            "(Protocol: %s [wire=%s], MaxTokens: %d, Cache: %s, ResID: %s, Timeout: %s, Stream: %s)",
            run_id[:8], model.name, model_id_to_call, scenario.id, repetition_index, 3,
            raw_api_protocol, wire_protocol, effective_max_tokens, cache_mode or "standard",
            reservation_id or "none", timeout_log_desc, use_streaming
        )

        latency_ms = 0.0
        last_error: Optional[str] = None
        failure_classification: Dict[str, Any] = {
            "outcome": "UNRESOLVED_LIABILITY",
            "confirmed_cost_usd": None,
            "is_actual_billed": False,
            "billed_quota_units": None,
            "estimated_cost_usd": None,
            "usage": {},
        }

        resp_lock = threading.Lock()
        active_resp_ref: Dict[str, Any] = {"resp": None}

        in_flight = _InFlightSockets()

        def _abort_transport_now() -> None:
            with resp_lock:
                r_obj = active_resp_ref.get("resp")
            in_flight.abort()  # also a request still waiting for its response headers
            _abort_active_http_response(r_obj, self.session, wait=False)

        if register_cancel_hook is not None:
            register_cancel_hook(_abort_transport_now)

        key_lock_ctx = (
            SingleFlightKeyLock(self.config.floodgate_api_key)
            if enforce_single_flight_key_lock
            else contextlib.nullcontext()
        )
        with key_lock_ctx:
            while attempts_made < max_attempts:
                if cancel_event is not None and cancel_event.is_set():
                    last_error = "Cancelled by owner before HTTP dispatch"
                    self.last_http_diagnostics = {
                        "endpoint": endpoint,
                        "http_status": None,
                        "provider_request_id": None,
                        "cancelled_by_owner": True,
                        "cancelled_before_dispatch": True,
                        "upstream_close_attempted": False,
                        "upstream_confirmed_terminated": False,
                        "connection_closed": False,
                    }
                    failure_classification = {
                        "outcome": "ZERO_BILLED",
                        "confirmed_cost_usd": 0.0,
                        "is_actual_billed": True,
                        "billed_quota_units": 0,
                        "estimated_cost_usd": 0.0,
                        "usage": {},
                    }
                    break
                attempts_made += 1
                attempt_start_time = time.monotonic()
                overall_deadline_mono = attempt_start_time + timeout_seconds  # the deadline includes the bookkeeping
                request_start_time = attempt_start_time
                resp = None
                try:
                    # Transactionally mark reservation dispatched immediately before socket write
                    if db and reservation_id:
                        db.mark_reservation_dispatched(reservation_id)
                    # The reported latency is the provider's: it starts after that durable write, which on some disks
                    # (e.g. Windows) takes tens of milliseconds and is not part of the request.
                    request_start_time = time.monotonic()

                    post_kwargs: Dict[str, Any] = {
                        "headers": headers,
                        "json": payload,
                        "timeout": (
                            (stream_connect_timeout, stream_initial_response_timeout)
                            if use_streaming
                            else timeout_seconds
                        ),
                        "allow_redirects": False,
                    }
                    if use_streaming:
                        post_kwargs["stream"] = True

                    self.last_http_diagnostics = {
                        "endpoint": endpoint,
                        "http_status": None,
                        "provider_request_id": None,
                        "x_floodgate_request_id": None,
                        "x_oneapi_request_id": None,
                        "cf_ray": None,
                        "retry_after": None,
                        "content_type": None,
                        "date": None,
                        "response_headers": {},
                        "error_body": None,
                        "sse_evidence": None,
                        "connection_closed": False,
                        "cancelled_by_owner": False,
                        "upstream_close_attempted": False,
                        "upstream_confirmed_terminated": False,
                    }
                    sse_recorder: Optional[_SseWireEvidenceRecorder] = None
                    previous_tracker = getattr(_in_flight, "tracker", None)
                    _in_flight.tracker = in_flight
                    try:
                        resp = self.session.post(endpoint, **post_kwargs)
                    finally:
                        _in_flight.tracker = previous_tracker
                    with resp_lock:
                        active_resp_ref["resp"] = resp
                    if cancel_event is not None and cancel_event.is_set():
                        _abort_active_http_response(resp, self.session)
                        self.last_http_diagnostics = _extract_http_diagnostics(
                            resp,
                            endpoint=endpoint,
                            api_key=self.config.floodgate_api_key,
                            include_body=False,
                        )
                        self.last_http_diagnostics["cancelled_by_owner"] = True
                        self.last_http_diagnostics["upstream_close_attempted"] = True
                        self.last_http_diagnostics["upstream_confirmed_terminated"] = False
                        self.last_http_diagnostics["connection_closed"] = True
                        last_error = "Cancelled by owner after HTTP response headers"
                        failure_classification = {
                            "outcome": "UNRESOLVED_LIABILITY",
                            "confirmed_cost_usd": None,
                            "is_actual_billed": False,
                            "billed_quota_units": None,
                            "estimated_cost_usd": None,
                            "usage": {},
                        }
                        break
                    self.last_http_diagnostics = _extract_http_diagnostics(
                        resp,
                        endpoint=endpoint,
                        api_key=self.config.floodgate_api_key,
                        include_body=(resp.status_code != 200),
                    )
                    self.last_http_diagnostics["sse_evidence"] = None

                    if resp.status_code == 200:
                        if use_streaming:
                            remaining_deadline = overall_deadline_mono - time.monotonic()
                            if remaining_deadline <= 0.0:
                                raise requests.exceptions.ReadTimeout(
                                    f"Streaming monotonic overall deadline exceeded ({timeout_seconds:.1f}s)"
                                )
                            if (
                                stream_initial_response_timeout is not None
                                and stream_read_timeout is not None
                                and stream_initial_response_timeout != stream_read_timeout
                            ):
                                phase2_timeout = min(stream_read_timeout, remaining_deadline)
                                switched = _apply_streaming_inactivity_timeout(resp, phase2_timeout)
                                logger.debug(
                                    "Run %s Phase 2 streaming inactivity socket timeout transition "
                                    "(target=%.2fs, enforced=%s)",
                                    run_id[:8], phase2_timeout, switched,
                                )
                            sse_recorder = _SseWireEvidenceRecorder(
                                api_key=self.config.floodgate_api_key,
                                protocol=wire_protocol,
                            )
                            if wire_protocol == "responses":
                                stream_res = _consume_sse_responses_stream(
                                    resp=resp,
                                    model=model,
                                    quota_units_per_usd=self.config.quota_units_per_usd,
                                    overall_deadline_mono=overall_deadline_mono,
                                    overall_target_deadline_seconds=timeout_seconds,
                                    api_key=self.config.floodgate_api_key,
                                    sse_recorder=sse_recorder,
                                    on_text_delta=on_text_delta,
                                    cancel_event=cancel_event,
                                )
                            elif wire_protocol == "messages":
                                stream_res = _consume_sse_messages_stream(
                                    resp=resp,
                                    model=model,
                                    quota_units_per_usd=self.config.quota_units_per_usd,
                                    overall_deadline_mono=overall_deadline_mono,
                                    overall_target_deadline_seconds=timeout_seconds,
                                    api_key=self.config.floodgate_api_key,
                                    sse_recorder=sse_recorder,
                                    on_text_delta=on_text_delta,
                                    cancel_event=cancel_event,
                                )
                            else:
                                stream_res = _consume_sse_chat_completion_stream(
                                    resp=resp,
                                    model=model,
                                    quota_units_per_usd=self.config.quota_units_per_usd,
                                    overall_deadline_mono=overall_deadline_mono,
                                    overall_target_deadline_seconds=timeout_seconds,
                                    api_key=self.config.floodgate_api_key,
                                    sse_recorder=sse_recorder,
                                    on_text_delta=on_text_delta,
                                    cancel_event=cancel_event,
                                )
                            if isinstance(self.last_http_diagnostics, dict):
                                self.last_http_diagnostics["sse_evidence"] = stream_res.get("sse_evidence") or sse_recorder.snapshot()
                                # A stream that failed while the owner's cancel was set was cancelled by the owner, even
                                # when the local socket abort surfaced as a read error before the reader saw the cancel.
                                if stream_res.get("cancelled_by_owner") or (
                                    not stream_res.get("ok") and cancel_event is not None and cancel_event.is_set()
                                ):
                                    self.last_http_diagnostics["cancelled_by_owner"] = True
                                    self.last_http_diagnostics["upstream_close_attempted"] = True
                                    self.last_http_diagnostics["upstream_confirmed_terminated"] = False
                            latency_ms = (time.monotonic() - request_start_time) * 1000.0
                            if not stream_res["ok"]:
                                last_error = stream_res["error_message"] or "HTTP 200 SSE (Incomplete or invalid stream)"
                                failure_classification = stream_res["failure_classification"]
                                break

                            content = stream_res["content"]
                            usage_vals = stream_res["usage"]
                            input_tokens = usage_vals["input_tokens"]
                            output_tokens = usage_vals["output_tokens"]
                            total_tokens = usage_vals["total_tokens"]
                            reasoning_tokens = usage_vals["reasoning_tokens"]
                            cache_read_tokens = usage_vals["cache_read_tokens"]
                            cache_write_tokens = usage_vals.get("cache_write_tokens")

                            q_info = stream_res["quota_evidence"]
                            per_req_cost = q_info.get("per_request_cost_usd")
                            per_req_quota = q_info.get("per_request_quota_units")
                            is_actual_billed = per_req_cost is not None
                            actual_billed_cost_usd = per_req_cost if is_actual_billed else None

                            estimated_cost_dec = _compute_token_estimated_cost_decimal(
                                model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens
                            )
                            estimated_cost_usd = float(estimated_cost_dec) if estimated_cost_dec is not None else None
                            has_valid_token_usage = estimated_cost_dec is not None

                            # Ensure model pricing itself is verified before deciding settlement mode
                            model_pricing_complete = (
                                _parse_verified_decimal_rate(
                                    model, "minimum_usd", getattr(model, "minimum_usd", None), allow_zero=True
                                ) is not None
                                and not tuple(getattr(model, "missing_billing_dimensions", ()) or ())
                            )
                            if not is_actual_billed and not has_valid_token_usage and not model_pricing_complete:
                                last_error = (
                                    "HTTP 200 SSE (Ambiguous billing outcome): Model pricing dimensions "
                                    "incomplete and no authoritative inline billing provided."
                                )
                                failure_classification = _classify_stream_error_billing(
                                    resp=resp,
                                    error_payload=None,
                                    model=model,
                                    quota_units_per_usd=self.config.quota_units_per_usd,
                                    generation_started_in_stream=True,
                                    latest_usage_vals=usage_vals,
                                    api_protocol=wire_protocol,
                                )
                                break

                            metrics = UsageMetrics(
                                input_tokens=input_tokens,
                                output_tokens=output_tokens,
                                reasoning_tokens=reasoning_tokens,
                                cache_read_tokens=cache_read_tokens,
                                cache_write_tokens=cache_write_tokens,
                                total_tokens=total_tokens,
                                execution_latency_ms=latency_ms,
                                request_errors=0,
                                retry_count=retries
                            )
                            cost = CostBreakdown(
                                list_price_input_rate=model.input_rate_per_m,
                                list_price_output_rate=model.output_rate_per_m,
                                estimated_cost_usd=estimated_cost_usd,
                                actual_billed_cost_usd=actual_billed_cost_usd,
                                billed_quota_units=per_req_quota if is_actual_billed else None,
                                is_actual_billed=is_actual_billed
                            )

                            if db and reservation_id:
                                if is_actual_billed or has_valid_token_usage:
                                    final_cost_val = (
                                        actual_billed_cost_usd
                                        if actual_billed_cost_usd is not None
                                        else estimated_cost_dec
                                    )
                                    billed_micro = usd_to_micro_usd_ceiling(final_cost_val)
                                    db.settle_reservation(
                                        reservation_id=reservation_id,
                                        status="COMMITTED",
                                        actual_billed_micro_usd=billed_micro,
                                        run_id=None
                                    )
                                else:
                                    # Complete valid SSE stream omitted usage: NEVER invent tokens or assume $0.
                                    # Hold full worst-case bound as UNRESOLVED_LIABILITY until verified
                                    # single-flight `/api/usage/token/` quota reconciliation commits exact cost.
                                    db.settle_reservation(
                                        reservation_id=reservation_id,
                                        status="UNRESOLVED_LIABILITY",
                                        actual_billed_micro_usd=None,
                                        run_id=None
                                    )

                            return RunRecord(
                                run_id=run_id,
                                group=model.group,
                                model_name=model.name,
                                model_id=model_id_to_call,
                                scenario_id=scenario.id,
                                repetition_index=repetition_index,
                                status="completed",
                                is_mock=False,
                                is_cache_experiment=(cache_mode is not None),
                                cache_mode=cache_mode,
                                response_text=content,
                                error_message=None,
                                metrics=metrics,
                                cost=cost,
                                completed_at=datetime.utcnow().isoformat()
                            )

                        latency_ms = (time.monotonic() - request_start_time) * 1000.0
                        try:
                            resp_data = resp.json()
                        except Exception as e:
                            last_error = f"HTTP 200 (Ambiguous malformed JSON response): {type(e).__name__}: {str(e)}"
                            failure_classification = _classify_failed_response_billing(
                                resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                            )
                            break

                        if not isinstance(resp_data, dict):
                            last_error = f"HTTP 200 (Ambiguous unexpected JSON root type '{type(resp_data).__name__}')"
                            failure_classification = _classify_failed_response_billing(
                                resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                            )
                            break

                        if wire_protocol == "responses":
                            if resp_data.get("error") is not None:
                                last_error = f"HTTP 200 Responses (Provider error field: {_sanitize_error_body(resp_data['error'], api_key=self.config.floodgate_api_key)})"
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="responses"
                                )
                                break
                            resp_status = resp_data.get("status")
                            if resp_status != "completed" or resp_data.get("incomplete_details") is not None:
                                last_error = (
                                    f"HTTP 200 Responses (Non-completed status {resp_status!r}, "
                                    f"incomplete_details={resp_data.get('incomplete_details')!r})"
                                )
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="responses"
                                )
                                break
                            content, content_ok, content_err = _extract_responses_output_text(resp_data)
                            if not content_ok or not isinstance(content, str) or not content:
                                last_error = (
                                    f"HTTP 200 Responses ({content_err or 'Missing or empty assistant output_text'})"
                                )
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="responses"
                                )
                                break
                            usage_vals, usage_ok, usage_err = _parse_responses_usage_fields(resp_data.get("usage"))
                        elif wire_protocol == "messages":
                            if resp_data.get("type") == "error" or resp_data.get("error") is not None:
                                last_error = f"HTTP 200 Messages (Provider error field: {_sanitize_error_body(resp_data.get('error', resp_data), api_key=self.config.floodgate_api_key)})"
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="messages"
                                )
                                break
                            msg_stop_reason = resp_data.get("stop_reason")
                            if msg_stop_reason not in VALID_MESSAGES_STOP_REASONS:
                                last_error = (
                                    f"HTTP 200 Messages (Incomplete or invalid stop_reason={msg_stop_reason!r})"
                                )
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="messages"
                                )
                                break
                            content, content_ok, content_err = _extract_messages_output_text(resp_data)
                            if not content_ok or not isinstance(content, str) or not content:
                                last_error = (
                                    f"HTTP 200 Messages ({content_err or 'Missing or empty assistant text content'})"
                                )
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol="messages"
                                )
                                break
                            usage_vals, usage_ok, usage_err = _parse_messages_usage_fields(resp_data.get("usage"))
                        else:
                            choices = resp_data.get("choices")
                            if not isinstance(choices, list) or len(choices) == 0 or not isinstance(choices[0], dict):
                                last_error = "HTTP 200 (Ambiguous malformed or empty 'choices' structure)"
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                                )
                                break

                            message_obj = choices[0].get("message")
                            if not isinstance(message_obj, dict):
                                last_error = "HTTP 200 (Ambiguous missing or malformed 'message' object in choice)"
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                                )
                                break

                            content = message_obj.get("content")
                            if not isinstance(content, str):
                                last_error = "HTTP 200 (Ambiguous missing or non-string 'content' in message)"
                                failure_classification = _classify_failed_response_billing(
                                    resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                                )
                                break

                            # Extract and validate usage metadata (handling explicit JSON null safely)
                            usage_vals, usage_ok, usage_err = _parse_usage_fields(resp_data.get("usage"))

                        if not usage_ok:
                            last_error = f"HTTP 200 (Ambiguous {usage_err})"
                            failure_classification = _classify_failed_response_billing(
                                resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                            )
                            break

                        input_tokens = usage_vals["input_tokens"]
                        output_tokens = usage_vals["output_tokens"]
                        total_tokens = usage_vals["total_tokens"]
                        reasoning_tokens = usage_vals["reasoning_tokens"]
                        cache_read_tokens = usage_vals["cache_read_tokens"]
                        cache_write_tokens = usage_vals.get("cache_write_tokens")

                        # Extract quota/cost evidence: only authoritative per-request semantics qualify as confirmed charge
                        q_info = _extract_quota_and_cost_evidence(
                            resp, resp_data, self.config.quota_units_per_usd
                        )
                        if q_info["malformed"]:
                            last_error = f"HTTP 200 (Ambiguous billing metadata: {q_info['malformed_reason']})"
                            failure_classification = _classify_failed_response_billing(
                                resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                            )
                            break

                        per_req_cost = q_info["per_request_cost_usd"]
                        per_req_quota = q_info["per_request_quota_units"]
                        is_actual_billed = per_req_cost is not None
                        actual_billed_cost_usd = per_req_cost if is_actual_billed else None

                        estimated_cost_dec = _compute_token_estimated_cost_decimal(
                            model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens
                        )
                        estimated_cost_usd = float(estimated_cost_dec) if estimated_cost_dec is not None else None
                        has_valid_token_usage = estimated_cost_dec is not None

                        # Never invent synthetic token counts or promote ambiguous quota without semantics
                        if not is_actual_billed and not has_valid_token_usage:
                            last_error = (
                                "HTTP 200 (Ambiguous billing outcome): Response omitted both authoritative "
                                "per-request billing and complete verified token/minimum pricing metadata."
                            )
                            failure_classification = _classify_failed_response_billing(
                                resp, model, self.config.quota_units_per_usd, status_override=200, api_protocol=wire_protocol
                            )
                            break

                        metrics = UsageMetrics(
                            input_tokens=input_tokens,
                            output_tokens=output_tokens,
                            reasoning_tokens=reasoning_tokens,
                            cache_read_tokens=cache_read_tokens,
                            cache_write_tokens=cache_write_tokens,
                            total_tokens=total_tokens,
                            execution_latency_ms=latency_ms,
                            request_errors=0,
                            retry_count=retries
                        )

                        cost = CostBreakdown(
                            list_price_input_rate=model.input_rate_per_m,
                            list_price_output_rate=model.output_rate_per_m,
                            estimated_cost_usd=estimated_cost_usd,
                            actual_billed_cost_usd=actual_billed_cost_usd,
                            billed_quota_units=per_req_quota if is_actual_billed else None,
                            is_actual_billed=is_actual_billed
                        )

                        # Settle reservation atomically as COMMITTED using exact Decimal ROUND_CEILING
                        if db and reservation_id:
                            final_cost_val = actual_billed_cost_usd if actual_billed_cost_usd is not None else estimated_cost_dec
                            billed_micro = usd_to_micro_usd_ceiling(final_cost_val)
                            db.settle_reservation(
                                reservation_id=reservation_id,
                                status="COMMITTED",
                                actual_billed_micro_usd=billed_micro,
                                run_id=None
                            )

                        return RunRecord(
                            run_id=run_id,
                            group=model.group,
                            model_name=model.name,
                            model_id=model_id_to_call,
                            scenario_id=scenario.id,
                            repetition_index=repetition_index,
                            status="completed",
                            is_mock=False,
                            is_cache_experiment=(cache_mode is not None),
                            cache_mode=cache_mode,
                            response_text=content,
                            error_message=None,
                            metrics=metrics,
                            cost=cost,
                            completed_at=datetime.utcnow().isoformat()
                        )

                    elif resp.status_code == 429:
                        latency_ms = (time.monotonic() - request_start_time) * 1000.0
                        parsed_429, has_429_json = _safe_json_dict(resp)
                        q_429 = _extract_quota_and_cost_evidence(
                            resp, parsed_429 if has_429_json else None, self.config.quota_units_per_usd
                        )
                        cls_429 = _classify_failed_response_billing(
                            resp, model, self.config.quota_units_per_usd, status_override=429, api_protocol=wire_protocol
                        )
                        # Do NOT retry if retries disabled, partial generation billed (Case B), OR ambiguous/malformed quota detected
                        if (
                            max_retries == 0
                            or cls_429["outcome"] == "PARTIAL_BILLED"
                            or q_429["has_ambiguous_quota"]
                            or q_429["malformed"]
                            or q_429["generation_started"] is True
                            or q_429["explicit_zero_charge_flag"] is False
                        ):
                            failure_classification = cls_429
                            err_body = _sanitize_error_body(resp.text, api_key=self.config.floodgate_api_key)
                            if cls_429["outcome"] == "ZERO_BILLED":
                                last_error = f"HTTP 429 (No-retry policy; authoritative zero charge): {err_body}"
                            elif cls_429["outcome"] == "PARTIAL_BILLED":
                                last_error = f"HTTP 429 (Partial generation charged ${cls_429['confirmed_cost_usd']:.6f}): {err_body}"
                            else:
                                last_error = f"HTTP 429 (Quota/usage ambiguous or no-retry policy; preserved unresolved): {err_body}"
                            break

                        if retries >= max_retries:
                            failure_classification = cls_429
                            if cls_429["outcome"] == "ZERO_BILLED":
                                last_error = f"HTTP 429: Rate limit exceeded after {attempts_made} attempts (authoritative zero charge)."
                            else:
                                last_error = f"HTTP 429 (Missing zero-usage confirmation after {attempts_made} attempts; preserved unresolved)."
                            break
                        retries += 1
                        last_error = f"HTTP 429: Rate limit backoff attempt {retries}"
                        time.sleep(backoff ** retries)

                    elif resp.status_code in (400, 401, 403, 404):
                        latency_ms = (time.monotonic() - request_start_time) * 1000.0
                        failure_classification = _classify_failed_response_billing(
                            resp, model, self.config.quota_units_per_usd, status_override=resp.status_code, api_protocol=wire_protocol
                        )
                        outcome = failure_classification["outcome"]
                        err_body = _sanitize_error_body(resp.text, api_key=self.config.floodgate_api_key)
                        if outcome == "ZERO_BILLED":
                            last_error = f"HTTP {resp.status_code} (Non-billable client error): {err_body}"
                        elif outcome == "PARTIAL_BILLED":
                            last_error = f"HTTP {resp.status_code} (Partial generation billed): {err_body}"
                        else:
                            last_error = f"HTTP {resp.status_code} (Ambiguous billing telemetry): {err_body}"
                        break

                    else:
                        latency_ms = (time.monotonic() - request_start_time) * 1000.0
                        # HTTP 422, 500, 502, 503, 504, 524, 3xx: NEVER retry automatically; classify A / B / C accurately
                        failure_classification = _classify_failed_response_billing(
                            resp, model, self.config.quota_units_per_usd, status_override=resp.status_code, api_protocol=wire_protocol
                        )
                        outcome = failure_classification["outcome"]
                        err_body = _sanitize_error_body(resp.text, api_key=self.config.floodgate_api_key)
                        if outcome == "ZERO_BILLED":
                            last_error = (
                                f"HTTP {resp.status_code} (Failed before billable generation; authoritative $0.00): "
                                f"{err_body}"
                            )
                        elif outcome == "PARTIAL_BILLED":
                            last_error = (
                                f"HTTP {resp.status_code} (Partial generation billed ${failure_classification['confirmed_cost_usd']:.6f}): "
                                f"{err_body}"
                            )
                        else:
                            last_error = f"HTTP {resp.status_code} (Ambiguous provider failure): {err_body}"
                        break

                except requests.exceptions.Timeout as e:
                    latency_ms = (time.monotonic() - request_start_time) * 1000.0
                    if cancel_event is not None and cancel_event.is_set():
                        last_error = "Cancelled by owner during request"
                        if isinstance(self.last_http_diagnostics, dict):
                            self.last_http_diagnostics["cancelled_by_owner"] = True
                            self.last_http_diagnostics["upstream_close_attempted"] = True
                            self.last_http_diagnostics["upstream_confirmed_terminated"] = False
                        break
                    last_error = f"Timeout error (Ambiguous outcome): {redact_sensitive_text(e, api_key=self.config.floodgate_api_key)}"
                    if isinstance(self.last_http_diagnostics, dict):
                        self.last_http_diagnostics["timeout_error"] = last_error
                    break
                except requests.exceptions.RequestException as e:
                    latency_ms = (time.monotonic() - request_start_time) * 1000.0
                    if cancel_event is not None and cancel_event.is_set():
                        last_error = "Cancelled by owner (upstream HTTP connection closed locally)"
                        if isinstance(self.last_http_diagnostics, dict):
                            self.last_http_diagnostics["cancelled_by_owner"] = True
                            self.last_http_diagnostics["upstream_close_attempted"] = True
                            self.last_http_diagnostics["upstream_confirmed_terminated"] = False
                        break
                    clean_exc = redact_sensitive_text(e, api_key=self.config.floodgate_api_key)
                    if use_streaming and _is_wrapped_read_timeout(e) and time.monotonic() >= overall_deadline_mono:
                        # The read timeout is clamped to the overall deadline, so when the deadline has passed it is
                        # the limit that ended the attempt, whichever timer fired first (outcome unchanged).
                        last_error = (f"Streaming monotonic overall deadline exceeded ({timeout_seconds:.1f}s; "
                                      f"read timeout at the deadline) (Ambiguous outcome): {clean_exc}")
                    elif use_streaming and _is_wrapped_read_timeout(e):
                        last_error = f"Streaming read timeout error (Ambiguous outcome): {clean_exc}"
                    else:
                        last_error = f"Network request error (Ambiguous outcome): {clean_exc}"
                    if isinstance(self.last_http_diagnostics, dict):
                        self.last_http_diagnostics["network_error"] = last_error
                    break
                except Exception as e:
                    latency_ms = (time.monotonic() - request_start_time) * 1000.0
                    if cancel_event is not None and cancel_event.is_set():
                        last_error = "Cancelled by owner (stream aborted locally)"
                        if isinstance(self.last_http_diagnostics, dict):
                            self.last_http_diagnostics["cancelled_by_owner"] = True
                            self.last_http_diagnostics["upstream_close_attempted"] = True
                            self.last_http_diagnostics["upstream_confirmed_terminated"] = False
                        break
                    last_error = (
                        f"Post-dispatch unexpected error (Ambiguous outcome): "
                        f"{type(e).__name__}: {redact_sensitive_text(e, api_key=self.config.floodgate_api_key)}"
                    )
                    if isinstance(self.last_http_diagnostics, dict):
                        self.last_http_diagnostics["unexpected_error"] = last_error
                    break
                finally:
                    with resp_lock:
                        active_resp_ref["resp"] = None
                    in_flight.forget()
                    if sse_recorder is not None and isinstance(self.last_http_diagnostics, dict):
                        if self.last_http_diagnostics.get("sse_evidence") is None:
                            self.last_http_diagnostics["sse_evidence"] = sse_recorder.snapshot()
                    if resp is not None and hasattr(resp, "close"):
                        try:
                            resp.close()
                            if isinstance(self.last_http_diagnostics, dict):
                                self.last_http_diagnostics["connection_closed"] = True
                        except Exception:
                            pass

        # Settle failed, partial-generation billed, or unresolved reservation
        outcome = failure_classification["outcome"]
        fallback_cost_usd = micro_usd_to_usd(worst_case_micro_usd) if worst_case_micro_usd else 0.50
        usage_part = failure_classification.get("usage") or {}

        if outcome == "ZERO_BILLED":
            if db and reservation_id:
                db.settle_reservation(
                    reservation_id=reservation_id,
                    status="RELEASED",
                    actual_billed_micro_usd=0,
                    run_id=None
                )
            run_status = "failed"
            cost_obj = CostBreakdown(
                list_price_input_rate=model.input_rate_per_m,
                list_price_output_rate=model.output_rate_per_m,
                estimated_cost_usd=0.0,
                actual_billed_cost_usd=0.0,
                billed_quota_units=failure_classification.get("billed_quota_units"),
                is_actual_billed=True
            )
        elif outcome == "PARTIAL_BILLED":
            confirmed_partial = float(failure_classification["confirmed_cost_usd"])
            if db and reservation_id:
                partial_micro = usd_to_micro_usd_ceiling(confirmed_partial)
                db.settle_reservation(
                    reservation_id=reservation_id,
                    status="COMMITTED",
                    actual_billed_micro_usd=partial_micro,
                    run_id=None
                )
            run_status = "failed"
            cost_obj = CostBreakdown(
                list_price_input_rate=model.input_rate_per_m,
                list_price_output_rate=model.output_rate_per_m,
                estimated_cost_usd=failure_classification.get("estimated_cost_usd"),
                actual_billed_cost_usd=confirmed_partial,
                billed_quota_units=failure_classification.get("billed_quota_units"),
                is_actual_billed=True
            )
        else:
            if db and reservation_id:
                db.settle_reservation(
                    reservation_id=reservation_id,
                    status="UNRESOLVED_LIABILITY",
                    actual_billed_micro_usd=None,
                    run_id=None
                )
            run_status = "failed_unresolved"
            cost_obj = CostBreakdown(
                list_price_input_rate=model.input_rate_per_m,
                list_price_output_rate=model.output_rate_per_m,
                estimated_cost_usd=failure_classification.get("estimated_cost_usd") or fallback_cost_usd,
                actual_billed_cost_usd=None,
                billed_quota_units=failure_classification.get("billed_quota_units"),
                is_actual_billed=False
            )

        return RunRecord(
            run_id=run_id,
            group=model.group,
            model_name=model.name,
            model_id=model_id_to_call,
            scenario_id=scenario.id,
            repetition_index=repetition_index,
            status=run_status,
            is_mock=False,
            is_cache_experiment=(cache_mode is not None),
            cache_mode=cache_mode,
            response_text=None,
            error_message=last_error or "Unknown failure",
            metrics=UsageMetrics(
                input_tokens=usage_part.get("input_tokens"),
                output_tokens=usage_part.get("output_tokens"),
                reasoning_tokens=usage_part.get("reasoning_tokens"),
                cache_read_tokens=usage_part.get("cache_read_tokens"),
                cache_write_tokens=usage_part.get("cache_write_tokens"),
                total_tokens=usage_part.get("total_tokens"),
                execution_latency_ms=latency_ms,
                request_errors=1,
                retry_count=retries
            ),
            cost=cost_obj,
            completed_at=datetime.utcnow().isoformat()
        )

