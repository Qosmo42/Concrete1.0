"""Embedding provider abstraction and OpenAI text-embedding-3-small client."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from hr_assistant.config import Settings, settings as default_settings


@runtime_checkable
class EmbeddingProvider(Protocol):
    """Protocol for document and query embedding generation."""

    @property
    def model_name(self) -> str:
        """Identifier of the configured embedding model."""

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of document texts."""

    def embed_query(self, text: str) -> list[float]:
        """Embed a single query string."""


class EmbeddingConfigurationError(RuntimeError):
    """Raised when embedding credentials or configuration are unavailable."""


class OpenAIEmbeddingProvider:
    """OpenAI embedding provider reading API key strictly from environment settings."""

    def __init__(self, cfg: Settings | None = None) -> None:
        self._cfg = cfg or default_settings
        if not self._cfg.openai_api_key.strip():
            raise EmbeddingConfigurationError(
                "OPENAI_API_KEY is required for handbook embedding generation and semantic search."
            )
        self._model = self._cfg.openai_embedding_model
        from openai import OpenAI

        self._client = OpenAI(api_key=self._cfg.openai_api_key)

    @property
    def model_name(self) -> str:
        return self._model

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        response = self._client.embeddings.create(model=self._model, input=texts)
        return [list(item.embedding) for item in response.data]

    def embed_query(self, text: str) -> list[float]:
        cleaned = text.strip()
        if not cleaned:
            raise ValueError("Query text must not be empty")
        response = self._client.embeddings.create(model=self._model, input=[cleaned])
        return list(response.data[0].embedding)
