from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import UTC, datetime, timedelta
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

import sqlalchemy as sa

from app.core.config import Settings
from app.core.security import install_sensitive_log_filters
from app.db.database import Database
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.audio import AudioFile
from app.models.audit import AuditEvent
from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    Classification,
    ProviderPolicy,
    TaskStatus,
    TaskType,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript, TranscriptSegment
from app.schemas.knowledge import SearchFilters, SearchRequest
from app.services.access import AccessContext, ActorRole
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.model_gateway import build_model_gateway
from app.services.retrieval import RetrievalService
from app.workers.embedding import EmbeddingWorker


async def _seed(
    database: Database,
    *,
    transcript_text: str = "This is non-sensitive D6 embedding smoke-test evidence.",
    candidate_title: str = "D6 non-sensitive embedding smoke test",
    candidate_content: str = (
        "This record validates formal knowledge embedding and source location."
    ),
) -> tuple[AccessContext, UUID]:
    vault_id = uuid4()
    project_id = uuid4()
    actor_id = uuid4()
    meeting_id = uuid4()
    now = datetime.now(UTC)
    context = AccessContext(
        vault_id=vault_id,
        actor_id=actor_id,
        actor_role=ActorRole.OWNER,
        project_id=project_id,
        classification_ceiling=Classification.L3,
        request_id=f"real-embedding-smoke-{meeting_id}",
    )
    async with database.transaction() as session:
        meeting = Meeting(
            id=meeting_id,
            vault_id=vault_id,
            project_id=project_id,
            started_at=now - timedelta(minutes=5),
            ended_at=now,
            source_timezone="Asia/Shanghai",
            classification=Classification.L0,
            capture_device_id="real-embedding-smoke",
            client_version="d6-smoke",
            participant_refs=[],
        )
        session.add(meeting)
        await session.flush()

        transcription_task = ProcessingTask(
            vault_id=vault_id,
            task_type=TaskType.TRANSCRIBE,
            status=TaskStatus.SUCCEEDED,
            meeting_id=meeting.id,
            input_artifact_ref=f"smoke-audio:{meeting.id}",
            input_snapshot_hash="a" * 64,
            authorization_decision_id=uuid4(),
            requested_by=actor_id,
            idempotency_key=f"real-embedding-transcription:{meeting.id}",
            provider_policy=ProviderPolicy.PRIVATE_ONLY,
            task_metadata={},
            progress=100,
            attempt=1,
            attempt_count=1,
            finished_at=now,
        )
        session.add(transcription_task)
        await session.flush()

        audio = AudioFile(
            vault_id=vault_id,
            meeting_id=meeting.id,
            original_filename="non-sensitive-smoke.wav",
            stored_filename=f"{uuid4()}.wav",
            storage_path=f"smoke/audio/{uuid4()}.wav",
            content_type="audio/wav",
            size_bytes=44,
            sha256="a" * 64,
            idempotency_key=f"real-embedding-audio:{meeting.id}",
            created_by=actor_id,
            transcription_task_id=transcription_task.id,
        )
        session.add(audio)
        await session.flush()
        transcription_task.audio_id = audio.id

        transcript = Transcript(
            vault_id=vault_id,
            meeting_id=meeting.id,
            audio_id=audio.id,
            job_id=transcription_task.id,
            full_text=transcript_text,
            provider="smoke",
        )
        session.add(transcript)
        await session.flush()
        segment = TranscriptSegment(
            transcript_id=transcript.id,
            meeting_id=meeting.id,
            audio_id=audio.id,
            job_id=transcription_task.id,
            sequence=1,
            start_ms=0,
            end_ms=1_000,
            speaker=None,
            text=transcript_text,
            confidence=1.0,
            provider="smoke",
            provider_segment_id="smoke-segment-1",
        )
        session.add(segment)
        await session.flush()

        analysis_task = ProcessingTask(
            vault_id=vault_id,
            task_type=TaskType.COMPILE_MEETING,
            status=TaskStatus.SUCCEEDED,
            meeting_id=meeting.id,
            audio_id=audio.id,
            input_artifact_ref=f"smoke-transcript:{transcript.id}",
            input_snapshot_hash="b" * 64,
            authorization_decision_id=uuid4(),
            requested_by=actor_id,
            idempotency_key=f"meeting-analysis:real-embedding-smoke:{meeting.id}",
            provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
            task_metadata={},
            progress=100,
            attempt=1,
            attempt_count=1,
            finished_at=now,
        )
        session.add(analysis_task)
        await session.flush()
        analysis = MeetingAnalysis(
            vault_id=vault_id,
            meeting_id=meeting.id,
            audio_id=audio.id,
            transcript_id=transcript.id,
            job_id=analysis_task.id,
            transcript_hash="b" * 64,
            prompt_version="d6-smoke",
            model_provider="smoke",
            model_name="smoke",
            model_duration_ms=0,
            review_status="needs_review",
            summary_title="Non-sensitive smoke",
            summary_overview="Non-sensitive smoke data.",
            key_points=[],
            decisions=[],
            action_items=[],
        )
        session.add(analysis)
        await session.flush()
        candidate_id = uuid5(NAMESPACE_URL, f"d6-real-embedding:{analysis.id}:0")
        session.add(
            AnalysisCandidate(
                id=candidate_id,
                vault_id=vault_id,
                analysis_id=analysis.id,
                category=AnalysisCandidateCategory.KEY_POINT,
                position=0,
                original_title=candidate_title,
                original_content=candidate_content,
                original_owner=None,
                original_due_at=None,
                title=candidate_title,
                content=candidate_content,
                owner=None,
                due_at=None,
                confidence=1.0,
                source_segment_ids=[str(segment.id)],
                review_status=AnalysisCandidateReviewStatus.APPROVED,
                reviewer_id=actor_id,
                reviewed_at=now,
            )
        )
    return context, candidate_id


async def _cleanup(database: Database, vault_id: UUID) -> None:
    async with database.transaction() as session:
        meeting_ids = sa.select(Meeting.id).where(Meeting.vault_id == vault_id)
        await session.execute(
            sa.delete(KnowledgeChunkIndex).where(KnowledgeChunkIndex.vault_id == vault_id)
        )
        await session.execute(sa.delete(AuditEvent).where(AuditEvent.vault_id == vault_id))
        await session.execute(
            sa.delete(KnowledgeObject).where(KnowledgeObject.vault_id == vault_id)
        )
        await session.execute(
            sa.delete(AnalysisCandidate).where(AnalysisCandidate.vault_id == vault_id)
        )
        await session.execute(
            sa.delete(MeetingAnalysis).where(MeetingAnalysis.vault_id == vault_id)
        )
        await session.execute(
            sa.delete(TranscriptSegment).where(TranscriptSegment.meeting_id.in_(meeting_ids))
        )
        await session.execute(sa.delete(Transcript).where(Transcript.vault_id == vault_id))
        await session.execute(
            sa.update(ProcessingTask)
            .where(ProcessingTask.vault_id == vault_id)
            .values(audio_id=None)
        )
        await session.execute(sa.delete(AudioFile).where(AudioFile.vault_id == vault_id))
        await session.execute(sa.delete(ProcessingTask).where(ProcessingTask.vault_id == vault_id))
        await session.execute(sa.delete(Meeting).where(Meeting.vault_id == vault_id))


async def _run(*, keep_data: bool) -> int:
    install_sensitive_log_filters()
    settings = Settings()
    if not settings.database_url.startswith("postgresql"):
        raise RuntimeError("The real embedding smoke test requires PostgreSQL")
    if settings.effective_embedding_provider != "dashscope":
        raise RuntimeError("The real embedding smoke test requires DashScope embedding")
    if settings.embedding_model is None:
        raise RuntimeError("EMBEDDING_MODEL is required")
    if settings.vector_dimensions != 1536:
        raise RuntimeError("The current pgvector schema requires VECTOR_DIMENSIONS=1536")

    database = Database(settings.database_url, echo=False)
    context: AccessContext | None = None
    try:
        context, candidate_id = await _seed(database)
        service = KnowledgeObjectService()
        async with database.session() as session:
            knowledge_object, replayed = await service.publish(
                session,
                context=context,
                candidate_id=candidate_id,
                idempotency_key=f"real-embedding-publish-{uuid4()}",
                settings=settings,
            )
        if replayed:
            raise RuntimeError("Fresh smoke candidate unexpectedly replayed publication")

        gateway = build_model_gateway(settings)
        worker = EmbeddingWorker(
            database=database,
            gateway=gateway,
            settings=settings.model_copy(update={"worker_id": "real-embedding-smoke"}),
        )
        if not await worker.run_once():
            raise RuntimeError("The EMBED worker did not claim the smoke task")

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
                raise RuntimeError(f"Embedding worker failed with safe code: {code}")
            if index is None or index.embedding is None:
                raise RuntimeError("The real embedding index was not stored")
            if len(index.embedding) != settings.vector_dimensions:
                raise RuntimeError("The stored real embedding has the wrong dimensions")

            search = await RetrievalService(settings, gateway).search(
                session,
                context=context,
                payload=SearchRequest(
                    query="formal knowledge embedding source location smoke test",
                    project_id=context.project_id,
                    top_k=5,
                    embedding_model=None,
                    provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
                    filters=SearchFilters(
                        object_types=[knowledge_object.object_type.value],
                        meeting_ids=[knowledge_object.meeting_id],
                    ),
                    authorization_decision_id=uuid4(),
                ),
            )
            if not search.hits or search.hits[0].object_id != knowledge_object.id:
                raise RuntimeError("Real pgvector retrieval did not recall the smoke object")
            locator = search.hits[0].source_locator
            if (
                locator.meeting_id != knowledge_object.meeting_id
                or locator.candidate_id != candidate_id
                or locator.segment_id is None
            ):
                raise RuntimeError("Real retrieval source locator is incomplete")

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
                raise RuntimeError("Audit metadata contains forbidden knowledge plaintext")

            print(
                json.dumps(
                    {
                        "status": "passed",
                        "postgresql": True,
                        "pgvector_dimensions": index.embedding_dimensions,
                        "embedding_model": index.embedding_model,
                        "object_version": index.object_version,
                        "retrieval_hits": len(search.hits),
                        "source_locator_complete": True,
                        "audit_plaintext_free": True,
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
        help="Keep the non-sensitive smoke rows for manual inspection.",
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
