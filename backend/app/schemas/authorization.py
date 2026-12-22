from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    AuthorizationProfileStatus,
    Classification,
    ProviderPolicy,
)
from app.schemas.common import ReadModel


def _normalized_list(values: list[str]) -> list[str]:
    normalized: list[str] = []
    for value in values:
        item = value.strip()
        if item and item not in normalized:
            normalized.append(item)
    return normalized


class ProjectAuthorizationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    name: str = Field(min_length=1, max_length=255)
    classification_max: Classification
    allowed_object_types: list[str] = Field(min_length=1, max_length=32)
    allowed_person_ids: list[UUID] = Field(default_factory=list, max_length=500)
    forbidden_topics: list[str] = Field(default_factory=list, max_length=100)
    allowed_provider_policy: ProviderPolicy = ProviderPolicy.PRIVATE_ONLY
    require_citations: bool = True
    require_confirmation: bool = False

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("name must not be blank")
        return normalized

    @field_validator("allowed_object_types")
    @classmethod
    def normalize_object_types(cls, value: list[str]) -> list[str]:
        normalized = _normalized_list(value)
        if not normalized:
            raise ValueError("at least one object type must be allowed")
        if any(len(item) > 64 or not item.replace("_", "").isalnum() for item in normalized):
            raise ValueError("allowed object types must be safe identifiers")
        return normalized

    @field_validator("forbidden_topics")
    @classmethod
    def normalize_topics(cls, value: list[str]) -> list[str]:
        if any(len(item.strip()) > 255 for item in value):
            raise ValueError("forbidden topic is too long")
        return _normalized_list(value)


class ProjectAuthorizationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=255)
    classification_max: Classification | None = None
    allowed_object_types: list[str] | None = Field(default=None, min_length=1, max_length=32)
    allowed_person_ids: list[UUID] | None = Field(default=None, max_length=500)
    forbidden_topics: list[str] | None = Field(default=None, max_length=100)
    allowed_provider_policy: ProviderPolicy | None = None
    require_citations: bool | None = None
    require_confirmation: bool | None = None

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            raise ValueError("name must not be blank")
        return normalized

    @field_validator("allowed_object_types")
    @classmethod
    def normalize_object_types(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        normalized = _normalized_list(value)
        if not normalized:
            raise ValueError("at least one object type must be allowed")
        if any(len(item) > 64 or not item.replace("_", "").isalnum() for item in normalized):
            raise ValueError("allowed object types must be safe identifiers")
        return normalized

    @field_validator("forbidden_topics")
    @classmethod
    def normalize_topics(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        if any(len(item.strip()) > 255 for item in value):
            raise ValueError("forbidden topic is too long")
        return _normalized_list(value)

    @model_validator(mode="after")
    def require_mutation(self) -> ProjectAuthorizationPatch:
        if self.model_fields_set == {"expected_version"}:
            raise ValueError("at least one authorization field must be supplied")
        for field in self.model_fields_set - {"expected_version"}:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class ProjectAuthorizationVersionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)


class ProjectAuthorizationRead(ReadModel):
    id: UUID
    vault_id: UUID
    project_id: UUID
    name: str
    status: AuthorizationProfileStatus
    classification_max: Classification
    allowed_object_types: list[str]
    allowed_person_ids: list[UUID]
    forbidden_topics: list[str]
    allowed_provider_policy: ProviderPolicy
    require_citations: bool
    require_confirmation: bool
    row_version: int
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None

    @field_validator("created_at", "updated_at", "deleted_at")
    @classmethod
    def restore_timestamps(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value


class ProjectAuthorizationListRead(BaseModel):
    items: list[ProjectAuthorizationRead]
    next_cursor: str | None = None


class ProjectAuthorizationPreviewRead(BaseModel):
    accessible_knowledge_count: int = Field(ge=0)
    accessible_person_count: int = Field(ge=0)
    blocked_by_classification_count: int = Field(ge=0)
    blocked_by_forbidden_topic_count: int = Field(ge=0)
    provider_policy: ProviderPolicy
    risk_warnings: list[str]
