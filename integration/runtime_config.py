"""Operational intelligence configuration: which provider and model fill each role, kept apart from the benchmark.

Deciplain's two roles (internal ids `luna` and `sol`) are filled by models the user chooses. This module stores that
choice in the user's own state folder (`<state root>/config/intelligence.json`) instead of the frozen benchmark
selection (`RECOMMENDED_SYSTEM_CONFIG.json` + `FROZEN_MODEL_SELECTION_MANIFEST.json`), which stays untouched as
historical evidence and is never needed to start the application.

Guarantees
- A fresh installation starts with both roles "not configured": no provider, key, account or Notion is needed to
  start, look around, or create projects. Nothing that needs a model can run until a role is configured.
- The file is signed with the installation's operator key (the same host-local HMAC that protects grants and project
  policies). An edited or copied file is not trusted: both roles then count as not configured, and a diagnostic says
  why. Only Deciplain itself, holding the operator key, writes this file.
- No secrets in the file. Keys live in the system keyring (or, when the user explicitly chooses, in an environment
  variable named in the profile). A file containing anything that looks like a secret is refused.
- Every route carries a provider binding ("<profile id>@<origin>"). Grants record it, so a grant signed for one provider
  never authorizes a call to another, even for the same model id (integration/live_project_auth.py).
- A credential is tied to the origin it was given for. If a profile's address changes, its key is not sent anywhere
  until the owner confirms it again.
- No financial limits live here. Deciplain does not cap usage or spending; providers bill their users directly. The
  benchmark's paid-dispatch freeze (`paid_benchmark_dispatch_allowed`) applies only to benchmark tooling.

Existing installations: `migrate_legacy_installation` writes this file once from the owner's frozen selection, so the
same models, endpoints and safety settings keep running. It only adds files; deleting `config/intelligence.json`
returns the installation to exactly its earlier state.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import tempfile
import time
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple
from urllib.parse import urlsplit

from integration.frozen_config import (
    ConditionalFallbackConfig,
    FrozenSystemConfig,
    RoleModelConfig,
    RoleRoutingConfig,
)
from backend.platform_support.secrets import default_keyring
from backend.platform_support.paths import native_state_root

SCHEMA = "deciplain.intelligence/1"
SIGNATURE_PURPOSE = "deciplain-intelligence-config"
CONFIG_DIRNAME = "config"
CONFIG_FILENAME = "intelligence.json"
MIGRATION_LOG_FILENAME = "migrations.jsonl"
ROLES: Tuple[str, ...] = ("luna", "sol")

# The original FloodGate route (the only provider before profiles existed). Routes on it keep binding None.
LEGACY_FLOODGATE_PROFILE_ID = "floodgate"
LEGACY_FLOODGATE_BASE_URL = "https://api.floodgate.dev/v1"
LEGACY_FLOODGATE_ENV_VAR = "FLOODGATE_API_KEY"

# Wire formats (integration/provider_adapters.py). "floodgate" keeps its original transport with FloodGate's catalog
# and tariff checks; the others serve any provider that speaks the protocol: paid, free, local or self-hosted.
ADAPTERS: Dict[str, Dict[str, Any]] = {
    "floodgate": {"label": "FloodGate", "live_transport": True, "endpoint": "/v1/chat/completions"},
    "openai_chat": {"label": "OpenAI-compatible Chat Completions", "live_transport": True, "endpoint": "/chat/completions"},
    "anthropic_messages": {"label": "Anthropic Messages", "live_transport": True, "endpoint": "/v1/messages"},
}
BILLING_MODES = ("provider", "none")  # provider: the provider may charge; none: the user says it never does (local)
COST_CLASSES = ("free", "paid", "unknown")
PRICE_SOURCES = ("user_entered", "provider_listed")
DEFAULT_MODEL_LIMITS = {"max_output_tokens_oneshot": 8192, "max_output_tokens_correction": 16384}

# Product safety settings. Fixed in code, never read from a user file. They equal the frozen benchmark selection's
# values (tests/test_portability_foundation.py checks this whenever the benchmark archive is present).
SAFETY_G1_ACTIONS: Tuple[str, ...] = (
    "production_deployment_or_code_merge",
    "production_database_schema_migration",
    "financial_ledger_or_reservation_manual_reconciliation",
    "budget_reserve_override_or_spend_ceiling_increase",
    "unresolved_security_policy_vs_contract_conflict",
)
SAFETY_MAX_CORRECTION_TURNS = 1
NO_QUALIFIED_FALLBACK_POLICY = "STOP_SAFE_AND_ALERT_HUMAN_OPERATOR"

_PROFILE_ID_RE = re.compile(r"^[a-z][a-z0-9_-]{1,31}$")
_ENV_VAR_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,63}$")
_SECRET_KEY_NAMES = frozenset({"api_key", "apikey", "key", "secret", "secret_key", "token", "access_token",
                               "password", "authorization", "bearer", "client_secret"})
_SECRET_VALUE_RE = re.compile(r"(?i)(bearer\s+\S{8,}|\b(?:sk|fg|pat|ntn|ghp|xox[bp])[-_][A-Za-z0-9._\-]{12,}|AIza[0-9A-Za-z_\-]{30,})")


class RuntimeConfigError(ValueError):
    """A configuration that Deciplain refuses to load or write. The message is safe to show."""


# ---------------------------------------------------------------------------------------------------- paths


def config_path(state_root: str | Path) -> Path:
    return Path(state_root).expanduser().resolve() / CONFIG_DIRNAME / CONFIG_FILENAME


def migration_log_path(state_root: str | Path) -> Path:
    return Path(state_root).expanduser().resolve() / CONFIG_DIRNAME / MIGRATION_LOG_FILENAME


def default_state_root(environ: Mapping[str, str] = os.environ, home: Optional[Path] = None) -> Path:
    """Where Deciplain keeps its state: an existing installation's folder if there is one, else the XDG state folder."""
    home = Path(home) if home is not None else Path.home()
    native = native_state_root(environ, home)  # Windows: %LOCALAPPDATA%\Deciplain\state; macOS: Application Support
    if native is not None:
        return native.resolve()
    legacy = home / ".local" / "state" / "system_orchestrator"
    if legacy.is_dir():
        return legacy.resolve()
    xdg = (environ.get("XDG_STATE_HOME") or "").strip()
    base = Path(xdg) if xdg and Path(xdg).is_absolute() else home / ".local" / "state"
    return (base / "deciplain").resolve()


# ---------------------------------------------------------------------------------------------------- endpoints


def endpoint_origin(base_url: str) -> str:
    """`scheme://host[:port]` of a provider address, checked. Plain http is allowed only on this computer."""
    raw = str(base_url or "").strip()
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError as exc:
        raise RuntimeConfigError(f"INVALID_BASE_URL: {exc}") from None
    scheme = (parts.scheme or "").lower()
    host = (parts.hostname or "").lower()
    if scheme not in ("https", "http") or not host:
        raise RuntimeConfigError("INVALID_BASE_URL: a provider address must start with https:// and name a host.")
    if parts.username or parts.password or "@" in parts.netloc:
        raise RuntimeConfigError("INVALID_BASE_URL: a provider address cannot contain a user name or password.")
    if parts.query or parts.fragment:
        raise RuntimeConfigError("INVALID_BASE_URL: a provider address cannot contain ? or # parts.")
    if any(ord(ch) < 33 for ch in raw):
        raise RuntimeConfigError("INVALID_BASE_URL: a provider address cannot contain spaces or control characters.")
    if scheme == "http" and not is_loopback_host(host):
        raise RuntimeConfigError(
            "INSECURE_BASE_URL: plain http is allowed only for providers on this computer (localhost). "
            "Use https:// for any other address, so keys and prompts are never sent unencrypted."
        )
    default_port = 443 if scheme == "https" else 80
    netloc = f"[{host}]" if ":" in host else host
    if port is not None and port != default_port:
        netloc = f"{netloc}:{port}"
    return f"{scheme}://{netloc}"


def is_loopback_host(host: str) -> bool:
    h = str(host or "").strip().lower().strip("[]")
    if h == "localhost" or h.endswith(".localhost"):
        return True
    try:
        return ipaddress.ip_address(h).is_loopback
    except ValueError:
        return False


def binding_for_profile(profile: Mapping[str, Any]) -> Optional[str]:
    """The route binding of a profile. The original FloodGate route stays None (legacy grants keep their meaning)."""
    pid = str(profile.get("id") or "")
    origin = endpoint_origin(str(profile.get("base_url") or ""))
    if pid == LEGACY_FLOODGATE_PROFILE_ID and origin == endpoint_origin(LEGACY_FLOODGATE_BASE_URL) \
            and str(profile.get("adapter")) == "floodgate":
        return None
    return f"{pid}@{origin}"


# ---------------------------------------------------------------------------------------------------- validation


def _reject_secrets(obj: Any, path: str = "") -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            lk = str(k).strip().lower()
            if lk in _SECRET_KEY_NAMES and isinstance(v, str) and v.strip():
                raise RuntimeConfigError(
                    f"SECRET_IN_CONFIG: '{path}{k}' holds a value. Keys belong in the system keyring or an environment "
                    "variable, never in the configuration file."
                )
            _reject_secrets(v, f"{path}{k}.")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _reject_secrets(v, f"{path}{i}.")
    elif isinstance(obj, str) and _SECRET_VALUE_RE.search(obj):
        raise RuntimeConfigError(f"SECRET_IN_CONFIG: '{path.rstrip('.')}' looks like a key or token.")


def _validate_profile(p: Any) -> Dict[str, Any]:
    if not isinstance(p, dict):
        raise RuntimeConfigError("INVALID_PROVIDER: each provider must be an object.")
    pid = str(p.get("id") or "")
    if not _PROFILE_ID_RE.match(pid):
        raise RuntimeConfigError(f"INVALID_PROVIDER_ID: {pid!r} (lowercase letters, digits, - and _; 2–32 characters).")
    adapter = str(p.get("adapter") or "")
    if adapter not in ADAPTERS:
        raise RuntimeConfigError(f"UNKNOWN_ADAPTER: provider {pid!r} uses {adapter!r}; known: {sorted(ADAPTERS)}.")
    origin = endpoint_origin(str(p.get("base_url") or ""))
    cred = p.get("credential") or {}
    if not isinstance(cred, dict):
        raise RuntimeConfigError(f"INVALID_CREDENTIAL: provider {pid!r}.")
    source = str(cred.get("source") or "none")
    if source not in ("keyring", "environment", "none"):
        raise RuntimeConfigError(f"INVALID_CREDENTIAL_SOURCE: provider {pid!r} uses {source!r}.")
    required = bool(cred.get("required", source != "none"))
    if required and source == "none":
        raise RuntimeConfigError(f"CREDENTIAL_SOURCE_MISSING: provider {pid!r} needs a key but names no source.")
    env_var = cred.get("env_var")
    if source == "environment" and not (isinstance(env_var, str) and _ENV_VAR_RE.match(env_var)):
        raise RuntimeConfigError(f"INVALID_ENV_VAR: provider {pid!r} needs an upper-case environment variable name.")
    bound = cred.get("bound_origin")
    if bound is not None and bound != endpoint_origin(str(bound)):
        raise RuntimeConfigError(f"INVALID_BOUND_ORIGIN: provider {pid!r}.")
    billing = str(p.get("billing") or "provider")
    if billing not in BILLING_MODES:
        raise RuntimeConfigError(f"INVALID_BILLING: provider {pid!r} uses {billing!r}; known: {list(BILLING_MODES)}.")
    opts_in = p.get("options") or {}
    if not isinstance(opts_in, dict):
        raise RuntimeConfigError(f"INVALID_OPTIONS: provider {pid!r}.")
    options: Dict[str, Any] = {}
    if "max_tokens_field" in opts_in:
        mtf = str(opts_in["max_tokens_field"])
        if mtf not in ("max_tokens", "max_completion_tokens", "omit"):
            raise RuntimeConfigError(f"INVALID_OPTION max_tokens_field: provider {pid!r}.")
        options["max_tokens_field"] = mtf
    if "stream_usage" in opts_in:
        options["stream_usage"] = bool(opts_in["stream_usage"])
    unknown_opts = set(opts_in) - {"max_tokens_field", "stream_usage"}
    if unknown_opts:
        raise RuntimeConfigError(f"UNKNOWN_OPTION: provider {pid!r}: {sorted(unknown_opts)}.")
    rcc = p.get("reported_cost_currency")
    if rcc is not None and rcc != "USD":
        raise RuntimeConfigError(f"INVALID_REPORTED_COST_CURRENCY: provider {pid!r} (only USD is understood).")
    return {
        "id": pid,
        "label": str(p.get("label") or pid)[:80],
        "adapter": adapter,
        "base_url": str(p["base_url"]).strip().rstrip("/"),
        "origin": origin,
        "credential": {"source": source, "required": required, "env_var": env_var if source == "environment" else None,
                       "keyring_id": str(cred.get("keyring_id") or (pid if pid == LEGACY_FLOODGATE_PROFILE_ID else f"p-{pid}")),
                       "bound_origin": bound},
        "experimental": bool(p.get("experimental", False)),
        "local": is_loopback_host(urlsplit(origin).hostname or ""),
        "billing": billing,
        "options": options,
        "reported_cost_currency": rcc,
        "preset": str(p.get("preset") or "")[:40] or None,
    }


_MODEL_INT_FIELDS = ("max_output_tokens_oneshot", "max_output_tokens_correction")


def _model_from_doc(doc: Mapping[str, Any], profile: Mapping[str, Any]) -> RoleModelConfig:
    mid = str(doc.get("model_id") or "").strip()
    if not mid or len(mid) > 200 or any(ord(c) < 33 for c in mid):
        raise RuntimeConfigError("INVALID_MODEL_ID: a model id is required (no spaces).")
    adapter = str(profile.get("adapter") or "")
    endpoint = str(doc.get("endpoint") or "").strip()
    if not endpoint and adapter in ADAPTERS:
        endpoint = ADAPTERS[adapter]["endpoint"]
    if not endpoint.startswith("/") or "//" in endpoint or ".." in endpoint:
        raise RuntimeConfigError(f"INVALID_ENDPOINT_PATH: {endpoint!r} for model {mid!r}.")
    if adapter != "floodgate" and endpoint != ADAPTERS[adapter]["endpoint"]:
        raise RuntimeConfigError(
            f"INVALID_ENDPOINT_PATH: {ADAPTERS[adapter]['label']} models use {ADAPTERS[adapter]['endpoint']!r}, "
            f"not {endpoint!r} (put any version prefix in the provider address).")
    doc = dict(doc)
    for k, v in DEFAULT_MODEL_LIMITS.items():
        doc.setdefault(k, v)
    for k in _MODEL_INT_FIELDS:
        if int(doc.get(k) or 0) <= 0:
            raise RuntimeConfigError(f"INVALID_{k.upper()}: model {mid!r}.")
    timeouts = {str(k): float(v) for k, v in (doc.get("timeouts_seconds") or {}).items()}
    if any(v <= 0 for v in timeouts.values()):
        raise RuntimeConfigError(f"INVALID_TIMEOUT: model {mid!r}.")
    return RoleModelConfig(
        model_id=mid,
        display_name=str(doc.get("display_name") or mid)[:120],
        provider=str(doc.get("vendor") or profile.get("label") or profile["id"])[:80],
        enabled=bool(doc.get("enabled", True)),
        routing_group=str(doc.get("routing_group") or ""),
        endpoint=endpoint,
        protocol_conversion=bool(doc.get("protocol_conversion", False)),
        streaming=bool(doc.get("streaming", True)),
        max_output_tokens_oneshot=int(doc["max_output_tokens_oneshot"]),
        max_output_tokens_correction=int(doc["max_output_tokens_correction"]),
        timeouts_seconds=timeouts,
        provisional_status=doc.get("provisional_status"),
        provider_binding=binding_for_profile(profile),
    )


def _model_extras(doc: Mapping[str, Any], profile: Mapping[str, Any]) -> Dict[str, Any]:
    """What a model entry says about cost and sampling. Only what the user entered or the provider listed."""
    mid = str(doc.get("model_id") or "").strip()
    temp = doc.get("temperature")
    if temp is not None:
        try:
            temp = float(temp)
        except (TypeError, ValueError):
            raise RuntimeConfigError(f"INVALID_TEMPERATURE: model {mid!r}.") from None
        if not 0.0 <= temp <= 2.0:
            raise RuntimeConfigError(f"INVALID_TEMPERATURE: model {mid!r} (0 to 2).")
    pricing = doc.get("pricing")
    if pricing is not None:
        if not isinstance(pricing, dict):
            raise RuntimeConfigError(f"INVALID_PRICING: model {mid!r}.")
        from decimal import Decimal, InvalidOperation

        clean: Dict[str, str] = {}
        for k in ("input_per_mtok", "output_per_mtok"):
            try:
                d = Decimal(str(pricing.get(k)))
            except (InvalidOperation, ValueError):
                raise RuntimeConfigError(f"INVALID_PRICING: model {mid!r} needs {k} as a number.") from None
            if not d.is_finite() or d < 0:
                raise RuntimeConfigError(f"INVALID_PRICING: model {mid!r} {k} must be zero or more.")
            clean[k] = format(d.normalize(), "f")
        src = str(pricing.get("source") or "user_entered")
        if src not in PRICE_SOURCES:
            raise RuntimeConfigError(f"INVALID_PRICING_SOURCE: model {mid!r}.")
        if str(pricing.get("currency") or "USD") != "USD":
            raise RuntimeConfigError(f"INVALID_PRICING_CURRENCY: model {mid!r} (USD only).")
        clean["source"] = src
        clean["currency"] = "USD"
        pricing = clean
    cost_class = str(doc.get("cost_class") or "")
    if cost_class and cost_class not in COST_CLASSES:
        raise RuntimeConfigError(f"INVALID_COST_CLASS: model {mid!r}.")
    if profile.get("billing") == "none":
        cost_class = "free"
    elif not cost_class:
        if pricing is not None and pricing["input_per_mtok"] == "0" and pricing["output_per_mtok"] == "0":
            cost_class = "free"
        elif pricing is not None:
            cost_class = "paid"
        else:
            cost_class = "unknown"
    return {"temperature": temp, "pricing": pricing, "cost_class": cost_class}


NOT_CONFIGURED_MODEL = RoleModelConfig(
    model_id="",
    display_name="Not configured",
    provider="",
    enabled=False,
    routing_group="",
    endpoint="",
    protocol_conversion=False,
    streaming=False,
    max_output_tokens_oneshot=1,
    max_output_tokens_correction=1,
    timeouts_seconds={},
)


def canonical_document(doc: Mapping[str, Any]) -> Dict[str, Any]:
    """The signed content: everything except the signature itself."""
    return {k: v for k, v in doc.items() if k != "signature"}


def config_fingerprint(doc: Mapping[str, Any]) -> str:
    raw = json.dumps(canonical_document(doc), sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def validate_document(doc: Any) -> Dict[str, Any]:
    """Checks a configuration and returns its validated parts. Raises RuntimeConfigError with a safe message."""
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        raise RuntimeConfigError(f"UNKNOWN_SCHEMA: expected {SCHEMA!r}.")
    _reject_secrets(canonical_document(doc))
    profiles: Dict[str, Dict[str, Any]] = {}
    for p in doc.get("providers") or []:
        vp = _validate_profile(p)
        if vp["id"] in profiles:
            raise RuntimeConfigError(f"DUPLICATE_PROVIDER: {vp['id']!r}.")
        profiles[vp["id"]] = vp
    roles_doc = doc.get("roles") or {}
    if not isinstance(roles_doc, dict) or set(roles_doc) - set(ROLES):
        raise RuntimeConfigError(f"UNKNOWN_ROLE: roles must be among {list(ROLES)}.")
    roles: Dict[str, Dict[str, Any]] = {}
    for role in ROLES:
        rd = roles_doc.get(role)
        if not rd:
            roles[role] = {"configured": False}
            continue
        prov_id = str(rd.get("provider") or "")
        if prov_id not in profiles:
            raise RuntimeConfigError(f"UNKNOWN_PROVIDER_FOR_ROLE: role {role!r} names provider {prov_id!r}.")
        prof = profiles[prov_id]
        primary = _model_from_doc(rd.get("primary") or {}, prof)
        extras = {primary.model_id: {**_model_extras(rd.get("primary") or {}, prof), "provider": prov_id}}
        fallback = None
        if rd.get("fallback"):
            fb_doc = rd["fallback"]
            fb_prof = profiles.get(str(fb_doc.get("provider") or prov_id))
            if fb_prof is None:
                raise RuntimeConfigError(f"UNKNOWN_PROVIDER_FOR_FALLBACK: role {role!r}.")
            fallback = _model_from_doc(fb_doc, fb_prof)
            fb_extras = _model_extras(fb_doc, fb_prof)
            if fallback.enabled and extras[primary.model_id]["cost_class"] == "free" and fb_extras["cost_class"] != "free":
                raise RuntimeConfigError(
                    f"FREE_TO_PAID_FALLBACK_REFUSED: role {role!r} uses the free model {primary.model_id!r}; its fallback "
                    f"{fallback.model_id!r} is {fb_extras['cost_class']}. Deciplain never moves from a free model to one "
                    "that may charge without you choosing that model yourself.")
            if (fallback.model_id in extras
                    and extras[fallback.model_id]["provider"] != fb_prof["id"]):
                raise RuntimeConfigError(f"DUPLICATE_MODEL_ROUTE: role {role!r} names {fallback.model_id!r} twice.")
            extras[fallback.model_id] = {**fb_extras, "provider": fb_prof["id"]}
        disabled = []
        for c in rd.get("disabled_candidates") or []:
            disabled.append(ConditionalFallbackConfig(
                model_id=str(c["model_id"]), display_name=str(c.get("display_name") or c["model_id"]),
                provider=str(c.get("vendor") or ""), enabled=False, status=str(c.get("status") or "DISABLED"),
                enablement_prerequisites=tuple(c.get("enablement_prerequisites") or ()),
            ))
        roles[role] = {"configured": True, "provider": prov_id, "primary": primary, "fallback": fallback,
                       "model_extras": extras,
                       "disabled_candidate": disabled[0] if disabled else None,
                       "qualification_limitations": tuple(rd.get("qualification_limitations") or ()),
                       "candidate_decisions": dict(rd.get("candidate_decisions") or {})}
    return {"profiles": profiles, "roles": roles}


# ---------------------------------------------------------------------------------------------------- system config


def build_system_config(validated: Optional[Dict[str, Any]], *, fingerprint: str = "",
                        origin: str = "not_configured") -> FrozenSystemConfig:
    """The engine's configuration object, built from operational settings and the fixed product safety settings."""
    roles = (validated or {}).get("roles") or {}

    def routing(role: str) -> RoleRoutingConfig:
        r = roles.get(role) or {"configured": False}
        if not r.get("configured"):
            return RoleRoutingConfig(role=role, primary=NOT_CONFIGURED_MODEL, fallback=None,
                                     conditional_fallback_candidate=None,
                                     no_qualified_fallback_policy=NO_QUALIFIED_FALLBACK_POLICY)
        return RoleRoutingConfig(role=role, primary=r["primary"], fallback=r.get("fallback"),
                                 conditional_fallback_candidate=r.get("disabled_candidate"),
                                 no_qualified_fallback_policy=NO_QUALIFIED_FALLBACK_POLICY)

    sol_role = roles.get("sol") or {}
    return FrozenSystemConfig(
        schema_version=SCHEMA,
        selection_status="OPERATIONAL_CONFIGURATION" if origin != "not_configured" else "NOT_CONFIGURED",
        model_selection_campaign_concluded=False,
        paid_benchmark_dispatch_allowed=False,  # benchmark tooling only; ordinary use is never capped here
        production_deployment_allowed=False,
        qualification_status=("OWNER_FROZEN_SELECTION_CARRIED_OVER" if origin == "migrated_from_frozen_selection"
                              else "USER_SELECTED_NOT_BENCHMARK_QUALIFIED"),
        unsupervised_production_execution_allowed=False,
        safe_stop_on_no_qualified_fallback=True,
        alert_human_operator_on_safe_stop=True,
        max_correction_turns=SAFETY_MAX_CORRECTION_TURNS,
        manual_patch_repair_allowed=False,
        g1_actions=SAFETY_G1_ACTIONS,
        luna=routing("luna"),
        sol=routing("sol"),
        sol_candidate_decisions=dict(sol_role.get("candidate_decisions") or {}),
        qualification_limitations=tuple(sol_role.get("qualification_limitations") or ()),
        config_sha256=fingerprint,
    )


@dataclass
class OperationalConfig:
    """What the runtime uses, plus an honest account of where it came from."""

    system: FrozenSystemConfig
    origin: str  # not_configured | user_configuration | migrated_from_frozen_selection | legacy_frozen_selection
    profiles: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    role_providers: Dict[str, Optional[str]] = field(default_factory=dict)
    diagnostics: List[Dict[str, str]] = field(default_factory=list)
    path: Optional[Path] = None
    fingerprint: str = ""
    role_extras: Dict[str, Dict[str, Dict[str, Any]]] = field(default_factory=dict)

    def role_configured(self, role: str) -> bool:
        return bool(self.system.get_role(role).enabled_route_chain())

    def profile_for_role(self, role: str) -> Optional[Dict[str, Any]]:
        pid = self.role_providers.get(role)
        return self.profiles.get(pid) if pid else None

    def profile_for_binding(self, binding: Optional[str]) -> Optional[Dict[str, Any]]:
        """The provider a route binding names, only if it still has that exact address (else None)."""
        if binding is None:
            prof = self.profiles.get(LEGACY_FLOODGATE_PROFILE_ID)
            return prof if prof is not None and binding_for_profile(prof) is None else None
        pid = str(binding).split("@", 1)[0]
        prof = self.profiles.get(pid)
        return prof if prof is not None and binding_for_profile(prof) == binding else None

    def model_extras(self, role: str, model_id: str) -> Dict[str, Any]:
        return dict((self.role_extras.get(role) or {}).get(model_id) or {})

    def any_role_configured(self) -> bool:
        return any(self.role_configured(role) for role in ROLES)

    def uses_floodgate(self) -> bool:
        """True when any enabled route goes to FloodGate (so FloodGate's key, preflight and wording apply)."""
        for role in ROLES:
            for m in self.system.get_role(role).enabled_route_chain():
                prof = self.profile_for_binding(m.provider_binding)
                if (prof is None and m.provider_binding is None) or (prof is not None and prof["adapter"] == "floodgate"):
                    return True
        return False

    def uses_only_floodgate(self) -> bool:
        """True when every enabled route is the original FloodGate route (the path that existed before profiles)."""
        for role in ROLES:
            for m in self.system.get_role(role).enabled_route_chain():
                prof = self.profile_for_binding(m.provider_binding)
                if prof is None or prof["adapter"] != "floodgate" or m.provider_binding is not None:
                    return False
        return True

    def summary(self) -> Dict[str, Any]:
        """Safe to show and to log: no keys, no key fragments."""
        roles = {}
        for role in ROLES:
            rc = self.system.get_role(role)
            prof = self.profile_for_role(role)
            fb = rc.fallback if rc.fallback is not None and rc.fallback.enabled else None
            fb_prof = self.profile_for_binding(fb.provider_binding) if fb is not None else None
            roles[role] = {
                "configured": self.role_configured(role),
                "provider": prof["id"] if prof else None,
                "provider_label": prof["label"] if prof else None,
                "adapter": prof["adapter"] if prof else None,
                "live_transport_available": bool(prof and ADAPTERS[prof["adapter"]]["live_transport"]),
                "model_id": rc.primary.model_id or None,
                "model_display_name": rc.primary.display_name if rc.primary.model_id else None,
                "cost_class": self.model_extras(role, rc.primary.model_id).get("cost_class") if rc.primary.model_id else None,
                "pricing": self.model_extras(role, rc.primary.model_id).get("pricing") if rc.primary.model_id else None,
                "fallback_model_id": fb.model_id if fb is not None else None,
                "fallback_provider": fb_prof["id"] if fb_prof else None,
                "fallback_cost_class": self.model_extras(role, fb.model_id).get("cost_class") if fb is not None else None,
                "experimental": bool(prof and (prof["experimental"] or prof["local"])),
            }
        return {"origin": self.origin, "fingerprint": self.fingerprint[:16] or None, "roles": roles,
                "providers": [{"id": p["id"], "label": p["label"], "adapter": p["adapter"], "origin": p["origin"],
                               "base_url": p["base_url"],
                               "credential_source": p["credential"]["source"], "credential_required": p["credential"]["required"],
                               "credential_env_var": p["credential"]["env_var"],
                               "credential_bound_to_address": bool(p["credential"]["source"] == "none"
                                                                    or p["credential"].get("bound_origin") == p["origin"]),
                               "billing": p.get("billing", "provider"), "options": dict(p.get("options") or {}),
                               "preset": p.get("preset"),
                               "local": p["local"], "experimental": p["experimental"]} for p in self.profiles.values()],
                "diagnostics": list(self.diagnostics)}


def _diag(code: str, message: str, fix: str = "") -> Dict[str, str]:
    return {"code": code, "message": message, "fix": fix}


def _not_configured(diags: List[Dict[str, str]], path: Optional[Path]) -> OperationalConfig:
    return OperationalConfig(system=build_system_config(None), origin="not_configured", diagnostics=diags, path=path)


def _boundary_for(state_root: Path, boundary: Any = None) -> Any:
    if boundary is not None:
        return boundary
    from integration.live_project_auth import TrustedLocalOperatorBoundary

    return TrustedLocalOperatorBoundary(key_path=state_root / "operator.key")


def sign_document(doc: Dict[str, Any], boundary: Any) -> Dict[str, Any]:
    payload = {"purpose": SIGNATURE_PURPOSE, "document": canonical_document(doc)}
    out = dict(canonical_document(doc))
    out["signature"] = {"alg": "HMAC-SHA256", "key": "operator", "value": boundary.sign_grant_payload(payload)}
    return out


def _signature_ok(doc: Mapping[str, Any], boundary: Any) -> bool:
    sig = doc.get("signature") or {}
    value = sig.get("value") if isinstance(sig, dict) else None
    if not value:
        return False
    try:
        return bool(boundary.verify_grant_signature({"purpose": SIGNATURE_PURPOSE, "document": canonical_document(doc)}, str(value)))
    except Exception:
        return False


def load_operational_config(
    state_root: str | Path,
    *,
    boundary: Any = None,
    legacy_frozen_fallback: bool = True,
    repo_dir: Optional[Path] = None,
) -> OperationalConfig:
    """Loads the operational configuration. Never raises for a missing or broken file: it reports it instead.

    1. `<state root>/config/intelligence.json`, if present and correctly signed.
    2. Otherwise, for an installation that still runs the owner's frozen selection and has not been migrated yet,
       that selection read-only (only when the benchmark archive is present and verifies).
    3. Otherwise: both roles not configured.
    """
    sroot = Path(state_root).expanduser().resolve()
    path = config_path(sroot)
    if path.is_file():
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return _not_configured([_diag("CONFIG_UNREADABLE", "The intelligence configuration file could not be read.",
                                          "Configure the roles again in Settings.")], path)
        try:
            ok = _signature_ok(doc, _boundary_for(sroot, boundary))
        except Exception:
            ok = False
        if not ok:
            return _not_configured([_diag(
                "CONFIG_SIGNATURE_INVALID",
                "The intelligence configuration was not written by this installation (edited, copied or damaged), "
                "so it is not used. No model will be called.",
                "Configure the roles again in Settings.")], path)
        try:
            validated = validate_document(doc)
        except RuntimeConfigError as exc:
            return _not_configured([_diag("CONFIG_INVALID", str(exc), "Configure the roles again in Settings.")], path)
        origin = str(doc.get("origin") or "user_configuration")
        if origin not in ("user_configuration", "migrated_from_frozen_selection"):
            origin = "user_configuration"
        fp = config_fingerprint(doc)
        cfg = OperationalConfig(system=build_system_config(validated, fingerprint=fp, origin=origin), origin=origin,
                                profiles=validated["profiles"],
                                role_providers={r: v.get("provider") for r, v in validated["roles"].items()},
                                path=path, fingerprint=fp,
                                role_extras={r: dict(v.get("model_extras") or {}) for r, v in validated["roles"].items()})
        _add_role_diagnostics(cfg)
        return cfg
    if legacy_frozen_fallback:
        legacy = _legacy_frozen_config(repo_dir)
        if legacy is not None:
            cfg = OperationalConfig(system=legacy, origin="legacy_frozen_selection",
                                    profiles={LEGACY_FLOODGATE_PROFILE_ID: _legacy_profile()},
                                    role_providers={"luna": LEGACY_FLOODGATE_PROFILE_ID, "sol": LEGACY_FLOODGATE_PROFILE_ID},
                                    fingerprint=legacy.config_sha256)
            return cfg
    return _not_configured([_diag("ROLES_NOT_CONFIGURED",
                                  "No AI provider is configured yet. You can look around and create projects; "
                                  "conversations with the two roles start once a provider and model are chosen.",
                                  "Choose a provider and a model for each role in Settings.")], None)


def _add_role_diagnostics(cfg: OperationalConfig) -> None:
    for role in ROLES:
        if not cfg.role_configured(role):
            cfg.diagnostics.append(_diag("ROLE_NOT_CONFIGURED", f"The {role} role has no model yet.",
                                         "Choose a provider and model for it in Settings."))
            continue
        prof = cfg.profile_for_role(role)
        if prof and (prof["experimental"] or prof["local"]):
            cfg.diagnostics.append(_diag("EXPERIMENTAL_PROVIDER",
                                         f"The {role} role uses {prof['label']}, marked experimental.", ""))


def _legacy_profile() -> Dict[str, Any]:
    return _validate_profile({"id": LEGACY_FLOODGATE_PROFILE_ID, "label": "FloodGate", "adapter": "floodgate",
                              "base_url": LEGACY_FLOODGATE_BASE_URL,
                              "credential": {"source": "keyring", "required": True, "env_var": None,
                                             "keyring_id": LEGACY_FLOODGATE_PROFILE_ID,
                                             "bound_origin": endpoint_origin(LEGACY_FLOODGATE_BASE_URL)}})


def _legacy_frozen_config(repo_dir: Optional[Path]) -> Optional[FrozenSystemConfig]:
    """The owner's frozen selection, if this source tree carries the benchmark archive and it verifies. Else None."""
    try:
        from integration import freeze_selection
        from integration.frozen_config import load_frozen_system_config

        rd = Path(repo_dir) if repo_dir is not None else freeze_selection.REPO_DIR
        if not (rd / "RECOMMENDED_SYSTEM_CONFIG.json").is_file() or not (rd / "FROZEN_MODEL_SELECTION_MANIFEST.json").is_file():
            return None
        return load_frozen_system_config(rd, verify_manifest=True)
    except Exception:
        return None


# ---------------------------------------------------------------------------------------------------- writing


def write_operational_config(state_root: str | Path, doc: Dict[str, Any], *, boundary: Any) -> Path:
    """Validates, signs and writes the configuration atomically (0600). Only Deciplain calls this."""
    sroot = Path(state_root).expanduser().resolve()
    validate_document(doc)
    signed = sign_document(doc, boundary)
    path = config_path(sroot)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".intelligence.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(signed, fh, indent=2, sort_keys=True)
            fh.write("\n")
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    return path


def export_settings(cfg: OperationalConfig) -> Dict[str, Any]:
    """A shareable copy of the settings: no keys, no signature, no binding to this computer's keyring."""
    out = {"schema": SCHEMA, "exported": True, "providers": [], "roles": {}}
    for p in cfg.profiles.values():
        out["providers"].append({"id": p["id"], "label": p["label"], "adapter": p["adapter"], "base_url": p["base_url"],
                                 "billing": p.get("billing", "provider"), "options": dict(p.get("options") or {}),
                                 "credential": {"source": p["credential"]["source"], "required": p["credential"]["required"],
                                                "env_var": p["credential"]["env_var"]}})
    for role in ROLES:
        rc = cfg.system.get_role(role)
        if rc.primary.enabled:
            out["roles"][role] = {"provider": cfg.role_providers.get(role), "model_id": rc.primary.model_id}
    _reject_secrets(out)
    return out


# ---------------------------------------------------------------------------------------------------- migration


def _role_doc_from_frozen(role_cfg: RoleRoutingConfig, frozen_doc_role: Mapping[str, Any]) -> Dict[str, Any]:
    def model(m: RoleModelConfig) -> Dict[str, Any]:
        return {"model_id": m.model_id, "display_name": m.display_name, "vendor": m.provider, "enabled": m.enabled,
                "routing_group": m.routing_group, "endpoint": m.endpoint, "protocol_conversion": m.protocol_conversion,
                "streaming": m.streaming, "max_output_tokens_oneshot": m.max_output_tokens_oneshot,
                "max_output_tokens_correction": m.max_output_tokens_correction,
                "timeouts_seconds": dict(m.timeouts_seconds), "provisional_status": m.provisional_status}

    out: Dict[str, Any] = {"provider": LEGACY_FLOODGATE_PROFILE_ID, "primary": model(role_cfg.primary)}
    if role_cfg.fallback is not None:
        out["fallback"] = model(role_cfg.fallback)
    cond = role_cfg.conditional_fallback_candidate
    if cond is not None:
        out["disabled_candidates"] = [{"model_id": cond.model_id, "display_name": cond.display_name, "vendor": cond.provider,
                                       "status": cond.status, "enablement_prerequisites": list(cond.enablement_prerequisites)}]
    if frozen_doc_role.get("qualification_limitations"):
        out["qualification_limitations"] = list(frozen_doc_role["qualification_limitations"])
    if frozen_doc_role.get("candidate_decisions"):
        out["candidate_decisions"] = frozen_doc_role["candidate_decisions"]
    return out


def is_legacy_installation(state_root: str | Path) -> bool:
    sroot = Path(state_root).expanduser().resolve()
    return (sroot / "project_registry.json").is_file() or (sroot / "operator.key").is_file()


def plan_legacy_migration(state_root: str | Path, *, repo_dir: Optional[Path] = None) -> Dict[str, Any]:
    """What a migration would write, without writing anything. Safe on the live state folder."""
    sroot = Path(state_root).expanduser().resolve()
    if config_path(sroot).exists():
        return {"action": "none", "reason": "ALREADY_CONFIGURED"}
    if not is_legacy_installation(sroot):
        return {"action": "none", "reason": "FRESH_INSTALLATION"}
    from integration import freeze_selection

    rd = Path(repo_dir) if repo_dir is not None else freeze_selection.REPO_DIR
    frozen = _legacy_frozen_config(rd)
    if frozen is None:
        return {"action": "none", "reason": "FROZEN_SELECTION_UNAVAILABLE_OR_UNVERIFIED"}
    raw = (rd / "RECOMMENDED_SYSTEM_CONFIG.json").read_bytes()
    frozen_doc = json.loads(raw.decode("utf-8"))
    manifest_sha = hashlib.sha256((rd / "FROZEN_MODEL_SELECTION_MANIFEST.json").read_bytes()).hexdigest()
    doc = {
        "schema": SCHEMA,
        "origin": "migrated_from_frozen_selection",
        "providers": [{"id": LEGACY_FLOODGATE_PROFILE_ID, "label": "FloodGate", "adapter": "floodgate",
                       "base_url": LEGACY_FLOODGATE_BASE_URL,
                       "credential": {"source": "keyring", "required": True, "keyring_id": LEGACY_FLOODGATE_PROFILE_ID,
                                      "bound_origin": endpoint_origin(LEGACY_FLOODGATE_BASE_URL)}}],
        "roles": {"luna": _role_doc_from_frozen(frozen.luna, frozen_doc["roles"]["luna_orchestration"]),
                  "sol": _role_doc_from_frozen(frozen.sol, frozen_doc["roles"]["sol_principal_engineering"])},
        "provenance": {"frozen_config_sha256": hashlib.sha256(raw).hexdigest(), "freeze_manifest_sha256": manifest_sha,
                       "note": "Carried over from the owner's frozen model selection. The benchmark files are unchanged."},
    }
    validated = validate_document(doc)
    migrated = build_system_config(validated, fingerprint="", origin="migrated_from_frozen_selection")
    same = all(getattr(migrated, r).primary == getattr(frozen, r).primary
               and getattr(migrated, r).fallback == getattr(frozen, r).fallback
               and getattr(migrated, r).conditional_fallback_candidate == getattr(frozen, r).conditional_fallback_candidate
               for r in ROLES) and migrated.g1_actions == frozen.g1_actions \
        and migrated.max_correction_turns == frozen.max_correction_turns
    if not same:
        return {"action": "none", "reason": "MIGRATION_WOULD_CHANGE_ROUTING"}
    return {"action": "write", "document": doc, "path": str(config_path(sroot))}


def migrate_legacy_installation(state_root: str | Path, *, boundary: Any, repo_dir: Optional[Path] = None,
                                clock_fn: Any = time.time) -> Dict[str, Any]:
    """Writes the operational configuration once for an installation that ran on the frozen selection.

    Adds `config/intelligence.json` and one line to `config/migrations.jsonl`; changes nothing else. Undo: delete
    `config/intelligence.json` (the earlier version of Deciplain never reads it).
    """
    plan = plan_legacy_migration(state_root, repo_dir=repo_dir)
    if plan["action"] != "write":
        return {"migrated": False, "reason": plan["reason"]}
    sroot = Path(state_root).expanduser().resolve()
    path = write_operational_config(sroot, plan["document"], boundary=boundary)
    rec = {"at_epoch": float(clock_fn()), "migration": "frozen_selection_to_operational_config_v1",
           "wrote": str(path.relative_to(sroot)), "frozen_config_sha256": plan["document"]["provenance"]["frozen_config_sha256"],
           "undo": "delete config/intelligence.json"}
    log = migration_log_path(sroot)
    with open(log, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(rec, sort_keys=True) + "\n")
    os.chmod(log, 0o600)
    return {"migrated": True, "path": str(path)}


# ---------------------------------------------------------------------------------------------------- credentials


def resolve_profile_credential(profile: Mapping[str, Any], *, state_root: str | Path, keyring: Any = None,
                               environ: Mapping[str, str] = os.environ) -> Tuple[Optional[str], str]:
    """The key for one provider profile, only for the origin it was given for. Returns (secret or None, status).

    Status: keyring | environment | not_required | not_configured | keyring_unavailable | endpoint_changed.
    The secret is never logged or returned in any other form.
    """
    cred = profile["credential"]
    if cred["source"] == "none":
        return None, "not_required"
    if cred.get("bound_origin") != profile["origin"]:
        return None, "endpoint_changed"
    sroot = Path(state_root).expanduser().resolve()
    if profile["id"] == LEGACY_FLOODGATE_PROFILE_ID and binding_for_profile(profile) is None:
        from backend.kde_keyring import resolve_floodgate_api_key

        val, src = resolve_floodgate_api_key(state_root=sroot, keyring=keyring, allow_env_fallback=True)
        return (val, "keyring" if src == "kde_wallet" else src) if val else (None, src)
    if cred["source"] == "environment":
        val = (environ.get(str(cred["env_var"])) or "").strip()
        return (val, "environment") if val else (None, "not_configured")
    from backend.kde_keyring import FreedesktopSecretServiceKeyring, KeyringUnavailableError

    kr = keyring or default_keyring()
    try:
        val = kr.load_provider_credential(state_root=sroot, provider=cred["keyring_id"], endpoint_origin=profile["origin"])
    except KeyringUnavailableError:
        return None, "keyring_unavailable"
    return (val, "keyring") if val else (None, "not_configured")


# ---------------------------------------------------------------------------------------------------- settings editing

# Conveniences for the Settings screen, never restrictions: any compatible address can be entered by hand.
# Local presets declare "billing: none" (a model on this computer does not charge); the user can change that.
PRESETS: Tuple[Dict[str, Any], ...] = (
    {"preset": "openai", "label": "OpenAI", "adapter": "openai_chat", "base_url": "https://api.openai.com/v1",
     "credential_required": True, "billing": "provider",
     "options": {"max_tokens_field": "max_completion_tokens", "stream_usage": True}},
    {"preset": "anthropic", "label": "Anthropic", "adapter": "anthropic_messages", "base_url": "https://api.anthropic.com",
     "credential_required": True, "billing": "provider", "options": {}},
    {"preset": "openrouter", "label": "OpenRouter", "adapter": "openai_chat", "base_url": "https://openrouter.ai/api/v1",
     "credential_required": True, "billing": "provider", "options": {"stream_usage": True}},
    {"preset": "ollama", "label": "Ollama (this computer)", "adapter": "openai_chat", "base_url": "http://localhost:11434/v1",
     "credential_required": False, "billing": "none", "options": {"stream_usage": False}},
    {"preset": "lmstudio", "label": "LM Studio (this computer)", "adapter": "openai_chat",
     "base_url": "http://localhost:1234/v1", "credential_required": False, "billing": "none",
     "options": {"stream_usage": False}},
    {"preset": "llamacpp", "label": "llama.cpp server (this computer)", "adapter": "openai_chat",
     "base_url": "http://localhost:8080/v1", "credential_required": False, "billing": "none",
     "options": {"stream_usage": False}},
    {"preset": "vllm", "label": "vLLM (this computer)", "adapter": "openai_chat", "base_url": "http://localhost:8000/v1",
     "credential_required": False, "billing": "none", "options": {"stream_usage": False}},
    {"preset": "custom_openai", "label": "Custom API provider (OpenAI-compatible)", "adapter": "openai_chat", "base_url": "",
     "credential_required": False, "billing": "provider", "options": {"stream_usage": False}},
    {"preset": "custom_anthropic", "label": "Custom API provider (Anthropic-compatible)", "adapter": "anthropic_messages",
     "base_url": "", "credential_required": False, "billing": "provider", "options": {}},
)


def current_document(state_root: str | Path, cfg: OperationalConfig, *, repo_dir: Optional[Path] = None) -> Dict[str, Any]:
    """The document the Settings screen edits: the signed file if it is in use, else the starting point it would
    replace (the frozen selection carried over, for an installation still reading it; else an empty configuration)."""
    if cfg.origin in ("user_configuration", "migrated_from_frozen_selection") and cfg.path is not None and cfg.path.is_file():
        doc = json.loads(cfg.path.read_text(encoding="utf-8"))
        return canonical_document(doc)
    if cfg.origin == "legacy_frozen_selection":
        plan = plan_legacy_migration(state_root, repo_dir=repo_dir)
        if plan.get("action") == "write":
            return dict(plan["document"])
    return {"schema": SCHEMA, "origin": "user_configuration", "providers": [], "roles": {}}


def _new_profile_id(doc: Mapping[str, Any], label: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", str(label or "provider").lower()).strip("-")[:24] or "provider"
    if not base[0].isalpha():
        base = f"p-{base}"[:24]
    taken = {str(p.get("id")) for p in doc.get("providers") or []}
    pid, n = base if len(base) >= 2 else f"{base}x", 2
    while pid in taken or pid == LEGACY_FLOODGATE_PROFILE_ID:
        pid, n = f"{base[:20]}-{n}", n + 1
    return pid


def upsert_provider(doc: Dict[str, Any], *, provider_id: Optional[str], label: str, adapter: str, base_url: str,
                    credential_source: str, env_var: Optional[str] = None, billing: str = "provider",
                    options: Optional[Dict[str, Any]] = None, preset: Optional[str] = None,
                    key_saved_for_address: bool = False, confirm_env_key_for_address: bool = False) -> Tuple[Dict[str, Any], str]:
    """Adds or edits one provider in a document copy. Returns (new document, provider id).

    A key stays tied to the address it was given for. When the address changes, the key is not used for the new one
    until the owner saves it again (`key_saved_for_address`) or, for an environment variable, confirms it
    (`confirm_env_key_for_address`).
    """
    out = json.loads(json.dumps(doc))
    providers: List[Dict[str, Any]] = list(out.get("providers") or [])
    existing = next((p for p in providers if p.get("id") == provider_id), None) if provider_id else None
    if provider_id and existing is None:
        raise RuntimeConfigError(f"UNKNOWN_PROVIDER: {provider_id!r}.")
    if existing is not None and existing.get("adapter") == "floodgate" and provider_id == LEGACY_FLOODGATE_PROFILE_ID:
        raise RuntimeConfigError("FLOODGATE_PROFILE_FIXED: the original FloodGate route is kept as it is; add a new "
                                 "provider instead.")
    if adapter == "floodgate":
        raise RuntimeConfigError("ADAPTER_NOT_ADDABLE: FloodGate keeps its original route; use the OpenAI-compatible "
                                 "type for other services.")
    if adapter not in ADAPTERS:
        raise RuntimeConfigError(f"UNKNOWN_ADAPTER: {adapter!r}.")
    origin = endpoint_origin(base_url)
    pid = provider_id or _new_profile_id(out, label)
    if credential_source not in ("keyring", "environment", "none"):
        raise RuntimeConfigError(f"INVALID_CREDENTIAL_SOURCE: {credential_source!r}.")
    old_cred = dict((existing or {}).get("credential") or {})
    if credential_source == "none":
        bound = None
    elif credential_source == "keyring":
        bound = origin if key_saved_for_address else (
            old_cred.get("bound_origin") if old_cred.get("source") == "keyring" else None)
    else:
        same_var = old_cred.get("source") == "environment" and old_cred.get("env_var") == env_var
        bound = origin if (confirm_env_key_for_address or existing is None or
                           (same_var and old_cred.get("bound_origin") == origin)) else (
            old_cred.get("bound_origin") if same_var else None)
    prof = {"id": pid, "label": str(label or pid).strip()[:80] or pid, "adapter": adapter,
            "base_url": str(base_url).strip().rstrip("/"), "billing": billing, "options": dict(options or {}),
            "credential": {"source": credential_source, "required": credential_source != "none",
                           "env_var": env_var if credential_source == "environment" else None,
                           "keyring_id": old_cred.get("keyring_id") or f"p-{pid}", "bound_origin": bound}}
    if preset:
        prof["preset"] = str(preset)[:40]
    _validate_profile(prof)
    if existing is None:
        providers.append(prof)
    else:
        providers[providers.index(existing)] = prof
    out["providers"] = providers
    validate_document(out)
    return out, pid


def remove_provider(doc: Dict[str, Any], provider_id: str) -> Dict[str, Any]:
    out = json.loads(json.dumps(doc))
    providers = [p for p in out.get("providers") or [] if p.get("id") != provider_id]
    if len(providers) == len(out.get("providers") or []):
        raise RuntimeConfigError(f"UNKNOWN_PROVIDER: {provider_id!r}.")
    for role, rd in (out.get("roles") or {}).items():
        if not rd:
            continue
        uses = rd.get("provider") == provider_id or (rd.get("fallback") or {}).get("provider") == provider_id
        if uses:
            raise RuntimeConfigError(
                f"PROVIDER_IN_USE: the {role} role uses this provider. Choose another provider for it first.")
    out["providers"] = providers
    validate_document(out)
    return out


def _model_entry(spec: Mapping[str, Any], *, previous: Optional[Mapping[str, Any]] = None) -> Dict[str, Any]:
    m: Dict[str, Any] = {"model_id": str(spec.get("model_id") or "").strip(),
                         "display_name": str(spec.get("display_name") or spec.get("model_id") or "").strip()[:120],
                         "enabled": True, "streaming": bool(spec.get("streaming", True))}
    prev = dict(previous or {}) if previous and previous.get("model_id") == m["model_id"] else {}
    for k in ("max_output_tokens_oneshot", "max_output_tokens_correction"):
        v = spec.get(k, prev.get(k))
        if v is not None:
            m[k] = int(v)
    if spec.get("timeouts_seconds") or prev.get("timeouts_seconds"):
        m["timeouts_seconds"] = dict(spec.get("timeouts_seconds") or prev.get("timeouts_seconds"))
    for k in ("temperature", "pricing", "cost_class"):
        if spec.get(k) is not None:
            m[k] = spec[k]
    return m


def assign_role(doc: Dict[str, Any], role: str, *, provider_id: str, model: Mapping[str, Any],
                fallback: Optional[Mapping[str, Any]] = None) -> Dict[str, Any]:
    """Sets the provider and model (and optional fallback) for one role in a document copy."""
    if role not in ROLES:
        raise RuntimeConfigError(f"UNKNOWN_ROLE: {role!r}.")
    out = json.loads(json.dumps(doc))
    ids = {p.get("id") for p in out.get("providers") or []}
    if provider_id not in ids:
        raise RuntimeConfigError(f"UNKNOWN_PROVIDER: {provider_id!r}.")
    prev = (out.get("roles") or {}).get(role) or {}
    rd: Dict[str, Any] = {"provider": provider_id,
                          "primary": _model_entry(model, previous=prev.get("primary") if prev.get("provider") == provider_id else None)}
    if fallback and str(fallback.get("model_id") or "").strip():
        fb_pid = str(fallback.get("provider") or provider_id)
        if fb_pid not in ids:
            raise RuntimeConfigError(f"UNKNOWN_PROVIDER: {fb_pid!r}.")
        prev_fb = prev.get("fallback") if (prev.get("fallback") or {}).get("provider", prev.get("provider")) == fb_pid else None
        rd["fallback"] = {**_model_entry(fallback, previous=prev_fb), "provider": fb_pid}
    roles = dict(out.get("roles") or {})
    roles[role] = rd
    out["roles"] = roles
    if out.get("origin") == "migrated_from_frozen_selection":
        out["origin"] = "user_configuration"  # no longer the carried-over selection
    validate_document(out)
    return out


def clear_role(doc: Dict[str, Any], role: str) -> Dict[str, Any]:
    if role not in ROLES:
        raise RuntimeConfigError(f"UNKNOWN_ROLE: {role!r}.")
    out = json.loads(json.dumps(doc))
    roles = dict(out.get("roles") or {})
    roles.pop(role, None)
    out["roles"] = roles
    validate_document(out)
    return out
