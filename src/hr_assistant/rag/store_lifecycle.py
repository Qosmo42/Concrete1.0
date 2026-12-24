"""Safe, staged ChromaDB ingestion lifecycle with atomic manifest promotion and rollback."""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import uuid

import chromadb

from hr_assistant.config import settings as default_settings
from hr_assistant.database import HRRepository, connect
from hr_assistant.rag.embeddings import EmbeddingProvider, OpenAIEmbeddingProvider
from hr_assistant.rag.parser import (
    HandbookChunk,
    HandbookParseError,
    ParsedHandbookResult,
    parse_handbook,
    validate_chunk_metadata,
)


MANIFEST_NAME = "active_collection.json"
DEFAULT_COLLECTION = "deccan_handbook_crewai_v7"
_COLLECTION_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,62}$")


class IngestionError(RuntimeError):
    """Raised when staged handbook ingestion or validation fails."""


@dataclass(frozen=True)
class IngestionReport:
    """Structured report describing one handbook ingestion run."""

    pages_processed: int
    pages_with_text: int
    empty_pages: tuple[int, ...]
    total_chunks: int
    chunks_by_tier: dict[str, int]
    policy_ids_detected_count: int
    invalid_metadata_count: int
    embedding_model: str
    embedding_status: str
    staged_collection: str
    active_collection: str
    backup_collection: str | None
    activation_status: str

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


def _resolve_store_root(vectorstore_path: str | Path | None = None) -> Path:
    if vectorstore_path is not None:
        return Path(vectorstore_path).resolve()
    return default_settings.resolved_vectorstore_path


def _validate_collection_name(name: str) -> str:
    if not isinstance(name, str) or not _COLLECTION_NAME_RE.fullmatch(name):
        raise ValueError(f"Invalid Chroma collection name: {name!r}")
    return name


def read_manifest(vectorstore_path: str | Path | None = None) -> dict[str, str | None]:
    """Read the active collection manifest if present."""
    root = _resolve_store_root(vectorstore_path)
    manifest_path = root / MANIFEST_NAME
    if not manifest_path.exists():
        return {"active_collection": None, "rollback_collection": None, "updated_at": None}
    try:
        payload = json.loads(manifest_path.read_text(encoding="utf-8"))
        active = _validate_collection_name(payload["active_collection"])
        rollback = payload.get("rollback_collection")
        if rollback is not None:
            rollback = _validate_collection_name(rollback)
        return {
            "active_collection": active,
            "rollback_collection": rollback,
            "updated_at": payload.get("updated_at"),
        }
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        raise IngestionError("Vector store active_collection.json manifest is invalid") from exc


def active_collection_name(vectorstore_path: str | Path | None = None) -> str | None:
    return read_manifest(vectorstore_path)["active_collection"]


@contextmanager
def _lifecycle_lock(root: Path):
    root.mkdir(parents=True, exist_ok=True)
    lock_file = (root / ".collection_lifecycle.lock").open("a+b")
    try:
        if os.name == "nt":
            import msvcrt

            lock_file.seek(0, os.SEEK_END)
            if lock_file.tell() == 0:
                lock_file.write(b"0")
                lock_file.flush()
            lock_file.seek(0)
            msvcrt.locking(lock_file.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        if os.name == "nt":
            import msvcrt

            lock_file.seek(0)
            msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
        lock_file.close()


def _atomic_write_manifest(root: Path, active: str, rollback: str | None) -> None:
    active = _validate_collection_name(active)
    rollback = _validate_collection_name(rollback) if rollback is not None else None
    payload = {
        "active_collection": active,
        "rollback_collection": rollback,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    temp = root / f".{MANIFEST_NAME}.{uuid.uuid4().hex}.tmp"
    try:
        with temp.open("w", encoding="utf-8", newline="\n") as handle:
            json.dump(payload, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, root / MANIFEST_NAME)
    finally:
        temp.unlink(missing_ok=True)


def _copy_collection(client: chromadb.ClientAPI, source_name: str, backup_name: str) -> int:
    source = client.get_collection(source_name)
    total = source.count()
    backup = client.create_collection(name=backup_name, metadata=source.metadata or {"hnsw:space": "cosine"})
    batch_size = 100
    for offset in range(0, total, batch_size):
        batch = source.get(
            limit=batch_size,
            offset=offset,
            include=["documents", "metadatas", "embeddings"],
        )
        if not batch["ids"]:
            continue
        backup.add(
            ids=batch["ids"],
            documents=batch["documents"],
            metadatas=batch["metadatas"],
            embeddings=batch["embeddings"],
        )
    if backup.count() != total:
        raise IngestionError("Chroma backup verification count mismatch")
    return total


def validate_staged_collection(
    collection_name: str,
    parsed: ParsedHandbookResult,
    *,
    vectorstore_path: str | Path | None = None,
    db_path: str | Path | None = None,
) -> dict[str, object]:
    """Verify chunk count, stable IDs, documents, and SQLite metadata consistency."""
    root = _resolve_store_root(vectorstore_path)
    client = chromadb.PersistentClient(path=str(root))
    collection = client.get_collection(collection_name)

    expected_by_id: dict[str, HandbookChunk] = {c.chunk_id: c for c in parsed.chunks}
    if collection.count() != len(expected_by_id):
        raise IngestionError(
            f"Staged collection chunk count {collection.count()} != expected {len(expected_by_id)}"
        )

    stored = collection.get(include=["documents", "metadatas"])
    stored_by_id = {
        cid: (doc, meta)
        for cid, doc, meta in zip(stored["ids"], stored["documents"], stored["metadatas"])
    }
    if set(stored_by_id.keys()) != set(expected_by_id.keys()):
        raise IngestionError("Staged collection IDs do not match parsed chunks")

    db = connect(readonly=True, db_path=db_path)
    try:
        chapters = {
            str(r[0]): (str(r[1]), str(r[2]))
            for r in db.execute("SELECT chapter_no, title, access_tier FROM handbook_chapters")
        }
        sections = {
            str(r[0]): (str(r[1]), str(r[2]), str(r[3]))
            for r in db.execute("SELECT policy_id, chapter_no, title, access_tier FROM handbook_sections")
        }
    finally:
        db.close()

    for cid, expected in expected_by_id.items():
        doc_text, meta = stored_by_id[cid]
        if doc_text != expected.text or dict(meta) != dict(expected.metadata):
            raise IngestionError(f"Staged payload or metadata mismatch for chunk {cid}")
        validate_chunk_metadata(dict(meta), chapters, sections)

    return {
        "chunk_count": len(stored_by_id),
        "policy_count": len(parsed.policy_ids_detected),
        "tiers": sorted(parsed.chunks_by_tier.keys()),
    }


def _validate_staged_retrieval(
    collection_name: str,
    embedding_provider: EmbeddingProvider,
    *,
    vectorstore_path: str | Path | None = None,
    db_path: str | Path | None = None,
) -> None:
    """Verify tier-filtered retrieval on the staging collection before promotion."""
    from hr_assistant.rag.retriever import ChromaHandbookRetriever

    db = connect(readonly=True, db_path=db_path)
    try:
        employee = HRRepository(db).identity_by_username("kavya.gill")
        if employee is None:
            raise IngestionError("Demo EMPLOYEE identity kavya.gill missing for retrieval validation")
    finally:
        db.close()

    retriever = ChromaHandbookRetriever(
        embedding_provider=embedding_provider,
        vectorstore_path=vectorstore_path,
        db_path=db_path,
        collection_name=collection_name,
    )
    results = retriever.search("What is the annual leave policy?", employee, top_k=5)
    if not results:
        raise IngestionError("Staging retrieval validation returned no authorized results")
    if any(item["metadata"].get("access_tier") != "ALL" for item in results):
        raise IngestionError("Staging retrieval validation leaked non-ALL tier chunk to EMPLOYEE")

    denied_hr = retriever.lookup_policy("DFS-HRF-28.2", employee)
    if denied_hr:
        raise IngestionError("Staging retrieval validation leaked HR-tier policy to EMPLOYEE")


def ingest_handbook(
    *,
    pdf_path: str | Path | None = None,
    vectorstore_path: str | Path | None = None,
    db_path: str | Path | None = None,
    embedding_provider: EmbeddingProvider | None = None,
    staging_collection_name: str | None = None,
    promote: bool = True,
) -> IngestionReport:
    """Execute the full staged ingestion lifecycle with rollback-safe promotion."""
    root = _resolve_store_root(vectorstore_path)
    root.mkdir(parents=True, exist_ok=True)
    provider = embedding_provider or OpenAIEmbeddingProvider()

    try:
        parsed = parse_handbook(pdf_path=pdf_path, db_path=db_path)
    except HandbookParseError as exc:
        raise IngestionError(str(exc)) from exc

    stage_name = _validate_collection_name(
        staging_collection_name or f"deccan_handbook_stage_{uuid.uuid4().hex[:12]}"
    )

    client = chromadb.PersistentClient(path=str(root))
    previous_manifest = read_manifest(root)
    previous_active = previous_manifest["active_collection"]
    if previous_active == stage_name:
        raise IngestionError("Staging collection name must not equal the currently active collection")

    created_stage = False
    try:
        collection = client.get_or_create_collection(
            name=stage_name,
            metadata={
                "hnsw:space": "cosine",
                "embedding_model": provider.model_name,
                "document_id": str(parsed.chunks[0].metadata["document_id"]),
                "document_version": str(parsed.chunks[0].metadata["document_version"]),
            },
        )
        created_stage = True

        batch_size = 64
        for start in range(0, len(parsed.chunks), batch_size):
            batch = parsed.chunks[start : start + batch_size]
            texts = [c.text for c in batch]
            embeddings = provider.embed_documents(texts)
            if len(embeddings) != len(batch):
                raise IngestionError("Embedding count does not match batch size")
            collection.upsert(
                ids=[c.chunk_id for c in batch],
                documents=texts,
                metadatas=[dict(c.metadata) for c in batch],
                embeddings=embeddings,
            )

        validate_staged_collection(
            stage_name,
            parsed,
            vectorstore_path=root,
            db_path=db_path,
        )
        _validate_staged_retrieval(
            stage_name,
            provider,
            vectorstore_path=root,
            db_path=db_path,
        )

        backup_name: str | None = None
        active_name = previous_active or stage_name
        activation_status = "staged_only"

        if promote:
            with _lifecycle_lock(root):
                current = read_manifest(root)["active_collection"]
                if current is not None:
                    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                    backup_name = f"deccan_handbook_backup_{stamp}_{uuid.uuid4().hex[:6]}"
                    _copy_collection(client, current, backup_name)
                _atomic_write_manifest(root, stage_name, backup_name)
                try:
                    if active_collection_name(root) != stage_name:
                        raise IngestionError("Active collection pointer verification failed after promotion")
                    validate_staged_collection(stage_name, parsed, vectorstore_path=root, db_path=db_path)
                except Exception as post_exc:
                    if backup_name:
                        _atomic_write_manifest(root, backup_name, stage_name)
                    raise IngestionError("Post-promotion validation failed; active collection restored") from post_exc
            active_name = stage_name
            activation_status = "promoted"

        return IngestionReport(
            pages_processed=parsed.pages_processed,
            pages_with_text=parsed.pages_with_text,
            empty_pages=parsed.empty_pages,
            total_chunks=len(parsed.chunks),
            chunks_by_tier=parsed.chunks_by_tier,
            policy_ids_detected_count=len(parsed.policy_ids_detected),
            invalid_metadata_count=parsed.invalid_metadata_count,
            embedding_model=provider.model_name,
            embedding_status="completed",
            staged_collection=stage_name,
            active_collection=active_name,
            backup_collection=backup_name,
            activation_status=activation_status,
        )
    except Exception as exc:
        if created_stage and not promote:
            pass
        elif created_stage and active_collection_name(root) != stage_name:
            try:
                client.delete_collection(stage_name)
            except Exception:
                pass
        if isinstance(exc, IngestionError):
            raise
        raise IngestionError(f"Handbook ingestion failed: {type(exc).__name__}: {exc}") from exc


def rollback_collection(
    *,
    vectorstore_path: str | Path | None = None,
    target_collection: str | None = None,
) -> str:
    """Switch the active collection manifest back to the retained backup collection."""
    root = _resolve_store_root(vectorstore_path)
    client = chromadb.PersistentClient(path=str(root))
    with _lifecycle_lock(root):
        manifest = read_manifest(root)
        current = manifest["active_collection"]
        target = _validate_collection_name(target_collection) if target_collection else manifest.get("rollback_collection")
        if not target:
            raise IngestionError("No rollback collection is available")
        client.get_collection(target)
        _atomic_write_manifest(root, target, current)
        return target


def get_ingestion_status(vectorstore_path: str | Path | None = None) -> dict[str, object]:
    """Return non-destructive status for the local ChromaDB vector store."""
    root = _resolve_store_root(vectorstore_path)
    pdf_exists = default_settings.resolved_handbook_pdf_path.is_file()
    if not root.exists():
        return {
            "vectorstore_exists": False,
            "pdf_exists": pdf_exists,
            "active_collection": None,
            "rollback_collection": None,
            "chunk_count": 0,
            "collections": [],
        }

    manifest = read_manifest(root)
    active = manifest["active_collection"]
    chunk_count = 0
    collection_names: list[str] = []
    client = chromadb.PersistentClient(path=str(root))
    collection_names = sorted(col.name for col in client.list_collections())
    if active and active in collection_names:
        chunk_count = client.get_collection(active).count()
    return {
        "vectorstore_exists": True,
        "pdf_exists": pdf_exists,
        "active_collection": active,
        "rollback_collection": manifest["rollback_collection"],
        "updated_at": manifest["updated_at"],
        "chunk_count": chunk_count,
        "collections": collection_names,
    }
