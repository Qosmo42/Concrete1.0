"""Configuration loader and Pydantic schema validation for OCCI.

Reads defaults from ``config/default.yaml`` inside the application folder and
merges any user overrides from ``%LOCALAPPDATA%\\OCCI\\user_config.yaml``.
"""

from __future__ import annotations

import logging
import os
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Literal

import psutil
import yaml
from pydantic import BaseModel, Field, model_validator

FOUR_POINT_FIVE_GB_BYTES = int(4.5 * 1024 * 1024 * 1024)
SIX_GB_BYTES = 6 * 1024 * 1024 * 1024
TWO_POINT_FIVE_GB_BYTES = int(2.5 * 1024 * 1024 * 1024)
_LOGGER = logging.getLogger("occi.config")


def get_app_dir() -> Path:
    """Return the root directory where OCCI's bundled code, config, and models live."""
    if getattr(sys, "frozen", False):
        # PyInstaller one-folder builds place bundled data in _MEIPASS or beside the exe.
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            return Path(meipass).resolve()
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def get_data_dir() -> Path:
    """Return OCCI's writable per-user data directory (``%LOCALAPPDATA%\\OCCI``)."""
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / "OCCI"
    return Path.home() / "AppData" / "Local" / "OCCI"


def resolve_app_path(path_value: str | Path, app_dir: Path | None = None) -> Path:
    """Resolve a relative path against ``app_dir``, leaving absolute paths unchanged."""
    candidate = Path(path_value)
    if candidate.is_absolute():
        return candidate
    base = app_dir if app_dir is not None else get_app_dir()
    return (base / candidate).resolve()


class AudioConfig(BaseModel):
    """Audio capture and buffering settings."""

    input_device: str | None = None
    output_device: str | None = None
    sample_rate: int = Field(default=16000, ge=8000, le=48000)
    chunk_samples: int = Field(default=512, ge=128, le=4096)
    ring_buffer_seconds: float = Field(default=10.0, ge=2.0, le=60.0)
    recording_enabled: bool = False


class VadConfig(BaseModel):
    """Silero ONNX voice activity detection settings."""

    model_path: str = "models/silero_vad.onnx"
    threshold: float = Field(default=0.5, ge=0.05, le=0.95)
    min_silence_ms: int = Field(default=700, ge=200, le=5000)
    speech_pad_ms: int = Field(default=300, ge=0, le=1000)


class AsrModelsConfig(BaseModel):
    """Paths to local Vosk speech recognition model folders."""

    english: str = "models/vosk-model-small-en-in-0.4"
    hindi_hinglish: str = "models/vosk-model-small-hi-0.22"


class AsrFrontendConfig(BaseModel):
    """Configurable audio DSP front-end switches (A/B tested before changing defaults)."""

    highpass_enabled: bool = False
    agc_enabled: bool = False
    denoise: bool = False


class AsrFirstPassConfig(BaseModel):
    """First-pass streaming recognizer configuration."""

    engine: Literal["vosk", "sherpa_zipformer"] = "vosk"
    model: str = "auto"
    num_threads: int = Field(default=1, ge=1, le=8)
    language_overrides: dict[str, dict[str, str]] = Field(default_factory=dict)


class AsrSecondPassConfig(BaseModel):
    """Optional offline second-pass re-decoding configuration."""

    enabled: bool = False
    engine: Literal[
        "none", "sherpa_moonshine", "sherpa_zipformer", "faster_whisper"
    ] = "none"
    model: str = ""
    num_threads: int = Field(default=1, ge=1, le=8)
    max_turn_seconds: float = Field(default=20.0, ge=2.0, le=60.0)


class AsrHotwordsConfig(BaseModel):
    """Contextual hotword biasing settings."""

    enabled: bool = False
    default_boost: float = Field(default=1.5, ge=0.0, le=5.0)
    max_entries: int = Field(default=300, ge=10, le=1000)
    session_boost: float = Field(default=2.0, ge=0.0, le=5.0)
    session_boost_ttl_s: float = Field(default=60.0, ge=5.0, le=600.0)


class AsrConfig(BaseModel):
    """Speech-to-text settings."""

    session_language: Literal["english", "hindi_hinglish"] = "english"
    normalizer_path: str = "config/hinglish_normalizer.json"
    english_corrections_path: str = "config/english_corrections.json"
    itn_enabled: bool = True
    models: AsrModelsConfig = Field(default_factory=AsrModelsConfig)
    frontend: AsrFrontendConfig = Field(default_factory=AsrFrontendConfig)
    first_pass: AsrFirstPassConfig = Field(default_factory=AsrFirstPassConfig)
    second_pass: AsrSecondPassConfig = Field(default_factory=AsrSecondPassConfig)
    hotwords: AsrHotwordsConfig = Field(default_factory=AsrHotwordsConfig)


class LlmProfileConfig(BaseModel):
    """Settings for a single local GGUF language model profile."""

    model_path: str
    n_ctx: int = Field(default=2048, ge=512, le=32768)
    n_threads: int = Field(default=0, ge=0, le=128)
    n_batch: int = Field(default=256, ge=16, le=2048)
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    max_tokens: int = Field(default=220, ge=32, le=2048)
    prompt_suffix: str = ""


class LlmConfig(BaseModel):
    """Local LLM engine settings and swappable model profiles."""

    active_profile: str = "auto"
    profile_choice: str = "auto"
    custom_model_path: str | None = None
    timeout_seconds: float = Field(default=20.0, ge=0.05, le=300.0)
    suggestion_budget_s: float = Field(default=20.0, ge=0.05, le=300.0)
    trust_custom_model: bool = False
    top_p: float = Field(default=0.9, ge=0.05, le=1.0)
    profiles: dict[str, LlmProfileConfig] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _validate_active_profile(self) -> LlmConfig:
        if (
            self.profiles
            and self.active_profile != "auto"
            and self.active_profile not in self.profiles
        ):
            available = ", ".join(sorted(self.profiles))
            raise ValueError(
                f"Unknown llm.active_profile '{self.active_profile}'. "
                f"Available profiles: {available}"
            )
        return self

    def resolved_profile_name(self, low_memory_mode: bool = False) -> str:
        """Resolve 'auto' to a concrete profile key in ``self.profiles``."""
        if low_memory_mode and "low_memory" in self.profiles:
            return "low_memory"
        if self.active_profile == "auto":
            if "normal" in self.profiles:
                return "normal"
            return next(iter(self.profiles))
        return self.active_profile

    def get_active_profile(self) -> LlmProfileConfig:
        """Return the currently selected LLM profile configuration."""
        return self.profiles[self.resolved_profile_name()]


class TriggerConfig(BaseModel):
    """Rules and scoring thresholds deciding when to request a copilot suggestion."""

    min_words: int = Field(default=8, ge=1, le=50)
    debounce_ms: int = Field(default=1200, ge=0, le=10000)
    fast_debounce_ms: int = Field(default=400, ge=0, le=5000)
    # Chosen on dev set: phatic turns score <= 1.0; domain rules/retrieval/vocab+question >= 2.0.
    score_threshold: float = Field(default=2.0, ge=0.5, le=10.0)
    # Chosen on dev set: small-talk filler BM25 tops out at ~5.04; real card matches start >= 6.5.
    retrieval_threshold: float = Field(default=6.5, ge=0.5, le=20.0)
    skip_llm_on_strong_card: bool = True
    # High-priority pack rule gives +8.0 boost; >=12.0 requires real keyword overlap too.
    skip_llm_score_threshold: float = Field(default=12.0, ge=1.0, le=100.0)


class RetrievalConfig(BaseModel):
    """Knowledge card retrieval settings."""

    top_k: int = Field(default=3, ge=1, le=10)


class ContextConfig(BaseModel):
    """Rolling conversation context settings."""

    llm_summary_enabled: bool = False


class PacksConfig(BaseModel):
    """Knowledge pack directory and active industry selection."""

    directory: str = "packs"
    active_pack: str = "sales"


class LanguageConfig(BaseModel):
    """Output suggestion language behavior."""

    reply_language: Literal[
        "match_other",
        "english",
        "hinglish_roman",
        "hindi_devanagari",
    ] = "match_other"


class StorageConfig(BaseModel):
    """Local encrypted database and retention settings."""

    retention_days: int = Field(default=7, ge=1, le=3650)


class PrivacyConfig(BaseModel):
    """Redaction and privacy protection settings."""

    redact_phone_numbers: bool = True


class HotkeysConfig(BaseModel):
    """Keyboard shortcuts for controlling OCCI."""

    toggle_listening: str = "Ctrl+Shift+L"
    suggest_now: str = "Ctrl+Shift+S"
    dismiss: str = "Ctrl+Shift+D"
    toggle_overlay: str = "Ctrl+Shift+O"


class UiConfig(BaseModel):
    """Desktop interface settings."""

    theme: Literal["dark", "light"] = "dark"
    hotkeys: HotkeysConfig = Field(default_factory=HotkeysConfig)


class LoggingConfig(BaseModel):
    """Local file logging settings."""

    level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    max_bytes: int = Field(default=5_242_880, ge=65_536, le=104_857_600)
    backup_count: int = Field(default=5, ge=1, le=20)


class SystemConfig(BaseModel):
    """System-level safeguards."""

    allow_loopback: bool = False


class AppConfig(BaseModel):
    """Top-level validated configuration for OCCI."""

    config_version: int = 2
    audio: AudioConfig = Field(default_factory=AudioConfig)
    vad: VadConfig = Field(default_factory=VadConfig)
    asr: AsrConfig = Field(default_factory=AsrConfig)
    llm: LlmConfig = Field(default_factory=LlmConfig)
    low_memory_mode: bool = False
    auto_low_memory: bool = True
    trigger: TriggerConfig = Field(default_factory=TriggerConfig)
    retrieval: RetrievalConfig = Field(default_factory=RetrievalConfig)
    context: ContextConfig = Field(default_factory=ContextConfig)
    packs: PacksConfig = Field(default_factory=PacksConfig)
    language: LanguageConfig = Field(default_factory=LanguageConfig)
    storage: StorageConfig = Field(default_factory=StorageConfig)
    privacy: PrivacyConfig = Field(default_factory=PrivacyConfig)
    ui: UiConfig = Field(default_factory=UiConfig)
    logging: LoggingConfig = Field(default_factory=LoggingConfig)
    system: SystemConfig = Field(default_factory=SystemConfig)

    @model_validator(mode="after")
    def _apply_low_memory_mode(self) -> AppConfig:
        # Low-memory mode enforces the smaller 0.6B profile and caps n_ctx at 1536
        # so total RAM stays under 1.2 GB on 4 GB machines.
        if self.low_memory_mode and "low_memory" in self.llm.profiles:
            self.llm.active_profile = "low_memory"
            low_profile = self.llm.profiles["low_memory"]
            if low_profile.n_ctx > 1536:
                low_profile.n_ctx = 1536
        return self


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    """Recursively merge ``override`` values into a copy of ``base``."""
    merged = dict(base)
    for key, value in override.items():
        if key in merged and isinstance(merged[key], dict) and isinstance(value, dict):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def _read_yaml_dict(path: Path) -> dict[str, Any]:
    """Read a YAML file and ensure its top-level value is a dictionary."""
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError(f"Expected YAML mapping at top level in {path}")
    return raw


def _strip_matching_defaults(
    candidate: dict[str, Any],
    defaults: dict[str, Any],
) -> dict[str, Any]:
    """Return nested dict holding only keys whose values differ from ``defaults``."""
    diff: dict[str, Any] = {}
    for key, value in candidate.items():
        if key not in defaults:
            diff[key] = value
            continue
        default_val = defaults[key]
        if isinstance(value, dict) and isinstance(default_val, dict):
            sub_diff = _strip_matching_defaults(value, default_val)
            if sub_diff:
                diff[key] = sub_diff
        elif value != default_val:
            diff[key] = value
    return diff


def _migrate_v1_user_config(
    user_path: Path,
    default_data: dict[str, Any],
) -> dict[str, Any]:
    """Backup legacy v1 ``user_config.yaml`` and rewrite sparse v2 overrides (D4)."""
    raw_v1 = _read_yaml_dict(user_path)
    if int(raw_v1.get("config_version") or 1) >= 2:
        return raw_v1

    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup = user_path.with_name(f"{user_path.name}.v1.{stamp}.bak")
    shutil.copy2(str(user_path), str(backup))

    llm_raw = raw_v1.get("llm")
    if isinstance(llm_raw, dict):
        act = llm_raw.get("active_profile")
        if act and act != "auto" and "profile_choice" not in llm_raw:
            llm_raw["profile_choice"] = act
        # Unpin effective runtime choice when user left auto_low_memory enabled with no explicit low_memory.
        if (
            raw_v1.get("auto_low_memory", True)
            and act == "normal"
            and not raw_v1.get("low_memory_mode", False)
            and llm_raw.get("profile_choice") == "normal"
        ):
            pass

    sparse = _strip_matching_defaults(raw_v1, default_data)
    sparse["config_version"] = 2
    user_path.write_text(
        yaml.safe_dump(sparse, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )
    _LOGGER.info("Migrated v1 user_config.yaml -> v2 (backup=%s).", backup.name)
    return sparse


def load_config(
    default_path: Path | None = None,
    user_path: Path | None = None,
) -> AppConfig:
    """Load and validate OCCI configuration from default and user YAML files."""
    app_dir = get_app_dir()
    resolved_default = (
        default_path
        if default_path is not None
        else app_dir / "config" / "default.yaml"
    )
    resolved_user = (
        user_path if user_path is not None else get_data_dir() / "user_config.yaml"
    )

    if not resolved_default.exists():
        raise FileNotFoundError(
            f"Default configuration file not found: {resolved_default}"
        )

    default_data = _read_yaml_dict(resolved_default)
    merged_data = default_data
    if resolved_user.exists():
        user_data = _migrate_v1_user_config(resolved_user, default_data)
        merged_data = _deep_merge(default_data, user_data)

    return AppConfig.model_validate(merged_data)


def _explicit_profile_choice(resolved_user: Path, config: AppConfig) -> str | None:
    """Return explicit profile ('normal'/'low_memory'/'alternative') if user pinned one."""
    if config.llm.profile_choice and config.llm.profile_choice != "auto":
        return config.llm.profile_choice
    if not resolved_user.exists():
        return None
    user_data = _read_yaml_dict(resolved_user)
    llm_section = user_data.get("llm")
    if isinstance(llm_section, dict):
        p_choice = llm_section.get("profile_choice")
        if isinstance(p_choice, str) and p_choice != "auto":
            return p_choice
        act = llm_section.get("active_profile")
        if isinstance(act, str) and act != "auto":
            return act
    if "low_memory_mode" in user_data:
        return "low_memory" if user_data["low_memory_mode"] else "normal"
    return None


def _with_resolved_normal(config: AppConfig, keep_choice: str = "auto") -> AppConfig:
    raw = config.model_dump(mode="json")
    if keep_choice != "auto":
        raw["llm"]["profile_choice"] = keep_choice
        raw["llm"]["active_profile"] = keep_choice
        raw["low_memory_mode"] = keep_choice == "low_memory"
    elif raw["llm"]["active_profile"] == "auto":
        raw["llm"]["profile_choice"] = "auto"
        raw["llm"]["active_profile"] = "normal"
    return AppConfig.model_validate(raw)


def apply_auto_low_memory(
    config: AppConfig,
    user_path: Path | None = None,
    total_ram_bytes: int | None = None,
    available_ram_bytes: int | None = None,
) -> tuple[AppConfig, bool, str | None]:
    """Select low_memory automatically on <6 GB RAM unless the user picked an explicit profile."""
    resolved_user = (
        user_path if user_path is not None else get_data_dir() / "user_config.yaml"
    )
    explicit_choice = _explicit_profile_choice(resolved_user, config)
    if explicit_choice is not None:
        resolved = _with_resolved_normal(config, keep_choice=explicit_choice)
        _LOGGER.info(
            "Explicit profile choice '%s' kept without auto-override.",
            explicit_choice,
        )
        return resolved, (explicit_choice == "low_memory"), None

    if not config.auto_low_memory:
        resolved = _with_resolved_normal(config)
        _LOGGER.info(
            "Auto low-memory detection is disabled; keeping profile '%s'.",
            resolved.llm.active_profile,
        )
        return resolved, False, None

    vm = psutil.virtual_memory()
    ram_bytes = int(total_ram_bytes) if total_ram_bytes is not None else int(vm.total)
    avail_raw = (
        available_ram_bytes
        if available_ram_bytes is not None
        else getattr(vm, "available", None)
    )
    avail_bytes = int(avail_raw) if avail_raw is not None else None
    ram_gb = ram_bytes / (1024**3)
    low_total = ram_bytes < SIX_GB_BYTES
    low_avail = avail_bytes is not None and avail_bytes < TWO_POINT_FIVE_GB_BYTES

    if low_total or low_avail:
        raw = config.model_dump(mode="json")
        raw["low_memory_mode"] = True
        raw["llm"]["profile_choice"] = "auto"
        updated = AppConfig.model_validate(raw)
        if ram_bytes <= FOUR_POINT_FIVE_GB_BYTES:
            reason_msg = "Low-memory mode (4 GB PC detected)"
        elif low_total:
            reason_msg = f"Profile: low_memory ({ram_gb:.1f} GB RAM < 6 GB)"
        else:
            avail_gb = (avail_bytes or 0) / (1024**3)
            reason_msg = (
                f"Profile: low_memory ({avail_gb:.1f} GB available RAM < 2.5 GB)"
            )
        _LOGGER.info("Auto-selected low_memory_mode (%.2f GB): %s", ram_gb, reason_msg)
        return updated, True, reason_msg

    resolved = _with_resolved_normal(config)
    _LOGGER.info(
        "Detected %.2f GB RAM; using profile '%s'.", ram_gb, resolved.llm.active_profile
    )
    return resolved, False, None


def save_user_config(
    config: AppConfig,
    user_path: Path | None = None,
    default_path: Path | None = None,
) -> Path:
    """Persist only user overrides differing from ``default.yaml`` (config_version=2)."""
    target = user_path if user_path is not None else get_data_dir() / "user_config.yaml"
    target.parent.mkdir(parents=True, exist_ok=True)
    app_dir = get_app_dir()
    resolved_default = (
        default_path
        if default_path is not None
        else app_dir / "config" / "default.yaml"
    )
    payload = config.model_dump(mode="json")
    if resolved_default.is_file():
        default_data = _read_yaml_dict(resolved_default)
        sparse = _strip_matching_defaults(payload, default_data)
    else:
        sparse = payload
    sparse["config_version"] = 2
    if payload.get("llm", {}).get("profile_choice") == "auto":
        sparse.get("llm", {}).pop("active_profile", None)
        if "llm" in sparse and not sparse["llm"]:
            sparse.pop("llm", None)
        if config.low_memory_mode:
            sparse.pop("low_memory_mode", None)
    target.write_text(
        yaml.safe_dump(sparse, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )
    return target
