from __future__ import annotations

import argparse
import asyncio
import json
import sys
from uuid import uuid4

import sqlalchemy as sa

from app.core.config import Settings
from app.core.security import install_sensitive_log_filters
from app.db.database import Database
from app.models.audit import AuditEvent
from app.models.enums import ProviderPolicy
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.schemas.knowledge import QARequest, SearchFilters
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.model_gateway import build_model_gateway
from app.services.qa import QAService
from app.workers.embedding import EmbeddingWorker
from scripts.run_real_embedding_e2e import _cleanup, _seed


async def _run(*, keep_data: bool) -> int:
    install_sensitive_log_filters()
    settings = Settings()
    if not settings.database_url.startswith("postgresql"):
        raise RuntimeError("The D7 smoke test requires PostgreSQL")
    if settings.model_provider not in {"dashscope", "xiaomi_mimo"}:
        raise RuntimeError("The D7 smoke test requires a supported chat provider")
    if settings.embedding_model is None:
        raise RuntimeError("EMBEDDING_MODEL is required")
    if settings.chat_model is None:
        raise RuntimeError("CHAT_MODEL is required for the real model answer")
    if settings.vector_dimensions != 1536:
        raise RuntimeError("The current pgvector schema requires VECTOR_DIMENSIONS=1536")

    database = Database(settings.database_url, echo=False)
    context = None
    try:
        context, candidate_id = await _seed(database)
        service = KnowledgeObjectService()
        async with database.session() as session:
            knowledge_object, replayed = await service.publish(
                session,
                context=context,
                candidate_id=candidate_id,
                idempotency_key=f"real-d7-publish-{uuid4()}",
                settings=settings,
            )
        if replayed:
            raise RuntimeError("Fresh D7 candidate unexpectedly replayed publication")

        gateway = build_model_gateway(settings)
        worker = EmbeddingWorker(
            database=database,
            gateway=gateway,
            settings=settings.model_copy(update={"worker_id": "real-d7-smoke"}),
        )
        if not await worker.run_once():
            raise RuntimeError("The D7 EMBED worker did not claim the smoke task")

        async with database.session() as session:
            stored = await session.get(KnowledgeObject, knowledge_object.id)
            index = await session.scalar(
                sa.select(KnowledgeChunkIndex).where(
                    KnowledgeChunkIndex.vault_id == context.vault_id,
                    KnowledgeChunkIndex.object_id == knowledge_object.id,
                    KnowledgeChunkIndex.is_active.is_(True),
                )
            )
            if stored is None or stored.index_status.value != "indexed":
                code = stored.index_error_code if stored is not None else "OBJECT_MISSING"
                raise RuntimeError(f"D7 embedding failed with safe code: {code}")
            if index is None or index.embedding is None:
                raise RuntimeError("The D7 real embedding index was not stored")

            result = await QAService(settings, gateway).answer(
                session,
                context=context,
                payload=QARequest(
                    question=(
                        "What does the formal knowledge embedding and source location "
                        "record validate?"
                    ),
                    project_id=context.project_id,
                    authorization_decision_id=uuid4(),
                    provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
                    top_k=5,
                    filters=SearchFilters(
                        object_types=[knowledge_object.object_type.value],
                        meeting_ids=[knowledge_object.meeting_id],
                    ),
                ),
            )
            if result.insufficient_evidence or result.mode != "model":
                raise RuntimeError("The D7 real model answer did not use retrieved knowledge")
            if not result.answer.strip() or not result.citations:
                raise RuntimeError("The D7 answer or citation is empty")
            citation = result.citations[0]
            if (
                citation.knowledge_object_id != knowledge_object.id
                or citation.meeting_id != knowledge_object.meeting_id
                or citation.candidate_id != candidate_id
                or citation.segment_id != citation.source_locator.segment_id
                or citation.similarity < settings.qa_min_similarity
            ):
                raise RuntimeError("The D7 citation is incomplete or unreliable")

            audit_metadata = list(
                (
                    await session.scalars(
                        sa.select(AuditEvent.event_metadata).where(
                            AuditEvent.vault_id == context.vault_id
                        )
                    )
                ).all()
            )
            serialized_audit = json.dumps(audit_metadata, ensure_ascii=False)
            if stored.title in serialized_audit or stored.content in serialized_audit:
                raise RuntimeError("D7 audit metadata contains forbidden knowledge plaintext")

            print(
                json.dumps(
                    {
                        "answer_mode": result.mode,
                        "audit_plaintext_free": True,
                        "citation_count": len(result.citations),
                        "citation_locator_complete": True,
                        "embedding_dimensions": index.embedding_dimensions,
                        "embedding_model": index.embedding_model,
                        "knowledge_object_id_matches": True,
                        "chat_model": settings.chat_model,
                        "retrieval_similarity": round(citation.similarity, 6),
                        "status": "passed",
                    },
                    ensure_ascii=False,
                    sort_keys=True,
                )
            )
        return 0
    finally:
        if context is not None and not keep_data:
            await _cleanup(database, context.vault_id)
        await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--keep-data",
        action="store_true",
        help="Keep the non-sensitive D7 smoke rows for manual inspection.",
    )
    arguments = parser.parse_args()
    if sys.platform == "win32":
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            result = runner.run(_run(keep_data=arguments.keep_data))
    else:
        result = asyncio.run(_run(keep_data=arguments.keep_data))
    raise SystemExit(result)


if __name__ == "__main__":
    main()
