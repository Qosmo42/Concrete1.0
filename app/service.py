"""Shared ingestion service for the FastAPI and Streamlit interfaces."""
from pathlib import Path
import time

from .ingest import EXTENSIONS, IngestError, parse_document, chunk_sections
from .providers import ProviderError
from .retrieval import hash_vector
from .store import content_hash


def ingest_document(store, gateway, remote, workspace, name, data):
    started = time.perf_counter()
    name = Path(name.replace("\\", "/")).name[:180]
    if Path(name).suffix.lower() not in EXTENSIONS:
        raise IngestError("Supported formats: PDF, DOCX, TXT, MD, CSV and XLSX.")
    dup = store.duplicate(workspace, content_hash(name, data))
    if dup:
        return {"document": dup, "duplicate": True, "embedding_fallback": False,
                "vector_index": "existing", "elapsed_ms": round((time.perf_counter()-started)*1000, 1)}
    sections = chunk_sections(parse_document(name, data))
    embed_id = gateway.embed_id
    fallback = False
    try:
        vectors = gateway.embed([s.text for s in sections])
    except ProviderError:
        vectors = [hash_vector(s.text) for s in sections]
        embed_id = "hash:v1"
        fallback = True
    doc, rows, duplicate = store.save(workspace, name, data, sections, vectors, embed_id, started)
    indexed = remote.upsert(workspace, doc["id"], rows, embed_id) if rows else False
    return {"document": doc, "duplicate": duplicate, "embedding_fallback": fallback,
            "vector_index": "qdrant" if indexed else "sqlite", "elapsed_ms": round((time.perf_counter()-started)*1000, 1)}
