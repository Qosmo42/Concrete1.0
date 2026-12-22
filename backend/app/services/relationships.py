from __future__ import annotations

import hashlib
from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.db.base import utc_now
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.enums import (
    Classification,
    RelationshipReviewStatus,
    RelationshipType,
)
from app.models.meeting import Meeting
from app.models.people import Person
from app.models.relationships import PersonRelationship, RelationshipEvidence
from app.models.transcription import TranscriptSegment
from app.schemas.relationships import (
    RelationshipCreate,
    RelationshipDetailRead,
    RelationshipEvidenceCreate,
    RelationshipEvidenceRead,
    RelationshipGraphEdge,
    RelationshipGraphNode,
    RelationshipGraphRead,
    RelationshipListRead,
    RelationshipPatch,
    RelationshipRead,
)
from app.services.access import (
    AccessContext,
    ActorRole,
    allowed_classifications,
    classification_rank,
    may_access_item,
    sql_scope_predicates,
)
from app.services.audit import add_audit_event

_CURSOR_KIND = "person_relationships"


def _assert_mutable_scope(
    context: AccessContext,
    *,
    project_id: UUID,
    classification: Classification,
) -> None:
    if context.actor_role not in {
        ActorRole.OWNER,
        ActorRole.PROJECT_MEMBER,
        ActorRole.SERVICE,
    }:
        raise PermissionDeniedError("The current identity cannot modify relationships.")
    if not may_access_item(
        context,
        project_id=project_id,
        classification=classification,
        requested_project_id=project_id,
    ):
        raise PermissionDeniedError("The relationship scope is outside the authorization.")


def _meeting_access_predicates(context: AccessContext) -> list[sa.ColumnElement[bool]]:
    predicates: list[sa.ColumnElement[bool]] = [
        Meeting.vault_id == context.vault_id,
        Meeting.classification.in_(allowed_classifications(context)),
    ]
    if context.actor_role == ActorRole.PROJECT_MEMBER:
        if context.project_id is None:
            predicates.append(sa.false())
        else:
            predicates.append(Meeting.project_id == context.project_id)
    return predicates


def _all_evidence_accessible(context: AccessContext) -> sa.ColumnElement[bool]:
    inaccessible = (
        sa.select(RelationshipEvidence.id)
        .join(Meeting, Meeting.id == RelationshipEvidence.meeting_id)
        .where(
            RelationshipEvidence.relationship_id == PersonRelationship.id,
            sa.and_(*_meeting_access_predicates(context)).is_not(sa.true()),
        )
        .correlate(PersonRelationship)
        .exists()
    )
    return sa.not_(inaccessible)


class RelationshipService:
    @staticmethod
    def _visible_person_name(
        context: AccessContext,
        person: Person | None,
    ) -> str | None:
        """Expose a display name only when that person is independently visible.

        A relationship may be visible because its evidence is accessible, but
        that must not become a shortcut for disclosing a more restricted person
        profile. The UUID remains available for stable links and audit trails.
        """

        if person is None or person.deleted_at is not None:
            return None
        if not may_access_item(
            context,
            project_id=person.project_id,
            classification=person.classification,
        ):
            return None
        return person.display_name

    @classmethod
    def _to_read(
        cls,
        item: PersonRelationship,
        *,
        context: AccessContext,
    ) -> RelationshipRead:
        return RelationshipRead(
            id=item.id,
            vault_id=item.vault_id,
            project_id=item.project_id,
            source_person_id=item.source_person_id,
            source_person_name=cls._visible_person_name(
                context,
                item.source_person,
            ),
            target_person_id=item.target_person_id,
            target_person_name=cls._visible_person_name(
                context,
                item.target_person,
            ),
            relationship_type=item.relationship_type,
            title=item.title,
            description=item.description,
            classification=item.classification,
            review_status=item.review_status,
            confidence=item.confidence,
            valid_from=item.valid_from,
            valid_until=item.valid_until,
            row_version=item.row_version,
            created_by=item.created_by,
            created_at=item.created_at,
            updated_at=item.updated_at,
            deleted_at=item.deleted_at,
            evidence_count=len(item.evidence),
        )

    @classmethod
    def _to_detail(
        cls,
        item: PersonRelationship,
        *,
        context: AccessContext,
    ) -> RelationshipDetailRead:
        return RelationshipDetailRead(
            **cls._to_read(item, context=context).model_dump(),
            evidence=[
                RelationshipEvidenceRead.model_validate(evidence) for evidence in item.evidence
            ],
        )

    async def _validate_people(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        source_person_id: UUID,
        target_person_id: UUID,
        project_id: UUID,
    ) -> None:
        if source_person_id == target_person_id:
            raise AppError(
                code="RELATIONSHIP_SELF_REFERENCE",
                message="A person cannot have a relationship to itself.",
                status_code=422,
            )
        people = list(
            (
                await session.scalars(
                    sa.select(Person).where(
                        Person.vault_id == context.vault_id,
                        Person.id.in_([source_person_id, target_person_id]),
                        Person.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        if len(people) != 2:
            raise AppError(
                code="RELATIONSHIP_PERSON_NOT_FOUND",
                message="One or both relationship people are unavailable.",
                status_code=422,
            )
        if any(person.project_id != project_id for person in people):
            raise ConflictError(
                code="CROSS_PROJECT_RELATIONSHIP_FORBIDDEN",
                message="Both people must belong to the relationship project.",
            )

    async def _validate_evidence(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        project_id: UUID,
        relationship_classification: Classification,
        evidence: RelationshipEvidenceCreate,
    ) -> None:
        row = (
            await session.execute(
                sa.select(Meeting, MeetingAnalysis, AnalysisCandidate, TranscriptSegment)
                .join(MeetingAnalysis, MeetingAnalysis.meeting_id == Meeting.id)
                .join(
                    AnalysisCandidate,
                    AnalysisCandidate.analysis_id == MeetingAnalysis.id,
                )
                .join(
                    TranscriptSegment,
                    TranscriptSegment.meeting_id == Meeting.id,
                )
                .where(
                    Meeting.id == evidence.meeting_id,
                    Meeting.vault_id == context.vault_id,
                    MeetingAnalysis.meeting_id == evidence.meeting_id,
                    AnalysisCandidate.id == evidence.candidate_id,
                    AnalysisCandidate.vault_id == context.vault_id,
                    TranscriptSegment.id == evidence.segment_id,
                )
            )
        ).one_or_none()
        if row is None:
            raise AppError(
                code="RELATIONSHIP_EVIDENCE_INVALID",
                message="The evidence must reference a real meeting, candidate, and segment.",
                status_code=422,
            )
        meeting, _analysis, candidate, segment = row
        if meeting.project_id != project_id:
            raise ConflictError(
                code="RELATIONSHIP_EVIDENCE_PROJECT_MISMATCH",
                message="Relationship evidence must belong to the same project.",
            )
        if not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
            requested_project_id=project_id,
        ):
            raise NotFoundError("Relationship evidence meeting", evidence.meeting_id)
        if str(segment.id) not in {str(item) for item in candidate.source_segment_ids}:
            raise AppError(
                code="RELATIONSHIP_EVIDENCE_INVALID",
                message="The segment is not a source of the selected candidate.",
                status_code=422,
            )
        if classification_rank(relationship_classification) < classification_rank(
            meeting.classification
        ):
            raise AppError(
                code="RELATIONSHIP_CLASSIFICATION_TOO_LOW",
                message="Relationship classification cannot be below its evidence.",
                status_code=422,
            )
        actual_hash = hashlib.sha256(segment.text.encode("utf-8")).hexdigest()
        if actual_hash != evidence.source_content_hash:
            raise AppError(
                code="RELATIONSHIP_EVIDENCE_HASH_MISMATCH",
                message="The evidence hash does not match the real transcript segment.",
                status_code=422,
            )

    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: RelationshipCreate,
    ) -> RelationshipDetailRead:
        _assert_mutable_scope(
            context,
            project_id=payload.project_id,
            classification=payload.classification,
        )
        await self._validate_people(
            session,
            context=context,
            source_person_id=payload.source_person_id,
            target_person_id=payload.target_person_id,
            project_id=payload.project_id,
        )
        for evidence in payload.evidence:
            await self._validate_evidence(
                session,
                context=context,
                project_id=payload.project_id,
                relationship_classification=payload.classification,
                evidence=evidence,
            )
        item = PersonRelationship(
            vault_id=context.vault_id,
            project_id=payload.project_id,
            source_person_id=payload.source_person_id,
            target_person_id=payload.target_person_id,
            relationship_type=payload.relationship_type,
            title=payload.title,
            description=payload.description,
            classification=payload.classification,
            review_status=RelationshipReviewStatus.NEEDS_REVIEW,
            confidence=payload.confidence,
            valid_from=payload.valid_from,
            valid_until=payload.valid_until,
            created_by=context.actor_id,
        )
        session.add(item)
        await session.flush()
        for evidence in payload.evidence:
            session.add(
                RelationshipEvidence(
                    relationship_id=item.id,
                    meeting_id=evidence.meeting_id,
                    candidate_id=evidence.candidate_id,
                    segment_id=evidence.segment_id,
                    source_content_hash=evidence.source_content_hash,
                )
            )
        add_audit_event(
            session,
            context=context,
            event_type="relationship.created",
            resource_type="person_relationship",
            resource_id=item.id,
            action="create",
            classification=item.classification,
            metadata={
                "project_id": str(item.project_id),
                "evidence_count": len(payload.evidence),
                "origin": payload.origin,
                "review_status": item.review_status.value,
            },
        )
        await session.commit()
        return self._to_detail(
            await self._get_model(
                session,
                context=context,
                relationship_id=item.id,
                include_deleted=False,
            ),
            context=context,
        )

    async def _get_model(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        relationship_id: UUID,
        include_deleted: bool = False,
        for_update: bool = False,
    ) -> PersonRelationship:
        predicates = [
            PersonRelationship.id == relationship_id,
            *sql_scope_predicates(context, PersonRelationship),
            _all_evidence_accessible(context),
        ]
        if not include_deleted:
            predicates.append(PersonRelationship.deleted_at.is_(None))
        statement = (
            sa.select(PersonRelationship)
            .options(
                selectinload(PersonRelationship.evidence),
                selectinload(PersonRelationship.source_person),
                selectinload(PersonRelationship.target_person),
            )
            .where(*predicates)
        )
        if for_update:
            statement = statement.with_for_update()
        item = await session.scalar(statement)
        if item is None:
            raise NotFoundError("Relationship", relationship_id)
        return item

    async def detail(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        relationship_id: UUID,
    ) -> RelationshipDetailRead:
        return self._to_detail(
            await self._get_model(
                session,
                context=context,
                relationship_id=relationship_id,
            ),
            context=context,
        )

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID | None,
        relationship_type: RelationshipType | None,
        project_id: UUID | None,
        review_status: RelationshipReviewStatus | None,
        classification: Classification | None,
        limit: int,
        cursor: str | None,
    ) -> RelationshipListRead:
        predicates: list[sa.ColumnElement[bool]] = [
            PersonRelationship.deleted_at.is_(None),
            *sql_scope_predicates(
                context,
                PersonRelationship,
                requested_project_id=project_id,
            ),
            _all_evidence_accessible(context),
        ]
        if person_id is not None:
            predicates.append(
                sa.or_(
                    PersonRelationship.source_person_id == person_id,
                    PersonRelationship.target_person_id == person_id,
                )
            )
        if relationship_type is not None:
            predicates.append(PersonRelationship.relationship_type == relationship_type)
        if review_status is not None:
            predicates.append(PersonRelationship.review_status == review_status)
        if classification is not None:
            predicates.append(PersonRelationship.classification == classification)
        if cursor is not None:
            created_at, item_id = decode_timestamp_cursor(cursor, kind=_CURSOR_KIND)
            predicates.append(
                sa.or_(
                    PersonRelationship.created_at < created_at,
                    sa.and_(
                        PersonRelationship.created_at == created_at,
                        PersonRelationship.id < item_id,
                    ),
                )
            )
        rows = list(
            (
                await session.scalars(
                    sa.select(PersonRelationship)
                    .options(
                        selectinload(PersonRelationship.evidence),
                        selectinload(PersonRelationship.source_person),
                        selectinload(PersonRelationship.target_person),
                    )
                    .where(*predicates)
                    .order_by(
                        PersonRelationship.created_at.desc(),
                        PersonRelationship.id.desc(),
                    )
                    .limit(limit + 1)
                )
            ).all()
        )
        page = rows[:limit]
        next_cursor = None
        if len(rows) > limit and page:
            next_cursor = encode_timestamp_cursor(
                kind=_CURSOR_KIND,
                timestamp=page[-1].created_at,
                item_id=page[-1].id,
            )
        return RelationshipListRead(
            items=[self._to_read(item, context=context) for item in page],
            next_cursor=next_cursor,
        )

    @staticmethod
    def _assert_version(item: PersonRelationship, expected_version: int) -> None:
        if item.row_version != expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="The relationship version does not match expected_version.",
                details={
                    "expected_version": expected_version,
                    "current_version": item.row_version,
                },
            )

    async def update(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        relationship_id: UUID,
        payload: RelationshipPatch,
    ) -> RelationshipDetailRead:
        item = await self._get_model(
            session,
            context=context,
            relationship_id=relationship_id,
            for_update=True,
        )
        self._assert_version(item, payload.expected_version)
        fields = payload.model_fields_set - {"expected_version"}
        target_classification = (
            payload.classification if "classification" in fields else item.classification
        )
        assert target_classification is not None
        _assert_mutable_scope(
            context,
            project_id=item.project_id,
            classification=target_classification,
        )
        valid_from = payload.valid_from if "valid_from" in fields else item.valid_from
        valid_until = payload.valid_until if "valid_until" in fields else item.valid_until
        if valid_from is not None and valid_until is not None and valid_until < valid_from:
            raise AppError(
                code="RELATIONSHIP_VALIDITY_INVALID",
                message="valid_until must not be earlier than valid_from.",
                status_code=422,
            )
        if "classification" in fields:
            evidence_rows = list(
                (
                    await session.scalars(
                        sa.select(Meeting)
                        .join(
                            RelationshipEvidence,
                            RelationshipEvidence.meeting_id == Meeting.id,
                        )
                        .where(RelationshipEvidence.relationship_id == item.id)
                    )
                ).all()
            )
            if any(
                classification_rank(target_classification)
                < classification_rank(meeting.classification)
                for meeting in evidence_rows
            ):
                raise AppError(
                    code="RELATIONSHIP_CLASSIFICATION_TOO_LOW",
                    message="Relationship classification cannot be below its evidence.",
                    status_code=422,
                )
        for field in fields:
            setattr(item, field, getattr(payload, field))
        add_audit_event(
            session,
            context=context,
            event_type="relationship.updated",
            resource_type="person_relationship",
            resource_id=item.id,
            action="update",
            classification=target_classification,
            metadata={"fields": sorted(fields), "evidence_unchanged": True},
        )
        await session.commit()
        return self._to_detail(
            await self._get_model(
                session,
                context=context,
                relationship_id=item.id,
            ),
            context=context,
        )

    async def set_review_status(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        relationship_id: UUID,
        expected_version: int,
        target: RelationshipReviewStatus,
    ) -> RelationshipDetailRead:
        item = await self._get_model(
            session,
            context=context,
            relationship_id=relationship_id,
            for_update=True,
        )
        self._assert_version(item, expected_version)
        _assert_mutable_scope(
            context,
            project_id=item.project_id,
            classification=item.classification,
        )
        item.review_status = target
        action = "confirm" if target == RelationshipReviewStatus.CONFIRMED else "reject"
        add_audit_event(
            session,
            context=context,
            event_type=f"relationship.{action}ed",
            resource_type="person_relationship",
            resource_id=item.id,
            action=action,
            classification=item.classification,
            metadata={"review_status": target.value},
        )
        await session.commit()
        return self._to_detail(
            await self._get_model(
                session,
                context=context,
                relationship_id=item.id,
            ),
            context=context,
        )

    async def delete(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        relationship_id: UUID,
        expected_version: int,
    ) -> RelationshipDetailRead:
        item = await self._get_model(
            session,
            context=context,
            relationship_id=relationship_id,
            for_update=True,
        )
        self._assert_version(item, expected_version)
        _assert_mutable_scope(
            context,
            project_id=item.project_id,
            classification=item.classification,
        )
        item.deleted_at = utc_now()
        add_audit_event(
            session,
            context=context,
            event_type="relationship.deleted",
            resource_type="person_relationship",
            resource_id=item.id,
            action="soft_delete",
            classification=item.classification,
            metadata={"evidence_retained": True},
        )
        await session.commit()
        return self._to_detail(
            await self._get_model(
                session,
                context=context,
                relationship_id=item.id,
                include_deleted=True,
            ),
            context=context,
        )

    async def graph(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        project_id: UUID | None,
        person_id: UUID | None,
        relationship_type: RelationshipType | None,
        review_status: RelationshipReviewStatus | None,
        occurred_from: datetime | None,
        occurred_until: datetime | None,
        node_limit: int,
        edge_limit: int,
    ) -> RelationshipGraphRead:
        evidence_count = (
            sa.select(sa.func.count(RelationshipEvidence.id))
            .where(RelationshipEvidence.relationship_id == PersonRelationship.id)
            .correlate(PersonRelationship)
            .scalar_subquery()
        )
        latest_occurrence = (
            sa.select(sa.func.max(Meeting.started_at))
            .join(
                RelationshipEvidence,
                RelationshipEvidence.meeting_id == Meeting.id,
            )
            .where(RelationshipEvidence.relationship_id == PersonRelationship.id)
            .correlate(PersonRelationship)
            .scalar_subquery()
        )
        predicates: list[sa.ColumnElement[bool]] = [
            PersonRelationship.deleted_at.is_(None),
            *sql_scope_predicates(
                context,
                PersonRelationship,
                requested_project_id=project_id,
            ),
            _all_evidence_accessible(context),
        ]
        if person_id is not None:
            predicates.append(
                sa.or_(
                    PersonRelationship.source_person_id == person_id,
                    PersonRelationship.target_person_id == person_id,
                )
            )
        if relationship_type is not None:
            predicates.append(PersonRelationship.relationship_type == relationship_type)
        if review_status is None:
            predicates.append(
                PersonRelationship.review_status == RelationshipReviewStatus.CONFIRMED
            )
        else:
            predicates.append(PersonRelationship.review_status == review_status)
        if occurred_from is not None:
            predicates.append(latest_occurrence >= occurred_from)
        if occurred_until is not None:
            predicates.append(latest_occurrence <= occurred_until)
        rows = (
            await session.execute(
                sa.select(PersonRelationship, evidence_count, latest_occurrence)
                .where(*predicates)
                .order_by(sa.desc(latest_occurrence), PersonRelationship.id.desc())
                .limit(edge_limit + 1)
            )
        ).all()
        truncated = len(rows) > edge_limit
        rows = rows[:edge_limit]
        kept: list[tuple[PersonRelationship, int, datetime | None]] = []
        person_ids: set[UUID] = set()
        for item, count, occurred_at in rows:
            candidate_ids = person_ids | {item.source_person_id, item.target_person_id}
            if len(candidate_ids) > node_limit:
                truncated = True
                continue
            person_ids = candidate_ids
            kept.append((item, int(count), occurred_at))
        people = list(
            (
                await session.scalars(
                    sa.select(Person).where(
                        Person.id.in_(person_ids) if person_ids else sa.false(),
                        Person.vault_id == context.vault_id,
                        Person.deleted_at.is_(None),
                        Person.classification.in_(allowed_classifications(context)),
                    )
                )
            ).all()
        )
        visible_ids = {person.id for person in people}
        edges = [
            RelationshipGraphEdge(
                id=item.id,
                source_person_id=item.source_person_id,
                target_person_id=item.target_person_id,
                relationship_type=item.relationship_type,
                review_status=item.review_status,
                classification=item.classification,
                evidence_count=count,
                latest_occurred_at=occurred_at,
                can_open_evidence=True,
            )
            for item, count, occurred_at in kept
            if item.source_person_id in visible_ids and item.target_person_id in visible_ids
        ]
        if len(edges) != len(kept):
            truncated = True
        nodes = [
            RelationshipGraphNode(
                id=person.id,
                display_name=person.display_name,
                project_id=person.project_id,  # relationship validation makes this non-null
                classification=person.classification,
            )
            for person in people
            if person.project_id is not None
        ]
        return RelationshipGraphRead(
            nodes=nodes,
            edges=edges,
            truncated=truncated,
            node_limit=node_limit,
            edge_limit=edge_limit,
        )
