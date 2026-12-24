"""Tier-filtered ChromaDB handbook retriever implementing HandbookRetrieverProtocol."""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any

import chromadb

from hr_assistant.database import connect
from hr_assistant.rag.embeddings import (
    EmbeddingConfigurationError,
    EmbeddingProvider,
    OpenAIEmbeddingProvider,
)
from hr_assistant.rag.interface import HandbookRetrieverUnavailableError
from hr_assistant.rag.store_lifecycle import IngestionError, active_collection_name
from hr_assistant.security import (
    Authorizer,
    Identity,
    validate_handbook_evidence,
)


_POLICY_ID_RE = re.compile(r"^DFS-[A-Z]+-[A-Z0-9]+(?:\.\d+)*$")


def _tier_where_filter(allowed_tiers: set[str]) -> dict[str, Any]:
    ordered = sorted(allowed_tiers)
    if len(ordered) == 1:
        return {"access_tier": ordered[0]}
    return {"access_tier": {"$in": ordered}}


class ChromaHandbookRetriever:
    """HandbookRetrieverProtocol backed by local persistent ChromaDB and SQLite ACLs."""

    def __init__(
        self,
        *,
        embedding_provider: EmbeddingProvider | None = None,
        vectorstore_path: str | Path | None = None,
        db_path: str | Path | None = None,
        collection_name: str | None = None,
        relevance_threshold: float = 0.20,
    ) -> None:
        self._embedding_provider = embedding_provider
        self._vectorstore_path = vectorstore_path
        self._db_path = db_path
        self._collection_name = collection_name
        self._relevance_threshold = relevance_threshold

    def _get_provider(self) -> EmbeddingProvider:
        if self._embedding_provider is not None:
            return self._embedding_provider
        try:
            return OpenAIEmbeddingProvider()
        except EmbeddingConfigurationError as exc:
            raise HandbookRetrieverUnavailableError(str(exc)) from exc

    def _get_collection(self):
        from hr_assistant.rag.store_lifecycle import _resolve_store_root

        root = _resolve_store_root(self._vectorstore_path)
        if not root.exists():
            raise HandbookRetrieverUnavailableError(
                "Handbook vector store has not been initialized yet."
            )
        try:
            name = self._collection_name or active_collection_name(root)
        except IngestionError as exc:
            raise HandbookRetrieverUnavailableError(str(exc)) from exc
        if not name:
            raise HandbookRetrieverUnavailableError(
                "No active handbook collection is promoted yet. Run handbook ingestion first."
            )
        try:
            client = chromadb.PersistentClient(path=str(root))
            return client.get_collection(name)
        except Exception as exc:
            raise HandbookRetrieverUnavailableError(
                f"Active handbook collection '{name}' could not be opened."
            ) from exc

    def _allowed_tiers(self, identity: Identity) -> set[str]:
        db = connect(readonly=True, db_path=self._db_path)
        try:
            return Authorizer(db).handbook_tiers(identity)
        finally:
            db.close()

    def _validate_results(self, identity: Identity, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not items:
            return []
        db = connect(readonly=True, db_path=self._db_path)
        try:
            sources = [
                {
                    "kind": "handbook",
                    **item["metadata"],
                    "excerpt": item["text"][:240],
                }
                for item in items
            ]
            validate_handbook_evidence(db, identity, items, sources)
            return items
        finally:
            db.close()

    def search(
        self,
        query: str,
        identity: Identity,
        top_k: int = 5,
        *,
        chapter_number: str | None = None,
    ) -> list[dict[str, Any]]:
        cleaned = query.strip()
        if not cleaned:
            return []

        allowed_tiers = self._allowed_tiers(identity)
        if not allowed_tiers:
            return []

        collection = self._get_collection()
        provider = self._get_provider()
        query_embedding = provider.embed_query(cleaned)

        where_filter: dict[str, Any] = _tier_where_filter(allowed_tiers)
        if chapter_number is not None and chapter_number.strip():
            where_filter = {"$and": [where_filter, {"chapter_number": chapter_number.strip()}]}

        n_results = max(1, min(int(top_k), 10))
        # Enforce access-tier filtering directly inside the ChromaDB query.
        raw = collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        dists = (raw.get("distances") or [[]])[0]

        items: list[dict[str, Any]] = []
        for text, meta, distance in zip(docs, metas, dists):
            if not isinstance(text, str) or not isinstance(meta, dict):
                continue
            relevance = 1.0 - float(distance)
            if relevance < self._relevance_threshold:
                continue
            if meta.get("access_tier") not in allowed_tiers:
                continue
            items.append(
                {
                    "text": text,
                    "metadata": dict(meta),
                    "score": round(relevance, 4),
                }
            )

        return self._validate_results(identity, items)

    def search_by_chapter(
        self,
        chapter_number: str,
        query: str,
        identity: Identity,
        top_k: int = 5,
    ) -> list[dict[str, Any]]:
        """Retrieve chunks scoped to one chapter while enforcing caller access tiers."""
        return self.search(query, identity, top_k=top_k, chapter_number=chapter_number)

    def lookup_policy(self, policy_id: str, identity: Identity) -> list[dict[str, Any]]:
        cleaned = policy_id.strip().upper()
        if not _POLICY_ID_RE.fullmatch(cleaned):
            return []

        db = connect(readonly=True, db_path=self._db_path)
        try:
            allowed_tiers = Authorizer(db).handbook_tiers(identity)
            if not allowed_tiers:
                return []
            ordered = tuple(sorted(allowed_tiers))
            marks = ",".join("?" for _ in ordered)
            row = db.execute(
                f"SELECT 1 FROM handbook_sections WHERE policy_id=? AND access_tier IN ({marks})",
                (cleaned, *ordered),
            ).fetchone()
            if row is None:
                return []
        finally:
            db.close()

        collection = self._get_collection()
        where_filter = {"$and": [{"policy_id": cleaned}, _tier_where_filter(allowed_tiers)]}
        raw = collection.get(
            where=where_filter,
            include=["documents", "metadatas"],
        )

        docs = raw.get("documents") or []
        metas = raw.get("metadatas") or []
        items: list[dict[str, Any]] = []
        for text, meta in zip(docs, metas):
            if not isinstance(text, str) or not isinstance(meta, dict):
                continue
            if meta.get("access_tier") not in allowed_tiers:
                continue
            items.append({"text": text, "metadata": dict(meta)})

        items.sort(key=lambda entry: int(entry["metadata"].get("page_number", 0)))
        return self._validate_results(identity, items)
