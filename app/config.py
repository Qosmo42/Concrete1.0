"""Application configuration loaded from environment variables and .env files."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


LLMProvider = Literal["openai", "gemini", "ollama"]
EmbeddingProvider = Literal["openai", "gemini", "ollama", "huggingface"]


class Settings(BaseSettings):
    """Runtime settings for the Document Q&A RAG application."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Document Q&A AI Agent (RAG)"

    # Provider selection
    llm_provider: LLMProvider = "openai"
    embedding_provider: EmbeddingProvider = "openai"

    # OpenAI configuration (default)
    openai_api_key: str | None = None
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    openai_base_url: str | None = None

    # Google Gemini configuration (optional)
    google_api_key: str | None = None
    gemini_chat_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "models/text-embedding-004"

    # Ollama configuration (optional local models)
    ollama_base_url: str = "http://localhost:11434"
    ollama_chat_model: str = "llama3.2"
    ollama_embedding_model: str = "nomic-embed-text"

    # HuggingFace configuration (optional local embeddings)
    huggingface_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"

    # RAG pipeline parameters
    chunk_size: int = Field(default=1000, gt=0)
    chunk_overlap: int = Field(default=200, ge=0)
    top_k: int = Field(default=4, ge=1, le=20)
    llm_temperature: float = Field(default=0.1, ge=0.0, le=2.0)

    # Storage paths & limits
    upload_dir: Path = Path("data/uploads")
    chroma_persist_dir: Path = Path("data/chroma_db")
    chroma_collection_name: str = "document_qa"
    max_upload_size_mb: int = Field(default=25, ge=1, le=200)

    @model_validator(mode="after")
    def validate_chunk_settings(self) -> "Settings":
        """Ensure chunk overlap is strictly smaller than chunk size."""
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")
        return self

    def ensure_directories(self) -> None:
        """Create upload and ChromaDB storage directories if they do not exist."""
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.chroma_persist_dir.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
