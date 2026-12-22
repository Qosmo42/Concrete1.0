from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError
from app.models.enums import Classification, KnowledgeIndexStatus, ProviderPolicy
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.privacy import PrivacySettings
from app.schemas.common import SourceLocator
from app.schemas.knowledge import (
    QACitation,
    QARequest,
    QAResponseData,
    SearchHit,
    SearchRequest,
)
from app.services.access import AccessContext, classification_rank, may_access_item
from app.services.audit import add_audit_event
from app.services.authorization import AuthorizationService
from app.services.knowledge_canonical import (
    canonicalize_knowledge_object,
    knowledge_object_content_hash,
)
from app.services.model_gateway import DisabledModelGateway, ModelGateway
from app.services.retrieval import RetrievalService
from app.services.utils import text_sha256

_NO_RELIABLE_KNOWLEDGE = "未找到可靠知识"
_SENTENCE_SPLIT = re.compile(r"(?<=[。！？!?])\s*")
_WORD_TOKEN = re.compile(r"[A-Za-z0-9_]+|[\u4e00-\u9fff]")


def _tokens(text: str) -> set[str]:
    return {match.group(0).lower() for match in _WORD_TOKEN.finditer(text)}


def _extractive_answer(question: str, contexts: list[str]) -> str:
    question_tokens = _tokens(question)
    candidates: list[tuple[int, int, str]] = []
    for context_index, content in enumerate(contexts):
        for sentence in _SENTENCE_SPLIT.split(content):
            sentence = sentence.strip()
            if not sentence:
                continue
            score = len(question_tokens & _tokens(sentence))
            candidates.append((score, -context_index, sentence))
    candidates.sort(reverse=True)
    selected = [sentence for _, _, sentence in candidates[:3]]
    return "\n".join(selected)[:1500] if selected else _NO_RELIABLE_KNOWLEDGE


@dataclass(frozen=True, slots=True)
class _GroundedHit:
    hit: SearchHit
    normalized_text: str
    answer_content: str
    locator: SourceLocator


class QAService:
    def __init__(
        self,
        settings: Settings,
        gateway: ModelGateway,
        *,
        retrieval: RetrievalService | None = None,
        authorization: AuthorizationService | None = None,
    ) -> None:
        self.settings = settings
        self.gateway = gateway
        self.retrieval = retrieval or RetrievalService(settings, gateway)
        self.authorization = authorization or AuthorizationService()

    async def _insufficient(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: QARequest,
        reason: str,
        commit: bool,
    ) -> QAResponseData:
        question_hash = text_sha256(payload.question)
        add_audit_event(
            session,
            context=context,
            event_type="knowledge.qa",
            resource_type="knowledge_object",
            resource_id=None,
            action="answer",
            authorization_decision_id=payload.authorization_decision_id,
            metadata={
                "question_hash": question_hash,
                "source_count": 0,
                "mode": "insufficient_evidence",
                "reason": reason,
            },
        )
        if commit:
            await session.commit()
        return QAResponseData(
            answer=_NO_RELIABLE_KNOWLEDGE,
            citations=[],
            confidence=0.0,
            insufficient_evidence=True,
            needs_confirmation=False,
            warnings=["没有通过权限、状态、来源和相似度校验的正式知识"],
            mode="extractive_fallback",
            generated_at=datetime.now(UTC),
        )

    @staticmethod
    def _ground_hit(hit: SearchHit) -> _GroundedHit | None:
        knowledge_object = hit.knowledge_object
        locator = SourceLocator.model_validate(hit.source_locator)
        if (
            knowledge_object is None
            or locator.meeting_id is None
            or locator.candidate_id is None
            or locator.segment_id is None
            or locator.meeting_id != knowledge_object.meeting_id
            or locator.candidate_id != knowledge_object.source_candidate_id
            or locator.segment_id not in knowledge_object.source_segment_ids
        ):
            return None
        normalized_text = canonicalize_knowledge_object(
            object_type=knowledge_object.object_type.value,
            title=knowledge_object.title,
            content=knowledge_object.content,
            owner=knowledge_object.owner,
            due_at=knowledge_object.due_at,
        )
        if knowledge_object_content_hash(normalized_text) != hit.source_content_hash:
            return None
        return _GroundedHit(
            hit=hit,
            normalized_text=normalized_text,
            answer_content=knowledge_object.content,
            locator=locator,
        )

    async def _revalidate_sources(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: QARequest,
        grounded: list[_GroundedHit],
    ) -> None:
        index_ids = [item.hit.knowledge_index_id for item in grounded]
        rows = (
            await session.execute(
                sa.select(KnowledgeChunkIndex, KnowledgeObject)
                .execution_options(populate_existing=True)
                .join(KnowledgeObject, KnowledgeObject.id == KnowledgeChunkIndex.object_id)
                .where(
                    KnowledgeChunkIndex.vault_id == context.vault_id,
                    KnowledgeChunkIndex.id.in_(index_ids),
                    KnowledgeChunkIndex.is_active.is_(True),
                    KnowledgeObject.vault_id == context.vault_id,
                    KnowledgeObject.is_active.is_(True),
                    KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
                    KnowledgeObject.row_version == KnowledgeChunkIndex.object_version,
                )
            )
        ).all()
        current = {index.id: (index, knowledge_object) for index, knowledge_object in rows}
        for item in grounded:
            pair = current.get(item.hit.knowledge_index_id)
            if pair is None:
                raise ConflictError(
                    code="SOURCE_VERSION_MISMATCH",
                    message="回答生成期间正式知识索引已经失效",
                )
            index, knowledge_object = pair
            if index.source_content_hash != item.hit.source_content_hash or not may_access_item(
                context,
                classification=knowledge_object.classification,
                project_id=knowledge_object.project_id,
                requested_project_id=payload.project_id,
                requested_max=payload.filters.classification_max,
            ):
                raise ConflictError(
                    code="SOURCE_VERSION_MISMATCH",
                    message="回答生成期间正式知识版本或授权已经变化",
                )

    async def answer(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: QARequest,
        commit: bool = True,
    ) -> QAResponseData:
        authorization_scope = await self.authorization.authorize_question(
            session,
            context=context,
            profile_id=payload.authorization_profile_id,
            external_mode=payload.external_mode,
            requested_project_id=payload.project_id,
            question=payload.question,
        )
        if authorization_scope is not None:
            requested_types = set(payload.filters.object_types)
            effective_types = (
                requested_types & authorization_scope.allowed_object_types
                if requested_types
                else set(authorization_scope.allowed_object_types)
            )
            if not effective_types:
                raise AppError(
                    code="KNOWLEDGE_OUT_OF_SCOPE",
                    message="The requested knowledge types are outside the authorization card.",
                    status_code=403,
                )
            requested_max = payload.filters.classification_max
            effective_max = authorization_scope.classification_max
            if requested_max is not None and classification_rank(
                requested_max
            ) < classification_rank(effective_max):
                effective_max = requested_max
            payload = payload.model_copy(
                update={
                    "project_id": authorization_scope.project_id,
                    "authorization_decision_id": authorization_scope.decision_id,
                    "provider_policy": authorization_scope.provider_policy,
                    "filters": payload.filters.model_copy(
                        update={
                            "object_types": sorted(effective_types),
                            "classification_max": effective_max,
                        }
                    ),
                }
            )
        elif payload.authorization_decision_id is None:
            payload = payload.model_copy(update={"authorization_decision_id": uuid4()})
        assert payload.authorization_decision_id is not None
        search = await self.retrieval.search(
            session,
            context=context,
            payload=SearchRequest(
                query=payload.question,
                project_id=payload.project_id,
                top_k=payload.top_k,
                query_embedding=payload.query_embedding,
                embedding_model=payload.embedding_model,
                provider_policy=payload.provider_policy,
                filters=payload.filters,
                authorization_decision_id=payload.authorization_decision_id,
            ),
            commit=commit,
        )
        minimum_score = (
            self.settings.qa_lexical_min_similarity
            if search.retrieval_mode == "lexical"
            else self.settings.qa_min_similarity
        )
        grounded = [
            grounded_hit
            for hit in search.hits
            if hit.score >= minimum_score
            and (grounded_hit := self._ground_hit(hit)) is not None
        ]
        if authorization_scope is not None and grounded:
            allowed_segment_ids = await self.authorization.allowed_segment_ids(
                session,
                context=context,
                scope=authorization_scope,
                segment_ids=[item.locator.segment_id for item in grounded],
            )
            scoped_grounded = [
                item for item in grounded if item.locator.segment_id in allowed_segment_ids
            ]
            if not scoped_grounded:
                raise AppError(
                    code="PERSON_OUT_OF_SCOPE",
                    message=(
                        "The available knowledge belongs to people outside the authorization card."
                    ),
                    status_code=403,
                )
            grounded = scoped_grounded
        if not grounded:
            return await self._insufficient(
                session,
                context=context,
                payload=payload,
                reason="no_reliable_retrieval",
                commit=commit,
            )

        classifications = {
            item.hit.knowledge_object.classification
            for item in grounded
            if item.hit.knowledge_object is not None
        }
        use_model = (
            payload.provider_policy == ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY
            and not isinstance(self.gateway, DisabledModelGateway)
        )
        warnings = ["回答上下文仅由本次检索到的正式知识生成"]
        if use_model:
            privacy = await session.scalar(
                sa.select(PrivacySettings).where(
                    PrivacySettings.vault_id == context.vault_id
                )
            )
            if privacy is not None and not privacy.allow_third_party_model:
                use_model = False
                warnings.append("隐私设置已禁止第三方模型，返回本地证据摘录")
        if use_model and Classification.L3 in classifications:
            use_model = False
            warnings.append("L3 知识仅返回本地证据摘录，不进入第三方模型上下文")

        await self._revalidate_sources(
            session,
            context=context,
            payload=payload,
            grounded=grounded,
        )
        if authorization_scope is not None:
            await self.authorization.revalidate(
                session,
                context=context,
                scope=authorization_scope,
            )

        if use_model:
            output = await self.gateway.answer(
                question=payload.question,
                contexts=[item.normalized_text for item in grounded],
            )
            answer = output.answer
            mode = "model"
            needs_confirmation = True
            warnings.append(f"回答由模型 {output.model} 基于检索证据生成")
        else:
            answer = _extractive_answer(
                payload.question,
                [item.answer_content for item in grounded],
            )
            mode = "extractive_fallback"
            needs_confirmation = False
            warnings.append("未启用外部问答模型，返回检索证据摘录")

        # Re-check the exact index generation and authorization after answer
        # construction for both model and extractive modes.  A result whose
        # source was retired or reclassified mid-turn must never be published.
        await self._revalidate_sources(
            session,
            context=context,
            payload=payload,
            grounded=grounded,
        )
        if authorization_scope is not None:
            await self.authorization.revalidate(
                session,
                context=context,
                scope=authorization_scope,
            )

        citations = [
            QACitation(
                knowledge_index_id=item.hit.knowledge_index_id,
                knowledge_object_id=item.hit.object_id,
                meeting_id=item.locator.meeting_id,
                candidate_id=item.locator.candidate_id,
                segment_id=item.locator.segment_id,
                similarity=item.hit.score,
                source_ref=item.hit.source_ref,
                source_locator=item.locator,
                source_content_hash=item.hit.source_content_hash,
            )
            for item in grounded
        ]
        question_hash = text_sha256(payload.question)
        add_audit_event(
            session,
            context=context,
            event_type="knowledge.qa",
            resource_type="knowledge_object",
            resource_id=None,
            action="answer",
            authorization_decision_id=payload.authorization_decision_id,
            metadata={
                "question_hash": question_hash,
                "source_count": len(citations),
                "source_ids": [str(item.knowledge_object_id) for item in citations],
                "mode": mode,
            },
        )
        if commit:
            await session.commit()
        return QAResponseData(
            answer=answer,
            citations=citations,
            confidence=max(item.similarity for item in citations),
            insufficient_evidence=False,
            needs_confirmation=(
                needs_confirmation
                or (
                    authorization_scope.require_confirmation
                    if authorization_scope is not None
                    else False
                )
            ),
            warnings=warnings,
            mode=mode,
            generated_at=datetime.now(UTC),
            authorization_profile_id=(
                authorization_scope.profile_id if authorization_scope is not None else None
            ),
            authorization_profile_version=(
                authorization_scope.profile_version if authorization_scope is not None else None
            ),
        )
