"""LLM boundary (A4 Part B): provider-agnostic embedder (and, from M4, chat).

Nothing above this package imports a provider SDK. Concrete local/cloud
implementations land in M4; tests use :class:`FakeEmbedder`.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable


@runtime_checkable
class Embedder(Protocol):
    """Turns texts into dense vectors (and, when the model provides it,
    lexical/sparse representations — added in M3 for the hybrid leg)."""

    @property
    def model_id(self) -> str:
        """Identifier mixed into every chunk_id (A4 data model)."""
        ...

    @property
    def dim(self) -> int:
        """Dense vector dimensionality."""
        ...

    def embed(self, texts: list[str]) -> list[list[float]]:
        """Embed each text into a dense vector."""
        ...


from rag_engine.llm.fakes import FakeEmbedder  # noqa: E402  (re-export)

__all__ = ["Embedder", "FakeEmbedder"]
