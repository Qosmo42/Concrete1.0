from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, PermissionDeniedError
from app.models.analysis import AnalysisCandidate
from app.models.enums import (
    AnalysisCandidateReviewStatus,
    KnowledgeIndexStatus,
    ProviderPolicy,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.meeting import Meeting
from app.schemas.common import SourceLocator
from app.schemas.knowledge import SearchHit, SearchRequest, SearchResponseData
from app.services.access import (
    AccessContext,
    allowed_classifications,
    may_access_item,
)
from app.services.audit import add_audit_event
from app.services.knowledge_objects import knowledge_object_to_read
from app.services.model_gateway import ModelGateway
from app.services.utils import text_sha256


@dataclass(frozen=True, slots=True)
class _ScoredIndex:
    index: KnowledgeChunkIndex
    score: float


_LEXICAL_TOKEN = re.compile(r"[0-9A-Za-z_]+|[\u3400-\u4dbf\u4e00-\u9fff]+")


def _lexical_terms(query: str) -> list[tuple[str, float]]:
    normalized = unicodedata.normalize("NFKC", query).casefold()
    weighted: dict[str, float] = {}
    for token in _LEXICAL_TOKEN.findall(normalized):
        if not token:
            continue
        weighted[token] = max(weighted.get(token, 0.0), 4.0)
        if token.isascii():
            continue
        for size, weight in ((3, 2.0), (2, 1.0)):
            if len(token) <= size:
                continue
            for start in range(len(token) - size + 1):
                part = token[start : start + size]
                weighted[part] = max(weighted.get(part, 0.0), weight)
    return sorted(weighted.items(), key=lambda item: (-item[1], -len(item[0]), item[0]))[:32]


def _cosine_score(left: list[float], right: list[float]) -> float:
    numerator = sum(a * b for a, b in zip(left, right, strict=True))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    if left_norm == 0 or right_norm == 0:
        return 0.0
    similarity = numerator / (left_norm * right_norm)
    return max(0.0, min(1.0, similarity))


class RetrievalService:
    def __init__(self, settings: Settings, gateway: ModelGateway) -> None:
        self.settings = settings
        self.gateway = gateway

    async def _validated_hits(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: SearchRequest,
        scored: list[_ScoredIndex],
    ) -> list[SearchHit]:
        object_ids = {item.index.object_id for item in scored}
        knowledge_objects = {
            item.id: item
            for item in (
                await session.scalars(
                    sa.select(KnowledgeObject).where(
                        KnowledgeObject.vault_id == context.vault_id,
                        KnowledgeObject.id.in_(object_ids),
                        KnowledgeObject.is_active.is_(True),
                        KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
                    )
                )
            ).all()
        }
        hits: list[SearchHit] = []
        for item in scored:
            index = item.index
            if not may_access_item(
                context,
                classification=index.classification,
                project_id=index.project_id,
                requested_project_id=payload.project_id,
                requested_max=payload.filters.classification_max,
            ):
                continue
            knowledge_object = knowledge_objects.get(index.object_id)
            if knowledge_object is None or (
                knowledge_object.project_id != index.project_id
                or knowledge_object.classification != index.classification
                or knowledge_object.row_version != index.object_version
                or knowledge_object.embedding_model != index.embedding_model
                or not may_access_item(
                    context,
                    classification=knowledge_object.classification,
                    project_id=knowledge_object.project_id,
                    requested_project_id=payload.project_id,
                    requested_max=payload.filters.classification_max,
                )
            ):
                continue
            try:
                locator = SourceLocator.model_validate(index.source_locator)
            except ValidationError:
                continue
            if (
                locator.meeting_id is None
                or locator.candidate_id is None
                or locator.segment_id is None
                or locator.meeting_id != knowledge_object.meeting_id
                or locator.candidate_id != knowledge_object.source_candidate_id
                or str(locator.segment_id) not in knowledge_object.source_segment_ids
            ):
                continue
            hits.append(
                SearchHit(
                    knowledge_index_id=index.id,
                    object_id=index.object_id,
                    object_version=index.object_version,
                    chunk_index=index.chunk_index,
                    object_type=index.object_type,
                    project_id=index.project_id,
                    classification=index.classification,
                    score=item.score,
                    source_ref=index.source_ref,
                    source_locator=locator,
                    source_content_hash=index.source_content_hash,
                    encrypted_content_ref=index.encrypted_content_ref,
                    knowledge_object=knowledge_object_to_read(
                        knowledge_object,
                        segment_id=locator.segment_id,
                    ),
                )
            )
            if len(hits) >= payload.top_k:
                break
        return hits

    async def _response(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: SearchRequest,
        retrieval_mode: str,
        scored: list[_ScoredIndex],
        commit: bool,
    ) -> SearchResponseData:
        hits = await self._validated_hits(
            session,
            context=context,
            payload=payload,
            scored=scored,
        )
        query_hash = text_sha256(payload.query)
        add_audit_event(
            session,
            context=context,
            event_type="knowledge.search",
            resource_type="knowledge_index",
            resource_id=None,
            action="search",
            authorization_decision_id=payload.authorization_decision_id,
            metadata={
                "query_hash": query_hash,
                "result_count": len(hits),
                "project_id": str(payload.project_id) if payload.project_id else None,
                "retrieval_mode": retrieval_mode,
            },
        )
        if commit:
            await session.commit()
        return SearchResponseData(
            query_hash=query_hash,
            retrieval_mode=retrieval_mode,
            hits=hits,
        )

    async def _search_lexical(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: SearchRequest,
        commit: bool,
    ) -> SearchResponseData:
        requested_project = payload.project_id
        if (
            context.project_id is not None
            and requested_project is not None
            and context.project_id != requested_project
            and context.actor_role.value == "project_member"
        ):
            return SearchResponseData(
                query_hash=text_sha256(payload.query),
                retrieval_mode="lexical",
                hits=[],
            )
        terms = _lexical_terms(payload.query)
        if not terms:
            return await self._response(
                session,
                context=context,
                payload=payload,
                retrieval_mode="lexical",
                scored=[],
                commit=commit,
            )

        now = datetime.now(UTC)
        predicates: list[sa.ColumnElement[bool]] = [
            KnowledgeChunkIndex.vault_id == context.vault_id,
            KnowledgeChunkIndex.is_active.is_(True),
            KnowledgeChunkIndex.valid_from <= now,
            sa.or_(
                KnowledgeChunkIndex.valid_to.is_(None),
                KnowledgeChunkIndex.valid_to > now,
            ),
            KnowledgeChunkIndex.classification.in_(
                allowed_classifications(context, payload.filters.classification_max)
            ),
            KnowledgeObject.vault_id == context.vault_id,
            KnowledgeObject.is_active.is_(True),
            KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
            KnowledgeObject.indexed_at.is_not(None),
            KnowledgeObject.row_version == KnowledgeChunkIndex.object_version,
            KnowledgeObject.project_id.is_not_distinct_from(
                KnowledgeChunkIndex.project_id
            ),
            KnowledgeObject.classification == KnowledgeChunkIndex.classification,
            KnowledgeObject.embedding_model == KnowledgeChunkIndex.embedding_model,
            AnalysisCandidate.vault_id == context.vault_id,
            AnalysisCandidate.id == KnowledgeObject.source_candidate_id,
            AnalysisCandidate.analysis_id == KnowledgeObject.analysis_id,
            AnalysisCandidate.review_status == AnalysisCandidateReviewStatus.APPROVED,
            AnalysisCandidate.row_version == KnowledgeObject.source_candidate_version,
            Meeting.vault_id == context.vault_id,
            Meeting.id == KnowledgeObject.meeting_id,
            Meeting.project_id.is_not_distinct_from(KnowledgeObject.project_id),
            Meeting.classification == KnowledgeObject.classification,
        ]
        if requested_project is not None:
            predicates.append(KnowledgeChunkIndex.project_id == requested_project)
        elif context.actor_role.value == "project_member":
            predicates.append(KnowledgeChunkIndex.project_id == context.project_id)
        if payload.filters.object_types:
            predicates.append(KnowledgeChunkIndex.object_type.in_(payload.filters.object_types))
        if payload.filters.meeting_ids:
            predicates.append(KnowledgeObject.meeting_id.in_(payload.filters.meeting_ids))

        searchable = sa.func.lower(
            sa.func.coalesce(KnowledgeObject.title, "")
            + sa.literal(" ")
            + sa.func.coalesce(KnowledgeObject.content, "")
            + sa.literal(" ")
            + sa.func.coalesce(KnowledgeObject.owner, "")
        )
        score_expression = sa.literal(0.0)
        maximum_score = 0.0
        matches: list[sa.ColumnElement[bool]] = []
        for term, weight in terms:
            matched = searchable.contains(term, autoescape=True)
            matches.append(matched)
            score_expression += sa.case((matched, weight), else_=0.0)
            maximum_score += weight
        rows = (
            await session.execute(
                sa.select(KnowledgeChunkIndex, score_expression.label("lexical_score"))
                .join(KnowledgeObject, KnowledgeObject.id == KnowledgeChunkIndex.object_id)
                .join(
                    AnalysisCandidate,
                    AnalysisCandidate.id == KnowledgeObject.source_candidate_id,
                )
                .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
                .where(*predicates, sa.or_(*matches))
                .order_by(sa.desc("lexical_score"), KnowledgeChunkIndex.id.asc())
                .limit(self.settings.local_lexical_candidate_limit)
            )
        ).all()
        scored = [
            _ScoredIndex(
                index=row[0],
                score=max(0.0, min(1.0, float(row[1]) / maximum_score)),
            )
            for row in rows
        ]
        return await self._response(
            session,
            context=context,
            payload=payload,
            retrieval_mode="lexical",
            scored=scored,
            commit=commit,
        )

    async def search(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: SearchRequest,
        commit: bool = True,
    ) -> SearchResponseData:
        if (
            payload.query_embedding is None
            and self.settings.local_lexical_retrieval_enabled
        ):
            return await self._search_lexical(
                session,
                context=context,
                payload=payload,
                commit=commit,
            )
        if payload.query_embedding is None:
            if payload.provider_policy != ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY:
                raise PermissionDeniedError(
                    "未提供查询向量，且本次授权不允许调用已配置的外部 Embedding 服务"
                )
            embedding_output = await self.gateway.embed(
                payload.query,
                dimensions=self.settings.vector_dimensions,
            )
            query_embedding = embedding_output.vector
            embedding_model = embedding_output.model
        else:
            query_embedding = payload.query_embedding
            embedding_model = payload.embedding_model
        if len(query_embedding) != self.settings.vector_dimensions:
            raise AppError(
                code="VECTOR_DIMENSION_MISMATCH",
                message="查询向量维度与服务配置不一致",
                status_code=422,
                details={
                    "expected": self.settings.vector_dimensions,
                    "actual": len(query_embedding),
                },
            )

        now = datetime.now(UTC)
        requested_project = payload.project_id
        if (
            context.project_id is not None
            and requested_project is not None
            and context.project_id != requested_project
            and context.actor_role.value == "project_member"
        ):
            return SearchResponseData(
                query_hash=text_sha256(payload.query),
                retrieval_mode="vector",
                hits=[],
            )
        predicates: list[sa.ColumnElement[bool]] = [
            KnowledgeChunkIndex.vault_id == context.vault_id,
            KnowledgeChunkIndex.is_active.is_(True),
            KnowledgeChunkIndex.valid_from <= now,
            sa.or_(
                KnowledgeChunkIndex.valid_to.is_(None),
                KnowledgeChunkIndex.valid_to > now,
            ),
            KnowledgeChunkIndex.classification.in_(
                allowed_classifications(
                    context,
                    payload.filters.classification_max,
                )
            ),
            KnowledgeChunkIndex.embedding.is_not(None),
            KnowledgeChunkIndex.embedding_model == embedding_model,
            KnowledgeChunkIndex.embedding_dimensions == self.settings.vector_dimensions,
            KnowledgeObject.vault_id == context.vault_id,
            KnowledgeObject.is_active.is_(True),
            KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
            KnowledgeObject.indexed_at.is_not(None),
            KnowledgeObject.row_version == KnowledgeChunkIndex.object_version,
            KnowledgeObject.project_id.is_not_distinct_from(
                KnowledgeChunkIndex.project_id
            ),
            KnowledgeObject.classification == KnowledgeChunkIndex.classification,
            KnowledgeObject.embedding_model == KnowledgeChunkIndex.embedding_model,
            Meeting.vault_id == context.vault_id,
            Meeting.id == KnowledgeObject.meeting_id,
            Meeting.project_id.is_not_distinct_from(KnowledgeObject.project_id),
            Meeting.classification == KnowledgeObject.classification,
        ]
        if requested_project is not None:
            predicates.append(KnowledgeChunkIndex.project_id == requested_project)
        elif context.actor_role.value == "project_member":
            predicates.append(KnowledgeChunkIndex.project_id == context.project_id)
        if payload.filters.object_types:
            predicates.append(KnowledgeChunkIndex.object_type.in_(payload.filters.object_types))
        if payload.filters.meeting_ids:
            predicates.append(KnowledgeObject.meeting_id.in_(payload.filters.meeting_ids))

        formal_index_statement = (
            sa.select(KnowledgeChunkIndex)
            .join(KnowledgeObject, KnowledgeObject.id == KnowledgeChunkIndex.object_id)
            .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
            .where(*predicates)
        )

        dialect_name = session.bind.dialect.name if session.bind is not None else ""
        scored: list[_ScoredIndex]
        if dialect_name == "postgresql":
            distance = sa.cast(
                KnowledgeChunkIndex.embedding,
                Vector(self.settings.vector_dimensions),
            ).cosine_distance(query_embedding)
            rows = (
                await session.execute(
                    sa.select(KnowledgeChunkIndex, distance.label("distance"))
                    .join(
                        KnowledgeObject,
                        KnowledgeObject.id == KnowledgeChunkIndex.object_id,
                    )
                    .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
                    .where(*predicates)
                    .order_by(distance.asc(), KnowledgeChunkIndex.id.asc())
                    .limit(payload.top_k * 4)
                )
            ).all()
            scored = [
                _ScoredIndex(
                    index=row[0],
                    score=max(0.0, min(1.0, 1.0 - float(row[1]))),
                )
                for row in rows
            ]
        else:
            candidates = list(
                (
                    await session.scalars(
                        formal_index_statement
                        .order_by(KnowledgeChunkIndex.id.asc())
                        .limit(2_000)
                    )
                ).all()
            )
            scored = [
                _ScoredIndex(
                    index=candidate,
                    score=_cosine_score(candidate.embedding, query_embedding),
                )
                for candidate in candidates
                if candidate.embedding is not None
                and len(candidate.embedding) == len(query_embedding)
            ]
            scored.sort(key=lambda item: (-item.score, str(item.index.id)))

        return await self._response(
            session,
            context=context,
            payload=payload,
            retrieval_mode="vector",
            scored=scored,
            commit=commit,
        )
