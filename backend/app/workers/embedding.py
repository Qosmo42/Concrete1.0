from __future__ import annotations

import hashlib
import math
from datetime import UTC, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ServiceUnavailableError
from app.db.database import Database
from app.models.analysis import AnalysisCandidate
from app.models.enums import (
    AnalysisCandidateReviewStatus,
    Classification,
    KnowledgeIndexStatus,
    TaskStatus,
    TaskType,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.processing import ProcessingTask
from app.models.transcription import TranscriptSegment
from app.schemas.common import SourceLocator
from app.services.knowledge_canonical import (
    CANONICAL_KNOWLEDGE_SCHEMA_VERSION,
    LOCAL_LEXICAL_INDEX_MODEL,
    canonicalize_knowledge_object,
    knowledge_object_content_hash,
)
from app.services.model_gateway import ModelGateway, ModelGatewayError
from app.workers.runner import TaskWorker


def _masked_model(model: str | None) -> str | None:
    if not model:
        return None
    return f"sha256:{hashlib.sha256(model.encode('utf-8')).hexdigest()[:12]}"


class EmbeddingWorker:
    """Build local lexical or vector indexes through the shared leased task runner."""

    def __init__(
        self,
        *,
        database: Database,
        gateway: ModelGateway,
        settings: Settings,
    ) -> None:
        self.database = database
        self.gateway = gateway
        self.settings = settings
        self.worker_id = f"{settings.worker_id}-embedding"
        self.runner = TaskWorker(
            database=database,
            worker_id=self.worker_id,
            lease_seconds=settings.worker_lease_seconds,
            handlers={TaskType.EMBED: self._handle},
            task_types={TaskType.EMBED},
            revalidate_authorization=self._revalidate_authorization,
        )

    async def _revalidate_authorization(self, task: ProcessingTask) -> bool:
        raw_object_id = task.task_metadata.get("knowledge_object_id")
        raw_version = task.task_metadata.get("object_version")
        try:
            object_id = UUID(str(raw_object_id))
            object_version = int(raw_version)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return False
        async with self.database.session() as session:
            row = (
                await session.execute(
                    sa.select(KnowledgeObject, AnalysisCandidate)
                    .join(
                        AnalysisCandidate,
                        AnalysisCandidate.id == KnowledgeObject.source_candidate_id,
                    )
                    .where(
                        KnowledgeObject.id == object_id,
                        KnowledgeObject.vault_id == task.vault_id,
                        KnowledgeObject.is_active.is_(True),
                        KnowledgeObject.row_version == object_version,
                        KnowledgeObject.index_task_id == task.id,
                        KnowledgeObject.meeting_id == task.meeting_id,
                        AnalysisCandidate.vault_id == task.vault_id,
                    )
                )
            ).first()
        if row is None:
            return False
        knowledge_object, candidate = row
        return (
            candidate.review_status == AnalysisCandidateReviewStatus.APPROVED
            and str(knowledge_object.classification.value)
            == str(task.task_metadata.get("classification"))
            and (
                str(knowledge_object.project_id)
                if knowledge_object.project_id is not None
                else None
            )
            == task.task_metadata.get("project_id")
        )

    async def _fail(
        self,
        task: ProcessingTask,
        knowledge_object: KnowledgeObject | None,
        *,
        code: str,
        message: str,
        details: dict[str, object] | None = None,
    ) -> None:
        now = datetime.now(UTC)
        task.status = TaskStatus.FAILED
        task.provider_status = "failed"
        task.error_code = code
        task.error_message = message
        task.error_details = details or {}
        task.finished_at = now
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if knowledge_object is not None and knowledge_object.index_task_id == task.id:
            knowledge_object.index_status = KnowledgeIndexStatus.FAILED
            knowledge_object.index_error_code = code

    async def _handle(self, session: AsyncSession, task: ProcessingTask) -> None:
        raw_object_id = task.task_metadata.get("knowledge_object_id")
        raw_version = task.task_metadata.get("object_version")
        try:
            object_id = UUID(str(raw_object_id))
            object_version = int(raw_version)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            await self._fail(
                task,
                None,
                code="EMBED_TASK_METADATA_INVALID",
                message="Embedding task metadata is invalid.",
            )
            return

        knowledge_object = await session.scalar(
            sa.select(KnowledgeObject)
            .where(
                KnowledgeObject.id == object_id,
                KnowledgeObject.vault_id == task.vault_id,
            )
            .with_for_update()
        )
        if (
            knowledge_object is None
            or not knowledge_object.is_active
            or knowledge_object.row_version != object_version
            or knowledge_object.index_task_id != task.id
        ):
            await self._fail(
                task,
                knowledge_object,
                code="EMBED_TASK_STALE",
                message="Embedding task no longer matches the formal knowledge object.",
            )
            return

        normalized_text = canonicalize_knowledge_object(
            object_type=knowledge_object.object_type.value,
            title=knowledge_object.title,
            content=knowledge_object.content,
            owner=knowledge_object.owner,
            due_at=knowledge_object.due_at,
        )
        content_hash = knowledge_object_content_hash(normalized_text)
        if content_hash != task.input_snapshot_hash:
            await self._fail(
                task,
                knowledge_object,
                code="EMBED_INPUT_SNAPSHOT_MISMATCH",
                message="Knowledge object content changed after the embedding task was queued.",
            )
            return

        local_lexical = self.settings.uses_local_lexical_index
        expected_model = (
            LOCAL_LEXICAL_INDEX_MODEL
            if local_lexical
            else self.settings.embedding_model
        )
        existing = await session.scalar(
            sa.select(KnowledgeChunkIndex).where(
                KnowledgeChunkIndex.vault_id == task.vault_id,
                KnowledgeChunkIndex.object_id == knowledge_object.id,
                KnowledgeChunkIndex.object_version == knowledge_object.row_version,
                KnowledgeChunkIndex.chunk_index == 0,
            )
        )
        if existing is not None:
            if (
                existing.source_content_hash == content_hash
                and (
                    existing.embedding is None
                    if local_lexical
                    else existing.embedding is not None
                )
                and existing.embedding_dimensions == self.settings.vector_dimensions
                and existing.embedding_model == expected_model
            ):
                await self._succeed(
                    session,
                    task=task,
                    knowledge_object=knowledge_object,
                    index=existing,
                    model=existing.embedding_model or expected_model or "unknown",
                    request_id=None,
                    duration_ms=None,
                )
                return
            await self._fail(
                task,
                knowledge_object,
                code="INDEX_VERSION_CONTENT_MISMATCH",
                message="An incompatible index already exists for this object version.",
            )
            return

        if not local_lexical and (
            self.settings.effective_embedding_provider == "disabled"
            or self.settings.effective_embedding_base_url is None
            or self.settings.effective_embedding_api_key is None
            or expected_model is None
        ):
            await self._fail(
                task,
                knowledge_object,
                code="EMBEDDING_NOT_CONFIGURED",
                message="Embedding provider, model, or credential is not configured.",
            )
            return


        if not local_lexical and knowledge_object.classification == Classification.L3:
            await self._fail(
                task,
                knowledge_object,
                code="L3_THIRD_PARTY_MODEL_FORBIDDEN",
                message="L3 knowledge cannot be sent to a third-party embedding provider.",
            )
            return

        source_ids = [UUID(str(value)) for value in knowledge_object.source_segment_ids]
        first_segment_id = await session.scalar(
            sa.select(TranscriptSegment.id)
            .where(
                TranscriptSegment.meeting_id == knowledge_object.meeting_id,
                TranscriptSegment.id.in_(source_ids),
            )
            .order_by(TranscriptSegment.sequence.asc())
            .limit(1)
        )
        if first_segment_id is None:
            await self._fail(
                task,
                knowledge_object,
                code="SOURCE_SEGMENT_INTEGRITY_ERROR",
                message="No valid transcript source segment was found for indexing.",
            )
            return

        knowledge_object.index_status = KnowledgeIndexStatus.INDEXING
        knowledge_object.index_error_code = None
        task.provider_status = "indexing_local" if local_lexical else "requesting"
        await session.flush()
        output = None
        if not local_lexical:
            try:
                output = await self.gateway.embed(
                    normalized_text,
                    dimensions=self.settings.vector_dimensions,
                )
            except ModelGatewayError as exc:
                await self._fail(
                    task,
                    knowledge_object,
                    code=exc.code,
                    message=exc.safe_message,
                    details={"retryable": exc.retryable},
                )
                task.provider_request_id = exc.request_id
                task.provider_duration_ms = exc.duration_ms
                return
            except (ServiceUnavailableError, AppError) as exc:
                await self._fail(
                    task,
                    knowledge_object,
                    code=exc.code,
                    message=exc.message,
                    details={"retryable": exc.retryable},
                )
                return

            actual_dimensions = len(output.vector)
            if actual_dimensions != self.settings.vector_dimensions:
                await self._fail(
                    task,
                    knowledge_object,
                    code="EMBEDDING_DIMENSION_MISMATCH",
                    message=(
                        "Embedding response dimensions do not match the configured "
                        "vector column."
                    ),
                    details={
                        "expected_dimensions": self.settings.vector_dimensions,
                        "actual_dimensions": actual_dimensions,
                        "model": _masked_model(output.model),
                    },
                )
                task.provider_request_id = output.request_id
                task.provider_duration_ms = output.duration_ms
                return
            if not all(math.isfinite(value) for value in output.vector):
                await self._fail(
                    task,
                    knowledge_object,
                    code="EMBEDDING_INVALID_VECTOR",
                    message="Embedding response contains non-finite values.",
                )
                return

        locator = SourceLocator(
            meeting_id=knowledge_object.meeting_id,
            candidate_id=knowledge_object.source_candidate_id,
            segment_id=first_segment_id,
        )
        index = KnowledgeChunkIndex(
            vault_id=knowledge_object.vault_id,
            object_id=knowledge_object.id,
            object_version=knowledge_object.row_version,
            chunk_index=0,
            object_type=knowledge_object.object_type.value,
            project_id=knowledge_object.project_id,
            classification=knowledge_object.classification,
            source_ref=f"knowledge-object:{knowledge_object.id}",
            source_locator=locator.model_dump(mode="json", exclude_none=True),
            source_content_hash=content_hash,
            encrypted_content_ref=(
                f"knowledge-object:{knowledge_object.id}:v{knowledge_object.row_version}"
            ),
            embedding=output.vector if output is not None else None,
            embedding_model=(
                output.model if output is not None else LOCAL_LEXICAL_INDEX_MODEL
            ),
            embedding_dimensions=self.settings.vector_dimensions,
            index_metadata={
                "canonical_schema_version": CANONICAL_KNOWLEDGE_SCHEMA_VERSION,
                "source_segment_ids": [str(value) for value in source_ids],
                "retrieval_mode": "lexical" if local_lexical else "vector",
            },
            valid_from=datetime.now(UTC),
            valid_to=None,
            is_active=True,
        )
        session.add(index)
        await session.flush()
        await self._succeed(
            session,
            task=task,
            knowledge_object=knowledge_object,
            index=index,
            model=(output.model if output is not None else LOCAL_LEXICAL_INDEX_MODEL),
            request_id=output.request_id if output is not None else None,
            duration_ms=output.duration_ms if output is not None else None,
        )

    async def _succeed(
        self,
        session: AsyncSession,
        *,
        task: ProcessingTask,
        knowledge_object: KnowledgeObject,
        index: KnowledgeChunkIndex,
        model: str,
        request_id: str | None,
        duration_ms: int | None,
    ) -> None:
        now = datetime.now(UTC)
        await session.execute(
            sa.update(KnowledgeChunkIndex)
            .where(
                KnowledgeChunkIndex.vault_id == knowledge_object.vault_id,
                KnowledgeChunkIndex.object_id == knowledge_object.id,
                KnowledgeChunkIndex.id != index.id,
                KnowledgeChunkIndex.object_version < knowledge_object.row_version,
                KnowledgeChunkIndex.is_active.is_(True),
            )
            .values(is_active=False, valid_to=now)
        )
        index.is_active = True
        index.valid_to = None
        knowledge_object.index_status = KnowledgeIndexStatus.INDEXED
        knowledge_object.embedding_model = model
        knowledge_object.index_error_code = None
        knowledge_object.indexed_at = now
        task.status = TaskStatus.SUCCEEDED
        task.progress = 100
        task.provider_status = "succeeded"
        task.provider_request_id = request_id
        task.provider_duration_ms = duration_ms
        task.error_code = None
        task.error_message = None
        task.error_details = {}
        task.finished_at = now
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None

    async def _sync_terminal_state(self) -> None:
        async with self.database.transaction() as session:
            rows = (
                await session.execute(
                    sa.select(KnowledgeObject, ProcessingTask)
                    .join(ProcessingTask, ProcessingTask.id == KnowledgeObject.index_task_id)
                    .where(ProcessingTask.task_type == TaskType.EMBED)
                )
            ).all()
            for knowledge_object, task in rows:
                if task.status == TaskStatus.FAILED:
                    knowledge_object.index_status = KnowledgeIndexStatus.FAILED
                    knowledge_object.index_error_code = task.error_code
                elif task.status == TaskStatus.QUEUED:
                    knowledge_object.index_status = KnowledgeIndexStatus.QUEUED

    async def run_once(self) -> bool:
        processed = await self.runner.run_once()
        await self._sync_terminal_state()
        return processed

    async def run_forever(self) -> None:
        while True:
            processed = await self.run_once()
            if not processed:
                import asyncio

                await asyncio.sleep(self.settings.worker_poll_interval_seconds)
