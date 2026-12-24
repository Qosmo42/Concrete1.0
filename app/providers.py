"""Factories for configurable LLM and embedding model providers."""

from langchain_core.embeddings import Embeddings
from langchain_core.language_models.chat_models import BaseChatModel

from app.config import Settings


class ConfigurationError(ValueError):
    """Raised when a configured LLM/embedding provider lacks credentials or dependencies."""


_PLACEHOLDER_PREFIXES = ("your_", "sk-your_", "<your")


def _require_secret(value: str | None, env_var: str, provider: str) -> str:
    """Validate that an API key is present and not an unedited template placeholder."""
    if not value or not value.strip():
        raise ConfigurationError(
            f"{env_var} is required when using the '{provider}' provider. "
            "Copy .env.example to .env and configure your API key."
        )
    normalized = value.strip().lower()
    if normalized.startswith(_PLACEHOLDER_PREFIXES) or normalized == "changeme":
        raise ConfigurationError(
            f"{env_var} still contains a placeholder value. "
            "Update .env with a real API key."
        )
    return value.strip()


def active_llm_model_name(settings: Settings) -> str:
    """Return the configured chat model identifier for the active LLM provider."""
    mapping = {
        "openai": settings.openai_chat_model,
        "gemini": settings.gemini_chat_model,
        "ollama": settings.ollama_chat_model,
    }
    return mapping[settings.llm_provider]


def active_embedding_model_name(settings: Settings) -> str:
    """Return the configured embedding model identifier for the active embedding provider."""
    mapping = {
        "openai": settings.openai_embedding_model,
        "gemini": settings.gemini_embedding_model,
        "ollama": settings.ollama_embedding_model,
        "huggingface": settings.huggingface_embedding_model,
    }
    return mapping[settings.embedding_provider]


def create_embeddings(settings: Settings) -> Embeddings:
    """Instantiate the LangChain embedding model configured in settings."""
    provider = settings.embedding_provider

    if provider == "openai":
        from langchain_openai import OpenAIEmbeddings

        api_key = _require_secret(settings.openai_api_key, "OPENAI_API_KEY", "openai")
        kwargs: dict = {
            "model": settings.openai_embedding_model,
            "api_key": api_key,
        }
        if settings.openai_base_url:
            kwargs["base_url"] = settings.openai_base_url
        return OpenAIEmbeddings(**kwargs)

    if provider == "gemini":
        try:
            from langchain_google_genai import GoogleGenerativeAIEmbeddings
        except ImportError as exc:
            raise ConfigurationError(
                "langchain-google-genai is not installed. Run: pip install langchain-google-genai"
            ) from exc

        api_key = _require_secret(settings.google_api_key, "GOOGLE_API_KEY", "gemini")
        return GoogleGenerativeAIEmbeddings(
            model=settings.gemini_embedding_model,
            google_api_key=api_key,
        )

    if provider == "ollama":
        try:
            from langchain_ollama import OllamaEmbeddings
        except ImportError as exc:
            raise ConfigurationError(
                "langchain-ollama is not installed. Run: pip install langchain-ollama"
            ) from exc

        return OllamaEmbeddings(
            model=settings.ollama_embedding_model,
            base_url=settings.ollama_base_url,
        )

    if provider == "huggingface":
        try:
            from langchain_huggingface import HuggingFaceEmbeddings
        except ImportError as exc:
            raise ConfigurationError(
                "HuggingFace embeddings require extra packages. "
                "Run: pip install langchain-huggingface sentence-transformers"
            ) from exc

        return HuggingFaceEmbeddings(model_name=settings.huggingface_embedding_model)

    raise ConfigurationError(f"Unsupported embedding provider: {provider}")


def create_chat_llm(settings: Settings) -> BaseChatModel:
    """Instantiate the LangChain chat LLM configured in settings."""
    provider = settings.llm_provider

    if provider == "openai":
        from langchain_openai import ChatOpenAI

        api_key = _require_secret(settings.openai_api_key, "OPENAI_API_KEY", "openai")
        kwargs: dict = {
            "model": settings.openai_chat_model,
            "temperature": settings.llm_temperature,
            "api_key": api_key,
        }
        if settings.openai_base_url:
            kwargs["base_url"] = settings.openai_base_url
        return ChatOpenAI(**kwargs)

    if provider == "gemini":
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI
        except ImportError as exc:
            raise ConfigurationError(
                "langchain-google-genai is not installed. Run: pip install langchain-google-genai"
            ) from exc

        api_key = _require_secret(settings.google_api_key, "GOOGLE_API_KEY", "gemini")
        return ChatGoogleGenerativeAI(
            model=settings.gemini_chat_model,
            temperature=settings.llm_temperature,
            google_api_key=api_key,
        )

    if provider == "ollama":
        try:
            from langchain_ollama import ChatOllama
        except ImportError as exc:
            raise ConfigurationError(
                "langchain-ollama is not installed. Run: pip install langchain-ollama"
            ) from exc

        return ChatOllama(
            model=settings.ollama_chat_model,
            temperature=settings.llm_temperature,
            base_url=settings.ollama_base_url,
        )

    raise ConfigurationError(f"Unsupported LLM provider: {provider}")
