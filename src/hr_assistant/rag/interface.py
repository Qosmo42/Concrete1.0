"""Controlled handbook retrieval interface for CrewAI tools (implemented in Phase 5)."""

from __future__ import annotations

from typing import Any, Protocol, runtime_checkable

from hr_assistant.security.identity import Identity


class HandbookRetrieverUnavailableError(RuntimeError):
    """Raised when the Phase 5 handbook vector store is not yet connected or indexed."""


@runtime_checkable
class HandbookRetrieverProtocol(Protocol):
    """Protocol implemented by the Phase 5 ChromaDB handbook retriever."""

    def search(self, query: str, identity: Identity, top_k: int = 5) -> list[dict[str, Any]]:
        """Search handbook chunks filtered by the caller's authorized access tiers."""

    def lookup_policy(self, policy_id: str, identity: Identity) -> list[dict[str, Any]]:
        """Retrieve exact handbook chunks for one policy ID if authorized for caller."""


class UnavailableHandbookRetriever:
    """Placeholder Phase 4 retriever until Phase 5 ChromaDB ingestion is connected."""

    def search(self, query: str, identity: Identity, top_k: int = 5) -> list[dict[str, Any]]:
        raise HandbookRetrieverUnavailableError(
            "Handbook vector search is not yet available (Phase 5 RAG pending)."
        )

    def lookup_policy(self, policy_id: str, identity: Identity) -> list[dict[str, Any]]:
        raise HandbookRetrieverUnavailableError(
            "Handbook policy lookup is not yet available (Phase 5 RAG pending)."
        )
