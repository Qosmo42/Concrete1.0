"""Configuration management for the AI Model Benchmark System.

Handles environment variables, endpoints, timeouts, budgets, and security masks.
"""

import os
import math
import logging
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple

DEFAULT_TIMEOUT_SECONDS: float = 60.0
STAGE2_TIMEOUT_SECONDS: float = 240.0
STAGE2_MAX_RETRIES: int = 0
STAGE2_DEFAULT_MAX_BUDGET_USD: float = 0.10
STAGE2_DEFAULT_MAX_REQUEST_BUDGET_USD: float = 0.015
DEFAULT_USE_STREAMING: bool = False
DEFAULT_STREAM_INCLUDE_USAGE: bool = True
DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS: float = 30.0
DEFAULT_STREAM_READ_TIMEOUT_SECONDS: float = 60.0
ADVANCED_STREAM_INITIAL_RESPONSE_TIMEOUT_SECONDS: float = 180.0
ADVANCED_LUNA_TARGET_DEADLINE_SECONDS: float = 480.0
ADVANCED_SOL_TARGET_DEADLINE_SECONDS: float = 600.0
DEFAULT_API_PROTOCOL: str = "chat_completions"
VALID_WIRE_PROTOCOLS = frozenset({"chat_completions", "responses", "messages"})
VALID_API_PROTOCOLS = frozenset({"chat_completions", "responses", "messages", "native"})
DEFAULT_RESPONSES_STORE: Optional[bool] = False
DEFAULT_RESPONSES_TEMPERATURE: Optional[float] = None
DEFAULT_CHAT_TEMPERATURE: Optional[float] = 0.2
DEFAULT_MAX_OUTPUT_TOKENS: int = 4096
LUNA_MAX_OUTPUT_TOKENS: int = 4096
LUNA_TARGET_DEADLINE_SECONDS: float = 240.0
SOL_MAX_OUTPUT_TOKENS: int = 16384
SOL_TARGET_DEADLINE_SECONDS: float = 600.0
ANTHROPIC_MESSAGES_VERSION: str = "2023-06-01"
_UNSET = object()

# Floodgate official native endpoint routing matrix (protocol_conversion: false):
# - GPT models -> /v1/responses
# - Claude models -> /v1/messages
# - All other models -> /v1/chat/completions
NATIVE_MODEL_PROTOCOL_MAP: Dict[str, str] = {
    "gpt-6-luna": "responses",
    "gpt-6.1-sol": "responses",
    "gpt-6-astra": "responses",
    "gpt-6.1-terra": "responses",
    "claude-haiku-5.5": "messages",
    "claude-haiku-5-5": "messages",
    "claude-opus-5.5": "messages",
    "claude-opus-5-5": "messages",
    "deepseek-v4.1-flash": "chat_completions",
    "glm-5.3-flash": "chat_completions",
    "glm-5.4": "chat_completions",
    "kimi-k3.1-pro": "chat_completions",
    "gemini-4-argon": "chat_completions",
    "gemini-4-carbon": "chat_completions",
}

ROLE_EXECUTION_PROFILES: Dict[str, Dict[str, Any]] = {
    "A": {
        "role_name": "Luna",
        "max_output_tokens": LUNA_MAX_OUTPUT_TOKENS,
        "target_deadline_seconds": LUNA_TARGET_DEADLINE_SECONDS,
        "connect_timeout_seconds": DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
        "read_timeout_seconds": DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
    },
    "B": {
        "role_name": "Sol",
        "max_output_tokens": SOL_MAX_OUTPUT_TOKENS,
        "target_deadline_seconds": SOL_TARGET_DEADLINE_SECONDS,
        "connect_timeout_seconds": DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
        "read_timeout_seconds": DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
    },
}


def _parse_optional_positive_int(raw_value: Optional[str], env_name: str) -> Optional[int]:
    """Parses an optional strictly positive integer from environment or CLI."""
    if raw_value is None or str(raw_value).strip() == "":
        return None
    if isinstance(raw_value, bool):
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be a positive integer.")
    try:
        val = int(str(raw_value).strip())
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be a positive integer.") from exc
    if val <= 0:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be > 0.")
    return val


def resolve_model_protocol(
    config: Any,
    candidate_id: Optional[str] = None,
    verified_model_id: Optional[str] = None,
) -> str:
    """
    Resolves the concrete Floodgate wire protocol ('chat_completions', 'responses', or 'messages').
    When `config.api_protocol == 'native'`, resolves strictly from NATIVE_MODEL_PROTOCOL_MAP
    and fails closed for unmapped models rather than silently falling back.
    """
    configured = str(getattr(config, "api_protocol", DEFAULT_API_PROTOCOL) or DEFAULT_API_PROTOCOL).strip().lower()
    if configured in VALID_WIRE_PROTOCOLS:
        return configured
    if configured == "native":
        for raw_key in (candidate_id, verified_model_id):
            if raw_key:
                norm_key = str(raw_key).strip().lower()
                if norm_key in NATIVE_MODEL_PROTOCOL_MAP:
                    return NATIVE_MODEL_PROTOCOL_MAP[norm_key]
        raise ValueError(
            f"Native endpoint routing has no approved mapping for candidate_id={candidate_id!r}, "
            f"verified_model_id={verified_model_id!r}."
        )
    raise ValueError(
        f"Unsupported api_protocol '{configured}': must be one of {sorted(VALID_API_PROTOCOLS)}."
    )


def resolve_execution_profile(
    config: Any,
    group: Optional[str] = None,
) -> Tuple[int, float]:
    """
    Resolves `(effective_max_output_tokens, effective_target_deadline_seconds)` for a run.

    When `config.use_role_profiles` is True and `group` is 'A' (Luna) or 'B' (Sol):
      - Group A (Luna): max_output_tokens=4096, target_deadline_seconds=240.0
      - Group B (Sol):  max_output_tokens=16384, target_deadline_seconds=600.0
    Explicit `config.max_output_tokens` overrides the token cap if set.
    When `config.use_role_profiles` is False, preserves legacy default 4096 tokens and
    `config.default_timeout_seconds`.
    """
    explicit_max_tokens = getattr(config, "max_output_tokens", None)
    if explicit_max_tokens is not None:
        if isinstance(explicit_max_tokens, bool) or not isinstance(explicit_max_tokens, int) or explicit_max_tokens <= 0:
            raise ValueError(f"Invalid max_output_tokens ({explicit_max_tokens!r}): must be a positive integer.")

    use_role_profiles = bool(getattr(config, "use_role_profiles", False))
    norm_group = str(group or "").strip().upper()
    if use_role_profiles and norm_group in ROLE_EXECUTION_PROFILES:
        profile = ROLE_EXECUTION_PROFILES[norm_group]
        max_tokens = int(explicit_max_tokens) if explicit_max_tokens is not None else int(profile["max_output_tokens"])
        deadline = float(profile["target_deadline_seconds"])
    else:
        max_tokens = int(explicit_max_tokens) if explicit_max_tokens is not None else DEFAULT_MAX_OUTPUT_TOKENS
        deadline = float(getattr(config, "default_timeout_seconds", DEFAULT_TIMEOUT_SECONDS))

    if not math.isfinite(deadline) or deadline <= 0.0:
        raise ValueError(f"Invalid target deadline ({deadline!r}): must be a finite positive number.")
    return max_tokens, deadline


def _parse_api_protocol(
    raw_value: Optional[str],
    env_name: str = "BENCHMARK_API_PROTOCOL",
    default: str = DEFAULT_API_PROTOCOL,
) -> str:
    """Parses and validates the Floodgate text API protocol ('chat_completions', 'responses', 'messages', or 'native')."""
    if raw_value is None or str(raw_value).strip() == "":
        return str(default)
    norm = str(raw_value).strip().lower()
    if norm in VALID_API_PROTOCOLS:
        return norm
    raise ValueError(
        f"Invalid {env_name} value '{raw_value}': must be one of {sorted(VALID_API_PROTOCOLS)}."
    )


def _parse_optional_bool_env(
    raw_value: Optional[str],
    env_name: str,
    default: Optional[bool],
) -> Optional[bool]:
    """Parses an optional tri-state boolean ('true', 'false', or 'omit'/'none' -> None)."""
    if raw_value is None or str(raw_value).strip() == "":
        return default
    norm = str(raw_value).strip().lower()
    if norm in ("omit", "none", "null", "unset"):
        return None
    if norm in ("1", "true", "yes", "on"):
        return True
    if norm in ("0", "false", "no", "off"):
        return False
    raise ValueError(
        f"Invalid {env_name} value '{raw_value}': must be true, false, or omit."
    )


def _parse_optional_temperature(
    raw_value: Optional[str],
    env_name: str = "BENCHMARK_RESPONSES_TEMPERATURE",
    default: Optional[float] = DEFAULT_RESPONSES_TEMPERATURE,
) -> Optional[float]:
    """Parses an optional Responses API temperature in [0.0, 2.0] or 'omit'/'none' -> None."""
    if raw_value is None or str(raw_value).strip() == "":
        return default
    norm = str(raw_value).strip().lower()
    if norm in ("omit", "none", "null", "unset"):
        return None
    try:
        val = float(norm)
    except (TypeError, ValueError) as exc:
        raise ValueError(
            f"Invalid {env_name} value '{raw_value}': must be a number in [0.0, 2.0] or 'omit'."
        ) from exc
    if not math.isfinite(val) or val < 0.0 or val > 2.0:
        raise ValueError(
            f"Invalid {env_name} value '{raw_value}': must be finite and within [0.0, 2.0]."
        )
    return val


def _parse_bool_env(raw_value: Optional[str], env_name: str, default: bool) -> bool:
    """Parses a strict boolean environment flag without silently accepting garbage."""
    if raw_value is None or str(raw_value).strip() == "":
        return bool(default)
    norm = str(raw_value).strip().lower()
    if norm in ("1", "true", "yes", "on"):
        return True
    if norm in ("0", "false", "no", "off"):
        return False
    raise ValueError(f"Invalid {env_name} value '{raw_value}': must be a boolean (true/false/1/0).")


def _parse_positive_timeout(
    raw_value: Optional[str],
    default: float = DEFAULT_TIMEOUT_SECONDS,
    env_name: str = "BENCHMARK_TIMEOUT",
) -> float:
    """Parses and validates a strictly positive finite timeout in seconds."""
    if raw_value is None or str(raw_value).strip() == "":
        return float(default)
    try:
        val = float(str(raw_value).strip())
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be a positive number.") from exc
    if not math.isfinite(val) or val <= 0.0:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be finite and > 0.")
    return val


def _parse_optional_positive_float(raw_value: Optional[str], env_name: str) -> Optional[float]:
    """Parses an optional strictly positive finite float from environment."""
    if raw_value is None or str(raw_value).strip() == "":
        return None
    try:
        val = float(str(raw_value).strip())
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be a positive number.") from exc
    if not math.isfinite(val) or val <= 0.0:
        raise ValueError(f"Invalid {env_name} value '{raw_value}': must be finite and > 0.")
    return val


@dataclass
class BenchmarkConfig:
    # Floodgate Standard Route API Configuration
    floodgate_base_url: str = os.getenv("FLOODGATE_BASE_URL", "https://api.floodgate.dev/v1")
    floodgate_api_key: Optional[str] = os.getenv("FLOODGATE_API_KEY")
    floodgate_route: str = "standard"  # Floodgate Standard Route ONLY
    
    # Billing Semantics: 500,000 Floodgate quota units = $1.00 USD
    quota_units_per_usd: float = 500_000.0
    
    # Safety & Execution Controls
    default_timeout_seconds: float = _parse_positive_timeout(os.getenv("BENCHMARK_TIMEOUT"), DEFAULT_TIMEOUT_SECONDS)
    max_retries: int = int(os.getenv("BENCHMARK_MAX_RETRIES", "3"))
    retry_backoff_base: float = 1.5
    use_streaming: bool = _parse_bool_env(
        os.getenv("BENCHMARK_USE_STREAMING"), "BENCHMARK_USE_STREAMING", DEFAULT_USE_STREAMING
    )
    stream_include_usage: bool = _parse_bool_env(
        os.getenv("BENCHMARK_STREAM_INCLUDE_USAGE"), "BENCHMARK_STREAM_INCLUDE_USAGE", DEFAULT_STREAM_INCLUDE_USAGE
    )
    stream_connect_timeout_seconds: float = _parse_positive_timeout(
        os.getenv("BENCHMARK_STREAM_CONNECT_TIMEOUT"),
        DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
        "BENCHMARK_STREAM_CONNECT_TIMEOUT",
    )
    stream_read_timeout_seconds: float = _parse_positive_timeout(
        os.getenv("BENCHMARK_STREAM_READ_TIMEOUT"),
        DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
        "BENCHMARK_STREAM_READ_TIMEOUT",
    )
    stream_initial_response_timeout_seconds: Optional[float] = _parse_optional_positive_float(
        os.getenv("BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT"),
        "BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT",
    )
    api_protocol: str = _parse_api_protocol(
        os.getenv("BENCHMARK_API_PROTOCOL"),
        "BENCHMARK_API_PROTOCOL",
        DEFAULT_API_PROTOCOL,
    )
    responses_store: Optional[bool] = _parse_optional_bool_env(
        os.getenv("BENCHMARK_RESPONSES_STORE"),
        "BENCHMARK_RESPONSES_STORE",
        DEFAULT_RESPONSES_STORE,
    )
    responses_temperature: Optional[float] = _parse_optional_temperature(
        os.getenv("BENCHMARK_RESPONSES_TEMPERATURE"),
        "BENCHMARK_RESPONSES_TEMPERATURE",
        DEFAULT_RESPONSES_TEMPERATURE,
    )
    chat_temperature: Optional[float] = _parse_optional_temperature(
        os.getenv("BENCHMARK_CHAT_TEMPERATURE"),
        "BENCHMARK_CHAT_TEMPERATURE",
        DEFAULT_CHAT_TEMPERATURE,
    )
    max_output_tokens: Optional[int] = _parse_optional_positive_int(
        os.getenv("BENCHMARK_MAX_OUTPUT_TOKENS"),
        "BENCHMARK_MAX_OUTPUT_TOKENS",
    )
    use_role_profiles: bool = _parse_bool_env(
        os.getenv("BENCHMARK_USE_ROLE_PROFILES"),
        "BENCHMARK_USE_ROLE_PROFILES",
        False,
    )
    anthropic_version: str = os.getenv("BENCHMARK_ANTHROPIC_VERSION", ANTHROPIC_MESSAGES_VERSION)
    
    # Budget Controls (USD)
    max_budget_usd: float = float(os.getenv("BENCHMARK_MAX_BUDGET_USD", "10.0"))
    max_request_budget_usd: Optional[float] = _parse_optional_positive_float(
        os.getenv("BENCHMARK_MAX_REQUEST_BUDGET_USD"), "BENCHMARK_MAX_REQUEST_BUDGET_USD"
    )
    
    # Storage
    db_path: str = os.getenv("BENCHMARK_DB_PATH", "benchmark.db")
    results_dir: str = os.getenv("BENCHMARK_RESULTS_DIR", "results")

    @classmethod
    def load(cls) -> "BenchmarkConfig":
        return cls(
            floodgate_base_url=os.getenv("FLOODGATE_BASE_URL", "https://api.floodgate.dev/v1"),
            floodgate_api_key=os.getenv("FLOODGATE_API_KEY"),
            default_timeout_seconds=_parse_positive_timeout(os.getenv("BENCHMARK_TIMEOUT"), DEFAULT_TIMEOUT_SECONDS),
            max_retries=int(os.getenv("BENCHMARK_MAX_RETRIES", "3")),
            use_streaming=_parse_bool_env(
                os.getenv("BENCHMARK_USE_STREAMING"), "BENCHMARK_USE_STREAMING", DEFAULT_USE_STREAMING
            ),
            stream_include_usage=_parse_bool_env(
                os.getenv("BENCHMARK_STREAM_INCLUDE_USAGE"), "BENCHMARK_STREAM_INCLUDE_USAGE", DEFAULT_STREAM_INCLUDE_USAGE
            ),
            stream_connect_timeout_seconds=_parse_positive_timeout(
                os.getenv("BENCHMARK_STREAM_CONNECT_TIMEOUT"),
                DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
                "BENCHMARK_STREAM_CONNECT_TIMEOUT",
            ),
            stream_read_timeout_seconds=_parse_positive_timeout(
                os.getenv("BENCHMARK_STREAM_READ_TIMEOUT"),
                DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
                "BENCHMARK_STREAM_READ_TIMEOUT",
            ),
            stream_initial_response_timeout_seconds=_parse_optional_positive_float(
                os.getenv("BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT"),
                "BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT",
            ),
            api_protocol=_parse_api_protocol(
                os.getenv("BENCHMARK_API_PROTOCOL"),
                "BENCHMARK_API_PROTOCOL",
                DEFAULT_API_PROTOCOL,
            ),
            responses_store=_parse_optional_bool_env(
                os.getenv("BENCHMARK_RESPONSES_STORE"),
                "BENCHMARK_RESPONSES_STORE",
                DEFAULT_RESPONSES_STORE,
            ),
            responses_temperature=_parse_optional_temperature(
                os.getenv("BENCHMARK_RESPONSES_TEMPERATURE"),
                "BENCHMARK_RESPONSES_TEMPERATURE",
                DEFAULT_RESPONSES_TEMPERATURE,
            ),
            chat_temperature=_parse_optional_temperature(
                os.getenv("BENCHMARK_CHAT_TEMPERATURE"),
                "BENCHMARK_CHAT_TEMPERATURE",
                DEFAULT_CHAT_TEMPERATURE,
            ),
            max_output_tokens=_parse_optional_positive_int(
                os.getenv("BENCHMARK_MAX_OUTPUT_TOKENS"),
                "BENCHMARK_MAX_OUTPUT_TOKENS",
            ),
            use_role_profiles=_parse_bool_env(
                os.getenv("BENCHMARK_USE_ROLE_PROFILES"),
                "BENCHMARK_USE_ROLE_PROFILES",
                False,
            ),
            anthropic_version=os.getenv("BENCHMARK_ANTHROPIC_VERSION", ANTHROPIC_MESSAGES_VERSION),
            max_budget_usd=float(os.getenv("BENCHMARK_MAX_BUDGET_USD", "10.0")),
            max_request_budget_usd=_parse_optional_positive_float(
                os.getenv("BENCHMARK_MAX_REQUEST_BUDGET_USD"), "BENCHMARK_MAX_REQUEST_BUDGET_USD"
            ),
            db_path=os.getenv("BENCHMARK_DB_PATH", "benchmark.db"),
            results_dir=os.getenv("BENCHMARK_RESULTS_DIR", "results"),
        )

    @classmethod
    def load_stage2(
        cls,
        use_streaming: Optional[bool] = None,
        stream_include_usage: Optional[bool] = None,
        api_protocol: Optional[str] = None,
        responses_store: object = _UNSET,
        responses_temperature: object = _UNSET,
        chat_temperature: object = _UNSET,
        max_output_tokens: object = _UNSET,
        use_role_profiles: Optional[bool] = None,
        anthropic_version: Optional[str] = None,
    ) -> "BenchmarkConfig":
        """
        Prepares the Stage 2 30-run comparison configuration:
        - Dynamic BENCHMARK_TIMEOUT defaulting to 240.0 seconds for deep-reasoning Sol models.
        - Strictly enforces zero retries (BENCHMARK_MAX_RETRIES=0).
        - Separates cumulative budget ($0.10 default) from per-request budget ($0.015 default).
        - Supports optional bounded SSE streaming via `use_streaming=True` or `BENCHMARK_USE_STREAMING=true`.
        - Supports optional Responses API transport via `api_protocol="responses"` or `BENCHMARK_API_PROTOCOL=responses`.
        """
        raw_retries = os.getenv("BENCHMARK_MAX_RETRIES")
        if raw_retries is not None and str(raw_retries).strip() != "":
            try:
                parsed_retries = int(str(raw_retries).strip())
            except ValueError as exc:
                raise ValueError(f"Invalid BENCHMARK_MAX_RETRIES value '{raw_retries}'.") from exc
            if parsed_retries != STAGE2_MAX_RETRIES:
                raise ValueError(
                    f"Stage 2 strictly requires BENCHMARK_MAX_RETRIES=0 (got {parsed_retries})."
                )
        cum_budget = float(os.getenv("BENCHMARK_MAX_BUDGET_USD", str(STAGE2_DEFAULT_MAX_BUDGET_USD)))
        req_budget = _parse_optional_positive_float(
            os.getenv("BENCHMARK_MAX_REQUEST_BUDGET_USD"), "BENCHMARK_MAX_REQUEST_BUDGET_USD"
        )
        if req_budget is None:
            req_budget = min(cum_budget, STAGE2_DEFAULT_MAX_REQUEST_BUDGET_USD)
        if req_budget > cum_budget:
            raise ValueError(
                f"Stage 2 per-request budget (${req_budget:.6f}) cannot exceed cumulative budget (${cum_budget:.6f})."
            )
        resolved_streaming = (
            bool(use_streaming)
            if use_streaming is not None
            else _parse_bool_env(
                os.getenv("BENCHMARK_USE_STREAMING"), "BENCHMARK_USE_STREAMING", DEFAULT_USE_STREAMING
            )
        )
        resolved_include_usage = (
            bool(stream_include_usage)
            if stream_include_usage is not None
            else _parse_bool_env(
                os.getenv("BENCHMARK_STREAM_INCLUDE_USAGE"),
                "BENCHMARK_STREAM_INCLUDE_USAGE",
                DEFAULT_STREAM_INCLUDE_USAGE,
            )
        )
        resolved_protocol = (
            _parse_api_protocol(api_protocol, "api_protocol", DEFAULT_API_PROTOCOL)
            if api_protocol is not None
            else _parse_api_protocol(
                os.getenv("BENCHMARK_API_PROTOCOL"), "BENCHMARK_API_PROTOCOL", DEFAULT_API_PROTOCOL
            )
        )
        if responses_store is _UNSET:
            resolved_responses_store = _parse_optional_bool_env(
                os.getenv("BENCHMARK_RESPONSES_STORE"),
                "BENCHMARK_RESPONSES_STORE",
                DEFAULT_RESPONSES_STORE,
            )
        elif responses_store is None:
            resolved_responses_store = None
        elif isinstance(responses_store, bool):
            resolved_responses_store = responses_store
        else:
            resolved_responses_store = _parse_optional_bool_env(
                str(responses_store), "responses_store", DEFAULT_RESPONSES_STORE
            )

        if responses_temperature is _UNSET:
            resolved_responses_temp = _parse_optional_temperature(
                os.getenv("BENCHMARK_RESPONSES_TEMPERATURE"),
                "BENCHMARK_RESPONSES_TEMPERATURE",
                DEFAULT_RESPONSES_TEMPERATURE,
            )
        elif responses_temperature is None:
            resolved_responses_temp = None
        else:
            resolved_responses_temp = _parse_optional_temperature(
                str(responses_temperature), "responses_temperature", DEFAULT_RESPONSES_TEMPERATURE
            )

        if chat_temperature is _UNSET:
            resolved_chat_temp = _parse_optional_temperature(
                os.getenv("BENCHMARK_CHAT_TEMPERATURE"),
                "BENCHMARK_CHAT_TEMPERATURE",
                DEFAULT_CHAT_TEMPERATURE,
            )
        elif chat_temperature is None:
            resolved_chat_temp = None
        else:
            resolved_chat_temp = _parse_optional_temperature(
                str(chat_temperature), "chat_temperature", DEFAULT_CHAT_TEMPERATURE
            )

        if max_output_tokens is _UNSET:
            resolved_max_output_tokens = _parse_optional_positive_int(
                os.getenv("BENCHMARK_MAX_OUTPUT_TOKENS"),
                "BENCHMARK_MAX_OUTPUT_TOKENS",
            )
        elif max_output_tokens is None:
            resolved_max_output_tokens = None
        else:
            resolved_max_output_tokens = _parse_optional_positive_int(
                str(max_output_tokens), "max_output_tokens"
            )

        resolved_role_profiles = (
            bool(use_role_profiles)
            if use_role_profiles is not None
            else _parse_bool_env(
                os.getenv("BENCHMARK_USE_ROLE_PROFILES"),
                "BENCHMARK_USE_ROLE_PROFILES",
                False,
            )
        )
        resolved_anth_version = (
            str(anthropic_version).strip()
            if anthropic_version is not None and str(anthropic_version).strip()
            else os.getenv("BENCHMARK_ANTHROPIC_VERSION", ANTHROPIC_MESSAGES_VERSION)
        )

        return cls(
            floodgate_base_url=os.getenv("FLOODGATE_BASE_URL", "https://api.floodgate.dev/v1"),
            floodgate_api_key=os.getenv("FLOODGATE_API_KEY"),
            default_timeout_seconds=_parse_positive_timeout(os.getenv("BENCHMARK_TIMEOUT"), STAGE2_TIMEOUT_SECONDS),
            max_retries=STAGE2_MAX_RETRIES,
            use_streaming=resolved_streaming,
            stream_include_usage=resolved_include_usage,
            stream_connect_timeout_seconds=_parse_positive_timeout(
                os.getenv("BENCHMARK_STREAM_CONNECT_TIMEOUT"),
                DEFAULT_STREAM_CONNECT_TIMEOUT_SECONDS,
                "BENCHMARK_STREAM_CONNECT_TIMEOUT",
            ),
            stream_read_timeout_seconds=_parse_positive_timeout(
                os.getenv("BENCHMARK_STREAM_READ_TIMEOUT"),
                DEFAULT_STREAM_READ_TIMEOUT_SECONDS,
                "BENCHMARK_STREAM_READ_TIMEOUT",
            ),
            stream_initial_response_timeout_seconds=_parse_optional_positive_float(
                os.getenv("BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT"),
                "BENCHMARK_STREAM_INITIAL_RESPONSE_TIMEOUT",
            ),
            api_protocol=resolved_protocol,
            responses_store=resolved_responses_store,
            responses_temperature=resolved_responses_temp,
            chat_temperature=resolved_chat_temp,
            max_output_tokens=resolved_max_output_tokens,
            use_role_profiles=resolved_role_profiles,
            anthropic_version=resolved_anth_version,
            max_budget_usd=cum_budget,
            max_request_budget_usd=req_budget,
            db_path=os.getenv("BENCHMARK_DB_PATH", "benchmark.db"),
            results_dir=os.getenv("BENCHMARK_RESULTS_DIR", "results"),
        )

    def mask_secret(self, secret: Optional[str]) -> str:
        """Safely mask API keys for logging."""
        if not secret:
            return "<NOT_SET>"
        if len(secret) <= 8:
            return "***"
        return f"{secret[:3]}***{secret[-3:]}"


def setup_logger(name: str = "benchmark", level: int = logging.INFO) -> logging.Logger:
    """Configures safe console logging."""
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "[%(asctime)s] [%(levelname)s] [%(name)s] %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S"
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        logger.setLevel(level)
    return logger

