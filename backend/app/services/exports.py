from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import os
import secrets
import struct
import zipfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

import sqlalchemy as sa
from argon2.low_level import Type, hash_secret_raw
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.models.analysis import MeetingAnalysis
from app.models.audio import AudioFile
from app.models.enums import (
    Classification,
    ExportFormat,
    ExportScopeType,
    ExportStatus,
)
from app.models.exports import ExportRecord
from app.models.knowledge import KnowledgeObject
from app.models.meeting import Meeting
from app.models.people import Person, SpeakerIdentityBinding
from app.models.privacy import PrivacySettings
from app.models.relationships import PersonRelationship
from app.models.transcription import Transcript, TranscriptSegment
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import PortableRuntimeGuard
from app.schemas.exports import (
    ExportCreateRequest,
    ExportDeleteRead,
    ExportListRead,
    ExportPreviewRead,
    ExportPreviewRequest,
    ExportRead,
    ExportScope,
)
from app.services.access import AccessContext, ActorRole, classification_rank, may_access_item
from app.services.audit import add_audit_event

_MAGIC = b"KVE1"
_FORMAT_VERSION = 1
_CURSOR_KIND = "exports"
_SAFE_FILENAME = "export-{identifier}.kve"


def _canonical_json(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )


def _sha256(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def _json_value(value: object) -> object:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if hasattr(value, "value"):
        return value.value  # type: ignore[union-attr]
    return value


def _mapping(item: object, fields: tuple[str, ...]) -> dict[str, object]:
    return {field: _json_value(getattr(item, field)) for field in fields}


@dataclass(slots=True)
class _Selection:
    meetings: list[Meeting]
    people: list[Person]
    relationships: list[PersonRelationship]
    knowledge: list[KnowledgeObject]
    analyses: list[MeetingAnalysis]
    transcripts: list[Transcript]
    segments: list[TranscriptSegment]
    audio: list[AudioFile]
    item_counts: dict[str, int]
    classification_counts: dict[str, int]
    classification_max: Classification
    risks: list[str]

    @property
    def contains_l3(self) -> bool:
        return self.classification_counts.get(Classification.L3.value, 0) > 0


class ExportService:
    @staticmethod
    def _storage_root(settings: Settings, guard: PortableRuntimeGuard) -> Path:
        if settings.runtime_mode == "usb_license":
            try:
                guard.validate_now()
                guard.apply_storage_paths()
            except PortableAuthorizationError as exc:
                raise AppError(
                    code=exc.code,
                    message="Licensed removable storage is unavailable.",
                    status_code=503,
                    retryable=True,
                ) from exc
            if settings.vault_storage_root is None:
                raise AppError(
                    code="USB_NOT_FOUND",
                    message="Licensed removable storage is unavailable.",
                    status_code=503,
                    retryable=True,
                )
            expected = (settings.vault_storage_root.resolve() / "exports").resolve()
            configured = (
                settings.export_storage_root.resolve()
                if settings.export_storage_root is not None
                else expected
            )
            if configured != expected:
                raise AppError(
                    code="EXPORT_STORAGE_INVALID",
                    message="Export storage must remain on controlled USB storage.",
                    status_code=500,
                )
            root = expected
        else:
            root = (
                settings.export_storage_root
                or Path(__file__).resolve().parents[2] / "data" / "exports"
            ).resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    @staticmethod
    async def _l3_enabled(session: AsyncSession, vault_id: UUID) -> bool:
        value = await session.scalar(
            sa.select(PrivacySettings.allow_export_l3).where(PrivacySettings.vault_id == vault_id)
        )
        return bool(value)

    @staticmethod
    def _allowed(context: AccessContext, item: object) -> bool:
        return may_access_item(
            context,
            classification=item.classification,  # type: ignore[attr-defined]
            project_id=item.project_id,  # type: ignore[attr-defined]
        )

    async def _select(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        scope: ExportScope,
        include_audio: bool,
    ) -> _Selection:
        if (
            scope.scope_type == ExportScopeType.PROJECT
            and context.actor_role == ActorRole.PROJECT_MEMBER
            and scope.project_id != context.project_id
        ):
            raise PermissionDeniedError(
                "The requested project is outside the current access scope."
            )

        explicit_person: Person | None = None
        explicit_knowledge: list[KnowledgeObject] | None = None
        meeting_ids: set[UUID] | None = None

        if scope.scope_type == ExportScopeType.PERSON:
            explicit_person = await session.scalar(
                sa.select(Person).where(
                    Person.id == scope.person_id,
                    Person.vault_id == context.vault_id,
                )
            )
            if explicit_person is None or not self._allowed(context, explicit_person):
                raise NotFoundError("Person", scope.person_id)
            meeting_ids = set(
                await session.scalars(
                    sa.select(SpeakerIdentityBinding.meeting_id).where(
                        SpeakerIdentityBinding.vault_id == context.vault_id,
                        SpeakerIdentityBinding.person_id == explicit_person.id,
                    )
                )
            )
        elif scope.scope_type == ExportScopeType.KNOWLEDGE:
            requested_ids = set(scope.knowledge_object_ids)
            explicit_knowledge = list(
                await session.scalars(
                    sa.select(KnowledgeObject).where(
                        KnowledgeObject.vault_id == context.vault_id,
                        KnowledgeObject.id.in_(requested_ids),
                        KnowledgeObject.is_active.is_(True),
                    )
                )
            )
            if len(explicit_knowledge) != len(requested_ids) or any(
                not self._allowed(context, item) for item in explicit_knowledge
            ):
                raise PermissionDeniedError(
                    "One or more requested knowledge objects are outside the access scope."
                )
            meeting_ids = {item.meeting_id for item in explicit_knowledge}

        meeting_statement = sa.select(Meeting).where(Meeting.vault_id == context.vault_id)
        if scope.scope_type == ExportScopeType.MEETING:
            meeting_statement = meeting_statement.where(Meeting.id == scope.meeting_id)
        elif scope.scope_type == ExportScopeType.PROJECT:
            meeting_statement = meeting_statement.where(Meeting.project_id == scope.project_id)
        elif scope.scope_type == ExportScopeType.TIME_RANGE:
            meeting_statement = meeting_statement.where(
                Meeting.started_at >= scope.started_at,
                Meeting.started_at < scope.ended_at,
            )
        elif meeting_ids is not None:
            meeting_statement = meeting_statement.where(
                Meeting.id.in_(meeting_ids) if meeting_ids else sa.false()
            )
        meetings = [
            item
            for item in await session.scalars(meeting_statement)
            if self._allowed(context, item)
        ]
        if scope.scope_type == ExportScopeType.MEETING and not meetings:
            raise NotFoundError("Meeting", scope.meeting_id)
        accessible_meeting_ids = {item.id for item in meetings}
        if meeting_ids is not None and accessible_meeting_ids != meeting_ids:
            raise PermissionDeniedError("The export contains an inaccessible meeting.")

        if explicit_knowledge is None:
            knowledge_statement = sa.select(KnowledgeObject).where(
                KnowledgeObject.vault_id == context.vault_id,
                KnowledgeObject.is_active.is_(True),
            )
            if scope.scope_type == ExportScopeType.PROJECT:
                knowledge_statement = knowledge_statement.where(
                    KnowledgeObject.project_id == scope.project_id
                )
            elif scope.scope_type == ExportScopeType.TIME_RANGE:
                knowledge_statement = knowledge_statement.where(
                    KnowledgeObject.created_at >= scope.started_at,
                    KnowledgeObject.created_at < scope.ended_at,
                )
            else:
                knowledge_statement = knowledge_statement.where(
                    KnowledgeObject.meeting_id.in_(accessible_meeting_ids)
                    if accessible_meeting_ids
                    else sa.false()
                )
            knowledge = [
                item
                for item in await session.scalars(knowledge_statement)
                if self._allowed(context, item)
            ]
        else:
            knowledge = explicit_knowledge

        if explicit_person is not None:
            people = [explicit_person]
        elif scope.scope_type == ExportScopeType.PROJECT:
            people = [
                item
                for item in await session.scalars(
                    sa.select(Person).where(
                        Person.vault_id == context.vault_id,
                        Person.project_id == scope.project_id,
                    )
                )
                if self._allowed(context, item)
            ]
        else:
            person_ids = set(
                await session.scalars(
                    sa.select(SpeakerIdentityBinding.person_id).where(
                        SpeakerIdentityBinding.vault_id == context.vault_id,
                        SpeakerIdentityBinding.meeting_id.in_(accessible_meeting_ids)
                        if accessible_meeting_ids
                        else sa.false(),
                        SpeakerIdentityBinding.person_id.is_not(None),
                    )
                )
            )
            people = [
                item
                for item in await session.scalars(
                    sa.select(Person).where(Person.id.in_(person_ids))
                    if person_ids
                    else sa.select(Person).where(sa.false())
                )
                if self._allowed(context, item)
            ]

        relationship_statement = (
            sa.select(PersonRelationship)
            .options(selectinload(PersonRelationship.evidence))
            .where(
                PersonRelationship.vault_id == context.vault_id,
                PersonRelationship.deleted_at.is_(None),
            )
        )
        if scope.scope_type == ExportScopeType.PROJECT:
            relationship_statement = relationship_statement.where(
                PersonRelationship.project_id == scope.project_id
            )
        elif scope.scope_type == ExportScopeType.PERSON:
            relationship_statement = relationship_statement.where(
                sa.or_(
                    PersonRelationship.source_person_id == scope.person_id,
                    PersonRelationship.target_person_id == scope.person_id,
                )
            )
        elif scope.scope_type == ExportScopeType.TIME_RANGE:
            relationship_statement = relationship_statement.where(
                PersonRelationship.created_at >= scope.started_at,
                PersonRelationship.created_at < scope.ended_at,
            )
        relationships = [
            item
            for item in await session.scalars(relationship_statement)
            if self._allowed(context, item)
            and (
                scope.scope_type
                in {
                    ExportScopeType.PROJECT,
                    ExportScopeType.PERSON,
                    ExportScopeType.TIME_RANGE,
                }
                or any(evidence.meeting_id in accessible_meeting_ids for evidence in item.evidence)
            )
        ]

        analyses = list(
            await session.scalars(
                sa.select(MeetingAnalysis)
                .options(selectinload(MeetingAnalysis.candidates))
                .where(
                    MeetingAnalysis.vault_id == context.vault_id,
                    MeetingAnalysis.meeting_id.in_(accessible_meeting_ids)
                    if accessible_meeting_ids
                    else sa.false(),
                )
            )
        )
        transcripts = list(
            await session.scalars(
                sa.select(Transcript).where(
                    Transcript.vault_id == context.vault_id,
                    Transcript.meeting_id.in_(accessible_meeting_ids)
                    if accessible_meeting_ids
                    else sa.false(),
                )
            )
        )
        segments = list(
            await session.scalars(
                sa.select(TranscriptSegment).where(
                    TranscriptSegment.meeting_id.in_(accessible_meeting_ids)
                    if accessible_meeting_ids
                    else sa.false()
                )
            )
        )
        audio = list(
            await session.scalars(
                sa.select(AudioFile).where(
                    AudioFile.vault_id == context.vault_id,
                    AudioFile.meeting_id.in_(accessible_meeting_ids)
                    if accessible_meeting_ids
                    else sa.false(),
                )
            )
        )

        item_counts = {
            "meetings": len(meetings),
            "people": len(people),
            "relationships": len(relationships),
            "knowledge_objects": len(knowledge),
            "analyses": len(analyses),
            "transcripts": len(transcripts),
            "transcript_segments": len(segments),
            "audio_files": len(audio) if include_audio else 0,
        }
        meeting_classifications = {item.id: item.classification for item in meetings}
        classifications: list[Classification] = []
        classifications.extend(item.classification for item in meetings)
        classifications.extend(item.classification for item in people)
        classifications.extend(item.classification for item in relationships)
        classifications.extend(item.classification for item in knowledge)
        classifications.extend(
            meeting_classifications[item.meeting_id]
            for item in analyses + transcripts + segments
            if item.meeting_id in meeting_classifications
        )
        if include_audio:
            classifications.extend(
                meeting_classifications[item.meeting_id]
                for item in audio
                if item.meeting_id in meeting_classifications
            )
        classification_counts = {
            level.value: classifications.count(level) for level in Classification
        }
        classification_max = max(classifications or [Classification.L0], key=classification_rank)
        risks: list[str] = []
        if classification_counts[Classification.L3.value]:
            risks.append("CONTAINS_L3")
        if segments:
            risks.append("CONTAINS_TRANSCRIPT_TEXT")
        if people:
            risks.append("CONTAINS_PERSONAL_DATA")
        if relationships:
            risks.append("CONTAINS_RELATIONSHIPS")
        if include_audio and audio:
            risks.append("CONTAINS_AUDIO")
        return _Selection(
            meetings=meetings,
            people=people,
            relationships=relationships,
            knowledge=knowledge,
            analyses=analyses,
            transcripts=transcripts,
            segments=segments,
            audio=audio,
            item_counts=item_counts,
            classification_counts=classification_counts,
            classification_max=classification_max,
            risks=risks,
        )

    async def preview(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: ExportPreviewRequest,
    ) -> ExportPreviewRead:
        selection = await self._select(
            session,
            context=context,
            scope=payload.scope,
            include_audio=payload.include_audio,
        )
        l3_enabled = await self._l3_enabled(session, context.vault_id)
        return ExportPreviewRead(
            scope_type=payload.scope.scope_type,
            item_counts=selection.item_counts,
            classification_counts=selection.classification_counts,
            classification_max=selection.classification_max,
            sensitive_risks=selection.risks,
            contains_l3=selection.contains_l3,
            l3_export_allowed=l3_enabled,
            requires_l3_confirmation=selection.contains_l3,
        )

    @staticmethod
    def _document(selection: _Selection) -> dict[str, object]:
        meetings = [
            _mapping(
                item,
                (
                    "id",
                    "project_id",
                    "source_type",
                    "started_at",
                    "ended_at",
                    "source_timezone",
                    "classification",
                    "created_at",
                    "updated_at",
                ),
            )
            for item in selection.meetings
        ]
        people = [
            _mapping(
                item,
                (
                    "id",
                    "display_name",
                    "organization",
                    "title",
                    "notes",
                    "project_id",
                    "classification",
                    "row_version",
                    "created_at",
                    "updated_at",
                    "deleted_at",
                ),
            )
            for item in selection.people
        ]
        knowledge = []
        for item in selection.knowledge:
            value = _mapping(
                item,
                (
                    "id",
                    "meeting_id",
                    "analysis_id",
                    "source_candidate_id",
                    "object_type",
                    "project_id",
                    "classification",
                    "title",
                    "content",
                    "owner",
                    "due_at",
                    "source_candidate_version",
                    "row_version",
                    "created_at",
                    "updated_at",
                ),
            )
            value["source_locator"] = {
                "meeting_id": str(item.meeting_id),
                "analysis_id": str(item.analysis_id),
                "candidate_id": str(item.source_candidate_id),
                "segment_ids": list(item.source_segment_ids),
            }
            knowledge.append(value)
        relationships = []
        for item in selection.relationships:
            value = _mapping(
                item,
                (
                    "id",
                    "project_id",
                    "source_person_id",
                    "target_person_id",
                    "relationship_type",
                    "title",
                    "description",
                    "classification",
                    "review_status",
                    "confidence",
                    "valid_from",
                    "valid_until",
                    "row_version",
                    "created_at",
                    "updated_at",
                ),
            )
            value["source_locator"] = [
                {
                    "meeting_id": str(evidence.meeting_id),
                    "candidate_id": str(evidence.candidate_id),
                    "segment_id": str(evidence.segment_id),
                    "source_content_hash": evidence.source_content_hash,
                }
                for evidence in item.evidence
            ]
            relationships.append(value)
        analyses = []
        for item in selection.analyses:
            value = _mapping(
                item,
                (
                    "id",
                    "meeting_id",
                    "transcript_id",
                    "transcript_hash",
                    "prompt_version",
                    "review_status",
                    "summary_title",
                    "summary_overview",
                    "row_version",
                    "created_at",
                    "updated_at",
                ),
            )
            value["candidates"] = [
                {
                    **_mapping(
                        candidate,
                        (
                            "id",
                            "category",
                            "position",
                            "title",
                            "content",
                            "owner",
                            "due_at",
                            "confidence",
                            "review_status",
                            "row_version",
                        ),
                    ),
                    "source_locator": {
                        "meeting_id": str(item.meeting_id),
                        "analysis_id": str(item.id),
                        "segment_ids": list(candidate.source_segment_ids),
                    },
                }
                for candidate in item.candidates
            ]
            analyses.append(value)
        segments = [
            {
                **_mapping(
                    item,
                    (
                        "id",
                        "transcript_id",
                        "meeting_id",
                        "audio_id",
                        "sequence",
                        "start_ms",
                        "end_ms",
                        "speaker",
                        "text",
                        "confidence",
                    ),
                ),
                "source_locator": {
                    "meeting_id": str(item.meeting_id),
                    "transcript_id": str(item.transcript_id),
                    "segment_id": str(item.id),
                    "audio_id": str(item.audio_id),
                    "start_ms": item.start_ms,
                    "end_ms": item.end_ms,
                },
            }
            for item in selection.segments
        ]
        audio = [
            {
                **_mapping(
                    item,
                    (
                        "id",
                        "meeting_id",
                        "content_type",
                        "size_bytes",
                        "duration_ms",
                        "sha256",
                        "created_at",
                    ),
                ),
                "source_locator": {"meeting_id": str(item.meeting_id), "audio_id": str(item.id)},
            }
            for item in selection.audio
        ]
        return {
            "format_version": _FORMAT_VERSION,
            "meetings": meetings,
            "people": people,
            "relationships": relationships,
            "knowledge_objects": knowledge,
            "analyses": analyses,
            "transcript_segments": segments,
            "audio_files": audio,
        }

    @staticmethod
    def _render(document: dict[str, object], export_format: ExportFormat) -> tuple[str, bytes]:
        if export_format == ExportFormat.JSON:
            return "export.json", _canonical_json(document)
        rows: list[dict[str, object]] = []
        for key in (
            "meetings",
            "people",
            "relationships",
            "knowledge_objects",
            "analyses",
            "transcript_segments",
            "audio_files",
        ):
            for item in document[key]:  # type: ignore[index,union-attr]
                rows.append(
                    {
                        "entity_type": key,
                        "id": item.get("id", ""),
                        "project_id": item.get("project_id", ""),
                        "meeting_id": item.get("meeting_id", ""),
                        "classification": item.get("classification", ""),
                        "source_locator": json.dumps(
                            item.get("source_locator", {}), ensure_ascii=False, sort_keys=True
                        ),
                        "label": item.get("title", item.get("display_name", "")),
                    }
                )
        if export_format == ExportFormat.CSV:
            output = io.StringIO(newline="")
            writer = csv.DictWriter(
                output,
                fieldnames=(
                    "entity_type",
                    "id",
                    "project_id",
                    "meeting_id",
                    "classification",
                    "source_locator",
                    "label",
                ),
            )
            writer.writeheader()
            writer.writerows(rows)
            return "index.csv", output.getvalue().encode("utf-8-sig")
        lines = ["# Knowledge Vault export", ""]
        for key in (
            "meetings",
            "people",
            "relationships",
            "knowledge_objects",
            "analyses",
            "transcript_segments",
            "audio_files",
        ):
            lines.extend((f"## {key}", ""))
            for item in document[key]:  # type: ignore[index,union-attr]
                lines.extend((f"### {item.get('id')}", "", "```json"))
                lines.append(json.dumps(item, ensure_ascii=False, sort_keys=True, indent=2))
                lines.extend(("```", ""))
        return "export.md", "\n".join(lines).encode("utf-8")

    @staticmethod
    def _audio_files(selection: _Selection, settings: Settings) -> dict[str, bytes]:
        root = settings.audio_storage_root.resolve()
        files: dict[str, bytes] = {}
        for item in selection.audio:
            source = (root / str(item.meeting_id) / item.stored_filename).resolve()
            if not source.is_relative_to(root) or not source.is_file():
                raise AppError(
                    code="EXPORT_AUDIO_UNAVAILABLE",
                    message="An authorized audio source is unavailable.",
                    status_code=409,
                    retryable=True,
                )
            content = source.read_bytes()
            if len(content) != item.size_bytes or _sha256(content) != item.sha256:
                raise AppError(
                    code="EXPORT_AUDIO_INTEGRITY_FAILED",
                    message="An authorized audio source failed integrity verification.",
                    status_code=409,
                )
            files[f"audio/{item.id}.wav"] = content
        return files

    @staticmethod
    def _encrypt_archive(files: dict[str, bytes], *, password: str) -> bytes:
        inventory = [
            {"path": path, "size_bytes": len(content), "sha256": _sha256(content)}
            for path, content in sorted(files.items())
        ]
        manifest = _canonical_json({"format_version": _FORMAT_VERSION, "files": inventory})
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            for path, content in sorted(files.items()):
                archive.writestr(path, content)
            archive.writestr("manifest.json", manifest)
        salt = secrets.token_bytes(16)
        nonce = secrets.token_bytes(12)
        header = {
            "format_version": _FORMAT_VERSION,
            "cipher": "AES-256-GCM",
            "kdf": {
                "name": "argon2id",
                "time_cost": 3,
                "memory_cost_kib": 64 * 1024,
                "parallelism": 2,
            },
            "salt": base64.b64encode(salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "manifest_sha256": _sha256(manifest),
        }
        header_bytes = _canonical_json(header)
        key = hash_secret_raw(
            secret=password.encode("utf-8"),
            salt=salt,
            time_cost=3,
            memory_cost=64 * 1024,
            parallelism=2,
            hash_len=32,
            type=Type.ID,
        )
        encrypted = AESGCM(key).encrypt(nonce, output.getvalue(), header_bytes)
        return _MAGIC + struct.pack(">I", len(header_bytes)) + header_bytes + encrypted

    @classmethod
    def _write_atomic(cls, root: Path, export_id: UUID, package: bytes) -> tuple[str, Path]:
        filename = _SAFE_FILENAME.format(identifier=export_id.hex)
        target = (root / filename).resolve()
        if target.parent != root.resolve():
            raise AppError(
                code="EXPORT_STORAGE_INVALID",
                message="The export target is outside controlled storage.",
                status_code=500,
            )
        temporary = root / f".{filename}.{uuid4().hex}.tmp"
        try:
            with temporary.open("xb") as stream:
                stream.write(package)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        except OSError as exc:
            temporary.unlink(missing_ok=True)
            raise AppError(
                code="EXPORT_WRITE_FAILED",
                message="The encrypted export could not be written.",
                status_code=503,
                retryable=True,
            ) from exc
        return filename, target

    @staticmethod
    def _fingerprint(payload: ExportCreateRequest) -> str:
        value = payload.model_dump(mode="json", exclude={"password", "confirm_l3"})
        return _sha256(_canonical_json(value))

    @staticmethod
    def _read(record: ExportRecord, *, replay: bool = False) -> ExportRead:
        return ExportRead(
            id=record.id,
            scope_type=record.scope_type,
            export_format=record.export_format,
            status=record.status,
            item_counts=record.item_counts,
            classification_counts=record.classification_counts,
            classification_max=record.classification_max,
            sensitive_risks=record.risk_codes,
            include_audio=record.include_audio,
            contains_l3=record.contains_l3,
            encrypted=record.encrypted,
            filename=record.filename,
            package_sha256=record.package_sha256,
            size_bytes=record.size_bytes,
            attempt_count=record.attempt_count,
            error_code=record.error_code,
            created_at=record.created_at,
            updated_at=record.updated_at,
            completed_at=record.completed_at,
            idempotent_replay=replay,
        )

    async def create(
        self,
        session: AsyncSession,
        *,
        settings: Settings,
        guard: PortableRuntimeGuard,
        context: AccessContext,
        payload: ExportCreateRequest,
        idempotency_key: str,
    ) -> ExportRead:
        fingerprint = self._fingerprint(payload)
        existing = await session.scalar(
            sa.select(ExportRecord).where(
                ExportRecord.vault_id == context.vault_id,
                ExportRecord.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            if existing.request_fingerprint != fingerprint:
                raise ConflictError(
                    code="IDEMPOTENCY_KEY_REUSED",
                    message="The idempotency key was used for a different export request.",
                )
            if existing.status == ExportStatus.READY:
                await self._authorize_record(session, context=context, record=existing)
                return self._read(existing, replay=True)
            if existing.status == ExportStatus.BUILDING:
                raise ConflictError(
                    code="EXPORT_IN_PROGRESS", message="The export task is already running."
                )
            if existing.status == ExportStatus.DELETED:
                raise ConflictError(
                    code="EXPORT_DELETED", message="The idempotent export was deleted."
                )
            record = existing
            record.status = ExportStatus.BUILDING
            record.attempt_count += 1
            record.error_code = None
            await session.commit()
        else:
            selection = await self._select(
                session,
                context=context,
                scope=payload.scope,
                include_audio=payload.include_audio,
            )
            await self._enforce_l3(
                session, context=context, selection=selection, confirmed=payload.confirm_l3
            )
            record = ExportRecord(
                vault_id=context.vault_id,
                scope_type=payload.scope.scope_type,
                export_format=payload.export_format,
                status=ExportStatus.BUILDING,
                scope_payload=payload.scope.model_dump(mode="json", exclude_none=True),
                item_counts=selection.item_counts,
                classification_counts=selection.classification_counts,
                risk_codes=selection.risks,
                classification_max=selection.classification_max,
                include_audio=payload.include_audio,
                contains_l3=selection.contains_l3,
                encrypted=True,
                idempotency_key=idempotency_key,
                request_fingerprint=fingerprint,
                created_by=context.actor_id,
            )
            session.add(record)
            await session.commit()
            await session.refresh(record)

        record_id = record.id
        target: Path | None = None
        try:
            selection = await self._select(
                session,
                context=context,
                scope=payload.scope,
                include_audio=payload.include_audio,
            )
            await self._enforce_l3(
                session, context=context, selection=selection, confirmed=payload.confirm_l3
            )
            document = self._document(selection)
            content_name, content = self._render(document, payload.export_format)
            files = {content_name: content}
            if payload.include_audio:
                files.update(self._audio_files(selection, settings))
            package = self._encrypt_archive(files, password=payload.password.get_secret_value())
            root = self._storage_root(settings, guard)
            if settings.runtime_mode == "usb_license":
                self._storage_root(settings, guard)
            filename, target = self._write_atomic(root, record.id, package)
            record.status = ExportStatus.READY
            record.filename = filename
            record.storage_ref = PurePosixPath("exports", filename).as_posix()
            record.package_sha256 = _sha256(package)
            record.size_bytes = len(package)
            record.item_counts = selection.item_counts
            record.classification_counts = selection.classification_counts
            record.classification_max = selection.classification_max
            record.risk_codes = selection.risks
            record.contains_l3 = selection.contains_l3
            record.completed_at = datetime.now(UTC)
            add_audit_event(
                session,
                context=context,
                event_type="export.created",
                resource_type="export",
                resource_id=record.id,
                action="create",
                classification=selection.classification_max,
                metadata={
                    "scope_type": record.scope_type.value,
                    "format": record.export_format.value,
                    "item_counts": record.item_counts,
                    "package_sha256": record.package_sha256,
                    "encrypted": True,
                },
            )
            await session.commit()
            await session.refresh(record)
            return self._read(record)
        except Exception as exc:
            await session.rollback()
            if target is not None:
                target.unlink(missing_ok=True)
            failed = await session.scalar(
                sa.select(ExportRecord).where(ExportRecord.id == record_id).with_for_update()
            )
            if failed is not None:
                failed.status = ExportStatus.FAILED
                failed.error_code = exc.code if isinstance(exc, AppError) else "EXPORT_BUILD_FAILED"
                add_audit_event(
                    session,
                    context=context,
                    event_type="export.failed",
                    resource_type="export",
                    resource_id=failed.id,
                    action="create",
                    outcome="failure",
                    classification=failed.classification_max,
                    metadata={"error_code": failed.error_code, "attempt": failed.attempt_count},
                )
                await session.commit()
            raise

    async def _enforce_l3(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        selection: _Selection,
        confirmed: bool,
    ) -> None:
        if not selection.contains_l3:
            return
        if context.actor_role not in {ActorRole.OWNER, ActorRole.SERVICE} or (
            context.classification_ceiling != Classification.L3
        ):
            raise PermissionDeniedError("L3 exports require an explicitly authorized owner.")
        if not await self._l3_enabled(session, context.vault_id):
            raise AppError(
                code="EXPORT_L3_DISABLED",
                message="L3 export is disabled by the privacy policy.",
                status_code=403,
            )
        if not confirmed:
            raise AppError(
                code="SECOND_CONFIRMATION_REQUIRED",
                message="L3 export requires explicit second confirmation.",
                status_code=422,
            )

    async def _get_record(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        export_id: UUID,
        include_deleted: bool = False,
    ) -> ExportRecord:
        statement = sa.select(ExportRecord).where(
            ExportRecord.id == export_id, ExportRecord.vault_id == context.vault_id
        )
        if not include_deleted:
            statement = statement.where(ExportRecord.deleted_at.is_(None))
        record = await session.scalar(statement)
        if record is None:
            raise NotFoundError("Export", export_id)
        return record

    async def _authorize_record(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        record: ExportRecord,
    ) -> None:
        selection = await self._select(
            session,
            context=context,
            scope=ExportScope.model_validate(record.scope_payload),
            include_audio=record.include_audio,
        )
        if record.contains_l3:
            await self._enforce_l3(session, context=context, selection=selection, confirmed=True)

    async def get(
        self, session: AsyncSession, *, context: AccessContext, export_id: UUID
    ) -> ExportRead:
        record = await self._get_record(session, context=context, export_id=export_id)
        await self._authorize_record(session, context=context, record=record)
        return self._read(record)

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None,
    ) -> ExportListRead:
        allowed_classifications = [
            classification
            for classification in Classification
            if classification_rank(classification)
            <= classification_rank(context.classification_ceiling)
        ]
        predicates: list[sa.ColumnElement[bool]] = [
            ExportRecord.vault_id == context.vault_id,
            ExportRecord.deleted_at.is_(None),
            ExportRecord.classification_max.in_(allowed_classifications),
        ]
        if cursor is not None:
            created_at, item_id = decode_timestamp_cursor(cursor, kind=_CURSOR_KIND)
            predicates.append(
                sa.or_(
                    ExportRecord.created_at < created_at,
                    sa.and_(
                        ExportRecord.created_at == created_at,
                        ExportRecord.id < item_id,
                    ),
                )
            )
        records = list(
            (
                await session.scalars(
                    sa.select(ExportRecord)
                    .where(*predicates)
                    .order_by(ExportRecord.created_at.desc(), ExportRecord.id.desc())
                    .limit(limit + 1)
                )
            ).all()
        )
        page = records[:limit]
        next_cursor = None
        if len(records) > limit and page:
            next_cursor = encode_timestamp_cursor(
                kind=_CURSOR_KIND,
                timestamp=page[-1].created_at,
                item_id=page[-1].id,
            )
        return ExportListRead(
            items=[self._read(record) for record in page],
            next_cursor=next_cursor,
        )

    async def download_path(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        export_id: UUID,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> tuple[Path, str]:
        record = await self._get_record(session, context=context, export_id=export_id)
        if record.status != ExportStatus.READY or record.filename is None:
            raise ConflictError(code="EXPORT_NOT_READY", message="The export is not ready.")
        await self._authorize_record(session, context=context, record=record)
        root = self._storage_root(settings, guard)
        expected = _SAFE_FILENAME.format(identifier=record.id.hex)
        if record.filename != expected:
            raise AppError(
                code="EXPORT_STORAGE_INVALID",
                message="The export record has an invalid filename.",
                status_code=422,
            )
        path = (root / record.filename).resolve()
        if path.parent != root or not path.is_file():
            raise AppError(
                code="EXPORT_FILE_MISSING",
                message="The encrypted export file is unavailable.",
                status_code=404,
            )
        package = path.read_bytes()
        if len(package) != record.size_bytes or _sha256(package) != record.package_sha256:
            raise AppError(
                code="EXPORT_INTEGRITY_FAILED",
                message="The encrypted export file failed integrity verification.",
                status_code=409,
            )
        add_audit_event(
            session,
            context=context,
            event_type="export.downloaded",
            resource_type="export",
            resource_id=record.id,
            action="download",
            classification=record.classification_max,
            metadata={"package_sha256": record.package_sha256},
        )
        await session.commit()
        return path, record.filename

    async def delete(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        export_id: UUID,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> ExportDeleteRead:
        record = await self._get_record(
            session, context=context, export_id=export_id, include_deleted=True
        )
        if record.deleted_at is not None:
            return ExportDeleteRead(
                id=record.id,
                status=record.status,
                deleted_at=record.deleted_at,
            )
        await self._authorize_record(session, context=context, record=record)
        root = self._storage_root(settings, guard)
        expected = _SAFE_FILENAME.format(identifier=record.id.hex)
        if record.filename is not None and record.filename != expected:
            raise AppError(
                code="EXPORT_STORAGE_INVALID",
                message="Export deletion is confined to controlled storage.",
                status_code=422,
            )
        if record.filename is not None:
            target = (root / record.filename).resolve()
            if target.parent != root:
                raise AppError(
                    code="EXPORT_STORAGE_INVALID",
                    message="Export deletion is confined to controlled storage.",
                    status_code=422,
                )
            target.unlink(missing_ok=True)
        record.status = ExportStatus.DELETED
        record.deleted_at = datetime.now(UTC)
        add_audit_event(
            session,
            context=context,
            event_type="export.deleted",
            resource_type="export",
            resource_id=record.id,
            action="delete",
            classification=record.classification_max,
            metadata={"package_sha256": record.package_sha256},
        )
        await session.commit()
        return ExportDeleteRead(id=record.id, status=record.status, deleted_at=record.deleted_at)
