from __future__ import annotations

from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError
from app.models.knowledge import KnowledgeChunkIndex
from app.schemas.knowledge import KnowledgeIndexCreate
from app.services.access import AccessContext
from app.services.audit import add_audit_event
from app.services.utils import contains_plaintext_field

_ALLOWED_INDEX_METADATA_KEYS = {
    "embedding_revision",
    "encrypted_metadata_ref",
    "graph_node_refs",
    "kind",
    "labels_hash",
}


class KnowledgeIndexService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def upsert(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: KnowledgeIndexCreate,
    ) -> KnowledgeChunkIndex:
        if contains_plaintext_field(payload.metadata):
            raise AppError(
                code="PLAINTEXT_METADATA_FORBIDDEN",
                message="索引元数据不得保存知识明文",
                status_code=422,
            )
        unsupported_keys = sorted(
            set(payload.metadata) - _ALLOWED_INDEX_METADATA_KEYS
        )
        if unsupported_keys:
            raise AppError(
                code="INDEX_METADATA_FIELD_FORBIDDEN",
                message="索引元数据包含未允许字段",
                status_code=422,
                details={"fields": unsupported_keys},
            )
        if (
            payload.embedding is not None
            and len(payload.embedding) != self.settings.vector_dimensions
        ):
            raise AppError(
                code="VECTOR_DIMENSION_MISMATCH",
                message="向量维度与服务配置不一致",
                status_code=422,
                details={
                    "expected": self.settings.vector_dimensions,
                    "actual": len(payload.embedding),
                },
            )
        existing = await session.scalar(
            sa.select(KnowledgeChunkIndex).where(
                KnowledgeChunkIndex.vault_id == context.vault_id,
                KnowledgeChunkIndex.object_id == payload.object_id,
                KnowledgeChunkIndex.object_version == payload.object_version,
                KnowledgeChunkIndex.chunk_index == payload.chunk_index,
            )
        )
        if existing is not None:
            if (
                existing.source_content_hash == payload.source_content_hash
                and existing.encrypted_content_ref == payload.encrypted_content_ref
                and existing.embedding_model == payload.embedding_model
            ):
                return existing
            raise ConflictError(
                code="INDEX_VERSION_CONFLICT",
                message="同一对象版本和分块编号已存在不同索引",
            )
        values = payload.model_dump(exclude={"metadata"}, exclude_none=True)
        if payload.valid_from is None:
            values["valid_from"] = datetime.now(UTC)
        index = KnowledgeChunkIndex(
            vault_id=context.vault_id,
            **values,
            embedding_dimensions=(
                len(payload.embedding)
                if payload.embedding is not None
                else self.settings.vector_dimensions
            ),
            index_metadata=payload.metadata,
        )
        session.add(index)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="knowledge_index.created",
            resource_type="knowledge_index",
            resource_id=index.id,
            action="create",
            classification=index.classification,
            metadata={
                "object_id": str(index.object_id),
                "object_version": index.object_version,
                "chunk_index": index.chunk_index,
                "source_content_hash": index.source_content_hash,
            },
        )
        await session.commit()
        await session.refresh(index)
        return index
