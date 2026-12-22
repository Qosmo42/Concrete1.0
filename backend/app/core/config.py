from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.release import APP_VERSION, BUILD_NUMBER


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables and an optional local .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "个人知识库 AI 处理服务"
    app_version: str = Field(
        default=APP_VERSION,
        pattern=r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$",
    )
    environment: Literal["development", "test", "staging", "production"] = "development"
    runtime_mode: Literal["usb_license", "dev_local"] = "dev_local"
    api_bind_host: Literal["127.0.0.1"] = "127.0.0.1"
    api_v1_prefix: str = "/api/v1"
    build_sha: str = Field(
        default="dev",
        min_length=1,
        max_length=128,
        pattern=r"^[A-Za-z0-9._-]+$",
    )

    database_url: str = (
        "postgresql+psycopg://knowledge_vault:change_me@127.0.0.1:5432/knowledge_vault"
    )
    database_echo: bool = False
    database_pool_size: int = Field(default=10, ge=1, le=100)
    database_max_overflow: int = Field(default=20, ge=0, le=200)
    database_health_timeout_seconds: float = Field(default=2.0, gt=0, le=30)
    auto_create_schema: bool = False

    audio_storage_root: Path = Path(__file__).resolve().parents[2] / "data" / "audio"
    audio_temp_root: Path | None = None
    runtime_logs_root: Path | None = None
    voice_qa_state_root: Path | None = None
    audio_max_upload_bytes: int = Field(
        default=500 * 1024 * 1024,
        ge=1,
        le=500 * 1024 * 1024,
    )

    vector_dimensions: int = Field(default=1536, ge=8, le=65535)
    qa_min_similarity: float = Field(default=0.55, ge=0.0, le=1.0)
    qa_lexical_min_similarity: float = Field(default=0.15, ge=0.0, le=1.0)
    local_lexical_retrieval_enabled: bool = False
    local_lexical_candidate_limit: int = Field(default=500, ge=20, le=5_000)

    worker_id: str = Field(default="worker-local", min_length=1, max_length=128)
    worker_poll_interval_seconds: float = Field(default=2.0, ge=0.1, le=60)
    worker_lease_seconds: int = Field(default=300, ge=30, le=3600)

    usb_product_code: str = Field(
        default="knowledge-vault",
        min_length=1,
        max_length=128,
        pattern=r"^[A-Za-z0-9._-]+$",
    )
    vault_storage_mode: Literal["usb", "local"] = "usb"
    vault_storage_root: Path | None = None
    vault_device_id: UUID | None = None
    usb_supported_format_version: int = Field(default=1, ge=1, le=100)
    usb_license_public_key_path: Path | None = None
    app_manifest_public_key_path: Path | None = None
    usb_recheck_interval_seconds: float = Field(default=5.0, ge=1.0, le=300.0)
    boot_credential_ttl_seconds: int = Field(default=60, ge=10, le=300)
    boot_session_ttl_seconds: int = Field(default=43_200, ge=300, le=86_400)
    digital_avatar_grant_ttl_seconds: int = Field(default=60, ge=10, le=60)
    digital_avatar_token_ttl_seconds: int = Field(default=900, ge=60, le=3_600)
    digital_avatar_token_refresh_grace_seconds: int = Field(
        default=300,
        ge=60,
        le=1_800,
    )
    boot_session_api_url: str = "http://127.0.0.1:8000"
    secret_provider: Literal["environment", "windows", "test"] = "environment"
    windows_secret_store_path: Path | None = None
    dev_vault_id: UUID | None = None
    dev_project_id: UUID | None = None
    dev_classification_ceiling: Literal["L0", "L1", "L2", "L3"] = "L3"
    dev_auth_require_session: bool = True
    dev_auth_session_ttl_seconds: int = Field(default=28_800, ge=300, le=86_400)
    dev_auth_max_failed_attempts: int = Field(default=5, ge=2, le=20)
    dev_auth_lock_seconds: int = Field(default=900, ge=30, le=86_400)

    asr_provider: str = Field(default="disabled", min_length=1, max_length=64)
    asr_model: str = Field(default="fun-asr", min_length=1, max_length=128)
    asr_api_key: SecretStr | None = None
    asr_api_secret: SecretStr | None = None
    asr_endpoint: str | None = None
    asr_region: str | None = None
    asr_timeout_seconds: float = Field(default=60.0, gt=0, le=600)
    asr_poll_interval_seconds: float = Field(default=2.0, ge=0.1, le=60)
    asr_max_poll_seconds: float = Field(default=600.0, ge=1, le=86_400)
    asr_submit_mode: Literal["file", "url", "dashscope_temp"] = "file"
    asr_synchronous: bool = False
    asr_submission_idempotency_supported: bool = False
    asr_upload_endpoint: str | None = None
    asr_status_endpoint_template: str | None = None
    asr_result_endpoint_template: str | None = None
    asr_audio_url_field: str = Field(default="audio_url", min_length=1, max_length=64)
    asr_time_unit: Literal["milliseconds", "seconds"] = "milliseconds"
    asr_public_base_url: str | None = None
    asr_url_signing_secret: SecretStr | None = None
    asr_signed_url_ttl_seconds: int = Field(default=900, ge=30, le=86_400)

    model_provider: Literal[
        "disabled", "openai_compatible", "dashscope", "xiaomi_mimo"
    ] = "disabled"
    model_base_url: str | None = None
    model_api_key: SecretStr | None = None
    mimo_api_key: SecretStr | None = None
    chat_model: str | None = None
    embedding_provider: Literal[
        "model", "disabled", "openai_compatible", "dashscope"
    ] = "model"
    embedding_base_url: str | None = None
    embedding_api_key: SecretStr | None = None
    embedding_model: str | None = None
    model_timeout_seconds: float = Field(default=60.0, gt=0, le=600)
    analysis_model: str | None = None
    analysis_prompt_version: str = Field(
        default="meeting-analysis-v6",
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9._-]+$",
    )
    analysis_max_input_chars: int = Field(default=200_000, ge=1_000, le=2_000_000)
    analysis_max_attempts: int = Field(default=3, ge=1, le=10)

    voice_qa_max_audio_bytes: int = Field(default=20 * 1024 * 1024, ge=44, le=20 * 1024 * 1024)
    voice_qa_max_duration_ms: int = Field(default=60_000, ge=1_000, le=60_000)
    voice_qa_min_rms: int = Field(default=24, ge=1, le=32_767)
    voice_qa_asr_min_confidence: float = Field(default=0.55, ge=0.0, le=1.0)
    voice_qa_answer_retention_hours: int = Field(default=24, ge=1, le=168)
    privacy_cleanup_token_ttl_seconds: int = Field(default=300, ge=30, le=3600)
    backup_preview_token_ttl_seconds: int = Field(default=300, ge=30, le=3600)
    backup_storage_root: Path | None = None
    export_storage_root: Path | None = None
    postgresql_bin_dir: Path | None = None
    tts_provider: Literal[
        "disabled", "dashscope_cosyvoice", "xiaomi_mimo", "mimo_tts", "test"
    ] = "disabled"
    tts_endpoint: str | None = (
        "https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer"
    )
    tts_api_key: SecretStr | None = None
    tts_model: str = Field(default="cosyvoice-v3-flash", min_length=1, max_length=128)
    tts_voice: str = Field(default="longxiaochun_v3", min_length=1, max_length=128)
    tts_format: Literal["wav", "mp3"] = "wav"
    tts_sample_rate: int = Field(default=24_000)
    tts_speed: float = Field(default=1.0, ge=0.5, le=2.0)
    tts_timeout_seconds: float = Field(default=60.0, gt=0, le=600)

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_api_prefix(cls, value: str) -> str:
        value = value.rstrip("/")
        if not value.startswith("/"):
            raise ValueError("API_V1_PREFIX must start with '/'")
        return value

    @field_validator("tts_sample_rate")
    @classmethod
    def validate_tts_sample_rate(cls, value: int) -> int:
        if value not in {8000, 16000, 22050, 24000, 44100, 48000}:
            raise ValueError("unsupported TTS sample rate")
        return value

    @field_validator(
        "model_base_url",
        "model_api_key",
        "mimo_api_key",
        "chat_model",
        "embedding_base_url",
        "embedding_api_key",
        "embedding_model",
        "analysis_model",
        "asr_api_key",
        "asr_api_secret",
        "asr_endpoint",
        "asr_upload_endpoint",
        "asr_region",
        "asr_status_endpoint_template",
        "asr_result_endpoint_template",
        "asr_public_base_url",
        "asr_url_signing_secret",
        "usb_license_public_key_path",
        "app_manifest_public_key_path",
        "vault_storage_root",
        "windows_secret_store_path",
        "audio_temp_root",
        "runtime_logs_root",
        "voice_qa_state_root",
        "backup_storage_root",
        "export_storage_root",
        "postgresql_bin_dir",
        "tts_endpoint",
        "tts_api_key",
        mode="before",
    )
    @classmethod
    def empty_string_to_none(cls, value: object) -> object:
        return None if value == "" else value

    @model_validator(mode="after")
    def validate_database_vector_contract(self) -> Settings:
        if self.environment not in {"development", "test"} and (
            self.runtime_mode != "usb_license"
        ):
            raise ValueError(
                "staging and production require RUNTIME_MODE=usb_license"
            )
        if self.runtime_mode == "usb_license" and (
            self.usb_license_public_key_path is None
            or self.app_manifest_public_key_path is None
        ):
            raise ValueError(
                "USB_LICENSE_PUBLIC_KEY_PATH and APP_MANIFEST_PUBLIC_KEY_PATH "
                "are required in usb_license mode"
            )
        if self.runtime_mode == "usb_license" and self.vault_storage_mode != "usb":
            raise ValueError("usb_license mode requires VAULT_STORAGE_MODE=usb")
        if self.environment in {"staging", "production"} and self.secret_provider != "windows":
            raise ValueError("formal runtime requires SECRET_PROVIDER=windows")
        if self.environment in {"staging", "production"} and any(
            secret is not None
            for secret in (
                self.asr_api_key,
                self.asr_api_secret,
                self.asr_url_signing_secret,
                self.model_api_key,
                self.mimo_api_key,
                self.embedding_api_key,
                self.tts_api_key,
            )
        ):
            raise ValueError("plaintext environment secrets are forbidden in formal runtime")
        if self.environment in {"staging", "production"}:
            for name, path in (
                ("USB_LICENSE_PUBLIC_KEY_PATH", self.usb_license_public_key_path),
                ("APP_MANIFEST_PUBLIC_KEY_PATH", self.app_manifest_public_key_path),
            ):
                if path is None or not path.is_file():
                    raise ValueError(f"{name} must reference an existing release public key")
        if self.secret_provider == "test" and self.environment != "test":
            raise ValueError("SECRET_PROVIDER=test is restricted to test environment")
        if self.environment in {"staging", "production"} and (
            self.asr_provider.casefold().startswith("test")
            or self.tts_provider == "test"
        ):
            raise ValueError("formal runtime forbids test providers")
        if self.environment in {"staging", "production"} and (
            self.app_version != APP_VERSION or self.build_sha != BUILD_NUMBER
        ):
            raise ValueError(
                "formal runtime version and build must match signed release metadata"
            )
        if not self.is_sqlite and self.vector_dimensions != 1536:
            raise ValueError(
                "VECTOR_DIMENSIONS must remain 1536 until the PostgreSQL "
                "vector column is migrated"
            )
        if self.asr_provider != "disabled":
            if self.asr_endpoint is None:
                raise ValueError(
                    "ASR_ENDPOINT is required when ASR_PROVIDER is enabled"
                )
            if self.asr_submit_mode == "url" and (
                self.asr_public_base_url is None
            ):
                raise ValueError(
                    "ASR_PUBLIC_BASE_URL is required for URL submission mode"
                )
            if (
                self.asr_submit_mode == "dashscope_temp"
                and self.asr_upload_endpoint is None
            ):
                raise ValueError(
                    "ASR_UPLOAD_ENDPOINT is required for DashScope temporary "
                    "storage mode"
                )
            if self.worker_lease_seconds <= max(
                self.asr_timeout_seconds,
                self.asr_poll_interval_seconds,
            ):
                raise ValueError(
                    "WORKER_LEASE_SECONDS must be greater than both "
                    "ASR_TIMEOUT_SECONDS and ASR_POLL_INTERVAL_SECONDS"
                )
        if self.asr_provider in {"mimo_asr", "xiaomi_mimo"} and (
            self.asr_submit_mode != "file" or not self.asr_synchronous
        ):
            raise ValueError("MiMo ASR requires ASR_SUBMIT_MODE=file and ASR_SYNCHRONOUS=true")
        if self.model_provider != "disabled":
            if self.model_base_url is None:
                raise ValueError(
                    "MODEL_BASE_URL is required when MODEL_PROVIDER is enabled"
                )
            if (
                self.analysis_model is None
                and self.chat_model is None
                and self.embedding_model is None
            ):
                raise ValueError(
                    "ANALYSIS_MODEL, CHAT_MODEL, or EMBEDDING_MODEL is required "
                    "when MODEL_PROVIDER is enabled"
                )
            if self.worker_lease_seconds <= self.model_timeout_seconds:
                raise ValueError(
                    "WORKER_LEASE_SECONDS must be greater than MODEL_TIMEOUT_SECONDS"
                )
        if self.embedding_model is not None:
            if self.embedding_provider == "disabled":
                raise ValueError(
                    "EMBEDDING_PROVIDER cannot be disabled when EMBEDDING_MODEL is configured"
                )
            if self.embedding_provider == "model" and self.model_provider == "disabled":
                raise ValueError(
                    "MODEL_PROVIDER must be enabled when EMBEDDING_PROVIDER=model"
                )
            if self.embedding_provider not in {"model", "disabled"} and (
                self.embedding_base_url is None
            ):
                raise ValueError(
                    "EMBEDDING_BASE_URL is required for a separate embedding provider"
                )
        if self.tts_provider == "test" and self.environment != "test":
            raise ValueError("TTS_PROVIDER=test is restricted to test environment")
        if self.tts_provider in {"xiaomi_mimo", "mimo_tts"} and self.tts_format != "wav":
            raise ValueError("MiMo TTS requires TTS_FORMAT=wav")
        if (
            self.tts_provider != "disabled"
            and self.worker_lease_seconds <= self.tts_timeout_seconds
        ):
            raise ValueError("WORKER_LEASE_SECONDS must be greater than TTS_TIMEOUT_SECONDS")
        return self

    @property
    def effective_tts_api_key(self) -> SecretStr | None:
        if self.tts_provider == "xiaomi_mimo":
            return self.effective_mimo_api_key
        if self.tts_provider == "mimo_tts":
            return self.tts_api_key
        return self.tts_api_key or self.effective_model_api_key or self.asr_api_key

    @property
    def effective_model_api_key(self) -> SecretStr | None:
        if self.model_provider == "xiaomi_mimo":
            return self.effective_mimo_api_key
        if self.model_api_key is not None:
            return self.model_api_key
        if self.model_provider == "dashscope":
            return self.asr_api_key
        return None

    @property
    def effective_mimo_api_key(self) -> SecretStr | None:
        return self.mimo_api_key

    @property
    def effective_embedding_api_key(self) -> SecretStr | None:
        if self.embedding_provider == "model":
            return self.effective_model_api_key
        if self.embedding_api_key is not None:
            return self.embedding_api_key
        if self.embedding_provider == "dashscope":
            return self.asr_api_key
        return None

    @property
    def effective_embedding_base_url(self) -> str | None:
        if self.embedding_provider == "model":
            return self.model_base_url
        return self.embedding_base_url

    @property
    def effective_embedding_provider(self) -> str:
        if self.embedding_provider == "model":
            return self.model_provider
        return self.embedding_provider

    @property
    def uses_local_lexical_index(self) -> bool:
        return self.local_lexical_retrieval_enabled

    @property
    def effective_analysis_model(self) -> str | None:
        return self.analysis_model or self.chat_model

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite+")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    from app.secrets.providers import hydrate_runtime_secrets

    return hydrate_runtime_secrets(settings)
