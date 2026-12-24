"""Application settings and environment configuration for the CrewAI HR Assistant."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Validated runtime settings loaded from environment variables or a local .env file."""

    openai_api_key: str = Field(default="", repr=False)
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"

    database_path: str = "data/database/deccan_hr.sqlite"
    handbook_pdf_path: str = "data/source/handbook.pdf"
    vectorstore_path: str = "data/vectorstore/chroma"

    app_env: Literal["development", "test", "production"] = "development"
    demo_auth_enabled: bool = True
    oidc_issuer: str = ""
    oidc_audience: str = ""
    oidc_jwks_url: str = ""

    crewai_tracing_enabled: bool = False
    crewai_disable_telemetry: bool = True
    local_tracing_enabled: bool = False
    local_trace_directory: str = "data/observability/traces"

    api_host: str = "0.0.0.0"
    api_port: int = Field(default=8000, ge=1, le=65535)
    streamlit_port: int = Field(default=8501, ge=1, le=65535)
    api_url: str = "http://127.0.0.1:8000"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("database_path", "handbook_pdf_path", "vectorstore_path", "openai_chat_model", "openai_embedding_model")
    @classmethod
    def _non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Configuration value must not be empty")
        return cleaned

    @model_validator(mode="after")
    def _validate_auth_mode(self) -> Settings:
        if self.app_env == "production" and self.demo_auth_enabled:
            raise ValueError("DEMO_AUTH_ENABLED must be false when APP_ENV is production")
        return self

    def resolve_path(self, configured_path: str) -> Path:
        """Resolve a configured path relative to the project root if not already absolute."""
        candidate = Path(configured_path)
        if candidate.is_absolute():
            return candidate
        return (PROJECT_ROOT / candidate).resolve()

    @property
    def resolved_database_path(self) -> Path:
        return self.resolve_path(self.database_path)

    @property
    def resolved_handbook_pdf_path(self) -> Path:
        return self.resolve_path(self.handbook_pdf_path)

    @property
    def resolved_vectorstore_path(self) -> Path:
        return self.resolve_path(self.vectorstore_path)

    @property
    def resolved_local_trace_directory(self) -> Path:
        return self.resolve_path(self.local_trace_directory)

    def redacted_summary(self) -> dict[str, Any]:
        """Return a safe summary of non-secret configuration suitable for logs or diagnostics."""
        return {
            "app_env": self.app_env,
            "demo_auth_enabled": self.demo_auth_enabled,
            "oidc_configured": bool(self.oidc_issuer and self.oidc_audience and self.oidc_jwks_url),
            "openai_api_key_configured": bool(self.openai_api_key.strip()),
            "openai_chat_model": self.openai_chat_model,
            "openai_embedding_model": self.openai_embedding_model,
            "database_path": self.database_path,
            "handbook_pdf_path": self.handbook_pdf_path,
            "vectorstore_path": self.vectorstore_path,
            "crewai_tracing_enabled": self.crewai_tracing_enabled,
            "crewai_disable_telemetry": self.crewai_disable_telemetry,
            "local_tracing_enabled": self.local_tracing_enabled,
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()


settings = get_settings()
