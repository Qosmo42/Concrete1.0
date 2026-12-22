from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # HTTP server
    host: str = "0.0.0.0"
    port: int = 8090
    cors_origins: str = "*"
    max_audio_mb: int = Field(default=25, ge=1, le=200)

    # Whisper / CTranslate2 runtime
    whisper_device: str = "auto"  # auto | cuda | cpu
    whisper_compute_type: str = "auto"  # auto | float16 | int8_float16 | int8 | float32
    whisper_model: str = "auto"  # auto or any faster-whisper / CT2 HF repo ID
    whisper_language: str = "auto"  # auto (None) or ISO code e.g. fr, en
    whisper_beam_size: int = Field(default=5, ge=1, le=10)
    whisper_vad_filter: bool = True
    whisper_cpu_threads: int = Field(default=0, ge=0)
    vram_headroom_mb: int = Field(default=1024, ge=0)
    load_model_on_startup: bool = True
    download_root: str = "/models"

    # Optional Stage 2: LLM spelling & domain vocabulary cleanup (Anthropic Messages API)
    cleanup_enabled: bool = False
    anthropic_api_key: str = ""
    anthropic_base_url: str = "https://api.anthropic.com"
    cleanup_model: str = "claude-haiku-4-5"
    cleanup_timeout_seconds: float = Field(default=8.0, gt=0.5, le=60.0)
    vocabulary_file: str = "app/vocabulary.json"

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or ["*"]

    @property
    def max_audio_bytes(self) -> int:
        return self.max_audio_mb * 1024 * 1024

    @property
    def default_language_code(self) -> str | None:
        val = self.whisper_language.strip().lower()
        return None if val in ("", "auto", "none") else val

    @property
    def cleanup_ready(self) -> bool:
        return self.cleanup_enabled and bool(self.anthropic_api_key.strip())

    def resolved_download_root(self) -> str:
        path = Path(self.download_root)
        # Outside Docker, "/models" is usually not writable; fall back to local ./models
        try:
            path.mkdir(parents=True, exist_ok=True)
            return str(path)
        except OSError:
            fallback = Path.cwd() / "models"
            fallback.mkdir(parents=True, exist_ok=True)
            return str(fallback)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
