from functools import lru_cache
import logging

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    magnitude_base_url: str = ""
    magnitude_endpoint: str = "/query"
    magnitude_api_token: str = ""
    magnitude_timeout_seconds: float = 20
    frontend_origin: str = "http://localhost:5173"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("gemini_model")
    @classmethod
    def replace_deprecated_gemini_model(cls, model: str) -> str:
        if model == "gemini-2.5-flash":
            replacement = "gemini-3.5-flash-lite"
            logger.warning(
                "GEMINI_MODEL=%s is deprecated; using %s for this process.",
                model,
                replacement,
            )
            return replacement
        return model

    @property
    def magnitude_configured(self) -> bool:
        return bool(self.magnitude_base_url.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
