from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.db.base import utc_now
from app.models.enums import Classification
from app.models.meeting import Meeting
from app.models.people import Person, SpeakerIdentityBinding
from app.models.privacy import PrivacySettings
from app.models.transcription import TranscriptSegment
from app.schemas.people import (
    MeetingSpeakersRead,
    PersonAppearanceListRead,
    PersonAppearanceRead,
    PersonCreate,
    PersonDetailRead,
    PersonListRead,
    PersonPatch,
    PersonRead,
    SpeakerIdentityConfirm,
    SpeakerIdentityUnbind,
    SpeakerSummaryRead,
)
from app.services.access import (
    AccessContext,
    ActorRole,
    allowed_classifications,
    may_access_item,
)
from app.services.audit import add_audit_event
from app.services.meeting import MeetingService

_ANONYMOUS_SPEAKER_LABEL = re.compile(
    r"(?i)^(?:(?:speaker|spk|unknown)(?:[ _-]?[0-9]+|[ _-][a-z0-9-]+)"
    r"|发言人[ _-]?[0-9]+)$"
)
_DERIVED_ANONYMOUS_SPEAKER = "speaker_1"
_PERSON_CURSOR_KIND = "people"
_APPEARANCE_CURSOR_KIND = "person_appearances"


def _speaker_label(column: sa.ColumnElement[str | None]) -> sa.ColumnElement[str]:
    """Return the application-owned anonymous label without changing ASR data.

    Some ASR providers only return text.  A stable, per-meeting anonymous label
    lets users confirm that speaker's identity while the persisted ASR speaker
    value remains NULL.  Providers that do return diarization keep their label.
    """

    return sa.func.coalesce(
        sa.func.nullif(sa.func.trim(column), ""),
        _DERIVED_ANONYMOUS_SPEAKER,
    )


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _scope_is_accessible(
    context: AccessContext,
    *,
    project_id: UUID | None,
    classification: Classification,
) -> bool:
    if not may_access_item(
        context,
        project_id=project_id,
        classification=classification,
    ):
        return False
    if context.actor_role == ActorRole.PROJECT_MEMBER:
        return context.project_id is not None and project_id == context.project_id
    return True


def _assert_mutable_scope(
    context: AccessContext,
    *,
    project_id: UUID | None,
    classification: Classification,
) -> None:
    if context.actor_role not in {
        ActorRole.OWNER,
        ActorRole.PROJECT_MEMBER,
        ActorRole.SERVICE,
    }:
        raise PermissionDeniedError("The current identity cannot modify people.")
    if not _scope_is_accessible(
        context,
        project_id=project_id,
        classification=classification,
    ):
        raise PermissionDeniedError("The person scope is outside the current authorization.")


def _meeting_scope_predicates(context: AccessContext) -> list[sa.ColumnElement[bool]]:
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


class PersonService:
    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: PersonCreate,
    ) -> Person:
        classification = payload.classification
        if classification is None:
            privacy = await session.scalar(
                sa.select(PrivacySettings).where(
                    PrivacySettings.vault_id == context.vault_id
                )
            )
            classification = (
                privacy.default_person_classification
                if privacy is not None
                else Classification.L2
            )
        _assert_mutable_scope(
            context,
            project_id=payload.project_id,
            classification=classification,
        )
        person = Person(
            vault_id=context.vault_id,
            display_name=payload.display_name,
            organization=payload.organization,
            title=payload.title,
            notes=payload.notes,
            project_id=payload.project_id,
            classification=classification,
            created_by=context.actor_id,
        )
        session.add(person)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="person.created",
            resource_type="person",
            resource_id=person.id,
            action="create",
            classification=person.classification,
            metadata={"person_id": str(person.id)},
        )
        await session.commit()
        await session.refresh(person)
        return person

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID,
        for_update: bool = False,
    ) -> Person:
        statement = sa.select(Person).where(
            Person.id == person_id,
            Person.vault_id == context.vault_id,
        )
        if for_update:
            statement = statement.with_for_update()
        person = await session.scalar(statement)
        if person is None or not _scope_is_accessible(
            context,
            project_id=person.project_id,
            classification=person.classification,
        ):
            # Do not reveal cross-project or over-classification existence.
            raise NotFoundError("Person", person_id)
        return person

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None,
        keyword: str | None,
        organization: str | None,
        project_id: UUID | None,
        classification: Classification | None,
    ) -> PersonListRead:
        predicates: list[sa.ColumnElement[bool]] = [
            Person.vault_id == context.vault_id,
            Person.deleted_at.is_(None),
            Person.classification.in_(allowed_classifications(context)),
        ]
        if context.actor_role == ActorRole.PROJECT_MEMBER:
            if context.project_id is None:
                predicates.append(sa.false())
            else:
                predicates.append(Person.project_id == context.project_id)
        if project_id is not None:
            predicates.append(Person.project_id == project_id)
        if classification is not None:
            predicates.append(Person.classification == classification)
        if keyword is not None and (normalized_keyword := keyword.strip()):
            predicates.append(
                Person.display_name.ilike(
                    f"%{_escape_like(normalized_keyword)}%",
                    escape="\\",
                )
            )
        if organization is not None and (normalized_org := organization.strip()):
            predicates.append(sa.func.lower(Person.organization) == normalized_org.lower())
        if cursor is not None:
            created_at, item_id = decode_timestamp_cursor(
                cursor,
                kind=_PERSON_CURSOR_KIND,
            )
            predicates.append(
                sa.or_(
                    Person.created_at < created_at,
                    sa.and_(Person.created_at == created_at, Person.id < item_id),
                )
            )

        people = list(
            (
                await session.scalars(
                    sa.select(Person)
                    .where(*predicates)
                    .order_by(Person.created_at.desc(), Person.id.desc())
                    .limit(limit + 1)
                )
            ).all()
        )
        has_more = len(people) > limit
        page = people[:limit]
        next_cursor = None
        if has_more and page:
            next_cursor = encode_timestamp_cursor(
                kind=_PERSON_CURSOR_KIND,
                timestamp=page[-1].created_at,
                item_id=page[-1].id,
            )
        return PersonListRead(
            items=[PersonRead.model_validate(person) for person in page],
            next_cursor=next_cursor,
        )

    async def update(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID,
        payload: PersonPatch,
    ) -> Person:
        person = await self.get(
            session,
            context=context,
            person_id=person_id,
            for_update=True,
        )
        if person.deleted_at is not None:
            raise ConflictError(
                code="PERSON_DELETED",
                message="A soft-deleted person cannot be modified.",
            )
        if person.row_version != payload.expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="The person version does not match expected_version.",
                details={
                    "expected_version": payload.expected_version,
                    "current_version": person.row_version,
                },
            )

        fields = payload.model_fields_set - {"expected_version"}
        target_project_id = (
            payload.project_id if "project_id" in fields else person.project_id
        )
        target_classification = (
            payload.classification
            if "classification" in fields
            else person.classification
        )
        assert target_classification is not None
        _assert_mutable_scope(
            context,
            project_id=target_project_id,
            classification=target_classification,
        )
        if {"project_id", "classification"} & fields:
            bound_scopes = (
                await session.execute(
                    sa.select(Meeting.project_id, Meeting.classification)
                    .join(
                        SpeakerIdentityBinding,
                        SpeakerIdentityBinding.meeting_id == Meeting.id,
                    )
                    .where(
                        SpeakerIdentityBinding.vault_id == context.vault_id,
                        SpeakerIdentityBinding.person_id == person.id,
                    )
                    .distinct()
                )
            ).all()
            if any(
                bound_project != target_project_id
                or bound_classification != target_classification
                for bound_project, bound_classification in bound_scopes
            ):
                raise ConflictError(
                    code="BOUND_PERSON_SCOPE_CONFLICT",
                    message="Project or classification conflicts with an existing meeting binding.",
                )

        for field in fields:
            setattr(person, field, getattr(payload, field))
        add_audit_event(
            session,
            context=context,
            event_type="person.updated",
            resource_type="person",
            resource_id=person.id,
            action="update",
            classification=target_classification,
            metadata={"person_id": str(person.id), "fields": sorted(fields)},
        )
        await session.commit()
        await session.refresh(person)
        return person

    async def delete(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID,
    ) -> Person:
        person = await self.get(
            session,
            context=context,
            person_id=person_id,
            for_update=True,
        )
        _assert_mutable_scope(
            context,
            project_id=person.project_id,
            classification=person.classification,
        )
        if person.deleted_at is None:
            person.deleted_at = utc_now()
            add_audit_event(
                session,
                context=context,
                event_type="person.deleted",
                resource_type="person",
                resource_id=person.id,
                action="soft_delete",
                classification=person.classification,
                metadata={"person_id": str(person.id)},
            )
            await session.commit()
            await session.refresh(person)
        return person

    def _appearance_statement(
        self,
        *,
        context: AccessContext,
        person_id: UUID,
    ) -> sa.Select[Any]:
        sample_segment = aliased(TranscriptSegment)
        segment_label = _speaker_label(TranscriptSegment.speaker)
        sample_label = _speaker_label(sample_segment.speaker)
        sample_id = (
            sa.select(sample_segment.id)
            .where(
                sample_segment.meeting_id == SpeakerIdentityBinding.meeting_id,
                sample_label == SpeakerIdentityBinding.speaker_label,
            )
            .order_by(
                sample_segment.start_ms.asc(),
                sample_segment.sequence.asc(),
                sample_segment.id.asc(),
            )
            .limit(1)
            .correlate(SpeakerIdentityBinding)
            .scalar_subquery()
        )
        return (
            sa.select(
                SpeakerIdentityBinding.id.label("binding_id"),
                Meeting.id.label("meeting_id"),
                Meeting.started_at.label("meeting_started_at"),
                Meeting.source_timezone.label("source_timezone"),
                Meeting.project_id.label("project_id"),
                Meeting.classification.label("classification"),
                SpeakerIdentityBinding.speaker_label.label("speaker_label"),
                sa.func.count(TranscriptSegment.id).label("segment_count"),
                sa.func.sum(
                    TranscriptSegment.end_ms - TranscriptSegment.start_ms
                ).label("total_duration_ms"),
                sa.func.min(TranscriptSegment.start_ms).label(
                    "first_appeared_at_ms"
                ),
                sa.func.max(TranscriptSegment.end_ms).label("last_appeared_at_ms"),
                sample_id.label("sample_segment_id"),
            )
            .join(Meeting, Meeting.id == SpeakerIdentityBinding.meeting_id)
            .join(
                TranscriptSegment,
                sa.and_(
                    TranscriptSegment.meeting_id == SpeakerIdentityBinding.meeting_id,
                    segment_label == SpeakerIdentityBinding.speaker_label,
                ),
            )
            .where(
                SpeakerIdentityBinding.vault_id == context.vault_id,
                SpeakerIdentityBinding.person_id == person_id,
                *_meeting_scope_predicates(context),
            )
            .group_by(
                SpeakerIdentityBinding.id,
                Meeting.id,
                Meeting.started_at,
                Meeting.source_timezone,
                Meeting.project_id,
                Meeting.classification,
                SpeakerIdentityBinding.speaker_label,
            )
        )

    @staticmethod
    def _appearance_from_row(row: Any) -> PersonAppearanceRead:
        meeting_started_at = row.meeting_started_at
        if meeting_started_at.tzinfo is None:
            meeting_started_at = meeting_started_at.replace(
                tzinfo=ZoneInfo(row.source_timezone)
            )
        return PersonAppearanceRead(
            meeting_id=row.meeting_id,
            meeting_started_at=meeting_started_at,
            speaker_label=row.speaker_label,
            project_id=row.project_id,
            classification=row.classification,
            segment_count=int(row.segment_count),
            total_duration_ms=int(row.total_duration_ms),
            first_appeared_at_ms=int(row.first_appeared_at_ms),
            last_appeared_at_ms=int(row.last_appeared_at_ms),
            sample_segment_id=row.sample_segment_id,
        )

    async def appearances(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID,
        limit: int,
        cursor: str | None,
    ) -> PersonAppearanceListRead:
        await self.get(session, context=context, person_id=person_id)
        statement = self._appearance_statement(context=context, person_id=person_id)
        if cursor is not None:
            started_at, binding_id = decode_timestamp_cursor(
                cursor,
                kind=_APPEARANCE_CURSOR_KIND,
            )
            statement = statement.having(
                sa.or_(
                    Meeting.started_at < started_at,
                    sa.and_(
                        Meeting.started_at == started_at,
                        SpeakerIdentityBinding.id < binding_id,
                    ),
                )
            )
        rows = (
            await session.execute(
                statement.order_by(
                    Meeting.started_at.desc(),
                    SpeakerIdentityBinding.id.desc(),
                ).limit(limit + 1)
            )
        ).all()
        has_more = len(rows) > limit
        page = rows[:limit]
        next_cursor = None
        if has_more and page:
            next_cursor = encode_timestamp_cursor(
                kind=_APPEARANCE_CURSOR_KIND,
                timestamp=page[-1].meeting_started_at,
                item_id=page[-1].binding_id,
            )
        return PersonAppearanceListRead(
            items=[self._appearance_from_row(row) for row in page],
            next_cursor=next_cursor,
        )

    async def detail(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        person_id: UUID,
    ) -> PersonDetailRead:
        person = await self.get(session, context=context, person_id=person_id)
        rows = (
            await session.execute(
                self._appearance_statement(context=context, person_id=person_id).order_by(
                    Meeting.started_at.desc(),
                    SpeakerIdentityBinding.id.desc(),
                )
            )
        ).all()
        appearances = [self._appearance_from_row(row) for row in rows]

        def absolute_time(row: Any, offset_ms: int) -> datetime:
            started_at = row.meeting_started_at
            if started_at.tzinfo is None:
                started_at = started_at.replace(tzinfo=ZoneInfo(row.source_timezone))
            return started_at + timedelta(milliseconds=offset_ms)

        first_appeared_at = None
        last_appeared_at = None
        if rows:
            first_appeared_at = min(
                absolute_time(row, int(row.first_appeared_at_ms)) for row in rows
            )
            last_appeared_at = max(
                absolute_time(row, int(row.last_appeared_at_ms)) for row in rows
            )
        return PersonDetailRead(
            **PersonRead.model_validate(person).model_dump(),
            meeting_count=len({row.meeting_id for row in rows}),
            segment_count=sum(int(row.segment_count) for row in rows),
            first_appeared_at=first_appeared_at,
            last_appeared_at=last_appeared_at,
            recent_meetings=appearances[:5],
        )


class SpeakerIdentityService:
    def __init__(self) -> None:
        self.meetings = MeetingService()

    @staticmethod
    def _assert_user_action(context: AccessContext) -> None:
        if context.actor_role not in {ActorRole.OWNER, ActorRole.PROJECT_MEMBER}:
            raise PermissionDeniedError(
                "Speaker identity must be confirmed by an authorized user."
            )

    @staticmethod
    def _validate_label(speaker_label: str) -> None:
        if (
            speaker_label != speaker_label.strip()
            or not _ANONYMOUS_SPEAKER_LABEL.fullmatch(speaker_label)
        ):
            raise AppError(
                code="INVALID_SPEAKER_LABEL",
                message="speaker_label must use an anonymous speaker format.",
                status_code=422,
            )

    @staticmethod
    async def _require_real_speaker(
        session: AsyncSession,
        *,
        meeting_id: UUID,
        speaker_label: str,
    ) -> None:
        exists = await session.scalar(
            sa.select(sa.literal(True))
            .where(
                TranscriptSegment.meeting_id == meeting_id,
                _speaker_label(TranscriptSegment.speaker) == speaker_label,
            )
            .limit(1)
        )
        if exists is None:
            raise NotFoundError("Meeting speaker", speaker_label)

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> MeetingSpeakersRead:
        await self.meetings.get(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        segment_label = _speaker_label(TranscriptSegment.speaker)
        rows = (
            await session.execute(
                sa.select(
                    segment_label.label("speaker_label"),
                    SpeakerIdentityBinding.person_id.label("person_id"),
                    Person.display_name.label("person_display_name"),
                    SpeakerIdentityBinding.version.label("binding_version"),
                    sa.func.count(TranscriptSegment.id).label("segment_count"),
                    sa.func.sum(
                        TranscriptSegment.end_ms - TranscriptSegment.start_ms
                    ).label("total_duration_ms"),
                    sa.func.min(TranscriptSegment.start_ms).label(
                        "first_appeared_at_ms"
                    ),
                    sa.func.max(TranscriptSegment.end_ms).label(
                        "last_appeared_at_ms"
                    ),
                )
                .outerjoin(
                    SpeakerIdentityBinding,
                    sa.and_(
                        SpeakerIdentityBinding.meeting_id == meeting_id,
                        SpeakerIdentityBinding.speaker_label
                        == segment_label,
                        SpeakerIdentityBinding.vault_id == context.vault_id,
                    ),
                )
                .outerjoin(Person, Person.id == SpeakerIdentityBinding.person_id)
                .where(
                    TranscriptSegment.meeting_id == meeting_id,
                )
                .group_by(
                    segment_label,
                    SpeakerIdentityBinding.person_id,
                    SpeakerIdentityBinding.version,
                    Person.display_name,
                )
                .order_by(
                    sa.func.min(TranscriptSegment.start_ms).asc(),
                    segment_label.asc(),
                )
            )
        ).all()
        if not rows:
            return MeetingSpeakersRead(speaker_data_status="unavailable", items=[])

        # PostgreSQL rejects a correlated sample-segment subquery inside this
        # aggregate because the raw speaker column is not grouped. Resolve the
        # real earliest sample after aggregation instead; this is portable to
        # PostgreSQL and SQLite and keeps an exact transcript/audio locator.
        items: list[SpeakerSummaryRead] = []
        sample_segment = aliased(TranscriptSegment)
        sample_label = _speaker_label(sample_segment.speaker)
        for row in rows:
            sample_segment_id = await session.scalar(
                sa.select(sample_segment.id)
                .where(
                    sample_segment.meeting_id == meeting_id,
                    sample_label == row.speaker_label,
                )
                .order_by(
                    sample_segment.start_ms.asc(),
                    sample_segment.sequence.asc(),
                    sample_segment.id.asc(),
                )
                .limit(1)
            )
            if sample_segment_id is None:
                # A concurrent transcript cleanup can remove the sample after
                # aggregation; omit that stale group instead of returning a
                # locator to a non-existent segment.
                continue
            items.append(
                SpeakerSummaryRead(
                    speaker_label=row.speaker_label,
                    person_id=row.person_id,
                    person_display_name=(
                        row.person_display_name if row.person_id is not None else None
                    ),
                    identity_status=(
                        "confirmed" if row.person_id is not None else "unconfirmed"
                    ),
                    segment_count=int(row.segment_count),
                    total_duration_ms=int(row.total_duration_ms),
                    first_appeared_at_ms=int(row.first_appeared_at_ms),
                    last_appeared_at_ms=int(row.last_appeared_at_ms),
                    sample_segment_id=sample_segment_id,
                    version=int(row.binding_version or 1),
                )
            )
        return MeetingSpeakersRead(
            speaker_data_status="available",
            items=items,
        )

    async def _summary(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        speaker_label: str,
    ) -> SpeakerSummaryRead:
        result = await self.list(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        for item in result.items:
            if item.speaker_label == speaker_label:
                return item
        raise NotFoundError("Meeting speaker", speaker_label)

    async def confirm(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        speaker_label: str,
        payload: SpeakerIdentityConfirm,
    ) -> SpeakerSummaryRead:
        self._assert_user_action(context)
        self._validate_label(speaker_label)
        meeting = await self.meetings.get(
            session,
            context=context,
            meeting_id=meeting_id,
            for_update=True,
        )
        await self._require_real_speaker(
            session,
            meeting_id=meeting_id,
            speaker_label=speaker_label,
        )
        person = await PersonService().get(
            session,
            context=context,
            person_id=payload.person_id,
        )
        if person.deleted_at is not None:
            raise ConflictError(
                code="PERSON_DELETED",
                message="A soft-deleted person cannot receive a new identity binding.",
            )
        if (
            person.project_id != meeting.project_id
            or person.classification != meeting.classification
        ):
            raise PermissionDeniedError(
                "Person and meeting project/classification scopes must match."
            )

        binding = await session.scalar(
            sa.select(SpeakerIdentityBinding)
            .where(
                SpeakerIdentityBinding.vault_id == context.vault_id,
                SpeakerIdentityBinding.meeting_id == meeting_id,
                SpeakerIdentityBinding.speaker_label == speaker_label,
            )
            .with_for_update()
        )
        operation = "confirm"
        if binding is None:
            if payload.expected_version != 1:
                raise ConflictError(
                    code="VERSION_CONFLICT",
                    message="The speaker binding version does not match expected_version.",
                    details={"expected_version": payload.expected_version, "current_version": 1},
                )
            binding = SpeakerIdentityBinding(
                vault_id=context.vault_id,
                meeting_id=meeting_id,
                speaker_label=speaker_label,
                person_id=person.id,
                version=1,
                confirmed_by=context.actor_id,
                confirmed_at=utc_now(),
            )
            session.add(binding)
            await session.flush()
        elif binding.person_id == person.id:
            operation = "confirm"
        else:
            if binding.version != payload.expected_version:
                raise ConflictError(
                    code="VERSION_CONFLICT",
                    message="The speaker binding version does not match expected_version.",
                    details={
                        "expected_version": payload.expected_version,
                        "current_version": binding.version,
                    },
                )
            operation = "rebind" if binding.person_id is not None else "confirm"
            binding.person_id = person.id
            binding.version += 1
            binding.confirmed_by = context.actor_id
            binding.confirmed_at = utc_now()

        add_audit_event(
            session,
            context=context,
            event_type=f"speaker_identity.{operation}",
            resource_type="speaker_identity_binding",
            resource_id=binding.id,
            action=operation,
            classification=meeting.classification,
            metadata={
                "person_id": str(person.id),
                "meeting_id": str(meeting.id),
                "speaker_label": speaker_label,
                "operation": operation,
                "version": binding.version,
            },
        )
        await session.commit()
        return await self._summary(
            session,
            context=context,
            meeting_id=meeting_id,
            speaker_label=speaker_label,
        )

    async def unbind(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        speaker_label: str,
        payload: SpeakerIdentityUnbind,
    ) -> SpeakerSummaryRead:
        self._assert_user_action(context)
        self._validate_label(speaker_label)
        meeting = await self.meetings.get(
            session,
            context=context,
            meeting_id=meeting_id,
            for_update=True,
        )
        await self._require_real_speaker(
            session,
            meeting_id=meeting_id,
            speaker_label=speaker_label,
        )
        binding = await session.scalar(
            sa.select(SpeakerIdentityBinding)
            .where(
                SpeakerIdentityBinding.vault_id == context.vault_id,
                SpeakerIdentityBinding.meeting_id == meeting_id,
                SpeakerIdentityBinding.speaker_label == speaker_label,
            )
            .with_for_update()
        )
        prior_person_id = binding.person_id if binding is not None else None
        if binding is None:
            if payload.expected_version != 1:
                raise ConflictError(
                    code="VERSION_CONFLICT",
                    message="The speaker binding version does not match expected_version.",
                    details={"expected_version": payload.expected_version, "current_version": 1},
                )
            binding = SpeakerIdentityBinding(
                vault_id=context.vault_id,
                meeting_id=meeting_id,
                speaker_label=speaker_label,
                person_id=None,
                version=1,
            )
            session.add(binding)
            await session.flush()
        elif binding.person_id is not None:
            if binding.version != payload.expected_version:
                raise ConflictError(
                    code="VERSION_CONFLICT",
                    message="The speaker binding version does not match expected_version.",
                    details={
                        "expected_version": payload.expected_version,
                        "current_version": binding.version,
                    },
                )
            binding.person_id = None
            binding.version += 1
            binding.confirmed_by = None
            binding.confirmed_at = None

        add_audit_event(
            session,
            context=context,
            event_type="speaker_identity.unbind",
            resource_type="speaker_identity_binding",
            resource_id=binding.id,
            action="unbind",
            classification=meeting.classification,
            metadata={
                "person_id": str(prior_person_id) if prior_person_id is not None else None,
                "meeting_id": str(meeting.id),
                "speaker_label": speaker_label,
                "operation": "unbind",
                "version": binding.version,
            },
        )
        await session.commit()
        return await self._summary(
            session,
            context=context,
            meeting_id=meeting_id,
            speaker_label=speaker_label,
        )
