from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.db.base import utc_now
from app.models.authorization import AuthorizationDecision, ProjectAuthorizationProfile
from app.models.enums import (
    AuthorizationProfileStatus,
    Classification,
    KnowledgeIndexStatus,
    ProviderPolicy,
)
from app.models.knowledge import KnowledgeObject
from app.models.people import Person, SpeakerIdentityBinding
from app.models.transcription import TranscriptSegment
from app.schemas.authorization import (
    ProjectAuthorizationCreate,
    ProjectAuthorizationListRead,
    ProjectAuthorizationPatch,
    ProjectAuthorizationPreviewRead,
    ProjectAuthorizationRead,
)
from app.services.access import (
    AccessContext,
    ActorRole,
    classification_rank,
)
from app.services.audit import add_audit_event
from app.services.utils import text_sha256

_CURSOR_KIND = "project_authorizations"


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@dataclass(frozen=True, slots=True)
class AuthorizationScope:
    profile_id: UUID
    profile_version: int
    project_id: UUID
    classification_max: Classification
    allowed_object_types: frozenset[str]
    allowed_person_ids: frozenset[UUID]
    provider_policy: ProviderPolicy
    require_citations: bool
    require_confirmation: bool
    decision_id: UUID


def _to_read(profile: ProjectAuthorizationProfile) -> ProjectAuthorizationRead:
    return ProjectAuthorizationRead(
        id=profile.id,
        vault_id=profile.vault_id,
        project_id=profile.project_id,
        name=profile.name,
        status=profile.status,
        classification_max=profile.classification_max,
        allowed_object_types=list(profile.allowed_object_types),
        allowed_person_ids=[UUID(str(item)) for item in profile.allowed_person_ids],
        forbidden_topics=list(profile.forbidden_topics),
        allowed_provider_policy=profile.allowed_provider_policy,
        require_citations=profile.require_citations,
        require_confirmation=profile.require_confirmation,
        row_version=profile.row_version,
        created_by=profile.created_by,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
        deleted_at=profile.deleted_at,
    )


class AuthorizationService:
    @staticmethod
    def _assert_scope(
        context: AccessContext,
        *,
        project_id: UUID,
        classification_max: Classification,
    ) -> None:
        if context.actor_role not in {
            ActorRole.OWNER,
            ActorRole.PROJECT_MEMBER,
            ActorRole.SERVICE,
        }:
            raise PermissionDeniedError("The current identity cannot modify authorization cards.")
        if classification_rank(classification_max) > classification_rank(
            context.classification_ceiling
        ):
            raise PermissionDeniedError(
                "Authorization classification cannot exceed the operator ceiling."
            )
        if context.actor_role == ActorRole.PROJECT_MEMBER and context.project_id != project_id:
            raise PermissionDeniedError("The authorization project is outside the current scope.")

    async def _validate_people(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        project_id: UUID,
        person_ids: list[UUID],
    ) -> None:
        if not person_ids:
            return
        rows = list(
            (
                await session.scalars(
                    sa.select(Person).where(
                        Person.vault_id == context.vault_id,
                        Person.id.in_(person_ids),
                        Person.project_id == project_id,
                        Person.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        if len({item.id for item in rows}) != len(set(person_ids)):
            raise AppError(
                code="AUTHORIZATION_PERSON_SCOPE_INVALID",
                message="Every allowed person must be active in the authorization project.",
                status_code=422,
            )

    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: ProjectAuthorizationCreate,
    ) -> ProjectAuthorizationRead:
        self._assert_scope(
            context,
            project_id=payload.project_id,
            classification_max=payload.classification_max,
        )
        await self._validate_people(
            session,
            context=context,
            project_id=payload.project_id,
            person_ids=payload.allowed_person_ids,
        )
        profile = ProjectAuthorizationProfile(
            vault_id=context.vault_id,
            project_id=payload.project_id,
            name=payload.name,
            status=AuthorizationProfileStatus.DRAFT,
            classification_max=payload.classification_max,
            allowed_object_types=payload.allowed_object_types,
            allowed_person_ids=[str(item) for item in payload.allowed_person_ids],
            forbidden_topics=payload.forbidden_topics,
            allowed_provider_policy=payload.allowed_provider_policy,
            require_citations=payload.require_citations,
            require_confirmation=payload.require_confirmation,
            created_by=context.actor_id,
        )
        session.add(profile)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="project_authorization.created",
            resource_type="project_authorization_profile",
            resource_id=profile.id,
            action="create",
            classification=profile.classification_max,
            metadata={
                "project_id": str(profile.project_id),
                "allowed_object_type_count": len(profile.allowed_object_types),
                "allowed_person_count": len(profile.allowed_person_ids),
                "forbidden_topic_count": len(profile.forbidden_topics),
            },
        )
        await session.commit()
        await session.refresh(profile)
        return _to_read(profile)

    async def _get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
        include_deleted: bool = False,
        for_update: bool = False,
    ) -> ProjectAuthorizationProfile:
        predicates: list[sa.ColumnElement[bool]] = [
            ProjectAuthorizationProfile.id == profile_id,
            ProjectAuthorizationProfile.vault_id == context.vault_id,
            ProjectAuthorizationProfile.classification_max.in_(
                [
                    item
                    for item in Classification
                    if classification_rank(item)
                    <= classification_rank(context.classification_ceiling)
                ]
            ),
        ]
        if context.actor_role == ActorRole.PROJECT_MEMBER:
            predicates.append(ProjectAuthorizationProfile.project_id == context.project_id)
        if not include_deleted:
            predicates.append(ProjectAuthorizationProfile.deleted_at.is_(None))
        statement = sa.select(ProjectAuthorizationProfile).where(*predicates)
        if for_update:
            statement = statement.with_for_update()
        profile = await session.scalar(statement)
        if profile is None:
            raise NotFoundError("Project authorization profile", profile_id)
        return profile

    async def require_active_profile(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
    ) -> ProjectAuthorizationProfile:
        profile = await self._get(
            session,
            context=context,
            profile_id=profile_id,
        )
        if profile.status != AuthorizationProfileStatus.ACTIVE:
            raise AppError(
                code="AUTHORIZATION_PROFILE_INACTIVE",
                message="The selected authorization card is inactive.",
                status_code=409,
            )
        return profile

    async def revalidate_session_profile(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
        expected_version: int,
    ) -> ProjectAuthorizationProfile:
        profile = await session.scalar(
            sa.select(ProjectAuthorizationProfile)
            .execution_options(populate_existing=True)
            .where(
                ProjectAuthorizationProfile.id == profile_id,
                ProjectAuthorizationProfile.vault_id == context.vault_id,
            )
        )
        if (
            profile is None
            or profile.deleted_at is not None
            or profile.status != AuthorizationProfileStatus.ACTIVE
        ):
            raise AppError(
                code="AUTHORIZATION_PROFILE_INACTIVE",
                message="The selected authorization card is inactive.",
                status_code=409,
            )
        if profile.row_version != expected_version:
            raise ConflictError(
                code="AUTHORIZATION_VERSION_CHANGED",
                message="The authorization card changed after the session started.",
            )
        return profile

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
    ) -> ProjectAuthorizationRead:
        return _to_read(await self._get(session, context=context, profile_id=profile_id))

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        project_id: UUID | None,
        status: AuthorizationProfileStatus | None,
        limit: int,
        cursor: str | None,
    ) -> ProjectAuthorizationListRead:
        allowed = [
            item
            for item in Classification
            if classification_rank(item) <= classification_rank(context.classification_ceiling)
        ]
        predicates: list[sa.ColumnElement[bool]] = [
            ProjectAuthorizationProfile.vault_id == context.vault_id,
            ProjectAuthorizationProfile.deleted_at.is_(None),
            ProjectAuthorizationProfile.classification_max.in_(allowed),
        ]
        if context.actor_role == ActorRole.PROJECT_MEMBER:
            predicates.append(ProjectAuthorizationProfile.project_id == context.project_id)
        if project_id is not None:
            predicates.append(ProjectAuthorizationProfile.project_id == project_id)
        if status is not None:
            predicates.append(ProjectAuthorizationProfile.status == status)
        if cursor is not None:
            created_at, item_id = decode_timestamp_cursor(cursor, kind=_CURSOR_KIND)
            predicates.append(
                sa.or_(
                    ProjectAuthorizationProfile.created_at < created_at,
                    sa.and_(
                        ProjectAuthorizationProfile.created_at == created_at,
                        ProjectAuthorizationProfile.id < item_id,
                    ),
                )
            )
        profiles = list(
            (
                await session.scalars(
                    sa.select(ProjectAuthorizationProfile)
                    .where(*predicates)
                    .order_by(
                        ProjectAuthorizationProfile.created_at.desc(),
                        ProjectAuthorizationProfile.id.desc(),
                    )
                    .limit(limit + 1)
                )
            ).all()
        )
        page = profiles[:limit]
        next_cursor = None
        if len(profiles) > limit and page:
            next_cursor = encode_timestamp_cursor(
                kind=_CURSOR_KIND,
                timestamp=page[-1].created_at,
                item_id=page[-1].id,
            )
        return ProjectAuthorizationListRead(
            items=[_to_read(profile) for profile in page],
            next_cursor=next_cursor,
        )

    @staticmethod
    def _assert_version(
        profile: ProjectAuthorizationProfile,
        expected_version: int,
    ) -> None:
        if profile.row_version != expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="The authorization version does not match expected_version.",
                details={
                    "expected_version": expected_version,
                    "current_version": profile.row_version,
                },
            )

    async def update(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
        payload: ProjectAuthorizationPatch,
    ) -> ProjectAuthorizationRead:
        profile = await self._get(
            session,
            context=context,
            profile_id=profile_id,
            for_update=True,
        )
        self._assert_version(profile, payload.expected_version)
        fields = payload.model_fields_set - {"expected_version"}
        target_classification = (
            payload.classification_max
            if "classification_max" in fields
            else profile.classification_max
        )
        assert target_classification is not None
        self._assert_scope(
            context,
            project_id=profile.project_id,
            classification_max=target_classification,
        )
        if "allowed_person_ids" in fields:
            assert payload.allowed_person_ids is not None
            await self._validate_people(
                session,
                context=context,
                project_id=profile.project_id,
                person_ids=payload.allowed_person_ids,
            )
        for field in fields:
            value = getattr(payload, field)
            if field == "allowed_person_ids":
                value = [str(item) for item in value]
            setattr(profile, field, value)
        add_audit_event(
            session,
            context=context,
            event_type="project_authorization.updated",
            resource_type="project_authorization_profile",
            resource_id=profile.id,
            action="update",
            classification=target_classification,
            metadata={"fields": sorted(fields)},
        )
        await session.commit()
        await session.refresh(profile)
        return _to_read(profile)

    async def set_status(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
        expected_version: int,
        target: AuthorizationProfileStatus,
    ) -> ProjectAuthorizationRead:
        profile = await self._get(
            session,
            context=context,
            profile_id=profile_id,
            for_update=True,
        )
        self._assert_version(profile, expected_version)
        self._assert_scope(
            context,
            project_id=profile.project_id,
            classification_max=profile.classification_max,
        )
        if target == AuthorizationProfileStatus.ACTIVE and not profile.allowed_object_types:
            raise ConflictError(
                code="AUTHORIZATION_WHITELIST_EMPTY",
                message="An authorization card needs at least one allowed object type.",
            )
        profile.status = target
        action = "activate" if target == AuthorizationProfileStatus.ACTIVE else "deactivate"
        add_audit_event(
            session,
            context=context,
            event_type=f"project_authorization.{action}d",
            resource_type="project_authorization_profile",
            resource_id=profile.id,
            action=action,
            classification=profile.classification_max,
            metadata={"status": target.value},
        )
        await session.commit()
        await session.refresh(profile)
        return _to_read(profile)

    async def delete(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
        expected_version: int,
    ) -> ProjectAuthorizationRead:
        profile = await self._get(
            session,
            context=context,
            profile_id=profile_id,
            for_update=True,
        )
        self._assert_version(profile, expected_version)
        self._assert_scope(
            context,
            project_id=profile.project_id,
            classification_max=profile.classification_max,
        )
        profile.status = AuthorizationProfileStatus.INACTIVE
        profile.deleted_at = utc_now()
        add_audit_event(
            session,
            context=context,
            event_type="project_authorization.deleted",
            resource_type="project_authorization_profile",
            resource_id=profile.id,
            action="soft_delete",
            classification=profile.classification_max,
        )
        await session.commit()
        await session.refresh(profile)
        return _to_read(profile)

    async def preview(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID,
    ) -> ProjectAuthorizationPreviewRead:
        profile = await self._get(session, context=context, profile_id=profile_id)
        allowed_classifications = [
            item
            for item in Classification
            if classification_rank(item)
            <= min(
                classification_rank(profile.classification_max),
                classification_rank(context.classification_ceiling),
            )
        ]
        base = [
            KnowledgeObject.vault_id == context.vault_id,
            KnowledgeObject.project_id == profile.project_id,
            KnowledgeObject.is_active.is_(True),
            KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
            KnowledgeObject.object_type.in_(profile.allowed_object_types),
        ]
        accessible = int(
            await session.scalar(
                sa.select(sa.func.count(KnowledgeObject.id)).where(
                    *base,
                    KnowledgeObject.classification.in_(allowed_classifications),
                )
            )
            or 0
        )
        blocked_classification = int(
            await session.scalar(
                sa.select(sa.func.count(KnowledgeObject.id)).where(
                    *base,
                    KnowledgeObject.classification.not_in(allowed_classifications),
                )
            )
            or 0
        )
        topic_patterns = [f"%{_escape_like(topic)}%" for topic in profile.forbidden_topics]
        topic_predicates = [
            sa.or_(
                KnowledgeObject.title.ilike(pattern, escape="\\"),
                KnowledgeObject.content.ilike(pattern, escape="\\"),
            )
            for pattern in topic_patterns
        ]
        blocked_topics = (
            int(
                await session.scalar(
                    sa.select(sa.func.count(KnowledgeObject.id)).where(
                        *base,
                        sa.or_(*topic_predicates),
                    )
                )
                or 0
            )
            if topic_predicates
            else 0
        )
        person_ids = [UUID(str(item)) for item in profile.allowed_person_ids]
        accessible_people = (
            int(
                await session.scalar(
                    sa.select(sa.func.count(Person.id)).where(
                        Person.vault_id == context.vault_id,
                        Person.project_id == profile.project_id,
                        Person.id.in_(person_ids),
                        Person.deleted_at.is_(None),
                        Person.classification.in_(allowed_classifications),
                    )
                )
                or 0
            )
            if person_ids
            else 0
        )
        warnings: list[str] = []
        if profile.status != AuthorizationProfileStatus.ACTIVE:
            warnings.append("This authorization card is not active.")
        if profile.allowed_provider_policy == ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY:
            warnings.append("Approved third-party providers may receive filtered context.")
        if not profile.allowed_person_ids:
            warnings.append("No named people are explicitly allowed.")
        if profile.require_confirmation:
            warnings.append("Every answer requires human confirmation.")
        return ProjectAuthorizationPreviewRead(
            accessible_knowledge_count=max(accessible - blocked_topics, 0),
            accessible_person_count=accessible_people,
            blocked_by_classification_count=blocked_classification,
            blocked_by_forbidden_topic_count=blocked_topics,
            provider_policy=profile.allowed_provider_policy,
            risk_warnings=warnings,
        )

    async def authorize_question(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        profile_id: UUID | None,
        external_mode: bool,
        requested_project_id: UUID | None,
        question: str,
    ) -> AuthorizationScope | None:
        if profile_id is None:
            if external_mode:
                raise AppError(
                    code="AUTHORIZATION_PROFILE_REQUIRED",
                    message="External answers require an active authorization card.",
                    status_code=422,
                )
            return None
        profile = await self._get(
            session,
            context=context,
            profile_id=profile_id,
        )
        if profile.status != AuthorizationProfileStatus.ACTIVE:
            raise AppError(
                code="AUTHORIZATION_PROFILE_INACTIVE",
                message="The selected authorization card is inactive.",
                status_code=409,
            )
        if requested_project_id is not None and requested_project_id != profile.project_id:
            raise AppError(
                code="KNOWLEDGE_OUT_OF_SCOPE",
                message="The requested project is outside the authorization card.",
                status_code=403,
            )
        self._assert_scope(
            context,
            project_id=profile.project_id,
            classification_max=profile.classification_max,
        )
        question_folded = question.casefold()
        forbidden = any(
            topic.strip() and topic.strip().casefold() in question_folded
            for topic in profile.forbidden_topics
        )
        decision = AuthorizationDecision(
            vault_id=context.vault_id,
            profile_id=profile.id,
            profile_version=profile.row_version,
            question_hash=text_sha256(question),
            outcome="denied" if forbidden else "allowed",
            reason_code="QUESTION_TOPIC_FORBIDDEN" if forbidden else None,
            decision_metadata={"project_id": str(profile.project_id)},
        )
        session.add(decision)
        await session.flush()
        if forbidden:
            add_audit_event(
                session,
                context=context,
                event_type="project_authorization.question_denied",
                resource_type="project_authorization_profile",
                resource_id=profile.id,
                action="deny",
                outcome="denied",
                classification=profile.classification_max,
                authorization_decision_id=decision.id,
                metadata={
                    "question_hash": decision.question_hash,
                    "reason_code": "QUESTION_TOPIC_FORBIDDEN",
                },
            )
            await session.commit()
            raise AppError(
                code="QUESTION_TOPIC_FORBIDDEN",
                message="The question matches a forbidden topic.",
                status_code=403,
            )
        return AuthorizationScope(
            profile_id=profile.id,
            profile_version=profile.row_version,
            project_id=profile.project_id,
            classification_max=profile.classification_max,
            allowed_object_types=frozenset(profile.allowed_object_types),
            allowed_person_ids=frozenset(UUID(str(item)) for item in profile.allowed_person_ids),
            provider_policy=profile.allowed_provider_policy,
            require_citations=profile.require_citations,
            require_confirmation=profile.require_confirmation,
            decision_id=decision.id,
        )

    async def revalidate(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        scope: AuthorizationScope,
    ) -> None:
        profile = await session.scalar(
            sa.select(ProjectAuthorizationProfile)
            .execution_options(populate_existing=True)
            .where(
                ProjectAuthorizationProfile.id == scope.profile_id,
                ProjectAuthorizationProfile.vault_id == context.vault_id,
            )
        )
        if (
            profile is None
            or profile.deleted_at is not None
            or profile.status != AuthorizationProfileStatus.ACTIVE
            or profile.row_version != scope.profile_version
        ):
            raise ConflictError(
                code="AUTHORIZATION_VERSION_CHANGED",
                message="The authorization card changed while the answer was being prepared.",
            )

    async def allowed_segment_ids(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        scope: AuthorizationScope,
        segment_ids: list[UUID],
    ) -> set[UUID]:
        if not segment_ids:
            return set()
        rows = (
            await session.execute(
                sa.select(
                    TranscriptSegment.id,
                    SpeakerIdentityBinding.person_id,
                )
                .outerjoin(
                    SpeakerIdentityBinding,
                    sa.and_(
                        SpeakerIdentityBinding.vault_id == context.vault_id,
                        SpeakerIdentityBinding.meeting_id == TranscriptSegment.meeting_id,
                        SpeakerIdentityBinding.speaker_label
                        == sa.func.coalesce(
                            sa.func.nullif(sa.func.trim(TranscriptSegment.speaker), ""),
                            "speaker_1",
                        ),
                    ),
                )
                .where(TranscriptSegment.id.in_(segment_ids))
            )
        ).all()
        return {
            segment_id
            for segment_id, person_id in rows
            if person_id is None or person_id in scope.allowed_person_ids
        }
