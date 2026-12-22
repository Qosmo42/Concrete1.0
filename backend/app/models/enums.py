from __future__ import annotations

from enum import StrEnum
from typing import TypeVar

import sqlalchemy as sa


class Classification(StrEnum):
    L0 = "L0"
    L1 = "L1"
    L2 = "L2"
    L3 = "L3"


class CaptureState(StrEnum):
    IDLE = "idle"
    RECORDING = "recording"
    PAUSED = "paused"
    SEALED = "sealed"


class SyncState(StrEnum):
    PENDING = "pending"
    UPLOADING = "uploading"
    FROZEN = "frozen"
    SYNC_FAILED = "sync_failed"


class IngestStatus(StrEnum):
    CAPTURED = "captured"
    QUEUED = "queued"
    COMPILED = "compiled"
    NEEDS_REVIEW = "needs_review"
    ARCHIVED = "archived"


class UploadStatus(StrEnum):
    OPEN = "open"
    FROZEN = "frozen"
    ABORTED = "aborted"


class AssetKind(StrEnum):
    AUDIO = "audio"
    ATTACHMENT = "attachment"
    DOCUMENT = "document"


class TaskType(StrEnum):
    TRANSCRIBE = "transcribe"
    DIARIZE = "diarize"
    SUMMARIZE = "summarize"
    EXTRACT_KNOWLEDGE = "extract_knowledge"
    EMBED = "embed"
    COMPILE_MEETING = "compile_meeting"
    QA = "qa"
    VOICE_QA = "voice_qa"


class TaskStatus(StrEnum):
    QUEUED = "queued"
    SUBMITTING = "submitting"
    RUNNING = "running"
    RETRYING = "retrying"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ResultKind(StrEnum):
    TRANSCRIPT = "transcript"
    DIARIZATION = "diarization"
    SUMMARY = "summary"
    KNOWLEDGE_CANDIDATES = "knowledge_candidates"
    EMBEDDING_INDEX = "embedding_index"
    ANSWER = "answer"


class ResultStatus(StrEnum):
    CANDIDATE = "candidate"
    NEEDS_REVIEW = "needs_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    SUPERSEDED = "superseded"


class AnalysisCandidateCategory(StrEnum):
    KEY_POINT = "key_point"
    DECISION = "decision"
    ACTION_ITEM = "action_item"


class AnalysisCandidateReviewStatus(StrEnum):
    NEEDS_REVIEW = "needs_review"
    APPROVED = "approved"
    REJECTED = "rejected"


class KnowledgeIndexStatus(StrEnum):
    PENDING = "pending"
    QUEUED = "queued"
    INDEXING = "indexing"
    INDEXED = "indexed"
    FAILED = "failed"


class ProviderPolicy(StrEnum):
    PRIVATE_ONLY = "private_only"
    ALLOW_APPROVED_THIRD_PARTY = "allow_approved_third_party"


class RelationshipType(StrEnum):
    COLLEAGUE = "colleague"
    SUPERVISOR_SUBORDINATE = "supervisor_subordinate"
    CUSTOMER = "customer"
    PARTNER = "partner"
    PROJECT_MEMBER = "project_member"
    SUPPLIER = "supplier"
    CUSTOM = "custom"


class RelationshipReviewStatus(StrEnum):
    NEEDS_REVIEW = "needs_review"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class AuthorizationProfileStatus(StrEnum):
    DRAFT = "draft"
    ACTIVE = "active"
    INACTIVE = "inactive"


class BackupStatus(StrEnum):
    READY = "ready"
    DELETED = "deleted"


class ExportScopeType(StrEnum):
    MEETING = "meeting"
    PROJECT = "project"
    PERSON = "person"
    KNOWLEDGE = "knowledge"
    TIME_RANGE = "time_range"


class ExportFormat(StrEnum):
    JSON = "json"
    MARKDOWN = "markdown"
    CSV = "csv"


class ExportStatus(StrEnum):
    BUILDING = "building"
    READY = "ready"
    FAILED = "failed"
    DELETED = "deleted"


class VoiceQaSessionStatus(StrEnum):
    ACTIVE = "active"
    ENDED = "ended"


class VoiceQaTurnStatus(StrEnum):
    RECORDED = "recorded"
    TRANSCRIBING = "transcribing"
    SEARCHING = "searching"
    ANSWERING = "answering"
    SYNTHESIZING = "synthesizing"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"


class SourceType(StrEnum):
    MEETING = "meeting"
    DINNER = "dinner"
    VISIT = "visit"
    MANUAL_NOTE = "manual_note"


EnumT = TypeVar("EnumT", bound=StrEnum)


def enum_type(
    enum_class: type[EnumT],
    *,
    name: str,
    length: int | None = None,
) -> sa.Enum:
    """Build a portable, validated string enum.

    Native PostgreSQL enums are intentionally avoided so SQLite ``create_all``
    and future enum additions remain straightforward.
    """

    values = [member.value for member in enum_class]
    return sa.Enum(
        enum_class,
        name=name,
        native_enum=False,
        create_constraint=True,
        validate_strings=True,
        values_callable=lambda members: [member.value for member in members],
        length=length or max(map(len, values)),
    )
