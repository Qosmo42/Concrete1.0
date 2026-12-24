"""RAG package exports for handbook parsing, staged ChromaDB lifecycle, and retrieval."""

from hr_assistant.rag.embeddings import (
    EmbeddingConfigurationError,
    EmbeddingProvider,
    OpenAIEmbeddingProvider,
)
from hr_assistant.rag.interface import (
    HandbookRetrieverProtocol,
    HandbookRetrieverUnavailableError,
    UnavailableHandbookRetriever,
)
from hr_assistant.rag.parser import (
    REQUIRED_CHUNK_METADATA,
    HandbookChunk,
    HandbookParseError,
    ParsedHandbookResult,
    parse_handbook,
    validate_chunk_metadata,
)
from hr_assistant.rag.retriever import ChromaHandbookRetriever
from hr_assistant.rag.store_lifecycle import (
    DEFAULT_COLLECTION,
    IngestionError,
    IngestionReport,
    active_collection_name,
    get_ingestion_status,
    ingest_handbook,
    read_manifest,
    rollback_collection,
    validate_staged_collection,
)

__all__ = [
    "ChromaHandbookRetriever",
    "DEFAULT_COLLECTION",
    "EmbeddingConfigurationError",
    "EmbeddingProvider",
    "HandbookChunk",
    "HandbookParseError",
    "HandbookRetrieverProtocol",
    "HandbookRetrieverUnavailableError",
    "IngestionError",
    "IngestionReport",
    "OpenAIEmbeddingProvider",
    "ParsedHandbookResult",
    "REQUIRED_CHUNK_METADATA",
    "UnavailableHandbookRetriever",
    "active_collection_name",
    "get_ingestion_status",
    "ingest_handbook",
    "parse_handbook",
    "read_manifest",
    "rollback_collection",
    "validate_chunk_metadata",
    "validate_staged_collection",
]
