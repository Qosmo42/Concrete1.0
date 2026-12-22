from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import Classification
from app.schemas.common import ReadModel


class PrivacySettingsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    confirmed: bool = False
    default_meeting_classification: Classification | None = None
    default_person_classification: Classification | None = None
    question_audio_retention_hours: int | None = Field(default=None, ge=0, le=8760)
    answer_audio_retention_hours: int | None = Field(default=None, ge=0, le=8760)
    allow_third_party_asr: bool | None = None
    allow_third_party_model: bool | None = None
    allow_third_party_tts: bool | None = None
    allow_save_voice_answers: bool | None = None
    allow_export_l3: bool | None = None
    auto_cleanup_policy: dict[str, Any] | None = None

    @model_validator(mode="after")
    def require_mutation(self) -> PrivacySettingsPatch:
        fields = self.model_fields_set - {"expected_version", "confirmed"}
        if not fields:
            raise ValueError("at least one privacy setting must be supplied")
        for field in fields:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class PrivacySettingsRead(ReadModel):
    id: UUID
    default_meeting_classification: Classification
    default_person_classification: Classification
    question_audio_retention_hours: int
    answer_audio_retention_hours: int
    allow_third_party_asr: bool
    allow_third_party_model: bool
    allow_third_party_tts: bool
    allow_save_voice_answers: bool
    allow_export_l3: bool
    auto_cleanup_policy: dict[str, Any]
    row_version: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at")
    @classmethod
    def restore_timestamps(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value


class PrivacyCleanupPreviewRead(BaseModel):
    question_audio_count: int = Field(ge=0)
    answer_audio_count: int = Field(ge=0)
    reclaimable_bytes: int = Field(ge=0)
    cleanup_token: str
    expires_at: datetime


class PrivacyCleanupExecute(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cleanup_token: str = Field(min_length=32, max_length=512)


class PrivacyCleanupExecuteRead(BaseModel):
    deleted_question_audio_count: int = Field(ge=0)
    deleted_answer_audio_count: int = Field(ge=0)
    reclaimed_bytes: int = Field(ge=0)
