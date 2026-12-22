"""Provider presets for OpenAI-compatible Chat Completions APIs."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ProviderConfig:
    """Endpoint and credential defaults for one OpenAI-compatible provider."""

    name: str
    base_url: str | None
    api_key_env: str | None
    default_model: str | None = None
    api_key_required: bool = True
    max_tokens_field: str = "max_tokens"


PROVIDERS: dict[str, ProviderConfig] = {
    "deepseek": ProviderConfig(
        "deepseek", "https://api.deepseek.com", "DEEPSEEK_API_KEY", "deepseek-flash"
    ),
    "openai": ProviderConfig("openai", "https://api.openai.com/v1", "OPENAI_API_KEY"),
    "openrouter": ProviderConfig("openrouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"),
    "groq": ProviderConfig("groq", "https://api.groq.com/openai/v1", "GROQ_API_KEY"),
    "together": ProviderConfig("together", "https://api.together.xyz/v1", "TOGETHER_API_KEY"),
    "fireworks": ProviderConfig(
        "fireworks", "https://api.fireworks.ai/inference/v1", "FIREWORKS_API_KEY"
    ),
    "ollama": ProviderConfig(
        "ollama", "http://localhost:11434/v1", None, api_key_required=False
    ),
    "custom": ProviderConfig(
        "custom", None, "OPENAI_API_KEY", api_key_required=False
    ),
}

DEFAULT_PROVIDER = "deepseek"


def chat_completions_url(base_url: str) -> str:
    """Append the Chat Completions path unless the caller supplied the full endpoint."""
    base = base_url.rstrip("/")
    return base if base.endswith("/chat/completions") else base + "/chat/completions"
