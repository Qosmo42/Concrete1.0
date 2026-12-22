from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    Classification,
    ProviderPolicy,
    VoiceQaSessionStatus,
    VoiceQaTurnStatus,
)
from app.schemas.common import ReadModel, Sha256


class VoiceQaSessionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID | None = None
    meeting_id: UUID | None = None
    classification_max: Classification | None = None
    provider_policy: ProviderPolicy = ProviderPolicy.PRIVATE_ONLY
    authorization_profile_id: UUID | None = None
    external_mode: bool = False

    @model_validator(mode="after")
    def validate_scope(self) -> VoiceQaSessionCreate:
        if self.meeting_id is not None and self.project_id is None:
            # The server will derive and freeze the project's actual value.
            return self
        return self


class VoiceQaTextQuestionCreate(BaseModel):
    """A text-only companion request for an authorized avatar session.

    Scope, classification and provider policy are deliberately absent: they
    are frozen by the AvatarToken and its bound authorization profile.
    """

    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=4000)
    idempotency_key: str = Field(min_length=8, max_length=255)
    client_version: str = Field(default="open-avatar-chat", min_length=1, max_length=64)
    authorization_profile_id: UUID | None = None


class VoiceQaSessionRead(ReadModel):
    id: UUID
    vault_id: UUID
    project_id: UUID | None
    meeting_id: UUID | None
    created_by: UUID
    status: VoiceQaSessionStatus
    provider_policy: ProviderPolicy
    classification_max: Classification
    external_mode: bool
    authorization_profile_id: UUID | None
    authorization_profile_version: int | None
    requires_confirmation: bool
    created_at: datetime
    updated_at: datetime
    ended_at: datetime | None


class VoiceQaSessionMutationRead(BaseModel):
    session: VoiceQaSessionRead
    idempotent_replay: bool = False


class VoiceQaCitationRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    knowledge_index_id: UUID
    knowledge_object_id: UUID
    meeting_id: UUID
    candidate_id: UUID
    segment_id: UUID
    similarity: float = Field(ge=0, le=1)
    source_content_hash: Sha256


class VoiceQaTurnRead(ReadModel):
    id: UUID
    session_id: UUID
    sequence: int
    status: VoiceQaTurnStatus
    input_kind: Literal["audio", "text"]
    question_audio_sha256: Sha256 | None
    question_duration_ms: int | None
    question_text_sha256: Sha256 | None
    asr_provider: str | None
    asr_model: str | None
    qa_mode: str | None
    citation_count: int
    citations: list[VoiceQaCitationRead] = Field(default_factory=list)
    answer: str | None = None
    no_reliable_knowledge: bool = False
    answer_audio_sha256: str | None
    answer_duration_ms: int | None
    answer_content_type: str | None
    tts_provider: str | None
    tts_model: str | None
    tts_voice: str | None
    error_code: str | None
    retryable: bool
    requires_confirmation: bool
    created_at: datetime
    completed_at: datetime | None


class VoiceQaSessionDetailRead(VoiceQaSessionRead):
    recent_turns: list[VoiceQaTurnRead] = Field(default_factory=list, max_length=5)


class VoiceQaTurnMutationRead(BaseModel):
    turn: VoiceQaTurnRead
    idempotent_replay: bool = False


class VoiceQaCancelRead(BaseModel):
    turn: VoiceQaTurnRead
    idempotent_replay: bool = False


class VoiceQaRetryRead(BaseModel):
    turn: VoiceQaTurnRead
    resumed_from: Literal["asr", "qa", "tts"]
