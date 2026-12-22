"""Deterministic fake embedder for tests."""

from __future__ import annotations

import hashlib


class FakeEmbedder:
    """Hash-derived deterministic vectors — stable, dependency-free, fast.

    Not semantically meaningful; used to exercise the pipeline shape. The
    real bge-m3 / OpenAI-compatible embedder lands in M4 behind the same
    :class:`~rag_engine.llm.Embedder` protocol.
    """

    def __init__(self, model_id: str = "fake-embed", dim: int = 8) -> None:
        self._model_id = model_id
        self._dim = dim

    @property
    def model_id(self) -> str:
        return self._model_id

    @property
    def dim(self) -> int:
        return self._dim

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._vector(t) for t in texts]

    def _vector(self, text: str) -> list[float]:
        digest = hashlib.sha256(text.encode()).digest()
        # Take ``dim`` bytes and map each into [-1, 1].
        return [(byte / 255.0) * 2.0 - 1.0 for byte in digest[: self._dim]]
