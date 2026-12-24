"""Approved Model Registry for AI Model Benchmark (Phase 1).

STRICT SCOPE:
Contains exactly 10 approved candidate models across Group A (4 Luna) and Group B (6 Sol).
No model can be added, replaced, substituted, or removed.
Unverified model IDs are marked as 'unresolved' until verified against Floodgate.
"""

from typing import Dict, List, Optional, Tuple, Any
import os
import re
import json
import math
import time
import hmac
import hashlib
from decimal import Decimal, InvalidOperation
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlparse, urljoin
import requests
from models import ModelCandidate
from config import BenchmarkConfig, setup_logger

logger = setup_logger("registry")

SUPPORTED_RATE_UNIT = "USD_PER_1M_TOKENS"
MAX_EVIDENCE_TTL_SECONDS = 86400 * 30  # 30 days hard ceiling
DEFAULT_FX_CATALOG_TTL_SECONDS = 300  # 5 minutes default for FX-derived Standard catalog rates
MAX_FX_EVIDENCE_TTL_SECONDS = 3600    # 1 hour hard freshness ceiling for payg/catalog FX schedules

OFFICIAL_FLOODGATE_HOSTS = {
    "api.floodgate.dev",
    "floodgate.dev",
    "www.floodgate.dev",
}
OFFICIAL_FLOODGATE_API_HOSTS = {
    "api.floodgate.dev",
}
OFFICIAL_FLOODGATE_PRICING_PAGE_URL = "https://floodgate.dev/pricing"
OFFICIAL_FLOODGATE_PAYG_CATALOG_URL = "https://floodgate.dev/api/payg/catalog"
OFFICIAL_FLOODGATE_QUOTA_PER_USD = 500000
APPROVED_PHASE1_ROUTING_GROUP = "Standard"

TRUSTED_SOURCE_TYPES = {
    "floodgate_api",
    "floodgate_pricing_page",
    "floodgate_payg_catalog",
}

RETIRED_CANDIDATE_IDS = {
    "qwen3.8-flash",
    "qwen-3.8-flash",
    "qwen3_8_flash",
}

CANONICAL_PROVIDER_MODEL_ALIASES: Dict[str, str] = {
    "claude-haiku-5-5": "claude-haiku-5.5",
    "claude-haiku-5.5": "claude-haiku-5.5",
    "claude-opus-5-5": "claude-opus-5.5",
    "claude-opus-5.5": "claude-opus-5.5",
}

CANONICAL_PROVIDER_MODEL_IDS: Dict[str, str] = {
    "claude-haiku-5.5": "claude-haiku-5-5",
    "claude-opus-5.5": "claude-opus-5-5",
}

RATE_UNIT_MULTIPLIERS: Dict[str, Decimal] = {
    "usd_per_1m_tokens": Decimal("1"),
    "usd_per_1m": Decimal("1"),
    "usd_per_1000000_tokens": Decimal("1"),
    "usd/1m_tokens": Decimal("1"),
    "usd/1m": Decimal("1"),
    "per_1m_tokens": Decimal("1"),
    "per_1m": Decimal("1"),
    "per_1000000_tokens": Decimal("1"),
    "1m_tokens": Decimal("1"),
    "1m": Decimal("1"),
    "usd_per_1k_tokens": Decimal("1000"),
    "usd_per_1k": Decimal("1000"),
    "usd/1k_tokens": Decimal("1000"),
    "usd/1k": Decimal("1000"),
    "per_1k_tokens": Decimal("1000"),
    "per_1k": Decimal("1000"),
    "1k_tokens": Decimal("1000"),
    "1k": Decimal("1000"),
    "usd_per_token": Decimal("1000000"),
    "usd/token": Decimal("1000000"),
    "per_token": Decimal("1000000"),
    "token": Decimal("1000000"),
}

ROUNDED_PRECISION_MARKERS = {"rounded", "approximate", "approx", "display", "estimated", "estimate"}
EXACT_PRECISION_MARKERS = {"exact", "full_precision", "authoritative_exact"}

UNTRUSTED_EVIDENCE_ORIGINS = {
    "operator_created",
    "operator",
    "operator_file",
    "local_file",
    "offline_file",
    "synthetic",
    "self_declared",
    "self-declared",
    "manual",
    "mock",
    "mock_simulation",
    "unauthenticated",
    "unverified",
    "user_observed",
    "user_observed_reference",
    "estimated",
    "heuristic",
}

TRUSTED_EVIDENCE_ORIGINS = {
    "floodgate_verified_catalog",
    "floodgate_provider_tariff_schedule",
    "floodgate_catalog_verified",
    "floodgate_api",
    "floodgate_pricing_page",
    "floodgate_payg_catalog",
}

TRUSTED_CATALOG_ID_ORIGINS = {
    "floodgate_catalog_id_only",
} | TRUSTED_EVIDENCE_ORIGINS

TRUSTED_TARIFF_PROVENANCES = {
    "floodgate_provider_tariff_schedule",
    "floodgate_catalog_verified",
    "floodgate_api_models_catalog",
    "floodgate_official_pricing_page",
    "floodgate_official_payg_catalog",
}

INVALID_MODEL_ID_PLACEHOLDERS = {
    "unresolved",
    "unknown",
    "none",
    "null",
    "n/a",
    "pending",
    "tbd",
    "<unresolved>",
}


def _is_valid_finite_number(val: Any) -> bool:
    """Returns True iff val is an int/float (not bool) and finite."""
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val))


def _is_valid_verified_model_id(model_id: Any) -> bool:
    """Returns True iff model_id is a non-empty, whitespace-free, non-placeholder string."""
    if not isinstance(model_id, str):
        return False
    stripped = model_id.strip()
    if not stripped or stripped != model_id:
        return False
    if any(ch.isspace() for ch in stripped):
        return False
    if stripped.lower() in INVALID_MODEL_ID_PLACEHOLDERS:
        return False
    return True

# Approved candidate definitions. Exactly 10 models (4 Group A + 6 Group B).
APPROVED_CANDIDATES: Dict[str, ModelCandidate] = {
    # -------------------------------------------------------------------------
    # GROUP A — LUNA COMPETITORS (Coordination, Tracking, Extraction, Routing)
    # -------------------------------------------------------------------------
    "gpt-6-luna": ModelCandidate(
        name="GPT-6 Luna",
        group="A",
        candidate_id="gpt-6-luna",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "deepseek-v4.1-flash": ModelCandidate(
        name="DeepSeek V4.1 Flash",
        group="A",
        candidate_id="deepseek-v4.1-flash",
        verified_model_id=None,
        is_verified=False,
        # User observed reference: 0.008279 / 0.008279 (Standard Route)
        input_rate_per_m=8.279,  # $0.008279 per 1k tokens = $8.279 per 1M tokens
        output_rate_per_m=8.279,
        cache_read_rate_per_m=2.07,
        cache_write_rate_per_m=8.279,
        pricing_source="user_observed_reference",
        pricing_notes="Observed Floodgate Standard Route reference 0.008279/1k tokens ($8.279/1M tokens)"
    ),
    "claude-haiku-5.5": ModelCandidate(
        name="Claude Haiku 5.5",
        group="A",
        candidate_id="claude-haiku-5.5",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "glm-5.3-flash": ModelCandidate(
        name="GLM-5.3 Flash",
        group="A",
        candidate_id="glm-5.3-flash",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),

    # -------------------------------------------------------------------------
    # GROUP B — SOL COMPETITORS (Reasoning, Decision-making, Technical Risks)
    # -------------------------------------------------------------------------
    "gpt-6.1-sol": ModelCandidate(
        name="GPT-6.1 Sol",
        group="B",
        candidate_id="gpt-6.1-sol",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "kimi-k3.1-pro": ModelCandidate(
        name="Kimi K3.1 Pro",
        group="B",
        candidate_id="kimi-k3.1-pro",
        verified_model_id=None,
        is_verified=False,
        # User observed reference: 0.05174 / 0.05174 (Standard Route)
        input_rate_per_m=51.74,  # $0.05174 per 1k tokens = $51.74 per 1M tokens
        output_rate_per_m=51.74,
        cache_read_rate_per_m=12.935,
        cache_write_rate_per_m=51.74,
        pricing_source="user_observed_reference",
        pricing_notes="Observed Floodgate Standard Route reference 0.05174/1k tokens ($51.74/1M tokens)"
    ),
    "claude-opus-5.5": ModelCandidate(
        name="Claude Opus 5.5",
        group="B",
        candidate_id="claude-opus-5.5",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "gpt-6-astra": ModelCandidate(
        name="GPT-6 Astra",
        group="B",
        candidate_id="gpt-6-astra",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "gpt-6.1-terra": ModelCandidate(
        name="GPT-6.1 Terra",
        group="B",
        candidate_id="gpt-6.1-terra",
        verified_model_id=None,
        is_verified=False,
        input_rate_per_m=None,
        output_rate_per_m=None,
        cache_read_rate_per_m=None,
        cache_write_rate_per_m=None,
        pricing_source="pending_catalog_verification",
        pricing_notes="Awaiting live Floodgate Standard Route catalog listing for exact unit rate"
    ),
    "gemini-4-argon": ModelCandidate(
        name="Gemini 4 Argon",
        group="B",
        candidate_id="gemini-4-argon",
        verified_model_id=None,
        is_verified=False,
        # User observed reference: 0.08279 / 0.08279 (Standard Route)
        input_rate_per_m=82.79,  # $0.08279 per 1k tokens = $82.79 per 1M tokens
        output_rate_per_m=82.79,
        cache_read_rate_per_m=20.697,
        cache_write_rate_per_m=82.79,
        pricing_source="user_observed_reference",
        pricing_notes="Observed Floodgate Standard Route reference 0.08279/1k tokens ($82.79/1M tokens)"
    ),
}

# Invariant validation: Exactly 10 models, 4 in A, 6 in B
assert len(APPROVED_CANDIDATES) == 10, f"Expected 10 approved candidates, got {len(APPROVED_CANDIDATES)}"
assert len([m for m in APPROVED_CANDIDATES.values() if m.group == "A"]) == 4, "Expected 4 Group A models"
assert len([m for m in APPROVED_CANDIDATES.values() if m.group == "B"]) == 6, "Expected 6 Group B models"


# =============================================================================
# CATALOG & OFFICIAL-SOURCE TARIFF EVIDENCE SPECIFICATION (F-03)
# =============================================================================
# 1. Official-Source Trust Architecture (Post Floodgate Support Clarification):
#    Floodgate does NOT offer an externally signed offline tariff file.
#    Authoritative model IDs and full-precision tariffs originate ONLY from
#    authenticated HTTPS retrieval against:
#      - Floodgate's official API (https://api.floodgate.dev/...)
#      - Floodgate's official pricing page (https://floodgate.dev/pricing),
#        ONLY when machine-readable full-precision exact rates are explicitly provided.
#    Rounded/display webpage prices must NEVER be used for hard budget enforcement.
#
# 2. Local Tamper-Evident Snapshot & Threat Boundary:
#    Official retrieval results, raw HTTP evidence, SHA-256 raw digest, and
#    source metadata are stored locally at `~/.config/ai_benchmark/catalog_evidence.json`
#    (or `BENCHMARK_CATALOG_EVIDENCE_PATH`) with POSIX 0600 permissions and sealed
#    with host-local HMAC-SHA256 (`operator.key`).
#    IMPORTANT: Local HMAC protects stored snapshot integrity on disk across
#    CLI/backend processes — it does NOT establish independent provider identity.
#    Arbitrary operator-written pricing files submitted offline are strictly
#    rejected with BLOCKED_EXTERNAL_VERIFICATION.
# =============================================================================


def get_catalog_evidence_path() -> Path:
    """Returns the path to the trustworthy catalog verification evidence file."""
    if os.getenv("BENCHMARK_CATALOG_EVIDENCE_PATH"):
        return Path(os.getenv("BENCHMARK_CATALOG_EVIDENCE_PATH"))
    config_dir = Path.home() / ".config" / "ai_benchmark"
    return config_dir / "catalog_evidence.json"


def compute_evidence_fingerprint(evidence: Dict[str, Any]) -> str:
    """Computes a canonical SHA-256 digest of catalog evidence payload (unkeyed helper)."""
    payload_copy = {k: v for k, v in evidence.items() if k not in ("sha256_fingerprint", "signature", "signature_algorithm")}
    canonical_json = json.dumps(payload_copy, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()


def compute_evidence_hmac(payload: Dict[str, Any], operator_secret: str) -> str:
    """Computes an authenticated HMAC-SHA256 signature over the canonical evidence payload.

    Protects local stored snapshot integrity between official HTTPS verification and
    execution; does NOT establish independent provider identity.
    Excludes signature fields ('signature', 'signature_algorithm', 'sha256_fingerprint')
    before serializing to canonical JSON.
    """
    if not operator_secret:
        raise ValueError("Operator secret required to compute evidence HMAC signature.")
    payload_copy = {
        k: v for k, v in payload.items()
        if k not in ("signature", "signature_algorithm", "sha256_fingerprint")
    }
    canonical_json = json.dumps(payload_copy, sort_keys=True, separators=(',', ':'))
    return hmac.new(
        operator_secret.strip().encode("utf-8"),
        canonical_json.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()


def validate_official_floodgate_url(
    url: Any,
    allowed_hosts: Optional[set] = None
) -> Tuple[bool, Optional[str]]:
    """Validates that a URL uses HTTPS on an exact official Floodgate host."""
    if not isinstance(url, str) or not url.strip():
        return False, "BLOCKED_EXTERNAL_VERIFICATION: Empty or non-string URL rejected."
    raw = url.strip()
    if any(ch.isspace() for ch in raw) or "\\" in raw:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: Malformed Floodgate URL '{raw}'."

    parsed = urlparse(raw)
    if parsed.scheme.lower() != "https":
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: Non-HTTPS transport rejected for URL '{raw}'."
    if parsed.username is not None or parsed.password is not None:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: URL userinfo rejected in '{raw}'."
    hostname = (parsed.hostname or "").lower()
    valid_hosts = allowed_hosts if allowed_hosts is not None else OFFICIAL_FLOODGATE_HOSTS
    if not hostname or hostname not in valid_hosts:
        return False, (
            f"BLOCKED_EXTERNAL_VERIFICATION: Untrusted origin '{hostname}' in URL '{raw}' "
            f"(expected official Floodgate HTTPS host in {sorted(valid_hosts)})."
        )
    try:
        port = parsed.port
    except ValueError:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: Invalid port in URL '{raw}'."
    if port is not None and port != 443:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: Non-standard TLS port {port} rejected in '{raw}'."
    return True, None


def _extract_response_body_and_type(resp: Any) -> Tuple[str, str]:
    """Safely extracts response body text and Content-Type from real or mocked HTTP responses."""
    raw_headers = getattr(resp, "headers", None)
    content_type = ""
    if isinstance(raw_headers, dict) or (
        raw_headers is not None and type(raw_headers).__name__ == "CaseInsensitiveDict"
    ):
        for hk, hv in raw_headers.items():
            if str(hk).lower() == "content-type" and isinstance(hv, str):
                content_type = hv
                break

    raw_text = getattr(resp, "text", None)
    if isinstance(raw_text, str):
        raw_body = raw_text
    else:
        raw_body = ""
        try:
            if hasattr(resp, "json") and callable(resp.json):
                parsed = resp.json()
                if isinstance(parsed, (dict, list)):
                    raw_body = json.dumps(parsed, sort_keys=True, separators=(",", ":"))
                    if not content_type:
                        content_type = "application/json"
        except Exception:
            raw_body = ""
    return raw_body, content_type


def _fetch_official_https_response(
    url: str,
    headers: Optional[Dict[str, str]] = None,
    session: Optional[Any] = None,
    allowed_hosts: Optional[set] = None,
    redirect_allowed_hosts: Optional[set] = None,
    max_redirects: int = 5
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """
    Performs HTTPS GET strictly against validated official Floodgate origins,
    validating every redirect hop and final response URL against untrusted origins.
    When SE_OFFLINE=true and no synthetic session is injected, fails closed without HTTP calls.
    """
    url_ok, url_err = validate_official_floodgate_url(url, allowed_hosts=allowed_hosts or OFFICIAL_FLOODGATE_HOSTS)
    if not url_ok:
        return None, url_err

    if os.getenv("SE_OFFLINE", "").lower() in ("1", "true", "yes") and session is None:
        return None, (
            "BLOCKED_EXTERNAL_VERIFICATION: Offline mode active (SE_OFFLINE=true); "
            "live network catalog/pricing queries are prohibited."
        )

    http_client = session or requests
    current_url = url.strip()
    req_headers = dict(headers or {})
    redirect_chain: List[Dict[str, Any]] = []
    valid_redirect_hosts = redirect_allowed_hosts or OFFICIAL_FLOODGATE_HOSTS

    for _ in range(max_redirects + 1):
        try:
            try:
                resp = http_client.get(current_url, headers=req_headers, timeout=15, allow_redirects=False)
            except TypeError:
                resp = http_client.get(current_url, headers=req_headers, timeout=15)
        except Exception as e:
            return None, f"BLOCKED_EXTERNAL_VERIFICATION: Official HTTPS request failed: {e}"

        history = getattr(resp, "history", None)
        if isinstance(history, (list, tuple)):
            for hop in history:
                hop_url = getattr(hop, "url", None)
                if isinstance(hop_url, str) and hop_url.strip():
                    h_ok, h_err = validate_official_floodgate_url(hop_url, allowed_hosts=valid_redirect_hosts)
                    if not h_ok:
                        return None, f"BLOCKED_UNTRUSTED_REDIRECT: {h_err}"
                hop_headers = getattr(hop, "headers", None)
                if isinstance(hop_headers, dict) or (
                    hop_headers is not None and type(hop_headers).__name__ == "CaseInsensitiveDict"
                ):
                    for hk, hv in hop_headers.items():
                        if str(hk).lower() == "location" and isinstance(hv, str) and hv.strip():
                            loc_url = urljoin(current_url, hv.strip())
                            l_ok, l_err = validate_official_floodgate_url(loc_url, allowed_hosts=valid_redirect_hosts)
                            if not l_ok:
                                return None, f"BLOCKED_UNTRUSTED_REDIRECT: {l_err}"

        status_code = getattr(resp, "status_code", None)
        if status_code in (301, 302, 303, 307, 308):
            resp_headers = getattr(resp, "headers", None)
            loc_val = None
            if isinstance(resp_headers, dict) or (
                resp_headers is not None and type(resp_headers).__name__ == "CaseInsensitiveDict"
            ):
                for hk, hv in resp_headers.items():
                    if str(hk).lower() == "location" and isinstance(hv, str):
                        loc_val = hv.strip()
                        break
            if not loc_val:
                return None, f"BLOCKED_EXTERNAL_VERIFICATION: HTTP {status_code} redirect missing Location header."
            next_url = urljoin(current_url, loc_val)
            next_ok, next_err = validate_official_floodgate_url(next_url, allowed_hosts=valid_redirect_hosts)
            if not next_ok:
                return None, f"BLOCKED_UNTRUSTED_REDIRECT: Redirect from '{current_url}' to '{next_url}' blocked ({next_err})"
            redirect_chain.append({"from_url": current_url, "to_url": next_url, "status_code": status_code})
            if urlparse(next_url).hostname != urlparse(current_url).hostname:
                req_headers = {k: v for k, v in req_headers.items() if k.lower() != "authorization"}
            current_url = next_url
            continue

        raw_resp_url = getattr(resp, "url", None)
        if isinstance(raw_resp_url, str) and raw_resp_url.strip():
            fin_ok, fin_err = validate_official_floodgate_url(raw_resp_url, allowed_hosts=valid_redirect_hosts)
            if not fin_ok:
                return None, f"BLOCKED_UNTRUSTED_REDIRECT: Final URL '{raw_resp_url}' rejected ({fin_err})"
            final_url = raw_resp_url.strip()
        else:
            final_url = current_url

        raw_body, content_type = _extract_response_body_and_type(resp)
        retrieved_at = int(time.time())
        return {
            "status_code": status_code,
            "source_url": url.strip(),
            "final_url": final_url,
            "redirect_chain": redirect_chain,
            "content_type": content_type,
            "raw_body": raw_body,
            "raw_sha256": hashlib.sha256(raw_body.encode("utf-8")).hexdigest(),
            "retrieved_at_timestamp": retrieved_at,
            "resp": resp,
        }, None

    return None, f"BLOCKED_EXTERNAL_VERIFICATION: Exceeded maximum official HTTP redirects ({max_redirects})."


def _parse_iso_or_epoch_timestamp(val: Any) -> Optional[int]:
    """Parses an integer epoch timestamp or ISO-8601 UTC timestamp string."""
    if isinstance(val, int) and not isinstance(val, bool):
        return val
    if isinstance(val, str) and val.strip():
        s = val.strip()
        if re.fullmatch(r"\d+", s):
            return int(s)
        try:
            iso = s[:-1] + "+00:00" if s.endswith("Z") else s
            dt = datetime.fromisoformat(iso)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return int(dt.timestamp())
        except Exception:
            return None
    return None


def _normalize_rate_unit(unit_raw: Any) -> Optional[Tuple[str, Decimal]]:
    """Normalizes an explicit USD-per-token pricing unit to USD_PER_1M_TOKENS multiplier."""
    if not isinstance(unit_raw, str) or not unit_raw.strip():
        return None
    key = re.sub(r"[\s\-]+", "_", unit_raw.strip().lower()).replace(",", "")
    key = key.replace("_/_", "/")
    mult = RATE_UNIT_MULTIPLIERS.get(key)
    if mult is None:
        return None
    return SUPPORTED_RATE_UNIT, mult


def _format_decimal_plain(val: Decimal) -> str:
    """Formats a finite Decimal without scientific notation or redundant trailing fractional zeros."""
    norm = val.normalize()
    if norm == 0:
        return "0"
    rendered = format(norm, "f")
    if "." in rendered:
        rendered = rendered.rstrip("0").rstrip(".")
    return rendered or "0"


def _parse_exact_rate_decimal_exact(
    raw_val: Any,
    multiplier: Decimal = Decimal("1"),
    allow_zero: bool = False
) -> Tuple[Optional[Decimal], str, Optional[str]]:
    """
    Parses a single billing value into exact Decimal USD_PER_1M_TOKENS (or USD for floors).
    Returns (rate_decimal_or_None, precision_tag, error_or_None) where precision_tag is
    'exact', 'rounded', 'missing', or 'malformed'.
    """
    if raw_val is None:
        return None, "missing", None
    if isinstance(raw_val, bool):
        return None, "malformed", "Boolean value is invalid as pricing rate."

    dec_val: Optional[Decimal] = None
    if isinstance(raw_val, Decimal):
        if not raw_val.is_finite():
            return None, "malformed", f"Non-finite Decimal rate '{raw_val}'."
        dec_val = raw_val
    elif isinstance(raw_val, (int, float)):
        f_raw = float(raw_val)
        if not math.isfinite(f_raw):
            return None, "malformed", f"Non-finite rate value '{raw_val}'."
        try:
            dec_val = Decimal(str(raw_val))
        except InvalidOperation:
            return None, "malformed", f"Malformed numeric rate '{raw_val}'."
    elif isinstance(raw_val, str):
        s = raw_val.strip()
        if not s:
            return None, "missing", None
        lower_s = s.lower()
        if any(tok in lower_s for tok in ("~", "≈", "approx", "est", "about", "round")):
            return None, "rounded", f"Rounded or approximate display rate '{raw_val}' rejected for exact tariffs."
        if "+" in s and not re.search(r"[eE]\+\d+$", s):
            return None, "rounded", f"Rounded or approximate display rate '{raw_val}' rejected for exact tariffs."
        if not re.fullmatch(r"\d+(?:\.\d+)?(?:[eE][+-]?\d+)?", s):
            return None, "malformed", f"Malformed rate string '{raw_val}' (expected unformatted decimal)."
        try:
            dec_val = Decimal(s)
        except InvalidOperation:
            return None, "malformed", f"Invalid decimal rate '{raw_val}'."
    else:
        return None, "malformed", f"Unsupported rate type '{type(raw_val).__name__}'."

    if not dec_val.is_finite():
        return None, "malformed", f"Non-finite rate value '{raw_val}'."

    scaled = dec_val * multiplier
    if not scaled.is_finite() or scaled > Decimal("10000"):
        return None, "malformed", f"Rate out of bounds ({scaled} USD/1M)."
    if allow_zero:
        if scaled < Decimal("0"):
            return None, "malformed", f"Negative rate ({scaled}) rejected."
    else:
        if scaled <= Decimal("0"):
            return None, "malformed", f"Non-positive rate ({scaled}) rejected."
    return scaled, "exact", None


def _parse_exact_rate_decimal(
    raw_val: Any,
    multiplier: Decimal = Decimal("1"),
    allow_zero: bool = False
) -> Tuple[Optional[float], str, Optional[str]]:
    """
    Parses a single rate value into USD_PER_1M_TOKENS float via exact Decimal normalization.
    Returns (rate_float_or_None, precision_tag, error_or_None).
    """
    scaled_dec, prec, err = _parse_exact_rate_decimal_exact(
        raw_val=raw_val,
        multiplier=multiplier,
        allow_zero=allow_zero,
    )
    if scaled_dec is None:
        return None, prec, err
    scaled_float = float(scaled_dec)
    if not math.isfinite(scaled_float):
        return None, "malformed", f"Rate out of float bounds ({scaled_dec})."
    return scaled_float, prec, None


def _match_candidate_id(raw_id: Any, cand_map: Dict[str, ModelCandidate]) -> Optional[str]:
    """Matches an official catalog model identifier to an approved candidate slug strictly."""
    if not _is_valid_verified_model_id(raw_id):
        return None
    lower_raw = raw_id.lower()
    if lower_raw in RETIRED_CANDIDATE_IDS:
        return None
    if raw_id in cand_map:
        return raw_id
    aliased = CANONICAL_PROVIDER_MODEL_ALIASES.get(lower_raw)
    if aliased and aliased in cand_map:
        return aliased
    for cid, cand in cand_map.items():
        norm_name = cand.name.lower().replace(" ", "-").replace(".", "-")
        if lower_raw == cid.lower() or lower_raw == norm_name:
            return cid
    return None


def _canonical_provider_id_for_candidate(candidate_id: str) -> str:
    """Returns canonical Floodgate catalog provider ID for an internal candidate slug."""
    return CANONICAL_PROVIDER_MODEL_IDS.get(candidate_id, candidate_id)


def _validate_approved_roster_map(cand_map: Dict[str, ModelCandidate]) -> Optional[str]:
    """Ensures candidate map matches the 10-model Phase 1 approved roster without retired models."""
    if not isinstance(cand_map, dict):
        return "BLOCKED_ROSTER_POLICY: Candidate map must be a dictionary."
    retired_hits = [k for k in cand_map if str(k).lower() in RETIRED_CANDIDATE_IDS]
    if retired_hits:
        return (
            f"BLOCKED_ROSTER_POLICY: Retired candidate(s) {retired_hits} rejected; "
            "qwen3.8-flash was retired from Phase 1."
        )
    if set(cand_map.keys()) != set(APPROVED_CANDIDATES.keys()):
        return (
            f"BLOCKED_ROSTER_POLICY: Roster mismatch ({len(cand_map)} models); "
            f"Phase 1 requires strictly the {len(APPROVED_CANDIDATES)} approved candidates."
        )
    return None


def _check_payload_untrusted_flags(obj: Any) -> Optional[str]:
    """Detects self-declared, operator-created, synthetic, or untrusted origin markers."""
    if not isinstance(obj, dict):
        return None
    if bool(obj.get("operator_created")) or bool(obj.get("synthetic")) or bool(obj.get("self_declared")):
        return "Untrusted evidence rejected: operator_created/synthetic/self_declared flag is set."
    for key in ("evidence_origin", "origin", "tariff_provenance", "source"):
        raw = str(obj.get(key) or "").strip().lower()
        if raw in UNTRUSTED_EVIDENCE_ORIGINS:
            return f"Untrusted origin/provenance '{raw}' cannot establish official Floodgate tariffs."
    return None


def _extract_json_payload_from_response(
    raw_body: str,
    source_type: str,
    content_type: str = ""
) -> Tuple[Optional[Dict[str, Any]], str, Optional[str]]:
    """
    Extracts structured JSON object from an official API or pricing page response.
    Plain HTML webpage tables without an embedded structured JSON schedule are classified
    strictly as 'rounded' display-only webpage evidence (never exact rates).
    Returns (parsed_dict_or_None, kind_tag, error_or_None).
    """
    body_stripped = (raw_body or "").strip()
    if not body_stripped:
        return None, "empty", "Empty official response body."

    if body_stripped.startswith("{"):
        try:
            obj = json.loads(body_stripped)
            if isinstance(obj, dict):
                return obj, "json", None
        except Exception as e:
            return None, "malformed", f"Malformed JSON payload: {e}"
        return None, "malformed", "Expected JSON object root."

    if source_type == "floodgate_pricing_page" and ("<" in body_stripped or "html" in content_type.lower()):
        scripts = re.findall(
            r"<script[^>]*type=[\"']application/json[\"'][^>]*>(.*?)</script>",
            body_stripped,
            flags=re.IGNORECASE | re.DOTALL,
        )
        for script_body in scripts:
            try:
                obj = json.loads(script_body.strip())
            except Exception:
                continue
            if isinstance(obj, dict) and any(k in obj for k in ("models", "data", "tariffs", "prices")):
                return obj, "embedded_json", None
        return None, "html_display_only", (
            "BLOCKED_EXTERNAL_VERIFICATION: Official pricing webpage HTML display prices cannot be "
            "treated as authoritative full-precision rates for hard budget calculations."
        )

    return None, "malformed", f"Unrecognized {source_type} response format."


def _parse_context_tiers(
    raw_tiers: Any,
    unit_mult: Decimal = Decimal("1"),
) -> Tuple[Optional[Tuple[Dict[str, Any], ...]], Optional[str]]:
    """Parses and validates optional context_tiers step multipliers or per-tier rates."""
    if raw_tiers is None or raw_tiers == []:
        return (), None
    if not isinstance(raw_tiers, (list, tuple)):
        return None, "Malformed context_tiers specification (expected array of tier objects)."

    parsed_tiers: List[Dict[str, Any]] = []
    prev_step_max = 0
    for idx, tier in enumerate(raw_tiers):
        if not isinstance(tier, dict):
            return None, f"Malformed non-object context_tier at index {idx}."
        untrusted_err = _check_payload_untrusted_flags(tier)
        if untrusted_err:
            return None, untrusted_err

        min_tok: Optional[int] = None
        max_tok: Optional[int] = None
        for mk in ("min_tokens", "min_context_tokens", "threshold_tokens", "from_tokens", "min"):
            if mk in tier and tier[mk] is not None:
                val = tier[mk]
                if isinstance(val, bool) or not isinstance(val, int) or val < 0:
                    return None, f"Invalid integer {mk}={val} in context_tiers[{idx}]."
                min_tok = val
                break
        if min_tok is None and tier.get("gt_tokens") is not None:
            gt_val = tier["gt_tokens"]
            if isinstance(gt_val, bool) or not isinstance(gt_val, int) or gt_val < 0:
                return None, f"Invalid integer gt_tokens={gt_val} in context_tiers[{idx}]."
            min_tok = gt_val + 1

        if min_tok is not None:
            for xk in ("max_tokens", "max_context_tokens", "up_to_tokens", "to_tokens", "lte_tokens", "max"):
                if xk in tier and tier[xk] is not None:
                    val = tier[xk]
                    if isinstance(val, bool) or not isinstance(val, int) or val < min_tok:
                        return None, f"Invalid integer {xk}={val} (< {min_tok}) in context_tiers[{idx}]."
                    max_tok = val
                    break
        elif tier.get("step_size") is not None:
            step_val = tier["step_size"]
            if isinstance(step_val, bool) or not isinstance(step_val, int) or step_val <= 0:
                return None, f"Invalid integer step_size={step_val} in context_tiers[{idx}]."
            if idx > 0 and step_val <= prev_step_max:
                return None, f"Non-increasing step_size={step_val} (<= {prev_step_max}) in context_tiers[{idx}]."
            min_tok = 0 if idx == 0 else prev_step_max + 1
            max_tok = step_val
            prev_step_max = step_val
        else:
            return None, f"Missing min_tokens or step_size threshold in context_tiers[{idx}]."

        norm_tier: Dict[str, Any] = {
            "min_tokens": min_tok,
            "max_tokens": max_tok,
        }

        has_pricing_field = False
        mult_fields = (
            ("multiplier", ("multiplier",)),
            ("input_multiplier", ("input_multiplier", "prompt_multiplier", "inputMultiplier", "promptMultiplier", "prompt_step_ratio")),
            ("output_multiplier", ("output_multiplier", "completion_multiplier", "outputMultiplier", "completionMultiplier", "completion_step_ratio")),
            ("cache_read_multiplier", ("cache_read_multiplier", "cacheReadMultiplier", "cache_step_ratio")),
            ("cache_write_multiplier", ("cache_write_multiplier", "cacheCreationMultiplier", "cacheWriteMultiplier", "cache_step_ratio")),
            ("cache_write_1h_multiplier", ("cache_write_1h_multiplier", "cacheCreation1hMultiplier", "cacheWrite1hMultiplier", "cache_step_ratio")),
        )
        for dest_key, src_keys in mult_fields:
            for sk in src_keys:
                if sk in tier:
                    if tier[sk] is None:
                        return None, f"Null {sk} in context_tiers[{idx}]."
                    m_dec, m_prec, m_err = _parse_exact_rate_decimal_exact(
                        tier[sk], multiplier=Decimal("1"), allow_zero=False
                    )
                    if m_prec == "rounded" or m_err or m_dec is None:
                        return None, m_err or f"Invalid {sk} in context_tiers[{idx}]."
                    norm_tier[dest_key] = _format_decimal_plain(m_dec)
                    has_pricing_field = True
                    break

        rate_fields = (
            ("input_rate_per_m", (("input_rate_per_m", Decimal("1")), ("inputPrice", unit_mult), ("promptPrice", unit_mult), ("input_price", unit_mult), ("prompt_price", unit_mult), ("input", unit_mult), ("prompt", unit_mult)), False),
            ("output_rate_per_m", (("output_rate_per_m", Decimal("1")), ("completionPrice", unit_mult), ("outputPrice", unit_mult), ("completion_price", unit_mult), ("output_price", unit_mult), ("output", unit_mult), ("completion", unit_mult)), False),
            ("cache_read_rate_per_m", (("cache_read_rate_per_m", Decimal("1")), ("cacheReadPrice", unit_mult), ("cache_read_price", unit_mult), ("cache_read", unit_mult)), True),
            ("cache_write_rate_per_m", (("cache_write_rate_per_m", Decimal("1")), ("cacheCreationPrice", unit_mult), ("cache_creation_price", unit_mult), ("cacheWritePrice", unit_mult), ("cache_write_price", unit_mult), ("cache_write", unit_mult)), True),
            ("cache_write_1h_rate_per_m", (("cache_write_1h_rate_per_m", Decimal("1")), ("cacheCreation1hPrice", unit_mult), ("cache_creation_1h_price", unit_mult), ("cacheWrite1hPrice", unit_mult), ("cache_write_1h_price", unit_mult), ("cache_write_1h", unit_mult)), True),
            ("minimum_usd", (("minimum_usd", Decimal("1")), ("minimumUsd", Decimal("1")), ("min_usd", Decimal("1"))), True),
        )
        for dest_key, src_specs, allow_zero in rate_fields:
            for sk, sk_mult in src_specs:
                if sk in tier:
                    if tier[sk] is None:
                        return None, f"Null {sk} in context_tiers[{idx}]."
                    r_dec, r_prec, r_err = _parse_exact_rate_decimal_exact(
                        tier[sk], multiplier=sk_mult, allow_zero=allow_zero
                    )
                    if r_prec == "rounded" or r_err or r_dec is None:
                        return None, r_err or f"Invalid {sk} in context_tiers[{idx}]."
                    norm_tier[dest_key] = _format_decimal_plain(r_dec)
                    has_pricing_field = True
                    break

        if not has_pricing_field:
            return None, f"Ambiguous context_tiers[{idx}] without multiplier or explicit tier tariff."

        parsed_tiers.append(norm_tier)

    return tuple(parsed_tiers), None


def _parse_single_model_pricing(
    entry: Dict[str, Any],
    root_unit: Any,
    root_precision_str: str,
    root_exact_flag: Any,
    root_rounded_flag: Any
) -> Dict[str, Any]:
    """Parses pricing metadata for one model entry, enforcing unit & full-precision rules."""
    pricing_block = (
        entry.get("pricing")
        or entry.get("tariff")
        or entry.get("tariffs")
        or entry.get("rates")
    )
    has_direct_rate_keys = any(
        k in entry
        for k in (
            "input_rate_per_m", "output_rate_per_m",
            "input_per_1m", "output_per_1m",
            "input_per_m", "output_per_m",
            "input_rate_per_1k", "output_rate_per_1k",
            "input_per_1k", "output_per_1k",
            "input_usd_per_token", "output_usd_per_token",
            "prompt_rate_per_m", "completion_rate_per_m",
            "inputPrice", "promptPrice", "outputPrice", "completionPrice",
            "input", "output", "prompt", "completion",
        )
    )
    if pricing_block is None and not has_direct_rate_keys:
        return {"has_pricing": False}

    block = pricing_block if isinstance(pricing_block, dict) else entry
    if pricing_block is not None and not isinstance(pricing_block, dict):
        return {"has_pricing": True, "status": "malformed", "error": "Pricing field must be an object."}

    untrusted_err = _check_payload_untrusted_flags(block)
    if untrusted_err:
        return {"has_pricing": True, "status": "malformed", "error": untrusted_err}

    m_prec = str(block.get("rate_precision") or block.get("precision") or root_precision_str or "").strip().lower()
    m_exact = block.get("exact") if "exact" in block else root_exact_flag
    m_rounded = block.get("is_rounded") if "is_rounded" in block else block.get("rounded", root_rounded_flag)
    if (
        m_rounded is True
        or m_exact is False
        or m_prec in ROUNDED_PRECISION_MARKERS
        or (m_prec and m_prec not in EXACT_PRECISION_MARKERS)
    ):
        return {
            "has_pricing": True,
            "status": "rounded",
            "error": "BLOCKED_EXTERNAL_VERIFICATION: Model tariff marked rounded/display/non-exact.",
        }

    raw_unit = (
        block.get("rate_unit")
        or block.get("unit")
        or block.get("billing_unit")
        or entry.get("rate_unit")
        or entry.get("unit")
        or root_unit
    )
    norm_unit = _normalize_rate_unit(raw_unit)
    if norm_unit is None:
        return {
            "has_pricing": True,
            "status": "malformed",
            "error": f"Missing or unsupported pricing rate unit '{raw_unit}'.",
        }
    _, unit_mult = norm_unit

    def _pick_rate_key(aliases: Tuple[Tuple[str, Optional[Decimal]], ...]) -> Tuple[Optional[Any], Optional[Decimal], Optional[str]]:
        for key_name, implied_mult in aliases:
            if key_name in block:
                if block[key_name] is None:
                    return None, None, f"Explicit null pricing value for '{key_name}' rejected."
                if implied_mult is not None and implied_mult != unit_mult:
                    return None, None, f"Pricing field '{key_name}' conflicts with declared unit '{raw_unit}'."
                return block[key_name], (implied_mult or unit_mult), None
        return None, unit_mult, None

    in_raw, in_mult, in_key_err = _pick_rate_key((
        ("input_rate_per_m", Decimal("1")),
        ("input_per_1m", Decimal("1")),
        ("input_per_m", Decimal("1")),
        ("input_rate_per_1k", Decimal("1000")),
        ("input_per_1k", Decimal("1000")),
        ("input_usd_per_token", Decimal("1000000")),
        ("prompt_rate_per_m", Decimal("1")),
        ("inputPrice", None),
        ("promptPrice", None),
        ("input_price", None),
        ("prompt_price", None),
        ("input", None),
        ("prompt", None),
    ))
    if in_key_err:
        return {"has_pricing": True, "status": "malformed", "error": in_key_err}

    out_raw, out_mult, out_key_err = _pick_rate_key((
        ("output_rate_per_m", Decimal("1")),
        ("output_per_1m", Decimal("1")),
        ("output_per_m", Decimal("1")),
        ("output_rate_per_1k", Decimal("1000")),
        ("output_per_1k", Decimal("1000")),
        ("output_usd_per_token", Decimal("1000000")),
        ("completion_rate_per_m", Decimal("1")),
        ("completionPrice", None),
        ("outputPrice", None),
        ("completion_price", None),
        ("output_price", None),
        ("output", None),
        ("completion", None),
    ))
    if out_key_err:
        return {"has_pricing": True, "status": "malformed", "error": out_key_err}

    cr_raw, cr_mult, cr_key_err = _pick_rate_key((
        ("cache_read_rate_per_m", Decimal("1")),
        ("cache_read_per_1m", Decimal("1")),
        ("cache_read_per_1k", Decimal("1000")),
        ("cache_read_usd_per_token", Decimal("1000000")),
        ("cacheReadPrice", None),
        ("cache_read_price", None),
        ("cachedInputPrice", None),
        ("cached_input_price", None),
        ("cached_input", None),
        ("cache_read", None),
    ))
    if cr_key_err:
        return {"has_pricing": True, "status": "malformed", "error": cr_key_err}

    cw_raw, cw_mult, cw_key_err = _pick_rate_key((
        ("cache_write_rate_per_m", Decimal("1")),
        ("cache_write_per_1m", Decimal("1")),
        ("cache_write_per_1k", Decimal("1000")),
        ("cache_write_usd_per_token", Decimal("1000000")),
        ("cacheCreationPrice", None),
        ("cache_creation_price", None),
        ("cacheWritePrice", None),
        ("cache_write_price", None),
        ("cache_write", None),
    ))
    if cw_key_err:
        return {"has_pricing": True, "status": "malformed", "error": cw_key_err}

    cw1h_raw, cw1h_mult, cw1h_key_err = _pick_rate_key((
        ("cache_write_1h_rate_per_m", Decimal("1")),
        ("cache_write_1h_per_1m", Decimal("1")),
        ("cache_write_1h_usd_per_token", Decimal("1000000")),
        ("cacheCreation1hPrice", None),
        ("cache_creation_1h_price", None),
        ("cacheWrite1hPrice", None),
        ("cache_write_1h_price", None),
        ("cache_write_1h", None),
    ))
    if cw1h_key_err:
        return {"has_pricing": True, "status": "malformed", "error": cw1h_key_err}

    min_raw = None
    for min_k in ("minimum_usd", "minimumUsd", "min_usd", "minimum_charge_usd", "min_charge_usd"):
        if min_k in block:
            if block[min_k] is None:
                return {"has_pricing": True, "status": "malformed", "error": f"Explicit null minimum charge '{min_k}' rejected."}
            min_raw = block[min_k]
            break

    in_dec, in_prec, in_err = _parse_exact_rate_decimal_exact(in_raw, in_mult, allow_zero=False)
    out_dec, out_prec, out_err = _parse_exact_rate_decimal_exact(out_raw, out_mult, allow_zero=False)
    if in_prec == "rounded" or out_prec == "rounded":
        return {
            "has_pricing": True,
            "status": "rounded",
            "error": f"BLOCKED_EXTERNAL_VERIFICATION: {in_err or out_err}",
        }
    if in_err or out_err or in_dec is None or out_dec is None:
        return {
            "has_pricing": True,
            "status": "malformed",
            "error": in_err or out_err or "Missing required input or output tariff rate.",
        }

    cr_dec, cr_prec, cr_err = _parse_exact_rate_decimal_exact(cr_raw, cr_mult, allow_zero=True)
    cw_dec, cw_prec, cw_err = _parse_exact_rate_decimal_exact(cw_raw, cw_mult, allow_zero=True)
    cw1h_dec, cw1h_prec, cw1h_err = _parse_exact_rate_decimal_exact(cw1h_raw, cw1h_mult, allow_zero=True)
    min_dec, min_prec, min_err = _parse_exact_rate_decimal_exact(min_raw, Decimal("1"), allow_zero=True)
    if cr_prec == "rounded" or cw_prec == "rounded" or cw1h_prec == "rounded" or min_prec == "rounded":
        return {
            "has_pricing": True,
            "status": "rounded",
            "error": f"BLOCKED_EXTERNAL_VERIFICATION: {cr_err or cw_err or cw1h_err or min_err}",
        }
    if cr_err or cw_err or cw1h_err or min_err:
        return {"has_pricing": True, "status": "malformed", "error": cr_err or cw_err or cw1h_err or min_err}

    raw_tiers = block.get("context_tiers") if "context_tiers" in block else (block.get("contextTiers") or entry.get("context_tiers") or entry.get("contextTiers"))
    parsed_tiers, tier_err = _parse_context_tiers(raw_tiers, unit_mult=unit_mult)
    if tier_err:
        return {"has_pricing": True, "status": "malformed", "error": tier_err}

    exact_decimals: Dict[str, str] = {
        "input_rate_per_m": _format_decimal_plain(in_dec),
        "output_rate_per_m": _format_decimal_plain(out_dec),
    }
    if cr_dec is not None:
        exact_decimals["cache_read_rate_per_m"] = _format_decimal_plain(cr_dec)
    if cw_dec is not None:
        exact_decimals["cache_write_rate_per_m"] = _format_decimal_plain(cw_dec)
    if cw1h_dec is not None:
        exact_decimals["cache_write_1h_rate_per_m"] = _format_decimal_plain(cw1h_dec)
    if min_dec is not None:
        exact_decimals["minimum_usd"] = _format_decimal_plain(min_dec)

    return {
        "has_pricing": True,
        "status": "exact",
        "explicit_exact": (m_exact is True or m_prec in EXACT_PRECISION_MARKERS),
        "input_rate_per_m": float(in_dec),
        "output_rate_per_m": float(out_dec),
        "cache_read_rate_per_m": float(cr_dec) if cr_dec is not None else None,
        "cache_write_rate_per_m": float(cw_dec) if cw_dec is not None else None,
        "cache_write_1h_rate_per_m": float(cw1h_dec) if cw1h_dec is not None else None,
        "minimum_usd": float(min_dec) if min_dec is not None else None,
        "context_tiers": parsed_tiers or (),
        "exact_rate_decimals": exact_decimals,
    }


def _evaluate_availability_record(
    rec: Any,
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Tuple[Optional[bool], Optional[str]]:
    """Evaluates a single availability entry for verified+available /v1/chat/completions status."""
    if not isinstance(rec, dict):
        return None, "Malformed non-object entry in data.availability."
    untrusted_err = _check_payload_untrusted_flags(rec)
    if untrusted_err:
        return None, untrusted_err

    rec_group = (
        rec.get("routing_group")
        or rec.get("routingGroup")
        or rec.get("group")
        or rec.get("group_name")
        or rec.get("groupName")
    )
    if isinstance(rec_group, str) and rec_group != routing_group:
        return None, None

    operations = rec.get("operations")
    if isinstance(operations, list):
        chat_ops = [
            op for op in operations
            if isinstance(op, dict) and str(op.get("path") or "").strip() == "/v1/chat/completions"
        ]
        if not chat_ops:
            return False, None
        verified_val = rec.get("verified")
        if "verified" in rec and not isinstance(verified_val, bool):
            return None, f"Malformed non-boolean verified={verified_val} in data.availability."
        if verified_val is not True:
            return False, None
        avail_flags: List[bool] = []
        for cop in chat_ops:
            av = cop.get("available")
            if not isinstance(av, bool):
                return None, f"Malformed non-boolean available={av} in data.availability operation."
            avail_flags.append(av)
        return all(avail_flags), None

    endpoints = rec.get("endpoints")
    endpoint = rec.get("endpoint")
    if isinstance(endpoints, dict):
        if "/v1/chat/completions" not in endpoints:
            return False, None
        ep_val = endpoints["/v1/chat/completions"]
        if isinstance(ep_val, dict):
            return _evaluate_availability_record(ep_val, routing_group=routing_group)
        if isinstance(ep_val, bool):
            return ep_val, None
    elif isinstance(endpoints, (list, tuple)):
        if endpoints and "/v1/chat/completions" not in endpoints:
            return False, None
    elif isinstance(endpoint, str) and endpoint.strip():
        if endpoint.strip() != "/v1/chat/completions":
            return False, None

    verified_val = rec.get("verified")
    available_val = rec.get("available")
    if "verified" in rec and not isinstance(verified_val, bool):
        return None, f"Malformed non-boolean verified={verified_val} in data.availability."
    if "available" in rec and not isinstance(available_val, bool):
        return None, f"Malformed non-boolean available={available_val} in data.availability."
    return bool(verified_val is True and available_val is True), None


def _extract_payg_availability_for_candidate(
    availability_obj: Any,
    lookup_ids: List[str],
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Tuple[bool, Optional[str]]:
    """
    Resolves whether a candidate is publicly verified=True & available=True in routing_group ('Standard')
    for '/v1/chat/completions'. Never grants key-scoped availability.
    """
    norm_lookup = {str(x).strip().lower() for x in lookup_ids if isinstance(x, str) and x.strip()}
    observations: List[bool] = []

    def _inspect_model_node(node: Any):
        if isinstance(node, dict):
            # Case 1: keyed by routing group directly (e.g. {"Standard": {...}})
            if routing_group in node:
                group_node = node[routing_group]
                if isinstance(group_node, list):
                    for sub in group_node:
                        res, err = _evaluate_availability_record(sub, routing_group=routing_group)
                        if err:
                            raise ValueError(err)
                        if res is not None:
                            observations.append(res)
                else:
                    res, err = _evaluate_availability_record(group_node, routing_group=routing_group)
                    if err:
                        raise ValueError(err)
                    if res is not None:
                        observations.append(res)
                return
            # Case 2: nested under groups / routing_groups / by_group
            for g_key in ("groups", "routing_groups", "routingGroups", "by_group"):
                if isinstance(node.get(g_key), dict):
                    _inspect_model_node(node[g_key])
                    return
            # Case 3: direct flags / operations dict
            res, err = _evaluate_availability_record(node, routing_group=routing_group)
            if err:
                raise ValueError(err)
            if res is not None:
                observations.append(res)
        elif isinstance(node, list):
            for item in node:
                res, err = _evaluate_availability_record(item, routing_group=routing_group)
                if err:
                    raise ValueError(err)
                if res is not None:
                    observations.append(res)

    try:
        if isinstance(availability_obj, dict):
            # Case A: root contains "by_model" / "models" / "items"
            if isinstance(availability_obj.get("by_model"), dict):
                return _extract_payg_availability_for_candidate(
                    availability_obj["by_model"], lookup_ids, routing_group=routing_group
                )
            if isinstance(availability_obj.get("models"), (dict, list)):
                return _extract_payg_availability_for_candidate(
                    availability_obj["models"], lookup_ids, routing_group=routing_group
                )
            if isinstance(availability_obj.get("items"), list):
                return _extract_payg_availability_for_candidate(
                    availability_obj["items"], lookup_ids, routing_group=routing_group
                )
            # Case B: keyed by routing group at top level (e.g. {"Standard": {"gpt-6-luna": ...}})
            if routing_group in availability_obj and isinstance(availability_obj[routing_group], (dict, list)):
                sub = availability_obj[routing_group]
                if isinstance(sub, dict):
                    for k, v in sub.items():
                        if str(k).strip().lower() in norm_lookup:
                            _inspect_model_node(v)
                elif isinstance(sub, list):
                    return _extract_payg_availability_for_candidate(sub, lookup_ids, routing_group=routing_group)
            # Case C: keyed by model ID OR opaque hash keys whose entry dict specifies "model"/"model_id"
            for k, v in availability_obj.items():
                if str(k).strip().lower() in norm_lookup:
                    _inspect_model_node(v)
                elif isinstance(v, dict):
                    e_id = (
                        v.get("model_id")
                        or v.get("model")
                        or v.get("modelId")
                        or v.get("id")
                        or v.get("catalog_id")
                    )
                    e_aliases = v.get("aliases") if isinstance(v.get("aliases"), list) else []
                    entry_keys = {
                        str(x).strip().lower()
                        for x in ([e_id] + list(e_aliases))
                        if isinstance(x, str) and x.strip()
                    }
                    if entry_keys & norm_lookup:
                        _inspect_model_node(v)
        elif isinstance(availability_obj, list):
            for entry in availability_obj:
                if not isinstance(entry, dict):
                    return False, "Malformed non-object entry in data.availability list."
                e_id = (
                    entry.get("model_id")
                    or entry.get("model")
                    or entry.get("modelId")
                    or entry.get("id")
                    or entry.get("catalog_id")
                )
                e_aliases = entry.get("aliases") if isinstance(entry.get("aliases"), list) else []
                entry_keys = {str(x).strip().lower() for x in ([e_id] + list(e_aliases)) if isinstance(x, str) and x.strip()}
                if entry_keys & norm_lookup:
                    res, err = _evaluate_availability_record(entry, routing_group=routing_group)
                    if err:
                        return False, err
                    if res is not None:
                        observations.append(res)
        else:
            return False, "Malformed data.availability structure (expected object or array)."
    except ValueError as exc:
        return False, str(exc)

    if len(set(observations)) > 1:
        return False, f"Ambiguous conflicting Standard availability entries for {sorted(norm_lookup)}."
    if not observations:
        return False, None
    return bool(observations[0]), None


def _extract_freshness_metadata(
    containers: List[Dict[str, Any]],
    current_time: Optional[int],
    max_ttl_ceiling: int,
) -> Tuple[Optional[int], Optional[int], Optional[int], Optional[str], Optional[str]]:
    """Validates timestamps, expiry, and TTL ceiling across root/data/catalog containers."""
    now_ts = current_time if current_time is not None else int(time.time())
    issued_ts: Optional[int] = None
    for cont in containers:
        for ts_key in (
            "published_at_timestamp",
            "verified_at_timestamp",
            "updated_at_timestamp",
            "generated_at_timestamp",
            "fetched_at_timestamp",
            "timestamp",
            "published_at",
            "updated_at",
            "generated_at",
            "fetched_at",
        ):
            if cont.get(ts_key) is not None:
                issued_ts = _parse_iso_or_epoch_timestamp(cont.get(ts_key))
                if issued_ts is None:
                    return None, None, None, "malformed", f"Malformed schedule timestamp '{ts_key}' in official response."
                if issued_ts > now_ts + 60:
                    return None, None, None, "malformed", f"Schedule timestamp {issued_ts} is in the future (now={now_ts})."
                break
        if issued_ts is not None:
            break

    expires_ts: Optional[int] = None
    for cont in containers:
        for exp_key in ("expires_at_timestamp", "expires_at"):
            if cont.get(exp_key) is not None:
                expires_ts = _parse_iso_or_epoch_timestamp(cont.get(exp_key))
                if expires_ts is None:
                    return None, None, None, "malformed", f"Malformed schedule expiry '{exp_key}' in official response."
                if now_ts >= expires_ts:
                    return (
                        None,
                        None,
                        None,
                        "expired",
                        f"BLOCKED_EXTERNAL_VERIFICATION: Official tariff schedule expired at {expires_ts} (now={now_ts}).",
                    )
                break
        if expires_ts is not None:
            break

    ttl_val = None
    for cont in containers:
        if cont.get("ttl_seconds") is not None:
            ttl_val = cont.get("ttl_seconds")
            break
    if ttl_val is not None:
        if not isinstance(ttl_val, int) or isinstance(ttl_val, bool) or ttl_val <= 0 or ttl_val > max_ttl_ceiling:
            return None, None, None, "malformed", f"Invalid or excessive tariff schedule ttl_seconds={ttl_val} (ceiling={max_ttl_ceiling}s)."
        if issued_ts is not None and now_ts >= (issued_ts + ttl_val):
            return (
                None,
                None,
                None,
                "expired",
                f"BLOCKED_EXTERNAL_VERIFICATION: Official tariff schedule stale (age exceeded ttl_seconds={ttl_val}).",
            )
    elif issued_ts is not None and (now_ts - issued_ts) > max_ttl_ceiling:
        return (
            None,
            None,
            None,
            "expired",
            f"BLOCKED_EXTERNAL_VERIFICATION: Official tariff schedule exceeded freshness ceiling ({max_ttl_ceiling}s).",
        )

    return issued_ts, expires_ts, ttl_val, None, None


def _parse_payg_catalog_response(
    payload: Dict[str, Any],
    cand_map: Dict[str, ModelCandidate],
    current_time: Optional[int],
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Dict[str, Any]:
    """
    Parses https://floodgate.dev/api/payg/catalog schema (`data.catalog.offerings` + `data.availability`)
    using Decimal normalization, restricting strictly to approved candidates and 'Standard' routing.
    """
    if routing_group != APPROVED_PHASE1_ROUTING_GROUP:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "invalid_routing_group",
            "error": (
                f"BLOCKED_EXTERNAL_VERIFICATION: Phase 1 benchmark verification is restricted to explicit "
                f"routing_group='{APPROVED_PHASE1_ROUTING_GROUP}' (got '{routing_group}')."
            ),
            "matched_models": {},
        }

    roster_err = _validate_approved_roster_map(cand_map)
    if roster_err:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "invalid_roster",
            "error": roster_err,
            "matched_models": {},
        }

    data = payload.get("data")
    if not isinstance(data, dict):
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "malformed",
            "error": "Official payg/catalog response missing 'data' object.",
            "matched_models": {},
        }

    untrusted_data = _check_payload_untrusted_flags(data)
    if untrusted_data:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "untrusted",
            "error": untrusted_data,
            "matched_models": {},
        }

    catalog = data.get("catalog")
    availability = data.get("availability")
    if not isinstance(catalog, dict) or not isinstance(availability, (dict, list)):
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "malformed",
            "error": "Official payg/catalog response requires 'data.catalog' object and 'data.availability'.",
            "matched_models": {},
        }

    for sub_obj in (catalog, availability):
        if isinstance(sub_obj, dict):
            sub_err = _check_payload_untrusted_flags(sub_obj)
            if sub_err:
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "untrusted",
                    "error": sub_err,
                    "matched_models": {},
                }

    declared_currency = None
    for c_src in (data, catalog, payload):
        if c_src.get("currency") is not None:
            declared_currency = str(c_src.get("currency")).strip().upper()
            break
    if declared_currency is not None and declared_currency != "USD":
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "malformed",
            "error": f"Unsupported payg/catalog currency '{declared_currency}' (expected 'USD').",
            "matched_models": {},
        }

    quota_raw = None
    for q_src in (data, catalog, payload):
        if q_src.get("quota_per_usd") is not None:
            quota_raw = q_src.get("quota_per_usd")
            break
    if quota_raw is not None:
        if isinstance(quota_raw, bool):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": "Invalid boolean quota_per_usd in payg/catalog response.",
                "matched_models": {},
            }
        try:
            if Decimal(str(quota_raw)) != Decimal(str(OFFICIAL_FLOODGATE_QUOTA_PER_USD)):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": (
                        f"Unexpected payg/catalog quota_per_usd={quota_raw} "
                        f"(expected {OFFICIAL_FLOODGATE_QUOTA_PER_USD})."
                    ),
                    "matched_models": {},
                }
        except InvalidOperation:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Malformed quota_per_usd='{quota_raw}' in payg/catalog response.",
                "matched_models": {},
            }

    catalog_version = None
    for v_src in (data, catalog, payload):
        raw_ver = v_src.get("catalog_version") or v_src.get("version")
        if isinstance(raw_ver, str) and raw_ver.strip():
            catalog_version = raw_ver.strip()
            break

    raw_model_aliases = catalog.get("model_aliases") if isinstance(catalog.get("model_aliases"), dict) else {}
    reverse_catalog_aliases: Dict[str, List[str]] = {}
    for alias_k, target_v in raw_model_aliases.items():
        if isinstance(alias_k, str) and isinstance(target_v, str) and alias_k.strip() and target_v.strip():
            reverse_catalog_aliases.setdefault(target_v.strip(), []).append(alias_k.strip())

    issued_ts, expires_ts, ttl_val, ts_prec, ts_err = _extract_freshness_metadata(
        [payload, data, catalog],
        current_time=current_time,
        max_ttl_ceiling=MAX_FX_EVIDENCE_TTL_SECONDS,
    )
    if ts_err:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": ts_prec or "malformed",
            "error": ts_err,
            "matched_models": {},
        }

    # Reject root/catalog rounded flags
    for src_obj in (payload, data, catalog):
        prec_s = str(src_obj.get("rate_precision") or src_obj.get("precision") or "").strip().lower()
        exact_f = src_obj.get("exact")
        round_f = src_obj.get("is_rounded") if "is_rounded" in src_obj else src_obj.get("rounded")
        if (
            round_f is True
            or exact_f is False
            or prec_s in ROUNDED_PRECISION_MARKERS
            or (prec_s and prec_s not in EXACT_PRECISION_MARKERS)
        ):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "rounded",
                "error": "BLOCKED_EXTERNAL_VERIFICATION: payg/catalog response marked rounded or non-exact.",
                "matched_models": {},
            }

    offerings_raw = catalog.get("offerings")
    normalized_offerings: List[Tuple[Optional[str], Optional[str], Dict[str, Any]]] = []
    if isinstance(offerings_raw, list):
        for off in offerings_raw:
            if not isinstance(off, dict):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": "Malformed non-object item in data.catalog.offerings list.",
                    "matched_models": {},
                }
            normalized_offerings.append((None, None, off))
    elif isinstance(offerings_raw, dict):
        for ok_key, ok_val in offerings_raw.items():
            if isinstance(ok_val, list):
                for sub_off in ok_val:
                    if not isinstance(sub_off, dict):
                        return {
                            "ok": False,
                            "tariffs_verified": False,
                            "rate_precision": "malformed",
                            "error": f"Malformed non-object offering inside offerings['{ok_key}'].",
                            "matched_models": {},
                        }
                    has_inner_model = any(sub_off.get(k) for k in ("model", "model_id", "modelId", "id", "catalog_id"))
                    has_inner_group = any(sub_off.get(k) for k in ("routing_group", "routingGroup", "group", "group_name", "groupName", "route"))
                    if has_inner_model and not has_inner_group:
                        normalized_offerings.append((ok_key, None, sub_off))
                    else:
                        normalized_offerings.append((None, ok_key, sub_off))
            elif isinstance(ok_val, dict):
                # Either offerings[model_id] -> {group_name: offering_dict} or offerings[id] -> offering_dict
                looks_like_group_map = (
                    APPROVED_PHASE1_ROUTING_GROUP in ok_val
                    and isinstance(ok_val[APPROVED_PHASE1_ROUTING_GROUP], dict)
                )
                if looks_like_group_map:
                    for g_k, g_off in ok_val.items():
                        if isinstance(g_off, dict):
                            normalized_offerings.append((g_k, ok_key, g_off))
                else:
                    normalized_offerings.append((None, ok_key, ok_val))
            else:
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Malformed offerings entry '{ok_key}' in data.catalog.offerings.",
                    "matched_models": {},
                }
    else:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "malformed",
            "error": "Official payg/catalog response missing 'data.catalog.offerings' collection.",
            "matched_models": {},
        }

    root_unit = data.get("rate_unit") or data.get("unit") or catalog.get("rate_unit") or catalog.get("unit") or payload.get("rate_unit") or payload.get("unit")
    matched_models: Dict[str, Dict[str, Any]] = {}
    ignored_retired_models: List[str] = []
    seen_standard_candidates: set = set()
    pricing_models_count = 0

    for inherited_group, inherited_model_key, off in normalized_offerings:
        off_untrusted = _check_payload_untrusted_flags(off)
        if off_untrusted:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "untrusted",
                "error": off_untrusted,
                "matched_models": {},
            }

        raw_model_id = (
            off.get("model_id")
            or off.get("model")
            or off.get("modelId")
            or off.get("catalog_id")
            or off.get("provider_model_id")
            or off.get("id")
            or inherited_model_key
        )
        aliases = off.get("aliases") if isinstance(off.get("aliases"), list) else []
        off_group = (
            off.get("routing_group")
            or off.get("routingGroup")
            or off.get("group")
            or off.get("group_name")
            or off.get("groupName")
            or off.get("route")
            or inherited_group
        )
        if not isinstance(off_group, str) or not off_group.strip():
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Ambiguous payg/catalog offering missing routing_group for model '{raw_model_id}'.",
                "matched_models": {},
            }

        if isinstance(raw_model_id, str):
            lower_raw_chk = raw_model_id.strip().lower()
            if lower_raw_chk in RETIRED_CANDIDATE_IDS or any(
                isinstance(a, str) and a.strip().lower() in RETIRED_CANDIDATE_IDS for a in aliases
            ):
                if raw_model_id not in ignored_retired_models:
                    ignored_retired_models.append(raw_model_id)
                continue

        if off_group != APPROVED_PHASE1_ROUTING_GROUP:
            # Skip non-Standard groups (e.g. Alibaba-2, Claude-Code, Enterprise, etc.)
            continue

        if not isinstance(raw_model_id, str) or not raw_model_id.strip():
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Empty or non-string model ID '{raw_model_id}' in Standard payg/catalog offering.",
                "matched_models": {},
            }

        cat_aliases = list(aliases)
        for rev_al in reverse_catalog_aliases.get(raw_model_id.strip(), []):
            if rev_al not in cat_aliases:
                cat_aliases.append(rev_al)
        if raw_model_id.strip() in raw_model_aliases:
            mapped_target = raw_model_aliases[raw_model_id.strip()]
            if mapped_target not in cat_aliases:
                cat_aliases.append(mapped_target)

        cid = _match_candidate_id(raw_model_id, cand_map)
        if cid is None:
            for al in cat_aliases:
                cid = _match_candidate_id(al, cand_map)
                if cid is not None:
                    break
        if cid is None:
            # Ignore non-approved global catalog models (even if display IDs contain spaces)
            continue

        if not _is_valid_verified_model_id(raw_model_id):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Invalid model ID '{raw_model_id}' in Standard payg/catalog offering.",
                "matched_models": {},
            }

        if cid in seen_standard_candidates:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Ambiguous duplicate Standard payg/catalog offerings for candidate '{cid}'.",
                "matched_models": {},
            }
        seen_standard_candidates.add(cid)

        off_currency = off.get("currency")
        if off_currency is not None and str(off_currency).strip().upper() != "USD":
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Unsupported offering currency '{off_currency}' for '{cid}' (expected 'USD').",
                "matched_models": {},
            }
        if declared_currency != "USD" and (off_currency is None or str(off_currency).strip().upper() != "USD"):
            raw_unit_hint = str(off.get("unit") or off.get("rate_unit") or off.get("billing_unit") or root_unit or "").lower()
            if "usd" not in raw_unit_hint:
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Missing USD currency declaration for payg/catalog offering '{cid}'.",
                    "matched_models": {},
                }

        off_prec = str(off.get("rate_precision") or off.get("precision") or "").strip().lower()
        off_exact = off.get("exact")
        off_rounded = off.get("is_rounded") if "is_rounded" in off else off.get("rounded")
        if (
            off_rounded is True
            or off_exact is False
            or off_prec in ROUNDED_PRECISION_MARKERS
            or (off_prec and off_prec not in EXACT_PRECISION_MARKERS)
        ):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "rounded",
                "error": f"BLOCKED_EXTERNAL_VERIFICATION: Standard offering for '{cid}' is marked rounded/non-exact.",
                "matched_models": {},
            }

        billing_mode = str(
            off.get("billing_mode") or off.get("pricing_mode") or off.get("charge_type") or off.get("billing_type") or ""
        ).strip().lower()
        if billing_mode and billing_mode not in ("per_token", "token", "tokens", "usage", "payg", "standard", "token_based"):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Unsupported non-token billing_mode '{billing_mode}' for '{cid}'.",
                "matched_models": {},
            }
        unsupported_dims = off.get("unsupported_billing_dimensions")
        if isinstance(unsupported_dims, (list, tuple)) and len(unsupported_dims) > 0:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Unsupported billing dimensions {unsupported_dims} for '{cid}'.",
                "matched_models": {},
            }

        raw_unit = (
            off.get("unit")
            or off.get("rate_unit")
            or off.get("billing_unit")
            or off.get("price_unit")
            or off.get("pricing_unit")
            or root_unit
        )
        # Allow explicit *_usd_per_token fields to imply USD per token if unit omitted
        if raw_unit is None and ("input_usd_per_token" in off or "output_usd_per_token" in off):
            unit_mult = Decimal("1000000")
        else:
            norm_unit = _normalize_rate_unit(raw_unit)
            if norm_unit is None:
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Missing or unsupported billing unit '{raw_unit}' for '{cid}'.",
                    "matched_models": {},
                }
            _, unit_mult = norm_unit

        # Also inspect nested prices/pricing sub-block inside Floodgate offering
        price_src = off
        for pk in ("prices", "pricing", "tariff", "tariffs"):
            if isinstance(off.get(pk), dict):
                price_src = off[pk]
                break

        def _pick_payg_field(
            aliases_spec: Tuple[Tuple[str, Optional[Decimal]], ...],
        ) -> Tuple[Optional[Any], Optional[Decimal], Optional[str], bool]:
            for fk, implied in aliases_spec:
                if fk in price_src:
                    if price_src[fk] is None:
                        return None, None, f"Explicit null billing value '{fk}' for '{cid}'.", True
                    if implied is not None and implied != unit_mult:
                        return None, None, f"Field '{fk}' conflicts with unit '{raw_unit}' for '{cid}'.", True
                    return price_src[fk], (implied or unit_mult), None, True
                if price_src is not off and fk in off:
                    if off[fk] is None:
                        return None, None, f"Explicit null billing value '{fk}' for '{cid}'.", True
                    if implied is not None and implied != unit_mult:
                        return None, None, f"Field '{fk}' conflicts with unit '{raw_unit}' for '{cid}'.", True
                    return off[fk], (implied or unit_mult), None, True
            return None, unit_mult, None, False

        in_raw, in_mult, in_kerr, _ = _pick_payg_field((
            ("input_usd_per_token", Decimal("1000000")),
            ("prompt_usd_per_token", Decimal("1000000")),
            ("input_rate_per_m", Decimal("1")),
            ("input_per_1m", Decimal("1")),
            ("inputPrice", None),
            ("promptPrice", None),
            ("input_price", None),
            ("prompt_price", None),
            ("input", None),
            ("prompt", None),
        ))
        if in_kerr:
            return {"ok": False, "tariffs_verified": False, "rate_precision": "malformed", "error": in_kerr, "matched_models": {}}

        out_raw, out_mult, out_kerr, _ = _pick_payg_field((
            ("output_usd_per_token", Decimal("1000000")),
            ("completion_usd_per_token", Decimal("1000000")),
            ("output_rate_per_m", Decimal("1")),
            ("output_per_1m", Decimal("1")),
            ("completionPrice", None),
            ("outputPrice", None),
            ("completion_price", None),
            ("output_price", None),
            ("output", None),
            ("completion", None),
        ))
        if out_kerr:
            return {"ok": False, "tariffs_verified": False, "rate_precision": "malformed", "error": out_kerr, "matched_models": {}}

        cr_raw, cr_mult, cr_kerr, cr_seen = _pick_payg_field((
            ("cache_read_usd_per_token", Decimal("1000000")),
            ("cache_read_rate_per_m", Decimal("1")),
            ("cacheHitPrice", None),
            ("cache_hit_price", None),
            ("cacheReadPrice", None),
            ("cache_read_price", None),
            ("cachedInputPrice", None),
            ("cached_input_price", None),
            ("cached_input", None),
            ("cache_read", None),
        ))
        if cr_kerr:
            return {"ok": False, "tariffs_verified": False, "rate_precision": "malformed", "error": cr_kerr, "matched_models": {}}

        cw_raw, cw_mult, cw_kerr, cw_seen = _pick_payg_field((
            ("cache_write_usd_per_token", Decimal("1000000")),
            ("cache_write_rate_per_m", Decimal("1")),
            ("cacheCreationPrice", None),
            ("cacheCreation5mPrice", None),
            ("cache_creation_price", None),
            ("cache_creation_5m_price", None),
            ("cacheWritePrice", None),
            ("cacheWrite5mPrice", None),
            ("cache_write_price", None),
            ("cache_write", None),
        ))
        if cw_kerr:
            return {"ok": False, "tariffs_verified": False, "rate_precision": "malformed", "error": cw_kerr, "matched_models": {}}

        cw1h_raw, cw1h_mult, cw1h_kerr, cw1h_seen = _pick_payg_field((
            ("cache_write_1h_usd_per_token", Decimal("1000000")),
            ("cache_write_1h_rate_per_m", Decimal("1")),
            ("cacheCreation1hPrice", None),
            ("cache_creation_1h_price", None),
            ("cacheWrite1hPrice", None),
            ("cache_write_1h_price", None),
            ("cache_write_1h", None),
        ))
        if cw1h_kerr:
            return {"ok": False, "tariffs_verified": False, "rate_precision": "malformed", "error": cw1h_kerr, "matched_models": {}}

        min_raw = None
        min_seen = False
        for mk in ("minimum_usd", "minimumUsd", "min_usd", "minimum_charge_usd", "min_charge_usd"):
            src_m = price_src if mk in price_src else (off if mk in off else None)
            if src_m is not None:
                min_seen = True
                if src_m[mk] is None:
                    return {
                        "ok": False,
                        "tariffs_verified": False,
                        "rate_precision": "malformed",
                        "error": f"Missing/null per-request '{mk}' for '{cid}' in payg/catalog.",
                        "matched_models": {},
                    }
                min_raw = src_m[mk]
                break
        if not min_seen:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Missing required per-request 'minimum_usd' for '{cid}' in payg/catalog.",
                "matched_models": {},
            }

        # Check declared supported billing dimensions for completeness
        declared_dims = off.get("billing_dimensions") or off.get("supported_dimensions")
        if isinstance(declared_dims, (list, tuple)):
            dim_set = {str(d).strip().lower() for d in declared_dims}
            if ("cache_read" in dim_set and not cr_seen) or (
                ("cache_creation" in dim_set or "cache_write" in dim_set) and not cw_seen
            ) or (("cache_creation_1h" in dim_set or "cache_write_1h" in dim_set) and not cw1h_seen):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Offering '{cid}' declares cache billing dimensions without corresponding price fields.",
                    "matched_models": {},
                }

        in_dec, in_prec, in_err = _parse_exact_rate_decimal_exact(in_raw, in_mult, allow_zero=False)
        out_dec, out_prec, out_err = _parse_exact_rate_decimal_exact(out_raw, out_mult, allow_zero=False)
        min_dec, min_prec, min_err = _parse_exact_rate_decimal_exact(min_raw, Decimal("1"), allow_zero=True)
        cr_dec, cr_prec, cr_err = _parse_exact_rate_decimal_exact(cr_raw, cr_mult, allow_zero=True)
        cw_dec, cw_prec, cw_err = _parse_exact_rate_decimal_exact(cw_raw, cw_mult, allow_zero=True)
        cw1h_dec, cw1h_prec, cw1h_err = _parse_exact_rate_decimal_exact(cw1h_raw, cw1h_mult, allow_zero=True)

        if any(p == "rounded" for p in (in_prec, out_prec, min_prec, cr_prec, cw_prec, cw1h_prec)):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "rounded",
                "error": f"BLOCKED_EXTERNAL_VERIFICATION: Rounded price rejected for '{cid}' ({in_err or out_err or min_err or cr_err or cw_err or cw1h_err}).",
                "matched_models": {},
            }
        if in_err or out_err or min_err or in_dec is None or out_dec is None or min_dec is None:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": in_err or out_err or min_err or f"Missing required input/output/minimum_usd price for '{cid}'.",
                "matched_models": {},
            }
        if cr_err or cw_err or cw1h_err:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": cr_err or cw_err or cw1h_err,
                "matched_models": {},
            }

        raw_tiers = (
            price_src.get("context_tiers")
            if "context_tiers" in price_src
            else (
                price_src.get("contextTiers")
                or off.get("context_tiers")
                or off.get("contextTiers")
            )
        )
        parsed_tiers, tier_err = _parse_context_tiers(raw_tiers, unit_mult=unit_mult)
        if tier_err:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Model '{cid}' context_tiers error: {tier_err}",
                "matched_models": {},
            }

        is_std_avail, avail_err = _extract_payg_availability_for_candidate(
            availability,
            lookup_ids=[raw_model_id, cid] + [str(a) for a in cat_aliases if isinstance(a, str)],
            routing_group=APPROVED_PHASE1_ROUTING_GROUP,
        )
        if avail_err:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": avail_err,
                "matched_models": {},
            }

        if not is_std_avail:
            matched_models[cid] = {
                "verified_model_id": raw_model_id,
                "observed_provider_model_id": raw_model_id,
                "has_pricing": False,
                "standard_available": False,
                "routing_group": APPROVED_PHASE1_ROUTING_GROUP,
                "key_availability_status": "UNVERIFIED",
                "catalog_version": catalog_version,
            }
            continue

        pricing_models_count += 1
        exact_decimals: Dict[str, str] = {
            "input_rate_per_m": _format_decimal_plain(in_dec),
            "output_rate_per_m": _format_decimal_plain(out_dec),
            "minimum_usd": _format_decimal_plain(min_dec),
        }
        if cr_dec is not None:
            exact_decimals["cache_read_rate_per_m"] = _format_decimal_plain(cr_dec)
        if cw_dec is not None:
            exact_decimals["cache_write_rate_per_m"] = _format_decimal_plain(cw_dec)
        if cw1h_dec is not None:
            exact_decimals["cache_write_1h_rate_per_m"] = _format_decimal_plain(cw1h_dec)

        matched_models[cid] = {
            "verified_model_id": raw_model_id,
            "observed_provider_model_id": raw_model_id,
            "has_pricing": True,
            "standard_available": True,
            "routing_group": APPROVED_PHASE1_ROUTING_GROUP,
            "input_rate_per_m": float(in_dec),
            "output_rate_per_m": float(out_dec),
            "cache_read_rate_per_m": float(cr_dec) if cr_dec is not None else None,
            "cache_write_rate_per_m": float(cw_dec) if cw_dec is not None else None,
            "cache_write_1h_rate_per_m": float(cw1h_dec) if cw1h_dec is not None else None,
            "minimum_usd": float(min_dec),
            "context_tiers": list(parsed_tiers or ()),
            "exact_rate_decimals": exact_decimals,
            "catalog_version": catalog_version,
            "key_availability_status": "UNVERIFIED",
        }

    if pricing_models_count == 0:
        return {
            "ok": True,
            "tariffs_verified": False,
            "rate_precision": "none",
            "error": "No approved candidates are verified and available in Standard payg/catalog.",
            "matched_models": matched_models,
            "catalog_version": catalog_version,
            "fx_derived": True,
            "ignored_retired_models": ignored_retired_models,
        }

    return {
        "ok": True,
        "tariffs_verified": True,
        "rate_precision": "exact",
        "error": None,
        "matched_models": matched_models,
        "issued_at_timestamp": issued_ts,
        "expires_at_timestamp": expires_ts,
        "ttl_seconds": ttl_val,
        "catalog_version": catalog_version,
        "currency": "USD",
        "quota_per_usd": OFFICIAL_FLOODGATE_QUOTA_PER_USD,
        "routing_group": APPROVED_PHASE1_ROUTING_GROUP,
        "fx_derived": True,
        "ignored_retired_models": ignored_retired_models,
    }


def parse_official_floodgate_pricing_response(
    raw_body: str,
    source_type: str,
    candidates: Optional[Dict[str, ModelCandidate]] = None,
    current_time: Optional[int] = None,
    content_type: str = "",
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Dict[str, Any]:
    """
    Parses and validates an official Floodgate API, payg/catalog, or pricing-page response.
    Enforces exact model ID matching, valid rate units, full-precision non-rounded rates,
    Standard routing filtering, and timestamp/freshness checks.
    """
    if source_type not in TRUSTED_SOURCE_TYPES:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "invalid",
            "error": f"Unsupported official source_type '{source_type}'.",
            "matched_models": {},
        }

    cand_map = candidates if candidates is not None else APPROVED_CANDIDATES
    roster_err = _validate_approved_roster_map(cand_map)
    if roster_err:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "invalid_roster",
            "error": roster_err,
            "matched_models": {},
        }

    payload, kind, extract_err = _extract_json_payload_from_response(raw_body, source_type, content_type=content_type)
    if payload is None:
        return {
            "ok": kind == "html_display_only",
            "tariffs_verified": False,
            "rate_precision": "rounded" if kind == "html_display_only" else "malformed",
            "error": extract_err or "Failed to extract structured Floodgate pricing evidence.",
            "matched_models": {},
        }

    untrusted_err = _check_payload_untrusted_flags(payload)
    if untrusted_err:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "untrusted",
            "error": untrusted_err,
            "matched_models": {},
        }

    if source_type == "floodgate_payg_catalog":
        return _parse_payg_catalog_response(
            payload=payload,
            cand_map=cand_map,
            current_time=current_time,
            routing_group=routing_group,
        )

    is_fx_payload = bool(payload.get("fx_derived") or payload.get("is_fx_converted"))
    max_ttl = MAX_FX_EVIDENCE_TTL_SECONDS if is_fx_payload else MAX_EVIDENCE_TTL_SECONDS
    issued_ts, expires_ts, ttl_val, ts_prec, ts_err = _extract_freshness_metadata(
        [payload],
        current_time=current_time,
        max_ttl_ceiling=max_ttl,
    )
    if ts_err:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": ts_prec or "malformed",
            "error": ts_err,
            "matched_models": {},
        }

    root_unit = payload.get("rate_unit") or payload.get("unit")
    root_prec_str = str(payload.get("rate_precision") or payload.get("precision") or "").strip().lower()
    root_exact_flag = payload.get("exact")
    root_rounded_flag = payload.get("is_rounded") if "is_rounded" in payload else payload.get("rounded")

    if (
        root_rounded_flag is True
        or root_exact_flag is False
        or root_prec_str in ROUNDED_PRECISION_MARKERS
        or (root_prec_str and root_prec_str not in EXACT_PRECISION_MARKERS)
    ):
        return {
            "ok": True,
            "tariffs_verified": False,
            "rate_precision": "rounded",
            "error": "BLOCKED_EXTERNAL_VERIFICATION: Rounded/display pricing schedule cannot establish exact hard-budget tariffs.",
            "matched_models": {},
        }

    # Build normalized list of (lookup_key, entry_dict)
    raw_items: List[Tuple[Optional[str], Dict[str, Any]]] = []
    data_field = payload.get("data")
    models_field = payload.get("models")
    tariffs_field = payload.get("tariffs") if isinstance(payload.get("tariffs"), dict) else payload.get("prices")

    if isinstance(data_field, list):
        for item in data_field:
            if not isinstance(item, dict):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": "Malformed non-object item in catalog data list.",
                    "matched_models": {},
                }
            raw_items.append((item.get("id") or item.get("model_id") or item.get("candidate_id"), item))
    elif isinstance(models_field, list):
        for item in models_field:
            if not isinstance(item, dict):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": "Malformed non-object item in models list.",
                    "matched_models": {},
                }
            raw_items.append((item.get("id") or item.get("model_id") or item.get("candidate_id"), item))
    elif isinstance(models_field, dict):
        for k, v in models_field.items():
            if not isinstance(v, dict):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Malformed non-object model entry '{k}'.",
                    "matched_models": {},
                }
            raw_items.append((v.get("verified_model_id") or v.get("id") or k, v))
    elif isinstance(tariffs_field, dict):
        for k, v in tariffs_field.items():
            if not isinstance(v, dict):
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": f"Malformed non-object tariff entry '{k}'.",
                    "matched_models": {},
                }
            raw_items.append((k, {"pricing": v, "id": v.get("id") or v.get("verified_model_id") or k}))
    else:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "malformed",
            "error": "Official response lacks recognized 'data', 'models', or 'tariffs' structure.",
            "matched_models": {},
        }

    matched_models: Dict[str, Dict[str, Any]] = {}
    ignored_retired_models: List[str] = []
    any_pricing_seen = False
    pricing_models_count = 0
    explicit_exact_all = True

    for raw_key, entry in raw_items:
        m_untrusted = _check_payload_untrusted_flags(entry)
        if m_untrusted:
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "untrusted",
                "error": m_untrusted,
                "matched_models": {},
            }

        raw_cand_str = str(entry.get("candidate_id") or raw_key or "").strip().lower()
        if raw_cand_str in RETIRED_CANDIDATE_IDS:
            if raw_cand_str not in ignored_retired_models:
                ignored_retired_models.append(raw_cand_str)
            continue

        cid = None
        if isinstance(entry.get("candidate_id"), str) and entry["candidate_id"] in cand_map:
            cid = entry["candidate_id"]
        if cid is None:
            cid = _match_candidate_id(raw_key, cand_map)
        if cid is None:
            continue

        verified_id = entry.get("verified_model_id") or entry.get("id") or raw_key
        if not _is_valid_verified_model_id(verified_id):
            return {
                "ok": False,
                "tariffs_verified": False,
                "rate_precision": "malformed",
                "error": f"Invalid verified model ID '{verified_id}' for '{cid}'.",
                "matched_models": {},
            }

        parsed_pricing = _parse_single_model_pricing(
            entry=entry,
            root_unit=root_unit,
            root_precision_str=root_prec_str,
            root_exact_flag=root_exact_flag,
            root_rounded_flag=root_rounded_flag,
        )
        if parsed_pricing.get("has_pricing"):
            any_pricing_seen = True
            p_status = parsed_pricing.get("status")
            if p_status == "rounded":
                return {
                    "ok": True,
                    "tariffs_verified": False,
                    "rate_precision": "rounded",
                    "error": parsed_pricing.get("error"),
                    "matched_models": matched_models,
                }
            if p_status != "exact":
                return {
                    "ok": False,
                    "tariffs_verified": False,
                    "rate_precision": "malformed",
                    "error": parsed_pricing.get("error"),
                    "matched_models": {},
                }
            pricing_models_count += 1
            if not parsed_pricing.get("explicit_exact"):
                explicit_exact_all = False
            matched_models[cid] = {
                "verified_model_id": verified_id,
                "has_pricing": True,
                "input_rate_per_m": parsed_pricing["input_rate_per_m"],
                "output_rate_per_m": parsed_pricing["output_rate_per_m"],
                "cache_read_rate_per_m": parsed_pricing["cache_read_rate_per_m"],
                "cache_write_rate_per_m": parsed_pricing["cache_write_rate_per_m"],
                "cache_write_1h_rate_per_m": parsed_pricing.get("cache_write_1h_rate_per_m"),
                "minimum_usd": parsed_pricing.get("minimum_usd"),
                "context_tiers": list(parsed_pricing.get("context_tiers") or ()),
                "exact_rate_decimals": parsed_pricing.get("exact_rate_decimals"),
            }
        else:
            matched_models[cid] = {
                "verified_model_id": verified_id,
                "has_pricing": False,
            }

    if source_type == "floodgate_pricing_page":
        if not any_pricing_seen or pricing_models_count == 0:
            return {
                "ok": True,
                "tariffs_verified": False,
                "rate_precision": "rounded",
                "error": "BLOCKED_EXTERNAL_VERIFICATION: Pricing page lacks exact machine-readable tariff schedule.",
                "matched_models": {},
            }
        root_declares_exact = (root_exact_flag is True or root_prec_str in EXACT_PRECISION_MARKERS)
        if not (root_declares_exact or explicit_exact_all):
            return {
                "ok": True,
                "tariffs_verified": False,
                "rate_precision": "rounded",
                "error": (
                    "BLOCKED_EXTERNAL_VERIFICATION: Official pricing page schedule lacks explicit exact "
                    "precision guarantee; rounded/display webpage rates cannot be used for hard budget."
                ),
                "matched_models": {},
            }

    if any_pricing_seen and pricing_models_count > 0:
        return {
            "ok": True,
            "tariffs_verified": True,
            "rate_precision": "exact",
            "error": None,
            "matched_models": matched_models,
            "issued_at_timestamp": issued_ts,
            "expires_at_timestamp": expires_ts,
            "ttl_seconds": ttl_val,
            "fx_derived": is_fx_payload,
            "ignored_retired_models": ignored_retired_models,
        }

    return {
        "ok": True,
        "tariffs_verified": False,
        "rate_precision": "none",
        "error": "Official response verified model IDs only (no tariff rates included).",
        "matched_models": matched_models,
        "ignored_retired_models": ignored_retired_models,
    }


def detect_catalog_tariff_drift(
    baseline_parsed: Dict[str, Any],
    comparison_parsed: Dict[str, Any],
    max_relative_drift: Decimal = Decimal("0"),
) -> Dict[str, Any]:
    """
    Compares two parsed official catalog tariff snapshots using exact Decimal arithmetic
    and flags FX-derived or catalog-version price drift.
    """
    base_models = baseline_parsed.get("matched_models") or baseline_parsed.get("models") or {}
    comp_models = comparison_parsed.get("matched_models") or comparison_parsed.get("models") or {}
    changed_models: Dict[str, Dict[str, Any]] = {}
    exceeds_tolerance = False

    def _get_dec(entry: Dict[str, Any], field: str) -> Optional[Decimal]:
        ex = entry.get("exact_rate_decimals") or {}
        raw = ex.get(field) if ex.get(field) is not None else entry.get(field)
        if raw is None:
            return None
        try:
            return Decimal(str(raw))
        except InvalidOperation:
            return None

    for cid in APPROVED_CANDIDATES:
        b_ent = base_models.get(cid)
        c_ent = comp_models.get(cid)
        if not isinstance(b_ent, dict) and not isinstance(c_ent, dict):
            continue
        if not isinstance(b_ent, dict) or not isinstance(c_ent, dict):
            changed_models[cid] = {"presence_changed": True}
            exceeds_tolerance = True
            continue
        if bool(b_ent.get("has_pricing")) != bool(c_ent.get("has_pricing")):
            changed_models[cid] = {"pricing_availability_changed": True}
            exceeds_tolerance = True
            continue
        if not b_ent.get("has_pricing"):
            continue

        model_diffs: Dict[str, Dict[str, str]] = {}
        for field in (
            "input_rate_per_m",
            "output_rate_per_m",
            "cache_read_rate_per_m",
            "cache_write_rate_per_m",
            "cache_write_1h_rate_per_m",
            "minimum_usd",
        ):
            b_dec = _get_dec(b_ent, field)
            c_dec = _get_dec(c_ent, field)
            if b_dec is None and c_dec is None:
                continue
            if b_dec != c_dec:
                rel_drift = (
                    abs(c_dec - b_dec) / abs(b_dec)
                    if (b_dec is not None and c_dec is not None and b_dec != 0)
                    else Decimal("1")
                )
                model_diffs[field] = {
                    "baseline": _format_decimal_plain(b_dec) if b_dec is not None else "None",
                    "comparison": _format_decimal_plain(c_dec) if c_dec is not None else "None",
                    "relative_drift": _format_decimal_plain(rel_drift),
                }
                if rel_drift > max_relative_drift:
                    exceeds_tolerance = True
        if model_diffs:
            changed_models[cid] = model_diffs

    base_ver = baseline_parsed.get("catalog_version")
    comp_ver = comparison_parsed.get("catalog_version")
    version_changed = bool(base_ver and comp_ver and base_ver != comp_ver)
    drift_detected = bool(changed_models or version_changed)
    return {
        "drift_detected": drift_detected,
        "exceeds_tolerance": bool(exceeds_tolerance or changed_models),
        "version_changed": version_changed,
        "baseline_catalog_version": base_ver,
        "comparison_catalog_version": comp_ver,
        "changed_models": changed_models,
        "summary": (
            f"FX/catalog drift detected across {len(changed_models)} model(s) "
            f"(version {base_ver} -> {comp_ver})."
            if drift_detected
            else "No FX/catalog rate drift detected."
        ),
    }


def fetch_public_payg_catalog(
    payg_catalog_url: str = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL,
    session: Optional[Any] = None,
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
    current_time: Optional[int] = None,
    candidates: Optional[Dict[str, ModelCandidate]] = None,
) -> Dict[str, Any]:
    """
    Retrieves and parses the public Floodgate PAYG catalog endpoint (`payg/catalog`)
    without API key authorization. Keeps all key-scoped availability strictly UNVERIFIED.
    """
    bundle, fetch_err = _fetch_official_https_response(
        url=payg_catalog_url,
        headers={"User-Agent": "FloodgateBenchmark/1.0"},
        session=session,
        allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
        redirect_allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
    )
    if fetch_err or bundle is None:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "blocked",
            "error": fetch_err or "Failed to fetch public Floodgate payg/catalog.",
            "matched_models": {},
        }
    if bundle.get("status_code") != 200:
        return {
            "ok": False,
            "tariffs_verified": False,
            "rate_precision": "blocked",
            "error": f"Public payg/catalog returned HTTP {bundle.get('status_code')}.",
            "matched_models": {},
            "bundle": bundle,
        }
    parsed = parse_official_floodgate_pricing_response(
        raw_body=bundle["raw_body"],
        source_type="floodgate_payg_catalog",
        candidates=candidates,
        current_time=current_time,
        content_type=bundle.get("content_type", ""),
        routing_group=routing_group,
    )
    parsed["bundle"] = bundle
    return parsed


def _validate_official_source_metadata(
    source_metadata: Any,
    evidence_origin: str,
    tariff_provenance: str,
    verified_ts: int
) -> Optional[str]:
    """Validates official HTTPS source metadata & provenance consistency."""
    if not isinstance(source_metadata, dict):
        return (
            "BLOCKED_EXTERNAL_VERIFICATION: Verified Floodgate tariff snapshot requires "
            "official HTTPS source_metadata (raw response provenance)."
        )

    source_type = str(source_metadata.get("source_type") or "").strip().lower()
    if source_type not in TRUSTED_SOURCE_TYPES:
        return f"BLOCKED_EXTERNAL_VERIFICATION: Unrecognized official source_type '{source_type}'."

    rate_precision = str(source_metadata.get("rate_precision") or "").strip().lower()
    if rate_precision != "exact":
        return (
            f"BLOCKED_EXTERNAL_VERIFICATION: Snapshot rate_precision='{rate_precision}' cannot satisfy "
            "exact hard-budget tariffs (rounded webpage rates prohibited)."
        )

    if source_metadata.get("http_status") != 200:
        return f"BLOCKED_EXTERNAL_VERIFICATION: Official source http_status={source_metadata.get('http_status')} != 200."

    source_url = source_metadata.get("source_url")
    final_url = source_metadata.get("final_url")
    expected_hosts = OFFICIAL_FLOODGATE_API_HOSTS if source_type == "floodgate_api" else OFFICIAL_FLOODGATE_HOSTS
    s_ok, s_err = validate_official_floodgate_url(source_url, allowed_hosts=expected_hosts)
    if not s_ok:
        return s_err
    f_ok, f_err = validate_official_floodgate_url(final_url, allowed_hosts=OFFICIAL_FLOODGATE_HOSTS)
    if not f_ok:
        return f_err

    # False provenance label consistency checks
    if source_type == "floodgate_pricing_page":
        src_parsed = urlparse(str(source_url).strip())
        if (src_parsed.hostname or "").lower() not in {"floodgate.dev", "www.floodgate.dev"} or not src_parsed.path.startswith("/pricing"):
            return f"BLOCKED_EXTERNAL_VERIFICATION: False pricing page provenance URL '{source_url}'."
        if evidence_origin in ("floodgate_api", "floodgate_payg_catalog") or tariff_provenance in ("floodgate_api_models_catalog", "floodgate_official_payg_catalog"):
            return "BLOCKED_EXTERNAL_VERIFICATION: Conflicting API/catalog provenance label on pricing page evidence."
    elif source_type == "floodgate_api":
        if evidence_origin in ("floodgate_pricing_page", "floodgate_payg_catalog") or tariff_provenance in ("floodgate_official_pricing_page", "floodgate_official_payg_catalog"):
            return "BLOCKED_EXTERNAL_VERIFICATION: Conflicting pricing page/payg provenance label on API evidence."
    elif source_type == "floodgate_payg_catalog":
        src_parsed = urlparse(str(source_url).strip())
        if (src_parsed.hostname or "").lower() not in {"floodgate.dev", "www.floodgate.dev", "api.floodgate.dev"} or not src_parsed.path.startswith("/api/payg/catalog"):
            return f"BLOCKED_EXTERNAL_VERIFICATION: False payg/catalog provenance URL '{source_url}'."
        if evidence_origin in ("floodgate_pricing_page", "floodgate_api") or tariff_provenance in ("floodgate_official_pricing_page", "floodgate_api_models_catalog"):
            return "BLOCKED_EXTERNAL_VERIFICATION: Conflicting provenance label on payg/catalog evidence."

    redirect_chain = source_metadata.get("redirect_chain", [])
    if not isinstance(redirect_chain, list):
        return "BLOCKED_EXTERNAL_VERIFICATION: Malformed redirect_chain in source_metadata."
    for hop in redirect_chain:
        if not isinstance(hop, dict):
            return "BLOCKED_EXTERNAL_VERIFICATION: Malformed redirect hop in source_metadata."
        for rk in ("from_url", "to_url"):
            h_ok, h_err = validate_official_floodgate_url(hop.get(rk), allowed_hosts=OFFICIAL_FLOODGATE_HOSTS)
            if not h_ok:
                return f"BLOCKED_UNTRUSTED_REDIRECT: {h_err}"

    retrieved_ts = source_metadata.get("retrieved_at_timestamp")
    if not isinstance(retrieved_ts, int) or isinstance(retrieved_ts, bool):
        return "BLOCKED_EXTERNAL_VERIFICATION: Missing integer retrieved_at_timestamp in source_metadata."
    if retrieved_ts > verified_ts + 60:
        return "BLOCKED_EXTERNAL_VERIFICATION: source_metadata retrieved_at_timestamp exceeds snapshot timestamp."

    return None


def build_catalog_evidence_payload(
    results: Dict[str, Tuple[bool, Optional[str], str]],
    candidates: Dict[str, ModelCandidate],
    config: BenchmarkConfig,
    tariffs_verified: bool = False,
    ttl_seconds: int = 86400,
    evidence_origin: Optional[str] = None,
    tariff_provenance: Optional[str] = None,
    rate_unit: str = SUPPORTED_RATE_UNIT,
    verified_at_timestamp: Optional[int] = None,
    source_metadata: Optional[Dict[str, Any]] = None,
    raw_evidence: Optional[str] = None,
    fx_derived: bool = False,
    catalog_version: Optional[str] = None,
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Dict[str, Any]:
    """Constructs the unsigned catalog/tariff snapshot payload dictionary."""
    if not isinstance(ttl_seconds, int) or isinstance(ttl_seconds, bool) or ttl_seconds <= 0 or ttl_seconds > MAX_EVIDENCE_TTL_SECONDS:
        raise ValueError(f"Invalid ttl_seconds '{ttl_seconds}': must be a positive integer <= {MAX_EVIDENCE_TTL_SECONDS}.")
    if rate_unit != SUPPORTED_RATE_UNIT:
        raise ValueError(f"Unsupported rate_unit '{rate_unit}': expected '{SUPPORTED_RATE_UNIT}'.")

    norm_origin = str(evidence_origin or "").strip().lower()
    norm_prov = str(tariff_provenance or "").strip().lower()
    is_fx_snapshot = bool(fx_derived or norm_origin == "floodgate_payg_catalog" or (source_metadata or {}).get("source_type") == "floodgate_payg_catalog")
    if is_fx_snapshot and tariffs_verified and ttl_seconds > MAX_FX_EVIDENCE_TTL_SECONDS:
        raise ValueError(
            f"Invalid FX catalog ttl_seconds '{ttl_seconds}': exceeds MAX_FX_EVIDENCE_TTL_SECONDS ({MAX_FX_EVIDENCE_TTL_SECONDS}s)."
        )

    if tariffs_verified:
        if norm_origin in UNTRUSTED_EVIDENCE_ORIGINS or norm_prov in UNTRUSTED_EVIDENCE_ORIGINS:
            raise ValueError(
                f"Cannot classify evidence from untrusted origin/provenance ('{norm_origin or norm_prov}') "
                "as verified Floodgate tariffs."
            )
        resolved_origin = evidence_origin or "floodgate_api"
        resolved_provenance = tariff_provenance or "floodgate_api_models_catalog"
        if resolved_origin.strip().lower() not in TRUSTED_EVIDENCE_ORIGINS:
            raise ValueError(
                f"Unrecognized evidence_origin '{resolved_origin}' for verified Floodgate tariffs."
            )
        if resolved_provenance.strip().lower() not in TRUSTED_TARIFF_PROVENANCES:
            raise ValueError(
                f"Unrecognized tariff_provenance '{resolved_provenance}' for verified Floodgate tariffs."
            )
    else:
        if norm_origin in UNTRUSTED_EVIDENCE_ORIGINS:
            raise ValueError(
                f"Cannot persist catalog evidence from untrusted origin '{norm_origin}'."
            )
        resolved_origin = evidence_origin or "floodgate_catalog_id_only"
        resolved_provenance = tariff_provenance or "unverified"

    now_ts = (
        int(verified_at_timestamp)
        if verified_at_timestamp is not None
        else int(datetime.now(timezone.utc).timestamp())
    )
    now_dt = datetime.fromtimestamp(now_ts, tz=timezone.utc)
    expires_ts = now_ts + ttl_seconds

    models_data = {}
    for cid, cand in candidates.items():
        is_verified, verified_id, msg = results.get(cid, (False, None, "Unverified"))
        models_data[cid] = {
            "candidate_id": cand.candidate_id,
            "name": cand.name,
            "group": cand.group,
            "verified_model_id": verified_id,
            "is_verified": bool(is_verified),
            "key_availability_status": cand.key_availability_status,
            "routing_group": cand.routing_group,
            "input_rate_per_m": cand.input_rate_per_m,
            "output_rate_per_m": cand.output_rate_per_m,
            "cache_read_rate_per_m": cand.cache_read_rate_per_m,
            "cache_write_rate_per_m": cand.cache_write_rate_per_m,
            "cache_write_1h_rate_per_m": cand.cache_write_1h_rate_per_m,
            "minimum_usd": cand.minimum_usd,
            "context_tiers": list(cand.context_tiers or ()),
            "catalog_version": cand.catalog_version,
            "exact_rate_decimals": cand.exact_rate_decimals,
            "missing_billing_dimensions": list(cand.missing_billing_dimensions or ()),
            "rate_unit": rate_unit,
            "pricing_source": cand.pricing_source,
            "tariff_provenance": (
                resolved_provenance
                if (tariffs_verified and cand.pricing_source == "floodgate_catalog_verified")
                else cand.pricing_source
            ),
            "pricing_notes": cand.pricing_notes,
            "status_message": msg,
        }

    evidence: Dict[str, Any] = {
        "version": "1.0.0",
        "provider": "floodgate",
        "route": "standard",
        "routing_group": routing_group,
        "gateway_url": config.floodgate_base_url.rstrip("/"),
        "evidence_origin": resolved_origin,
        "tariff_provenance": resolved_provenance,
        "trust_model": "local_hmac_snapshot_integrity_only",
        "rate_unit": rate_unit,
        "fx_derived": bool(is_fx_snapshot),
        "catalog_version": catalog_version,
        "verified_at": now_dt.isoformat(),
        "verified_at_timestamp": now_ts,
        "expires_at_timestamp": expires_ts,
        "ttl_seconds": ttl_seconds,
        "tariffs_verified": bool(tariffs_verified),
        "models": models_data,
        "signature_algorithm": "HMAC-SHA256",
    }
    if source_metadata is not None:
        evidence["source_metadata"] = source_metadata
    if raw_evidence is not None:
        evidence["raw_evidence"] = raw_evidence
        evidence["raw_evidence_sha256"] = hashlib.sha256(raw_evidence.encode("utf-8")).hexdigest()
    return evidence


def _verify_official_snapshot_raw_evidence(
    evidence: Dict[str, Any],
    candidates: Optional[Dict[str, ModelCandidate]] = None
) -> Optional[str]:
    """
    Re-verifies preserved raw HTTP evidence, SHA-256 digest, official HTTPS metadata,
    exact full-precision rates, minimum_usd floors, context_tiers, and model consistency
    whenever tariffs_verified=True.
    """
    verified_ts = int(evidence.get("verified_at_timestamp") or 0)
    origin = str(evidence.get("evidence_origin") or "").strip().lower()
    prov = str(evidence.get("tariff_provenance") or "").strip().lower()
    src_meta = evidence.get("source_metadata")

    meta_err = _validate_official_source_metadata(
        source_metadata=src_meta,
        evidence_origin=origin,
        tariff_provenance=prov,
        verified_ts=verified_ts,
    )
    if meta_err:
        return meta_err

    raw_evidence = evidence.get("raw_evidence")
    raw_sha = evidence.get("raw_evidence_sha256")
    if not isinstance(raw_evidence, str) or not raw_evidence.strip():
        return (
            "BLOCKED_EXTERNAL_VERIFICATION: Verified Floodgate tariff snapshot requires "
            "preserved non-empty raw_evidence from official HTTPS retrieval."
        )
    expected_sha = hashlib.sha256(raw_evidence.encode("utf-8")).hexdigest()
    if not isinstance(raw_sha, str) or not hmac.compare_digest(raw_sha, expected_sha):
        return (
            "BLOCKED_EXTERNAL_VERIFICATION: raw_evidence_sha256 mismatch "
            "(preserved official tariff response corrupted or tampered)."
        )

    source_type = str(src_meta.get("source_type") or "").strip().lower()
    content_type = str(src_meta.get("content_type") or "")
    parsed = parse_official_floodgate_pricing_response(
        raw_body=raw_evidence,
        source_type=source_type,
        candidates=candidates or APPROVED_CANDIDATES,
        current_time=verified_ts,
        content_type=content_type,
    )
    if not parsed.get("tariffs_verified") or parsed.get("rate_precision") != "exact":
        return parsed.get("error") or (
            "BLOCKED_EXTERNAL_VERIFICATION: Preserved raw evidence does not contain authoritative "
            "full-precision Floodgate tariffs."
        )

    matched = parsed.get("matched_models") or {}
    models_data = evidence.get("models") or {}
    verified_models_checked = 0
    for cid, m_ev in models_data.items():
        if m_ev.get("pricing_source") != "floodgate_catalog_verified":
            continue
        verified_models_checked += 1
        raw_entry = matched.get(cid)
        if not raw_entry or not raw_entry.get("has_pricing"):
            return f"BLOCKED_EXTERNAL_VERIFICATION: Raw official evidence lacks verified pricing for '{cid}'."
        if source_type == "floodgate_api" and m_ev.get("verified_model_id") != raw_entry.get("verified_model_id"):
            return (
                f"BLOCKED_EXTERNAL_VERIFICATION: Model '{cid}' verified_model_id "
                f"('{m_ev.get('verified_model_id')}') mismatches raw official API ID ('{raw_entry.get('verified_model_id')}')."
            )
        if source_type == "floodgate_payg_catalog":
            m_vid = m_ev.get("verified_model_id")
            r_vid = raw_entry.get("verified_model_id")
            allowed_vids = {cid, r_vid, _canonical_provider_id_for_candidate(cid)}
            if m_vid not in allowed_vids:
                return (
                    f"BLOCKED_EXTERNAL_VERIFICATION: Model '{cid}' verified_model_id '{m_vid}' "
                    f"mismatches payg/catalog ID '{r_vid}'."
                )
            if m_ev.get("key_availability_status") != "VERIFIED":
                return (
                    f"BLOCKED_EXTERNAL_VERIFICATION: Model '{cid}' claims verified tariffs without "
                    "key_availability_status='VERIFIED'."
                )
        for rate_key in ("input_rate_per_m", "output_rate_per_m"):
            ev_val = m_ev.get(rate_key)
            raw_val = raw_entry.get(rate_key)
            if not _is_valid_finite_number(ev_val) or not _is_valid_finite_number(raw_val):
                return f"BLOCKED_EXTERNAL_VERIFICATION: Missing/invalid {rate_key} for '{cid}'."
            if not math.isclose(float(ev_val), float(raw_val), rel_tol=1e-12, abs_tol=1e-12):
                return (
                    f"BLOCKED_EXTERNAL_VERIFICATION: Rate mismatch for '{cid}' {rate_key} "
                    f"(snapshot={ev_val}, raw_evidence={raw_val})."
                )
        for opt_key in ("cache_read_rate_per_m", "cache_write_rate_per_m", "cache_write_1h_rate_per_m", "minimum_usd"):
            raw_val = raw_entry.get(opt_key)
            ev_val = m_ev.get(opt_key)
            if source_type == "floodgate_payg_catalog" and opt_key == "minimum_usd" and raw_val is None:
                return f"BLOCKED_EXTERNAL_VERIFICATION: payg/catalog raw evidence missing minimum_usd for '{cid}'."
            if raw_val is not None:
                if not _is_valid_finite_number(ev_val) or not math.isclose(float(ev_val), float(raw_val), rel_tol=1e-12, abs_tol=1e-12):
                    return (
                        f"BLOCKED_EXTERNAL_VERIFICATION: Billing field mismatch for '{cid}' {opt_key} "
                        f"(snapshot={ev_val}, raw_evidence={raw_val})."
                    )
        raw_tiers = list(raw_entry.get("context_tiers") or [])
        ev_tiers = list(m_ev.get("context_tiers") or [])
        if raw_tiers != ev_tiers:
            return (
                f"BLOCKED_EXTERNAL_VERIFICATION: context_tiers mismatch for '{cid}' "
                f"(snapshot={ev_tiers}, raw_evidence={raw_tiers})."
            )
        raw_decimals = raw_entry.get("exact_rate_decimals")
        ev_decimals = m_ev.get("exact_rate_decimals")
        if isinstance(raw_decimals, dict) and isinstance(ev_decimals, dict):
            for dk, dv in raw_decimals.items():
                ev_dv = ev_decimals.get(dk)
                if ev_dv is None or Decimal(str(ev_dv)) != Decimal(str(dv)):
                    return (
                        f"BLOCKED_EXTERNAL_VERIFICATION: Exact Decimal rate mismatch for '{cid}' {dk} "
                        f"(snapshot={ev_dv}, raw_evidence={dv})."
                    )

    if verified_models_checked == 0:
        return "BLOCKED_EXTERNAL_VERIFICATION: Snapshot claims tariffs_verified=True but marks zero verified model tariffs."
    return None


def save_catalog_evidence(
    results: Dict[str, Tuple[bool, Optional[str], str]],
    candidates: Dict[str, ModelCandidate],
    config: BenchmarkConfig,
    evidence_path: Optional[Path] = None,
    operator_secret: Optional[str] = None,
    key_path: Optional[Path] = None,
    tariffs_verified: bool = False,
    ttl_seconds: int = 86400,
    evidence_origin: Optional[str] = None,
    tariff_provenance: Optional[str] = None,
    rate_unit: str = SUPPORTED_RATE_UNIT,
    verified_at_timestamp: Optional[int] = None,
    source_metadata: Optional[Dict[str, Any]] = None,
    raw_evidence: Optional[str] = None,
    fx_derived: bool = False,
    catalog_version: Optional[str] = None,
    routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
) -> Path:
    """
    Persists local tamper-evident catalog/tariff verification snapshot with 0600 POSIX permissions.
    Signs local snapshot integrity with HMAC-SHA256 using operator secret (protects stored
    evidence integrity on disk; does NOT establish independent provider identity).
    Strictly refuses to persist tariffs_verified=True without validated official HTTPS
    source_metadata and exact full-precision raw_evidence from Floodgate API, payg/catalog, or pricing page.
    """
    evidence = build_catalog_evidence_payload(
        results=results,
        candidates=candidates,
        config=config,
        tariffs_verified=tariffs_verified,
        ttl_seconds=ttl_seconds,
        evidence_origin=evidence_origin,
        tariff_provenance=tariff_provenance,
        rate_unit=rate_unit,
        verified_at_timestamp=verified_at_timestamp,
        source_metadata=source_metadata,
        raw_evidence=raw_evidence,
        fx_derived=fx_derived,
        catalog_version=catalog_version,
        routing_group=routing_group,
    )

    if tariffs_verified:
        official_err = _verify_official_snapshot_raw_evidence(evidence, candidates=candidates)
        if official_err:
            raise ValueError(official_err)

    path = evidence_path or get_catalog_evidence_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(str(path.parent), 0o700)
    except Exception:
        pass

    # Obtain operator secret for authenticated local HMAC-SHA256 snapshot integrity seal
    from runner.guard import get_or_create_operator_secret
    secret = operator_secret or get_or_create_operator_secret(custom_path=key_path)
    if not secret:
        raise ValueError("Cannot persist catalog evidence: operator secret unavailable for signing.")

    evidence["signature"] = compute_evidence_hmac(evidence, secret)

    tmp_path = path.with_suffix(".tmp." + str(os.getpid()))
    fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(evidence, f, indent=2)
    os.replace(str(tmp_path), str(path))
    logger.info("Saved catalog verification snapshot to %s (HMAC-SHA256: %s)", path, evidence["signature"][:12])
    return path


def validate_catalog_evidence_payload(
    evidence: Dict[str, Any],
    config: Optional[BenchmarkConfig] = None,
    operator_secret: Optional[str] = None,
    key_path: Optional[Path] = None,
    current_time: Optional[int] = None,
) -> Tuple[Optional[Dict[str, ModelCandidate]], Optional[str]]:
    """
    Validates a local stored catalog/tariff verification snapshot dictionary.
    Enforces:
      - Floodgate Standard Route & gateway URL integrity (HTTPS official Floodgate origin)
      - Rejects operator-created, synthetic, self-declared, or unauthenticated tariff claims
      - Requires valid official HTTPS source_metadata + raw_evidence + raw_evidence_sha256 +
        exact full-precision parsed rates whenever tariffs_verified=True
      - Exact model ID, candidate_id, name, and group integrity across all 10 approved models
      - Rate values and rate unit (USD_PER_1M_TOKENS)
      - Timestamps, TTL bounds, and expiry
      - Local HMAC-SHA256 tamper detection (protects stored snapshot integrity on disk;
        rejects unkeyed SHA-256 fingerprints)
    """
    if not isinstance(evidence, dict):
        return None, "Catalog evidence payload must be a JSON object"

    if evidence.get("version") != "1.0.0":
        return None, f"Unsupported evidence version: {evidence.get('version')}"
    if evidence.get("provider") != "floodgate" or evidence.get("route") != "standard":
        return None, f"Evidence mismatch: expected floodgate standard, got {evidence.get('provider')}/{evidence.get('route')}"

    cfg = config or BenchmarkConfig.load()
    expected_url = cfg.floodgate_base_url.rstrip("/")
    if evidence.get("gateway_url") != expected_url:
        return None, f"Gateway URL mismatch: evidence has {evidence.get('gateway_url')}, expected {expected_url}"

    gw_ok, gw_err = validate_official_floodgate_url(evidence.get("gateway_url"), allowed_hosts=OFFICIAL_FLOODGATE_API_HOSTS)
    if not gw_ok:
        return None, gw_err

    src_meta_type = str((evidence.get("source_metadata") or {}).get("source_type") or "").strip().lower()
    raw_tariffs_flag = bool(evidence.get("tariffs_verified", False))
    is_fx_snapshot = bool(
        evidence.get("fx_derived")
        or str(evidence.get("evidence_origin") or "").strip().lower() == "floodgate_payg_catalog"
        or src_meta_type == "floodgate_payg_catalog"
    )
    effective_max_ttl = (
        MAX_FX_EVIDENCE_TTL_SECONDS
        if (is_fx_snapshot and raw_tariffs_flag)
        else MAX_EVIDENCE_TTL_SECONDS
    )

    now_ts = current_time if current_time is not None else int(time.time())
    verified_ts = evidence.get("verified_at_timestamp")
    expires_ts = evidence.get("expires_at_timestamp")
    ttl_seconds = evidence.get("ttl_seconds")

    if not isinstance(expires_ts, int) or isinstance(expires_ts, bool):
        return None, f"Invalid expires_at_timestamp in catalog evidence: {expires_ts}"
    if not isinstance(verified_ts, int) or isinstance(verified_ts, bool):
        return None, f"Invalid verified_at_timestamp in catalog evidence: {verified_ts}"
    if verified_ts > now_ts + 60:
        return None, f"Catalog evidence timestamp {verified_ts} is in the future (current: {now_ts})"
    if expires_ts <= verified_ts:
        return None, f"Invalid catalog evidence expiry window: expires_at ({expires_ts}) <= verified_at ({verified_ts})"
    if not isinstance(ttl_seconds, int) or isinstance(ttl_seconds, bool) or ttl_seconds <= 0 or ttl_seconds > MAX_EVIDENCE_TTL_SECONDS:
        return None, f"Invalid catalog evidence ttl_seconds: {ttl_seconds}"
    if ttl_seconds > effective_max_ttl:
        return None, f"BLOCKED_EXTERNAL_VERIFICATION: Catalog evidence ttl_seconds {ttl_seconds} exceeds FX freshness ceiling ({effective_max_ttl}s)"
    if (expires_ts - verified_ts) != ttl_seconds:
        return None, f"Catalog evidence TTL mismatch: expires_at - verified_at != ttl_seconds ({ttl_seconds})"

    if now_ts >= expires_ts:
        return None, f"Catalog evidence expired at timestamp {expires_ts} (current: {now_ts})"
    if (now_ts - verified_ts) > effective_max_ttl:
        return None, f"BLOCKED_EXTERNAL_VERIFICATION: Catalog evidence exceeded freshness ceiling ({effective_max_ttl}s)"

    # Local snapshot HMAC-SHA256 integrity verification (not independent provider identity)
    sig_algo = evidence.get("signature_algorithm")
    signature = evidence.get("signature")
    if sig_algo != "HMAC-SHA256" or not isinstance(signature, str) or not signature.strip():
        return None, "Catalog evidence lacks authenticated HMAC-SHA256 signature (unkeyed fingerprints strictly rejected)"

    try:
        from runner.guard import get_or_create_operator_secret
        secret = operator_secret or get_or_create_operator_secret(custom_path=key_path)
    except Exception as e:
        return None, f"Cannot retrieve operator secret for evidence authentication: {e}"

    if not secret:
        return None, "Operator secret is empty or unavailable; cannot authenticate evidence"

    expected_sig = compute_evidence_hmac(evidence, secret)
    if not hmac.compare_digest(signature, expected_sig):
        return None, "Catalog evidence HMAC signature verification failed (tampered, forged, or wrong secret)"

    # Validate root rate unit and provenance flags
    root_rate_unit = evidence.get("rate_unit", SUPPORTED_RATE_UNIT)
    if root_rate_unit != SUPPORTED_RATE_UNIT:
        return None, f"Invalid or unsupported rate unit '{root_rate_unit}' (expected '{SUPPORTED_RATE_UNIT}')"

    raw_tariffs_verified = evidence.get("tariffs_verified", False)
    if not isinstance(raw_tariffs_verified, bool):
        return None, "Invalid tariffs_verified field in catalog evidence (must be boolean)"
    tariffs_verified = raw_tariffs_verified

    root_origin = str(evidence.get("evidence_origin") or "").strip().lower()
    root_prov = str(evidence.get("tariff_provenance") or "").strip().lower()
    has_untrusted_root_flags = (
        bool(evidence.get("operator_created"))
        or bool(evidence.get("synthetic"))
        or bool(evidence.get("self_declared"))
        or root_origin in UNTRUSTED_EVIDENCE_ORIGINS
        or (tariffs_verified and root_prov in UNTRUSTED_EVIDENCE_ORIGINS)
    )
    if has_untrusted_root_flags:
        return None, (
            "Untrusted tariff/catalog evidence rejected: operator-created, synthetic, self-declared, "
            "or unauthenticated evidence cannot be classified as verified Floodgate tariffs or catalog evidence"
        )

    models_data = evidence.get("models", {})
    if not isinstance(models_data, dict):
        return None, "Catalog evidence model list must be a JSON object"
    retired_keys = [k for k in models_data if str(k).lower() in RETIRED_CANDIDATE_IDS]
    if retired_keys or len(models_data) == 11:
        return None, (
            "BLOCKED_ROSTER_POLICY: Catalog evidence model list does not match approved candidates roster "
            f"(historical 11-model evidence or retired candidate(s) {retired_keys} rejected; "
            "Phase 1 approves strictly 10 candidates)."
        )
    if set(models_data.keys()) != set(APPROVED_CANDIDATES.keys()):
        return None, "Catalog evidence model list does not match approved candidates roster"

    if tariffs_verified:
        if not root_origin or root_origin not in TRUSTED_EVIDENCE_ORIGINS:
            return None, f"Missing or unrecognized evidence_origin '{root_origin}' for verified Floodgate tariffs"
        if not root_prov or root_prov not in TRUSTED_TARIFF_PROVENANCES:
            return None, f"Missing or unrecognized tariff provenance '{root_prov}' for verified Floodgate tariffs"
    else:
        if root_origin and root_origin not in TRUSTED_CATALOG_ID_ORIGINS:
            return None, f"Unrecognized evidence_origin '{root_origin}' in catalog evidence"

    reconstructed: Dict[str, ModelCandidate] = {}
    for cid, baseline in APPROVED_CANDIDATES.items():
        m_ev = models_data[cid]
        if not isinstance(m_ev, dict):
            return None, f"Malformed model entry for '{cid}' in catalog evidence"

        if m_ev.get("candidate_id", cid) != cid:
            return None, f"Model '{cid}' candidate_id mismatch in catalog evidence"
        if m_ev.get("group", baseline.group) != baseline.group:
            return None, f"Model '{cid}' group mismatch in catalog evidence"
        if m_ev.get("name", baseline.name) != baseline.name:
            return None, f"Model '{cid}' name mismatch in catalog evidence"

        m_rate_unit = m_ev.get("rate_unit", root_rate_unit)
        if m_rate_unit != SUPPORTED_RATE_UNIT:
            return None, f"Model '{cid}' has invalid rate unit '{m_rate_unit}' (expected '{SUPPORTED_RATE_UNIT}')"

        pricing_source = m_ev.get("pricing_source", baseline.pricing_source)
        if pricing_source not in ("floodgate_catalog_verified", "user_observed_reference", "pending_catalog_verification", "unverified"):
            return None, f"Untrusted pricing source '{pricing_source}' for model '{cid}'"

        m_origin = str(m_ev.get("evidence_origin") or m_ev.get("origin") or "").strip().lower()
        m_prov = str(m_ev.get("tariff_provenance") or "").strip().lower()
        m_untrusted_flags = (
            bool(m_ev.get("operator_created"))
            or bool(m_ev.get("synthetic"))
            or bool(m_ev.get("self_declared"))
            or m_origin in UNTRUSTED_EVIDENCE_ORIGINS
        )

        # Prevent local JSON from self-declaring trusted pricing provenance without verified tariff proof
        if pricing_source == "floodgate_catalog_verified":
            if not tariffs_verified:
                return None, f"Model '{cid}' self-declares verified pricing source without verified tariff provenance"
            if m_untrusted_flags or m_prov in UNTRUSTED_EVIDENCE_ORIGINS:
                return None, f"Model '{cid}' claims verified tariffs from untrusted origin without verified tariff provenance"
            effective_m_prov = m_prov or root_prov
            if not effective_m_prov or effective_m_prov not in TRUSTED_TARIFF_PROVENANCES:
                return None, f"Model '{cid}' has unrecognized tariff provenance '{effective_m_prov}' without verified tariff provenance"
            effective_m_origin = m_origin or root_origin
            if not effective_m_origin or effective_m_origin not in TRUSTED_EVIDENCE_ORIGINS:
                return None, f"Model '{cid}' has unrecognized evidence origin '{effective_m_origin}' without verified tariff provenance"

        # Prevent altering unverified or user_observed_reference provenance without verified tariffs
        if baseline.pricing_source == "user_observed_reference" and pricing_source != "floodgate_catalog_verified":
            if pricing_source != "user_observed_reference":
                return None, f"Model '{cid}' attempts to alter user_observed_reference pricing provenance without verified tariffs"

        if baseline.pricing_source != "user_observed_reference" and pricing_source != "floodgate_catalog_verified":
            if pricing_source != baseline.pricing_source:
                return None, f"Model '{cid}' attempts to alter pricing provenance to '{pricing_source}' without verified tariffs"

        raw_is_verified = m_ev.get("is_verified", False)
        if not isinstance(raw_is_verified, bool):
            return None, f"Model '{cid}' has non-boolean is_verified field"
        is_verified = raw_is_verified
        verified_id = m_ev.get("verified_model_id")
        if is_verified:
            if m_untrusted_flags:
                return None, f"Model '{cid}' claims verified status from untrusted origin"
            if not _is_valid_verified_model_id(verified_id):
                return None, f"Model '{cid}' marked verified but missing or invalid verified_model_id"
        elif verified_id is not None:
            return None, f"Model '{cid}' has non-null verified_model_id '{verified_id}' while is_verified is False"
        if pricing_source == "floodgate_catalog_verified" and not is_verified:
            return None, f"Model '{cid}' cannot have floodgate_catalog_verified tariffs while catalog ID is unverified"

        raw_key_avail = m_ev.get("key_availability_status")
        if raw_key_avail is None:
            key_avail = "VERIFIED" if is_verified else "UNVERIFIED"
        else:
            key_avail = str(raw_key_avail).strip().upper()
        if key_avail not in ("VERIFIED", "UNVERIFIED"):
            return None, f"Model '{cid}' has invalid key_availability_status '{raw_key_avail}'"
        if pricing_source == "floodgate_catalog_verified" and key_avail != "VERIFIED":
            return None, f"Model '{cid}' cannot have floodgate_catalog_verified tariffs while key_availability_status is '{key_avail}'"
        if not is_verified and key_avail == "VERIFIED":
            return None, f"Model '{cid}' claims key_availability_status='VERIFIED' while is_verified is False"

        m_routing = m_ev.get("routing_group", baseline.routing_group)
        if m_routing is not None and not isinstance(m_routing, str):
            return None, f"Model '{cid}' has invalid routing_group '{m_routing}'"
        if pricing_source == "floodgate_catalog_verified" and m_routing is not None and m_routing != APPROVED_PHASE1_ROUTING_GROUP:
            return None, f"Model '{cid}' uses non-Standard routing_group '{m_routing}'"

        in_rate = m_ev.get("input_rate_per_m", baseline.input_rate_per_m)
        out_rate = m_ev.get("output_rate_per_m", baseline.output_rate_per_m)
        cache_read_rate = m_ev.get("cache_read_rate_per_m", baseline.cache_read_rate_per_m)
        cache_write_rate = m_ev.get("cache_write_rate_per_m", baseline.cache_write_rate_per_m)
        cache_write_1h_rate = m_ev.get("cache_write_1h_rate_per_m", baseline.cache_write_1h_rate_per_m)
        min_usd = m_ev.get("minimum_usd", baseline.minimum_usd)

        for rk, rv in (("input_rate_per_m", in_rate), ("output_rate_per_m", out_rate)):
            if rv is not None:
                if not _is_valid_finite_number(rv) or float(rv) <= 0.0 or float(rv) > 10000.0:
                    return None, f"Model '{cid}' has invalid {rk}='{rv}' (must be finite positive USD per 1M tokens)"
        for ck, cv in (
            ("cache_read_rate_per_m", cache_read_rate),
            ("cache_write_rate_per_m", cache_write_rate),
            ("cache_write_1h_rate_per_m", cache_write_1h_rate),
        ):
            if cv is not None:
                if not _is_valid_finite_number(cv) or float(cv) < 0.0 or float(cv) > 10000.0:
                    return None, f"Model '{cid}' has invalid {ck}='{cv}' (must be finite non-negative USD per 1M tokens)"
        if min_usd is not None:
            if not _is_valid_finite_number(min_usd) or float(min_usd) < 0.0 or float(min_usd) > 1000.0:
                return None, f"Model '{cid}' has invalid minimum_usd='{min_usd}' (must be finite non-negative USD)"

        raw_tiers = m_ev.get("context_tiers", list(baseline.context_tiers))
        parsed_tiers, tiers_err = _parse_context_tiers(raw_tiers)
        if tiers_err:
            return None, f"Model '{cid}' has invalid context_tiers: {tiers_err}"

        raw_missing_dims = m_ev.get("missing_billing_dimensions", list(baseline.missing_billing_dimensions))
        if not isinstance(raw_missing_dims, (list, tuple)) or any(not isinstance(d, str) for d in raw_missing_dims):
            return None, f"Model '{cid}' has invalid missing_billing_dimensions field"
        missing_dims = tuple(raw_missing_dims)

        raw_exact_dec = m_ev.get("exact_rate_decimals", baseline.exact_rate_decimals)
        exact_dec_map: Optional[Dict[str, str]] = None
        if raw_exact_dec is not None:
            if not isinstance(raw_exact_dec, dict):
                return None, f"Model '{cid}' has malformed exact_rate_decimals (expected dict)"
            exact_dec_map = {}
            float_lookup = {
                "input_rate_per_m": in_rate,
                "output_rate_per_m": out_rate,
                "cache_read_rate_per_m": cache_read_rate,
                "cache_write_rate_per_m": cache_write_rate,
                "cache_write_1h_rate_per_m": cache_write_1h_rate,
                "minimum_usd": min_usd,
            }
            for dk, dv in raw_exact_dec.items():
                d_dec, d_prec, d_err = _parse_exact_rate_decimal_exact(
                    dv, multiplier=Decimal("1"), allow_zero=(dk != "input_rate_per_m" and dk != "output_rate_per_m")
                )
                if d_prec == "rounded" or d_err or d_dec is None:
                    return None, f"Model '{cid}' has invalid exact_rate_decimals['{dk}']='{dv}': {d_err}"
                f_val = float_lookup.get(dk)
                if f_val is not None and not math.isclose(float(f_val), float(d_dec), rel_tol=1e-11, abs_tol=1e-12):
                    return None, f"Model '{cid}' rate mismatch for exact_rate_decimals['{dk}'] ({dv} vs {f_val})"
                exact_dec_map[str(dk)] = _format_decimal_plain(d_dec)

        m_catalog_ver = m_ev.get("catalog_version", baseline.catalog_version)
        if m_catalog_ver is not None and not isinstance(m_catalog_ver, str):
            return None, f"Model '{cid}' has invalid catalog_version"

        if pricing_source == "floodgate_catalog_verified":
            if in_rate is None or out_rate is None:
                return None, f"Model '{cid}' claims floodgate_catalog_verified pricing but lacks input/output tariff rates"
            if missing_dims:
                return None, f"Model '{cid}' claims floodgate_catalog_verified pricing with missing_billing_dimensions={list(missing_dims)}"
            if is_fx_snapshot and min_usd is None:
                return None, f"Model '{cid}' payg/catalog snapshot lacks required minimum_usd floor"

        # Non-verified models must keep exact baseline rates (no silent tariff injection)
        if pricing_source != "floodgate_catalog_verified":
            if (
                in_rate != baseline.input_rate_per_m
                or out_rate != baseline.output_rate_per_m
                or cache_read_rate != baseline.cache_read_rate_per_m
                or cache_write_rate != baseline.cache_write_rate_per_m
                or cache_write_1h_rate != baseline.cache_write_1h_rate_per_m
                or min_usd != baseline.minimum_usd
                or (parsed_tiers or ()) != baseline.context_tiers
            ):
                return None, f"Model '{cid}' modifies tariff rates without verified tariff provenance"

        reconstructed[cid] = ModelCandidate(
            name=baseline.name,
            group=baseline.group,
            candidate_id=baseline.candidate_id,
            verified_model_id=verified_id if is_verified else None,
            is_verified=is_verified,
            input_rate_per_m=float(in_rate) if in_rate is not None else None,
            output_rate_per_m=float(out_rate) if out_rate is not None else None,
            cache_read_rate_per_m=float(cache_read_rate) if cache_read_rate is not None else None,
            cache_write_rate_per_m=float(cache_write_rate) if cache_write_rate is not None else None,
            pricing_source=pricing_source,
            pricing_notes=m_ev.get("pricing_notes", baseline.pricing_notes),
            cache_write_1h_rate_per_m=float(cache_write_1h_rate) if cache_write_1h_rate is not None else None,
            minimum_usd=float(min_usd) if min_usd is not None else None,
            routing_group=m_routing,
            context_tiers=parsed_tiers or (),
            key_availability_status=key_avail,
            catalog_version=m_catalog_ver,
            exact_rate_decimals=exact_dec_map,
            missing_billing_dimensions=missing_dims,
        )

    # Whenever verified tariffs are claimed, verify preserved official HTTPS source metadata & raw evidence integrity
    if tariffs_verified:
        raw_err = _verify_official_snapshot_raw_evidence(evidence, candidates=APPROVED_CANDIDATES)
        if raw_err:
            return None, raw_err

    return reconstructed, None


def load_catalog_evidence(
    evidence_path: Optional[Path] = None,
    config: Optional[BenchmarkConfig] = None,
    operator_secret: Optional[str] = None,
    key_path: Optional[Path] = None,
    current_time: Optional[int] = None,
) -> Tuple[Optional[Dict[str, ModelCandidate]], Optional[str]]:
    """
    Loads and validates a local catalog/tariff verification snapshot from disk.
    Enforces local HMAC-SHA256 integrity, freshness, URL/provenance checks, and
    re-validates preserved raw official evidence when tariffs_verified=True.
    """
    path = evidence_path or get_catalog_evidence_path()
    if not path.exists():
        return None, f"Catalog evidence file not found at {path}"

    try:
        with open(path, "r", encoding="utf-8") as f:
            evidence = json.load(f)
    except Exception as e:
        logger.warning("Corrupted catalog evidence JSON at %s: %s", path, e)
        return None, f"Corrupted catalog evidence JSON: {e}"

    reconstructed, err = validate_catalog_evidence_payload(
        evidence=evidence,
        config=config,
        operator_secret=operator_secret,
        key_path=key_path,
        current_time=current_time,
    )
    if err or reconstructed is None:
        return None, err

    sig_prefix = str(evidence.get("signature", ""))[:12]
    logger.info("Loaded authenticated catalog verification snapshot from %s (HMAC: %s)", path, sig_prefix)
    return reconstructed, None


def ingest_offline_tariff_evidence(
    source: Any,
    config: Optional[BenchmarkConfig] = None,
    target_evidence_path: Optional[Path] = None,
    operator_secret: Optional[str] = None,
    key_path: Optional[Path] = None,
    current_time: Optional[int] = None,
) -> Tuple[bool, str, Optional[Dict[str, ModelCandidate]]]:
    """
    Rejects arbitrary operator-written pricing files submitted offline (F-03).

    Per Floodgate Support clarification: Floodgate does NOT offer a signed offline
    model-price file; authoritative prices come exclusively via authenticated HTTPS
    from Floodgate's official API or https://floodgate.dev/pricing. Local HMAC protects
    stored snapshot integrity only and never turns an operator-submitted offline file
    into verified Floodgate tariffs.
    """
    if isinstance(source, (str, Path)):
        src_path = Path(source)
        if not src_path.exists():
            return False, f"BLOCKED_EXTERNAL_VERIFICATION: Evidence file not found at {src_path}", None
        try:
            with open(src_path, "r", encoding="utf-8") as f:
                payload = json.load(f)
        except Exception as e:
            return False, f"BLOCKED_EXTERNAL_VERIFICATION: Invalid JSON evidence at {src_path}: {e}", None
    elif isinstance(source, dict):
        payload = source
    else:
        return False, "BLOCKED_EXTERNAL_VERIFICATION: Unsupported evidence source type.", None

    if not isinstance(payload, dict):
        return False, "BLOCKED_EXTERNAL_VERIFICATION: Offline evidence payload must be a JSON object.", None

    # Validate structural / signature integrity first so malformed or tampered files report specific errors cleanly
    untrusted_err = _check_payload_untrusted_flags(payload)
    if untrusted_err:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: {untrusted_err}", None

    claims_verified_tariffs = bool(payload.get("tariffs_verified"))
    models_obj = payload.get("models")
    if isinstance(models_obj, dict):
        for m_ev in models_obj.values():
            if isinstance(m_ev, dict) and m_ev.get("pricing_source") == "floodgate_catalog_verified":
                claims_verified_tariffs = True
                break
    elif any(k in payload for k in ("tariffs", "prices", "pricing")):
        claims_verified_tariffs = True

    if claims_verified_tariffs:
        return False, (
            "BLOCKED_EXTERNAL_VERIFICATION: Floodgate offers no signed offline tariff file. "
            "Arbitrary operator-written or offline-supplied pricing files (even with trusted labels or "
            "local HMAC signatures) cannot establish verified Floodgate tariffs. Retrieve authoritative "
            "rates over authenticated HTTPS from Floodgate API or https://floodgate.dev/pricing."
        ), None

    reconstructed, err = validate_catalog_evidence_payload(
        evidence=payload,
        config=config,
        operator_secret=operator_secret,
        key_path=key_path,
        current_time=current_time,
    )
    if err or reconstructed is None:
        return False, f"BLOCKED_EXTERNAL_VERIFICATION: Offline snapshot rejected: {err}", None

    return False, (
        "BLOCKED_EXTERNAL_VERIFICATION: Offline snapshot contains zero verified Floodgate tariffs "
        "(live official HTTPS tariff retrieval required before paid execution)."
    ), None


class ModelRegistry:
    """Read-only access and official-source catalog/tariff verification for approved candidates."""

    def __init__(
        self,
        candidates: Optional[Dict[str, ModelCandidate]] = None,
        evidence_path: Optional[Path] = None,
        operator_secret: Optional[str] = None,
        key_path: Optional[Path] = None,
        load_evidence: bool = True,
    ):
        if candidates is not None:
            roster_err = _validate_approved_roster_map(candidates)
            if roster_err:
                raise ValueError(roster_err)
            self._candidates = dict(candidates)
        else:
            self._candidates = dict(APPROVED_CANDIDATES)
            if load_evidence:
                verified_models, err = load_catalog_evidence(
                    evidence_path=evidence_path,
                    operator_secret=operator_secret,
                    key_path=key_path,
                )
                if verified_models:
                    self._candidates = verified_models
                elif err and "not found" not in err.lower():
                    logger.warning("Failed to load catalog evidence: %s", err)

    def get(self, candidate_id: str) -> Optional[ModelCandidate]:
        return self._candidates.get(candidate_id)

    def get_by_name(self, name: str) -> Optional[ModelCandidate]:
        for candidate in self._candidates.values():
            if candidate.name.lower() == name.lower():
                return candidate
        return None

    def list_all(self) -> List[ModelCandidate]:
        return list(self._candidates.values())

    def list_group_a(self) -> List[ModelCandidate]:
        return [c for c in self._candidates.values() if c.group == "A"]

    def list_group_b(self) -> List[ModelCandidate]:
        return [c for c in self._candidates.values() if c.group == "B"]

    def list_by_group(self, group: str) -> List[ModelCandidate]:
        group_upper = group.upper()
        if group_upper == "A":
            return self.list_group_a()
        elif group_upper == "B":
            return self.list_group_b()
        elif group_upper in ("ALL", "*"):
            return self.list_all()
        else:
            raise ValueError(f"Unknown group '{group}'. Must be 'A', 'B', or 'all'.")

    def inspect_public_payg_catalog(
        self,
        payg_catalog_url: str = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL,
        session: Optional[Any] = None,
        routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
        current_time: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Inspects the unauthenticated public Floodgate PAYG catalog schema (`payg/catalog`)
        without mutating verified status or granting key-scoped availability.
        All models retain key_availability_status='UNVERIFIED', is_verified=False,
        and verified_model_id=None until authenticated Gate A (/v1/models).
        """
        parsed = fetch_public_payg_catalog(
            payg_catalog_url=payg_catalog_url,
            session=session,
            routing_group=routing_group,
            current_time=current_time,
            candidates=self._candidates,
        )
        matched = parsed.get("matched_models") or {}
        preview_candidates: Dict[str, ModelCandidate] = {}
        observed_provider_ids: Dict[str, Optional[str]] = {}

        for cid, cand in self._candidates.items():
            entry = matched.get(cid)
            if entry and entry.get("has_pricing"):
                observed_pid = entry.get("observed_provider_model_id") or entry.get("verified_model_id")
                observed_provider_ids[cid] = observed_pid
                preview_candidates[cid] = ModelCandidate(
                    name=cand.name,
                    group=cand.group,
                    candidate_id=cand.candidate_id,
                    verified_model_id=None,
                    is_verified=False,
                    input_rate_per_m=entry["input_rate_per_m"],
                    output_rate_per_m=entry["output_rate_per_m"],
                    cache_read_rate_per_m=entry.get("cache_read_rate_per_m"),
                    cache_write_rate_per_m=entry.get("cache_write_rate_per_m"),
                    pricing_source="payg_catalog_public_unverified",
                    pricing_notes=(
                        f"Public payg/catalog Standard preview only (provider_id={observed_pid}); "
                        "key_availability_status=UNVERIFIED pending Gate A /v1/models."
                    ),
                    cache_write_1h_rate_per_m=entry.get("cache_write_1h_rate_per_m"),
                    minimum_usd=entry.get("minimum_usd"),
                    routing_group=entry.get("routing_group"),
                    context_tiers=tuple(entry.get("context_tiers") or ()),
                    key_availability_status="UNVERIFIED",
                    catalog_version=entry.get("catalog_version") or parsed.get("catalog_version"),
                    exact_rate_decimals=entry.get("exact_rate_decimals"),
                    missing_billing_dimensions=(),
                )
            else:
                observed_provider_ids[cid] = entry.get("observed_provider_model_id") if entry else None
                preview_candidates[cid] = ModelCandidate(
                    name=cand.name,
                    group=cand.group,
                    candidate_id=cand.candidate_id,
                    verified_model_id=None,
                    is_verified=False,
                    input_rate_per_m=cand.input_rate_per_m,
                    output_rate_per_m=cand.output_rate_per_m,
                    cache_read_rate_per_m=cand.cache_read_rate_per_m,
                    cache_write_rate_per_m=cand.cache_write_rate_per_m,
                    pricing_source=cand.pricing_source,
                    pricing_notes=cand.pricing_notes,
                    cache_write_1h_rate_per_m=cand.cache_write_1h_rate_per_m,
                    minimum_usd=cand.minimum_usd,
                    routing_group=cand.routing_group,
                    context_tiers=cand.context_tiers,
                    key_availability_status="UNVERIFIED",
                    catalog_version=parsed.get("catalog_version"),
                    exact_rate_decimals=cand.exact_rate_decimals,
                    missing_billing_dimensions=cand.missing_billing_dimensions,
                )

        return {
            "ok": bool(parsed.get("ok")),
            "tariffs_verified": False,
            "public_tariffs_parsed": bool(parsed.get("tariffs_verified")),
            "rate_precision": parsed.get("rate_precision"),
            "catalog_version": parsed.get("catalog_version"),
            "routing_group": routing_group,
            "key_availability_status": "UNVERIFIED",
            "observed_provider_ids": observed_provider_ids,
            "preview_candidates": preview_candidates,
            "matched_models": matched,
            "ignored_retired_models": parsed.get("ignored_retired_models", []),
            "error": parsed.get("error"),
        }

    def verify_from_official_sources(
        self,
        config: Optional[BenchmarkConfig] = None,
        evidence_path: Optional[Path] = None,
        operator_secret: Optional[str] = None,
        key_path: Optional[Path] = None,
        session: Optional[Any] = None,
        pricing_page_url: str = OFFICIAL_FLOODGATE_PRICING_PAGE_URL,
        include_pricing_page: bool = True,
        current_time: Optional[int] = None,
        include_payg_catalog: bool = False,
        payg_catalog_url: str = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL,
        routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
        verify_fx_stability: bool = False,
        fx_ttl_seconds: int = DEFAULT_FX_CATALOG_TTL_SECONDS,
        baseline_payg_parsed: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Official-source catalog and tariff verification via authenticated HTTPS against:
          1. Floodgate API (`/models` endpoint under validated official `api.floodgate.dev` HTTPS host)
          2. Official Floodgate PAYG catalog (`https://floodgate.dev/api/payg/catalog`) when enabled
          3. Floodgate official pricing page (`https://floodgate.dev/pricing`) when needed

        Enforces approved 10-model roster, explicit 'Standard' routing, FX freshness TTL,
        and preserves raw HTTP evidence, SHA-256 digest, source metadata, and local HMAC integrity.
        Never promotes rounded webpage prices or unverified/malformed rates to verified tariffs.
        """
        cfg = config or BenchmarkConfig.load()
        results: Dict[str, Tuple[bool, Optional[str], str]] = {}

        if routing_group != APPROVED_PHASE1_ROUTING_GROUP:
            msg = (
                f"BLOCKED_EXTERNAL_VERIFICATION: Verification restricted to explicit "
                f"routing_group='{APPROVED_PHASE1_ROUTING_GROUP}' (got '{routing_group}')."
            )
            for cid in self._candidates:
                results[cid] = (False, None, msg)
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "invalid_routing_group",
                "message": msg,
                "evidence_path": None,
                "results": results,
            }

        roster_err = _validate_approved_roster_map(self._candidates)
        if roster_err:
            for cid in self._candidates:
                results[cid] = (False, None, roster_err)
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "invalid_roster",
                "message": roster_err,
                "evidence_path": None,
                "results": results,
            }

        if not cfg.floodgate_api_key:
            msg = "BLOCKED_EXTERNAL_VERIFICATION: FLOODGATE_API_KEY not configured. Cannot verify against live official sources."
            for cid, cand in self._candidates.items():
                results[cid] = (False, cand.verified_model_id, msg)
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "none",
                "message": msg,
                "evidence_path": None,
                "results": results,
            }

        gw_ok, gw_err = validate_official_floodgate_url(cfg.floodgate_base_url, allowed_hosts=OFFICIAL_FLOODGATE_API_HOSTS)
        if not gw_ok:
            for cid in self._candidates:
                results[cid] = (False, None, gw_err or "Untrusted gateway URL.")
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "invalid",
                "message": gw_err,
                "evidence_path": None,
                "results": results,
            }

        api_url = f"{cfg.floodgate_base_url.rstrip('/')}/models"
        api_headers = {
            "Authorization": f"Bearer {cfg.floodgate_api_key}",
            "User-Agent": "FloodgateBenchmark/1.0",
        }
        api_bundle, api_err = _fetch_official_https_response(
            url=api_url,
            headers=api_headers,
            session=session,
            allowed_hosts=OFFICIAL_FLOODGATE_API_HOSTS,
            redirect_allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
        )
        if api_err or api_bundle is None:
            msg = api_err or "Failed to retrieve Floodgate official API catalog."
            for cid, cand in self._candidates.items():
                results[cid] = (False, cand.verified_model_id, msg)
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "none",
                "message": msg,
                "evidence_path": None,
                "results": results,
            }

        if api_bundle["status_code"] != 200:
            msg = f"Floodgate API returned HTTP {api_bundle['status_code']}: {api_bundle['raw_body'][:200]}"
            logger.error(msg)
            for cid in self._candidates:
                results[cid] = (False, None, msg)
            return {
                "status": "blocked" if api_bundle["status_code"] in (401, 403) else "unverified",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": "none",
                "message": msg,
                "evidence_path": None,
                "results": results,
            }

        api_parsed = parse_official_floodgate_pricing_response(
            raw_body=api_bundle["raw_body"],
            source_type="floodgate_api",
            candidates=self._candidates,
            current_time=current_time,
            content_type=api_bundle["content_type"],
            routing_group=routing_group,
        )
        if not api_parsed.get("ok"):
            msg = f"BLOCKED_EXTERNAL_VERIFICATION: {api_parsed.get('error')}"
            for cid in self._candidates:
                results[cid] = (False, None, msg)
            return {
                "status": "blocked",
                "verified_count": 0,
                "tariffs_verified_count": 0,
                "rate_precision": api_parsed.get("rate_precision", "malformed"),
                "message": msg,
                "evidence_path": None,
                "results": results,
            }

        api_matched = api_parsed.get("matched_models") or {}
        verified_ids_map: Dict[str, str] = {}
        for cid, entry in api_matched.items():
            if entry.get("verified_model_id"):
                verified_ids_map[cid] = entry["verified_model_id"]

        chosen_tariffs_verified = False
        chosen_origin = "floodgate_catalog_id_only"
        chosen_prov = "unverified"
        chosen_bundle = api_bundle
        chosen_precision = api_parsed.get("rate_precision", "none")
        chosen_tariffs_source = None
        chosen_fx_derived = bool(api_parsed.get("fx_derived"))
        chosen_catalog_version: Optional[str] = None
        chosen_ttl_seconds = 86400
        block_reason: Optional[str] = None

        if api_parsed.get("tariffs_verified") and chosen_precision == "exact":
            chosen_tariffs_verified = True
            chosen_origin = "floodgate_api"
            chosen_prov = "floodgate_api_models_catalog"
            chosen_tariffs_source = api_matched
            if chosen_fx_derived:
                chosen_ttl_seconds = min(
                    int(api_parsed.get("ttl_seconds") or fx_ttl_seconds),
                    MAX_FX_EVIDENCE_TTL_SECONDS,
                )
        else:
            if chosen_precision == "rounded":
                block_reason = api_parsed.get("error") or (
                    "BLOCKED_EXTERNAL_VERIFICATION: Rounded API rates cannot be used for hard budget."
                )
            elif include_payg_catalog and verified_ids_map:
                payg_bundle, payg_err = _fetch_official_https_response(
                    url=payg_catalog_url,
                    headers={"User-Agent": "FloodgateBenchmark/1.0"},
                    session=session,
                    allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
                    redirect_allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
                )
                if payg_err or payg_bundle is None:
                    block_reason = payg_err or "Failed to retrieve Floodgate official payg/catalog."
                    chosen_precision = "blocked"
                elif payg_bundle["status_code"] != 200:
                    block_reason = (
                        f"BLOCKED_EXTERNAL_VERIFICATION: payg/catalog returned HTTP {payg_bundle['status_code']}."
                    )
                    chosen_precision = "none"
                    chosen_bundle = payg_bundle
                else:
                    payg_parsed = parse_official_floodgate_pricing_response(
                        raw_body=payg_bundle["raw_body"],
                        source_type="floodgate_payg_catalog",
                        candidates=self._candidates,
                        current_time=current_time,
                        content_type=payg_bundle["content_type"],
                        routing_group=routing_group,
                    )
                    chosen_bundle = payg_bundle
                    chosen_precision = payg_parsed.get("rate_precision", "malformed")
                    chosen_catalog_version = payg_parsed.get("catalog_version")
                    if payg_parsed.get("ok") and payg_parsed.get("tariffs_verified") and chosen_precision == "exact":
                        fx_drift_blocked = False
                        if baseline_payg_parsed is not None:
                            drift = detect_catalog_tariff_drift(baseline_payg_parsed, payg_parsed)
                            if drift["drift_detected"]:
                                block_reason = (
                                    f"BLOCKED_EXTERNAL_VERIFICATION: {drift['summary']} "
                                    "Changing FX-derived Standard rates rejected."
                                )
                                chosen_precision = "fx_unstable"
                                fx_drift_blocked = True
                        if not fx_drift_blocked and verify_fx_stability:
                            recheck_bundle, recheck_err = _fetch_official_https_response(
                                url=payg_catalog_url,
                                headers={"User-Agent": "FloodgateBenchmark/1.0"},
                                session=session,
                                allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
                                redirect_allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
                            )
                            if recheck_err or recheck_bundle is None or recheck_bundle.get("status_code") != 200:
                                block_reason = (
                                    recheck_err
                                    or f"BLOCKED_EXTERNAL_VERIFICATION: FX stability recheck HTTP {getattr(recheck_bundle, 'get', lambda *_: None)('status_code')}."
                                )
                                chosen_precision = "fx_unstable"
                                fx_drift_blocked = True
                            else:
                                recheck_parsed = parse_official_floodgate_pricing_response(
                                    raw_body=recheck_bundle["raw_body"],
                                    source_type="floodgate_payg_catalog",
                                    candidates=self._candidates,
                                    current_time=current_time,
                                    content_type=recheck_bundle["content_type"],
                                    routing_group=routing_group,
                                )
                                drift2 = detect_catalog_tariff_drift(payg_parsed, recheck_parsed)
                                if not recheck_parsed.get("tariffs_verified") or drift2["drift_detected"]:
                                    block_reason = (
                                        f"BLOCKED_EXTERNAL_VERIFICATION: {drift2['summary']} "
                                        "Changing FX-derived Standard rates between consecutive fetches rejected."
                                    )
                                    chosen_precision = "fx_unstable"
                                    fx_drift_blocked = True

                        if not fx_drift_blocked:
                            chosen_tariffs_verified = True
                            chosen_origin = "floodgate_payg_catalog"
                            chosen_prov = "floodgate_official_payg_catalog"
                            chosen_tariffs_source = payg_parsed.get("matched_models") or {}
                            chosen_fx_derived = True
                            chosen_ttl_seconds = min(
                                int(payg_parsed.get("ttl_seconds") or fx_ttl_seconds),
                                MAX_FX_EVIDENCE_TTL_SECONDS,
                            )
                    else:
                        block_reason = payg_parsed.get("error") or (
                            "BLOCKED_EXTERNAL_VERIFICATION: Authoritative exact Standard tariffs unavailable from payg/catalog."
                        )
            elif include_pricing_page and verified_ids_map:
                page_headers = {"User-Agent": "FloodgateBenchmark/1.0"}
                page_bundle, page_err = _fetch_official_https_response(
                    url=pricing_page_url,
                    headers=page_headers,
                    session=session,
                    allowed_hosts={"floodgate.dev", "www.floodgate.dev", "api.floodgate.dev"},
                    redirect_allowed_hosts=OFFICIAL_FLOODGATE_HOSTS,
                )
                if page_err or page_bundle is None:
                    block_reason = page_err or "Failed to retrieve Floodgate official pricing page."
                    chosen_precision = "blocked"
                elif page_bundle["status_code"] != 200:
                    block_reason = (
                        f"BLOCKED_EXTERNAL_VERIFICATION: Pricing page returned HTTP {page_bundle['status_code']}."
                    )
                    chosen_precision = "none"
                    chosen_bundle = page_bundle
                else:
                    page_parsed = parse_official_floodgate_pricing_response(
                        raw_body=page_bundle["raw_body"],
                        source_type="floodgate_pricing_page",
                        candidates=self._candidates,
                        current_time=current_time,
                        content_type=page_bundle["content_type"],
                        routing_group=routing_group,
                    )
                    chosen_bundle = page_bundle
                    chosen_precision = page_parsed.get("rate_precision", "rounded")
                    if page_parsed.get("ok") and page_parsed.get("tariffs_verified") and chosen_precision == "exact":
                        chosen_tariffs_verified = True
                        chosen_origin = "floodgate_pricing_page"
                        chosen_prov = "floodgate_official_pricing_page"
                        chosen_tariffs_source = page_parsed.get("matched_models") or {}
                    else:
                        block_reason = page_parsed.get("error") or (
                            "BLOCKED_EXTERNAL_VERIFICATION: Authoritative precise tariffs unavailable from pricing page."
                        )

        # Update candidate states conservatively (never invent rates or promote unpriced models)
        for cid, cand in self._candidates.items():
            matched_vid = verified_ids_map.get(cid)
            if not matched_vid:
                results[cid] = (
                    False,
                    None,
                    f"Unresolved: candidate '{cand.name}' ({cid}) not found in live key-scoped catalog."
                )
                self._candidates[cid] = ModelCandidate(
                    name=cand.name,
                    group=cand.group,
                    candidate_id=cand.candidate_id,
                    verified_model_id=None,
                    is_verified=False,
                    input_rate_per_m=cand.input_rate_per_m,
                    output_rate_per_m=cand.output_rate_per_m,
                    cache_read_rate_per_m=cand.cache_read_rate_per_m,
                    cache_write_rate_per_m=cand.cache_write_rate_per_m,
                    pricing_source=cand.pricing_source,
                    pricing_notes=cand.pricing_notes,
                    cache_write_1h_rate_per_m=cand.cache_write_1h_rate_per_m,
                    minimum_usd=cand.minimum_usd,
                    routing_group=cand.routing_group,
                    context_tiers=cand.context_tiers,
                    key_availability_status="UNVERIFIED",
                    catalog_version=chosen_catalog_version or cand.catalog_version,
                    exact_rate_decimals=cand.exact_rate_decimals,
                    missing_billing_dimensions=cand.missing_billing_dimensions,
                )
                continue

            tariff_entry = (chosen_tariffs_source or {}).get(cid) if chosen_tariffs_verified else None
            if tariff_entry and tariff_entry.get("has_pricing"):
                self._candidates[cid] = ModelCandidate(
                    name=cand.name,
                    group=cand.group,
                    candidate_id=cand.candidate_id,
                    verified_model_id=matched_vid,
                    is_verified=True,
                    input_rate_per_m=tariff_entry["input_rate_per_m"],
                    output_rate_per_m=tariff_entry["output_rate_per_m"],
                    cache_read_rate_per_m=tariff_entry.get("cache_read_rate_per_m"),
                    cache_write_rate_per_m=tariff_entry.get("cache_write_rate_per_m"),
                    pricing_source="floodgate_catalog_verified",
                    pricing_notes=f"Official HTTPS exact tariff ({chosen_origin})",
                    cache_write_1h_rate_per_m=tariff_entry.get("cache_write_1h_rate_per_m"),
                    minimum_usd=tariff_entry.get("minimum_usd"),
                    routing_group=tariff_entry.get("routing_group") or (routing_group if chosen_origin == "floodgate_payg_catalog" else cand.routing_group),
                    context_tiers=tuple(tariff_entry.get("context_tiers") or ()),
                    key_availability_status="VERIFIED",
                    catalog_version=tariff_entry.get("catalog_version") or chosen_catalog_version,
                    exact_rate_decimals=tariff_entry.get("exact_rate_decimals"),
                    missing_billing_dimensions=(),
                )
                results[cid] = (True, matched_vid, f"Verified as '{matched_vid}' with exact official tariffs")
            else:
                self._candidates[cid] = ModelCandidate(
                    name=cand.name,
                    group=cand.group,
                    candidate_id=cand.candidate_id,
                    verified_model_id=matched_vid,
                    is_verified=True,
                    input_rate_per_m=cand.input_rate_per_m,
                    output_rate_per_m=cand.output_rate_per_m,
                    cache_read_rate_per_m=cand.cache_read_rate_per_m,
                    cache_write_rate_per_m=cand.cache_write_rate_per_m,
                    pricing_source=cand.pricing_source,
                    pricing_notes=cand.pricing_notes,
                    cache_write_1h_rate_per_m=cand.cache_write_1h_rate_per_m,
                    minimum_usd=cand.minimum_usd,
                    routing_group=cand.routing_group,
                    context_tiers=cand.context_tiers,
                    key_availability_status="VERIFIED",
                    catalog_version=chosen_catalog_version or cand.catalog_version,
                    exact_rate_decimals=cand.exact_rate_decimals,
                    missing_billing_dimensions=cand.missing_billing_dimensions,
                )
                if block_reason:
                    results[cid] = (True, matched_vid, f"Verified ID '{matched_vid}'; Tariffs {block_reason}")
                else:
                    results[cid] = (True, matched_vid, f"Verified as '{matched_vid}'")

        if chosen_bundle is api_bundle:
            meta_source_type = "floodgate_api"
        elif chosen_origin == "floodgate_payg_catalog" or chosen_bundle["source_url"] == payg_catalog_url:
            meta_source_type = "floodgate_payg_catalog"
        else:
            meta_source_type = "floodgate_pricing_page"

        source_metadata = {
            "source_type": meta_source_type,
            "source_url": chosen_bundle["source_url"],
            "final_url": chosen_bundle["final_url"],
            "redirect_chain": chosen_bundle["redirect_chain"],
            "http_status": chosen_bundle["status_code"],
            "content_type": chosen_bundle["content_type"],
            "retrieved_at_timestamp": chosen_bundle["retrieved_at_timestamp"],
            "rate_precision": chosen_precision,
            "routing_group": routing_group,
            "catalog_version": chosen_catalog_version,
        }

        tariffs_verified_count = sum(
            1 for m in self._candidates.values()
            if m.is_verified and m.pricing_source == "floodgate_catalog_verified"
            and (m.input_rate_per_m or 0) > 0 and (m.output_rate_per_m or 0) > 0
        )
        verified_count = len(verified_ids_map)
        effective_tariffs_verified = bool(chosen_tariffs_verified and tariffs_verified_count > 0)

        saved_path: Optional[Path] = None
        try:
            snapshot_ts = current_time if current_time is not None else chosen_bundle["retrieved_at_timestamp"]
            source_metadata["retrieved_at_timestamp"] = snapshot_ts
            saved_path = save_catalog_evidence(
                results=results,
                candidates=self._candidates,
                config=cfg,
                evidence_path=evidence_path,
                operator_secret=operator_secret,
                key_path=key_path,
                tariffs_verified=effective_tariffs_verified,
                ttl_seconds=chosen_ttl_seconds if (effective_tariffs_verified and chosen_fx_derived) else 86400,
                evidence_origin=chosen_origin if effective_tariffs_verified else "floodgate_catalog_id_only",
                tariff_provenance=chosen_prov if effective_tariffs_verified else "unverified",
                verified_at_timestamp=snapshot_ts,
                source_metadata=source_metadata,
                raw_evidence=chosen_bundle["raw_body"],
                fx_derived=bool(effective_tariffs_verified and chosen_fx_derived),
                catalog_version=chosen_catalog_version,
                routing_group=routing_group,
            )
        except Exception as e:
            logger.warning("Could not persist catalog evidence: %s", e)

        total_candidates = len(self._candidates)
        if effective_tariffs_verified:
            status_val = "success" if tariffs_verified_count == total_candidates else "partial"
            summary_msg = (
                f"Official HTTPS catalog/tariff verification finished: {verified_count}/{total_candidates} IDs, "
                f"{tariffs_verified_count}/{total_candidates} exact tariffs ({chosen_origin})."
            )
        else:
            status_val = "blocked"
            summary_msg = block_reason or (
                f"BLOCKED_EXTERNAL_VERIFICATION: {verified_count}/{total_candidates} catalog IDs verified, "
                f"0/{total_candidates} authoritative exact tariffs available (paid hard-budget runs remain blocked)."
            )

        return {
            "status": status_val,
            "verified_count": verified_count,
            "tariffs_verified_count": tariffs_verified_count,
            "rate_precision": chosen_precision,
            "catalog_version": chosen_catalog_version,
            "fx_derived": chosen_fx_derived,
            "routing_group": routing_group,
            "message": summary_msg,
            "evidence_path": str(saved_path) if saved_path else None,
            "source_metadata": source_metadata,
            "results": results,
        }

    def verify_against_floodgate_catalog(
        self,
        config: Optional[BenchmarkConfig] = None,
        evidence_path: Optional[Path] = None,
        operator_secret: Optional[str] = None,
        key_path: Optional[Path] = None,
        session: Optional[Any] = None,
        include_pricing_page: bool = False,
        pricing_page_url: str = OFFICIAL_FLOODGATE_PRICING_PAGE_URL,
        include_payg_catalog: bool = True,
        payg_catalog_url: str = OFFICIAL_FLOODGATE_PAYG_CATALOG_URL,
        routing_group: str = APPROVED_PHASE1_ROUTING_GROUP,
        verify_fx_stability: bool = False,
        current_time: Optional[int] = None,
    ) -> Dict[str, Tuple[bool, Optional[str], str]]:
        """
        Queries Floodgate's official /models endpoint and official payg/catalog (plus optional
        pricing page) over validated HTTPS to verify exact key-scoped model identifiers and
        full-precision Standard routing tariffs.

        Returns a mapping:
          candidate_id -> (is_verified, verified_model_id, status_message)
        """
        outcome = self.verify_from_official_sources(
            config=config,
            evidence_path=evidence_path,
            operator_secret=operator_secret,
            key_path=key_path,
            session=session,
            pricing_page_url=pricing_page_url,
            include_pricing_page=include_pricing_page,
            current_time=current_time,
            include_payg_catalog=include_payg_catalog,
            payg_catalog_url=payg_catalog_url,
            routing_group=routing_group,
            verify_fx_stability=verify_fx_stability,
        )
        return outcome["results"]

